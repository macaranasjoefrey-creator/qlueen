import fs from 'node:fs/promises';
import {
  ProviderNotConfiguredError,
  type ProviderCapabilities,
  type ProviderStatusResult,
  type ProviderSubmitResult,
  type SubmitGenerationInput,
  type VideoProviderAdapter,
} from './types.ts';
import { parseLocalAssetUrl, resolveSafeUserPath, validateExternalMediaUrl } from '../lib/storage.ts';

async function loadLocalImageBase64(assetUrl: string, expectedUid: string): Promise<string> {
  const parsed = parseLocalAssetUrl(assetUrl);
  if (!parsed || parsed.uid !== expectedUid) {
    throw new Error('Unable to access the selected reference image.');
  }
  const safePath = resolveSafeUserPath(parsed.uid, parsed.fileName);
  const bytes = await fs.readFile(safePath);
  return bytes.toString('base64');
}

function normalizeBaseUrl(rawUrl: string | undefined): string {
  const fallback = 'https://api-singapore.klingai.com';
  const candidate = (rawUrl || fallback).trim().replace(/\/+$/, '');
  if (!candidate) return fallback;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return fallback;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return fallback;
  }
}

function extractKlingError(status: number, data: { code?: number; message?: string }): string {
  if (status === 401 || status === 403) {
    return 'The selected AI provider rejected KLING_API_KEY. Please verify your API key in Settings > Secrets.';
  }
  if (status === 429) {
    return 'The selected AI provider rate limit was reached. Please wait a moment and try again.';
  }
  if (status >= 500) {
    return 'The selected AI provider is temporarily unavailable.';
  }
  const detail = typeof data.message === 'string' && data.message.trim().length > 0
    ? data.message.trim().slice(0, 180)
    : `HTTP ${status}`;
  return `The selected AI provider returned an error: ${detail}`;
}

export class KlingProviderAdapter implements VideoProviderAdapter {
  readonly id = 'kling' as const;

  private getConfig() {
    const apiKey = (process.env.KLING_API_KEY || '').trim();
    const baseUrl = normalizeBaseUrl(process.env.KLING_API_BASE_URL);
    const modelName = (process.env.KLING_MODEL_NAME || 'kling-v2-6').trim();
    return { apiKey, baseUrl, modelName };
  }

  getCapabilities(): ProviderCapabilities {
    const { apiKey, baseUrl } = this.getConfig();
    const configured = apiKey.length > 0;
    return {
      id: 'kling',
      name: 'Kling AI Engine',
      description: 'Official Kling AI cinematic text-to-video and image-to-video REST pipeline.',
      configured,
      statusMessage: configured
        ? `KLING_API_KEY configured via Bearer auth (${baseUrl}).`
        : 'Set KLING_API_KEY (and optional KLING_API_BASE_URL) in server secrets.',
      supportedModes: ['text_to_video', 'image_to_video'],
      supportedDurations: [5, 10],
      supportedAspectRatios: ['16:9', '9:16', '1:1'],
      supportedResolutions: ['720p', '1080p'],
      supportsExtension: false,
      supportsCharacterConsistency: true,
    };
  }

