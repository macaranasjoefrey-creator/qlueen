export type ProviderId = 'kling' | 'gemini_omni';

export type GenerationMode =
  | 'text_to_video'
  | 'image_to_video'
  | 'video_to_video'
  | 'video_extension';

export type AspectRatio = '16:9' | '9:16' | '1:1';
export type VideoResolution = '720p' | '1080p';
export type VideoDuration = 5 | 6 | 10;

export interface ProviderCapabilities {
  id: ProviderId;
  name: string;
  description: string;
  configured: boolean;
  statusMessage: string;
  supportedModes: GenerationMode[];
  supportedDurations: VideoDuration[];
  supportedAspectRatios: AspectRatio[];
  supportedResolutions: VideoResolution[];
  supportsExtension: boolean;
  supportsCharacterConsistency: boolean;
}

export interface SubmitGenerationInput {
  generationId: string;
  userId: string;
  mode: GenerationMode;
  prompt: string;
  negativePrompt?: string;
  duration: VideoDuration;
  aspectRatio: AspectRatio;
  resolution: VideoResolution;
  creativityLevel: number;
  motionStrength: number;
  cameraMovement?: string;
  sourceAssetUrl?: string;
  referenceImageUrls?: string[];
  previousInteractionId?: string;
}

export interface ProviderSubmitResult {
  providerTaskId: string;
  mode: GenerationMode;
  status: 'queued' | 'processing' | 'completed';
  immediateVideoBuffer?: Buffer;
  immediateMimeType?: string;
  interactionId?: string;
}

export interface ProviderStatusResult {
  status: 'queued' | 'processing' | 'completed' | 'failed';
  remoteVideoUrl?: string;
  videoBuffer?: Buffer;
  mimeType?: string;
  interactionId?: string;
  errorMessage?: string;
}

export class ProviderNotConfiguredError extends Error {
  constructor(message = 'Video generation is not configured. Please configure an AI video provider.') {
    super(message);
    this.name = 'ProviderNotConfiguredError';
  }
}

export interface VideoProviderAdapter {
  readonly id: ProviderId;
  getCapabilities(): ProviderCapabilities;
  submitGeneration(input: SubmitGenerationInput): Promise<ProviderSubmitResult>;
  pollStatus(taskId: string, mode: GenerationMode): Promise<ProviderStatusResult>;
}
