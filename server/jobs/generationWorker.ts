import fs from 'node:fs/promises';
import { createSignedAssetUrl, resolveSafeUserPath } from '../lib/storage.ts';
import { GeminiOmniProviderAdapter } from '../providers/geminiOmniAdapter.ts';
import { KlingProviderAdapter } from '../providers/klingAdapter.ts';
import {
  ProviderNotConfiguredError,
  type GenerationMode,
  type ProviderCapabilities,
  type ProviderId,
  type SubmitGenerationInput,
  type VideoProviderAdapter,
} from '../providers/types.ts';

export interface GenerationJobState {
  generationId: string;
  userId: string;
  provider: ProviderId;
  providerTaskId: string;
  mode: GenerationMode;
  status: 'pending' | 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
  outputUrl?: string;
  interactionId?: string;
  errorMessage?: string;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
}

const klingAdapter = new KlingProviderAdapter();
const geminiOmniAdapter = new GeminiOmniProviderAdapter();

const adapters: Record<ProviderId, VideoProviderAdapter> = {
  kling: klingAdapter,
  gemini_omni: geminiOmniAdapter,
};

const activeJobs = new Map<string, GenerationJobState>();

export function getDefaultProviderId(): ProviderId {
  const envProvider = (process.env.VIDEO_PROVIDER || 'kling').trim().toLowerCase();
  if (envProvider === 'gemini_omni') return 'gemini_omni';
  return 'kling';
}

export function getAllProviderCapabilities(): ProviderCapabilities[] {
  return [klingAdapter.getCapabilities(), geminiOmniAdapter.getCapabilities()];
}

export function getProviderAdapter(providerId: ProviderId): VideoProviderAdapter {
  const adapter = adapters[providerId];
  if (!adapter) {
    throw new Error('Unsupported AI video provider.');
  }
  return adapter;
}

export function calculateCreditCost(duration: 5 | 6 | 10, resolution: '720p' | '1080p', mode: GenerationMode): number {
  const baseByDuration: Record<5 | 6 | 10, number> = {
    5: 25,
    6: 30,
    10: 50,
  };
  let cost = baseByDuration[duration] ?? 25;
  if (resolution === '1080p') {
    cost = Math.round(cost * 1.5);
  }
  if (mode === 'video_to_video') {
    cost = Math.round(cost * 1.25);
  }
  return cost;
}

export async function enqueueGenerationJob(
  providerId: ProviderId,
  input: SubmitGenerationInput,
): Promise<GenerationJobState> {
  const adapter = getProviderAdapter(providerId);
  const caps = adapter.getCapabilities();

  if (!caps.configured) {
    throw new ProviderNotConfiguredError('Video generation is not configured. Please configure an AI video provider.');
  }
  if (!caps.supportedModes.includes(input.mode)) {
    throw new Error(`${caps.name} does not support ${input.mode.replaceAll('_', ' ')}.`);
  }
  if (!caps.supportedDurations.includes(input.duration)) {
    throw new Error(`${caps.name} supports durations: ${caps.supportedDurations.join(', ')}s.`);
  }
  if (!caps.supportedAspectRatios.includes(input.aspectRatio)) {
    throw new Error(`${caps.name} supports aspect ratios: ${caps.supportedAspectRatios.join(', ')}.`);
  }
  if (!caps.supportedResolutions.includes(input.resolution)) {
    throw new Error(`${caps.name} supports resolutions: ${caps.supportedResolutions.join(', ')}.`);
  }

  const submitted = await adapter.submitGeneration(input);
  const now = Date.now();
  const job: GenerationJobState = {
    generationId: input.generationId,
    userId: input.userId,
    provider: providerId,
    providerTaskId: submitted.providerTaskId,
    mode: input.mode,
    status: submitted.status,
    interactionId: submitted.interactionId,
    createdAt: now,
    updatedAt: now,
  };

  activeJobs.set(input.generationId, job);
  return job;
}

export async function refreshJobStatus(generationId: string, uid: string): Promise<GenerationJobState | null> {
  const job = activeJobs.get(generationId);
  if (!job || job.userId !== uid) {
    return null;
  }

  if (job.status === 'completed' || job.status === 'failed' || job.status === 'cancelled') {
    return job;
  }

  // Timeout guard after 12 minutes
  if (Date.now() - job.createdAt > 12 * 60 * 1000) {
    job.status = 'failed';
    job.errorMessage = 'Generation timed out waiting for AI provider response.';
    job.updatedAt = Date.now();
    return job;
  }

  const adapter = getProviderAdapter(job.provider);
  const statusResult = await adapter.pollStatus(job.providerTaskId, job.mode);

  job.updatedAt = Date.now();
  if (statusResult.interactionId) {
    job.interactionId = statusResult.interactionId;
  }

  if (statusResult.status === 'completed' && statusResult.videoBuffer) {
    const fileName = `gen_${job.generationId}.mp4`;
    const safePath = resolveSafeUserPath(job.userId, fileName);
    await fs.writeFile(safePath, statusResult.videoBuffer);
    job.outputUrl = createSignedAssetUrl(job.userId, fileName);
    job.status = 'completed';
    job.completedAt = Date.now();
  } else if (statusResult.status === 'failed') {
    job.status = 'failed';
    job.errorMessage = statusResult.errorMessage || 'Video generation failed. Please try again.';
  } else {
    job.status = statusResult.status;
  }

  return job;
}

export function cancelGenerationJob(generationId: string, uid: string): GenerationJobState | null {
  const job = activeJobs.get(generationId);
  if (!job || job.userId !== uid) {
    return null;
  }
  if (job.status === 'completed' || job.status === 'failed') {
    return job;
  }
  job.status = 'cancelled';
  job.errorMessage = 'Cancelled by user.';
  job.updatedAt = Date.now();
  return job;
}