  async submitGeneration(input: SubmitGenerationInput): Promise<ProviderSubmitResult> {
    const { apiKey, baseUrl, modelName } = this.getConfig();
    if (!apiKey) {
      throw new ProviderNotConfiguredError('Video generation is not configured. Please configure an AI video provider.');
    }

    if (input.mode === 'video_to_video' || input.mode === 'video_extension') {
      throw new Error('Kling AI adapter does not support Video-to-Video or clip extension in this configuration.');
    }

    const endpoint =
      input.mode === 'image_to_video'
        ? `${baseUrl}/v1/videos/image2video`
        : `${baseUrl}/v1/videos/text2video`;

    const body: Record<string, unknown> = {
      model_name: modelName,
      prompt: input.prompt.slice(0, 2500),
      ...(input.negativePrompt ? { negative_prompt: input.negativePrompt.slice(0, 1000) } : {}),
      cfg_scale: Number((0.2 + (input.creativityLevel / 100) * 0.7).toFixed(2)),
      mode: input.resolution === '1080p' ? 'pro' : 'std',
      duration: String(input.duration === 10 ? 10 : 5),
      aspect_ratio: input.aspectRatio,
    };

    if (input.mode === 'image_to_video') {
      if (!input.sourceAssetUrl) {
        throw new Error('A reference image is required for Image-to-Video generation.');
      }
      body.image = await loadLocalImageBase64(input.sourceAssetUrl, input.userId);
    }

    let response: Response;
    try {
      response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000),
      });
    } catch {
      throw new Error('The selected AI provider is temporarily unavailable. Please check network connectivity and KLING_API_BASE_URL.');
    }

    const data = (await response.json().catch(() => ({}))) as {
      code?: number;
      message?: string;
      data?: { task_id?: string };
    };

    if (!response.ok || (typeof data.code === 'number' && data.code !== 0)) {
      throw new Error(extractKlingError(response.status, data));
    }

    const taskId = data.data?.task_id;
    if (!taskId) {
      throw new Error('The selected AI provider did not return a generation task ID.');
    }

    return {
      providerTaskId: taskId,
      mode: input.mode,
      status: 'queued',
    };
  }

  async pollStatus(taskId: string, mode: SubmitGenerationInput['mode']): Promise<ProviderStatusResult> {
    const { apiKey, baseUrl } = this.getConfig();
    if (!apiKey) {
      return {
        status: 'failed',
        errorMessage: 'Video generation is not configured. Please configure an AI video provider.',
      };
    }

    const pathSegment = mode === 'image_to_video' ? 'image2video' : 'text2video';
    let response: Response;
    try {
      response = await fetch(`${baseUrl}/v1/videos/${pathSegment}/${encodeURIComponent(taskId)}`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${apiKey}`,
        },
        signal: AbortSignal.timeout(20_000),
      });
    } catch {
      return {
        status: 'processing',
      };
    }

    const data = (await response.json().catch(() => ({}))) as {
      code?: number;
      message?: string;
      data?: {
        task_status?: string;
        task_status_msg?: string;
        task_result?: {
          videos?: Array<{ url?: string }>;
        };
        videos?: Array<{ url?: string }>;
      };
    };

    if (!response.ok || (typeof data.code === 'number' && data.code !== 0)) {
      if (response.status >= 500 || response.status === 429) {
        return { status: 'processing' };
      }
      return {
        status: 'failed',
        errorMessage: extractKlingError(response.status, data),
      };
    }

    const taskStatus = (data.data?.task_status || '').toLowerCase();
    if (taskStatus === 'submitted') {
      return { status: 'queued' };
    }
    if (taskStatus === 'processing') {
      return { status: 'processing' };
    }
    if (taskStatus === 'failed') {
      return {
        status: 'failed',
        errorMessage: data.data?.task_status_msg || 'Video generation failed. Please try again.',
      };
    }
    if (taskStatus === 'succeed' || taskStatus === 'succeeded') {
      const videoUrl =
        data.data?.task_result?.videos?.[0]?.url ||
        data.data?.videos?.[0]?.url;

      if (!videoUrl) {
        return {
          status: 'failed',
          errorMessage: 'Provider completed task without a downloadable video URL.',
        };
      }

      try {
        const validated = validateExternalMediaUrl(videoUrl);
        const videoResp = await fetch(validated, {
          signal: AbortSignal.timeout(120_000),
        });
        if (!videoResp.ok) {
          return {
            status: 'failed',
            errorMessage: 'Unable to retrieve generated video from provider storage.',
          };
        }
        const buffer = Buffer.from(await videoResp.arrayBuffer());
        return {
          status: 'completed',
          videoBuffer: buffer,
          mimeType: 'video/mp4',
        };
      } catch {
        return {
          status: 'failed',
          errorMessage: 'Unable to download generated video from provider storage.',
        };
      }
    }

    return { status: 'processing' };
  }
}
