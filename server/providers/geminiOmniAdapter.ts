import fs from 'node:fs/promises';
import { GoogleGenAI } from '@google/genai';
import {
  ProviderNotConfiguredError,
  type ProviderCapabilities,
  type ProviderStatusResult,
  type ProviderSubmitResult,
  type SubmitGenerationInput,
  type VideoProviderAdapter,
} from './types.ts';
import { parseLocalAssetUrl, resolveSafeUserPath, validateExternalMediaUrl } from '../lib/storage.ts';

const mediaBetaAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    timeout: 300_000,
    headers: { 'User-Agent': 'aistudio-build' },
  },
});

async function loadAssetBytes(assetUrl: string, expectedUid: string): Promise<{ data: string; mimeType: string; filePath: string }> {
  const parsed = parseLocalAssetUrl(assetUrl);
  if (!parsed || parsed.uid !== expectedUid) {
    throw new Error('Unable to access the selected media asset.');
  }
  const safePath = resolveSafeUserPath(parsed.uid, parsed.fileName);
  const bytes = await fs.readFile(safePath);
  const ext = parsed.fileName.split('.').pop()?.toLowerCase() || '';
  const mimeMap: Record<string, string> = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
  };
  return {
    data: bytes.toString('base64'),
    mimeType: mimeMap[ext] || 'application/octet-stream',
    filePath: safePath,
  };
}

export class GeminiOmniProviderAdapter implements VideoProviderAdapter {
  readonly id = 'gemini_omni' as const;
  private activeResults = new Map<string, ProviderStatusResult>();

  getCapabilities(): ProviderCapabilities {
    const configured = Boolean((process.env.GEMINI_API_KEY || '').trim());
    return {
      id: 'gemini_omni',
      name: 'Gemini Omni Flash (Veo)',
      description: 'Supports Text-to-Video, Image-to-Video, Video-to-Video, and clip extension (requires billing-enabled GEMINI_API_KEY).',
      configured,
      statusMessage: configured
        ? 'GEMINI_API_KEY detected; video generation requires a billing-enabled key.'
        : 'Set a billing-enabled GEMINI_API_KEY in Settings > Secrets.',
      supportedModes: ['text_to_video', 'image_to_video', 'video_to_video', 'video_extension'],
      supportedDurations: [5, 6, 10],
      supportedAspectRatios: ['16:9', '9:16'],
      supportedResolutions: ['720p', '1080p'],
      supportsExtension: true,
      supportsCharacterConsistency: true,
    };
  }

  async submitGeneration(input: SubmitGenerationInput): Promise<ProviderSubmitResult> {
    if (!(process.env.GEMINI_API_KEY || '').trim()) {
      throw new ProviderNotConfiguredError('Video generation is not configured. Please configure an AI video provider.');
    }

    if (input.aspectRatio === '1:1') {
      throw new Error('Gemini Omni Flash supports 16:9 and 9:16 aspect ratios.');
    }

    const taskId = `omni_${input.generationId}`;
    this.activeResults.set(taskId, { status: 'processing' });

    void this.executeAsync(taskId, input);

    return {
      providerTaskId: taskId,
      mode: input.mode,
      status: 'processing',
    };
  }

  private async executeAsync(taskId: string, input: SubmitGenerationInput): Promise<void> {
    try {
      const contentBlocks: Array<Record<string, unknown>> = [];

      if (input.mode === 'image_to_video' && input.sourceAssetUrl) {
        const img = await loadAssetBytes(input.sourceAssetUrl, input.userId);
        contentBlocks.push({
          type: 'image',
          mime_type: img.mimeType,
          data: img.data,
        });
      }

      if (input.referenceImageUrls && input.referenceImageUrls.length > 0) {
        for (const refUrl of input.referenceImageUrls.slice(0, 4)) {
          const refImg = await loadAssetBytes(refUrl, input.userId);
          contentBlocks.push({
            type: 'image',
            mime_type: refImg.mimeType,
            data: refImg.data,
          });
        }
      }

      if (input.mode === 'video_to_video' && input.sourceAssetUrl) {
        const vid = await loadAssetBytes(input.sourceAssetUrl, input.userId);
        const bytes = await fs.readFile(vid.filePath);
        let uploaded = await mediaBetaAi.files.upload({
          file: new Blob([new Uint8Array(bytes)], { type: vid.mimeType }),
          config: { mimeType: vid.mimeType },
        });
        while (uploaded.state === 'PROCESSING') {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          uploaded = await mediaBetaAi.files.get({ name: uploaded.name || '' });
        }
        if (uploaded.state === 'FAILED' || !uploaded.uri) {
          throw new Error('Uploaded video preprocessing failed.');
        }
        contentBlocks.push({
          type: 'video',
          uri: uploaded.uri,
        });
      }

      contentBlocks.push({
        type: 'text',
        text: input.negativePrompt
          ? `${input.prompt}\nAvoid: ${input.negativePrompt}`
          : input.prompt,
      });

      const interaction = await mediaBetaAi.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          ...(input.mode === 'video_extension' && input.previousInteractionId
            ? { previous_interaction_id: input.previousInteractionId }
            : {}),
          input: contentBlocks.length === 1 && input.mode === 'text_to_video'
            ? (contentBlocks[0].text as string)
            : (contentBlocks as never),
          background: false,
          store: true,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: input.aspectRatio === '9:16' ? '9:16' : '16:9',
            duration: `${input.duration}s` as '5s' | '6s' | '10s',
            resolution: input.resolution,
          },
        },
        { timeout: 300_000 },
      );

      const videoPart = interaction.output_video;
      let videoBuffer: Buffer;
      if (videoPart?.data) {
        videoBuffer = Buffer.from(videoPart.data, 'base64');
      } else if (videoPart?.uri) {
        const parsedUri = validateExternalMediaUrl(videoPart.uri, ['generativelanguage.googleapis.com']);
        const upstream = await fetch(parsedUri, {
          headers: { 'x-goog-api-key': process.env.GEMINI_API_KEY ?? '' },
        });
        if (!upstream.ok) {
          throw new Error(`Video download failed: HTTP ${upstream.status}`);
        }
        videoBuffer = Buffer.from(await upstream.arrayBuffer());
      } else {
        throw new Error(`No video output returned (status: ${interaction.status ?? 'unknown'})`);
      }

      this.activeResults.set(taskId, {
        status: 'completed',
        videoBuffer,
        mimeType: videoPart.mime_type || 'video/mp4',
        interactionId: interaction.id,
      });
    } catch (error: unknown) {
      const rawMsg = error instanceof Error ? error.message : 'Video generation failed.';
      let friendly = 'Video generation failed. Please try again.';
      if (/403|PERMISSION_DENIED|API_KEY_INVALID|paid|billing|RESOURCE_EXHAUSTED|429/i.test(rawMsg)) {
        friendly = 'Gemini Omni video generation requires a billing-enabled GEMINI_API_KEY in Settings > Secrets.';
      } else if (rawMsg.length <= 220) {
        friendly = rawMsg;
      }
      this.activeResults.set(taskId, {
        status: 'failed',
        errorMessage: friendly,
      });
    }
  }

  async pollStatus(taskId: string): Promise<ProviderStatusResult> {
    const result = this.activeResults.get(taskId);
    if (!result) {
      return {
        status: 'failed',
        errorMessage: 'Generation job record expired or was interrupted by server restart.',
      };
    }
    return result;
  }
}
