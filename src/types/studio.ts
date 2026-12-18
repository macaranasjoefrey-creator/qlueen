export type NavSection =
  | 'dashboard'
  | 'generator'
  | 'image_to_video'
  | 'text_to_video'
  | 'video_to_video'
  | 'creations'
  | 'projects'
  | 'characters'
  | 'history'
  | 'settings';

export type ProviderId = 'kling' | 'gemini_omni';
export type GenerationMode = 'text_to_video' | 'image_to_video' | 'video_to_video' | 'video_extension';
export type AspectRatio = '16:9' | '9:16' | '1:1';
export type VideoResolution = '720p' | '1080p';
export type VideoDuration = 5 | 6 | 10;
export type GenerationStatus = 'pending' | 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';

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

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended';
  creditBalance: number;
  avatarUrl?: string;
  lastTransactionId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProjectRecord {
  id: string;
  userId: string;
  name: string;
  description: string;
  thumbnailUrl?: string;
  clipCount: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface StoryboardClipRecord {
  id: string;
  projectId: string;
  userId: string;
  clipNumber: number;
  title: string;
  prompt: string;
  negativePrompt?: string;
  referenceImageUrl?: string;
  characterId?: string;
  duration: VideoDuration;
  aspectRatio: AspectRatio;
  status: 'draft' | GenerationStatus;
  generationId?: string;
  outputUrl?: string;
  previousInteractionId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GenerationRecord {
  id: string;
  userId: string;
  projectId?: string;
  clipId?: string;
  title: string;
  provider: ProviderId;
  providerTaskId?: string;
  prompt: string;
  negativePrompt?: string;
  characterDescription?: string;
  motionDescription?: string;
  cameraMovement?: string;
  lighting?: string;
  sceneDescription?: string;
  visualStyle?: string;
  generationType: GenerationMode;
  duration: VideoDuration;
  aspectRatio: AspectRatio;
  resolution: VideoResolution;
  creativityLevel?: number;
  motionStrength?: number;
  creditCost: number;
  refunded: boolean;
  status: GenerationStatus;
  outputUrl?: string;
  thumbnailUrl?: string;
  sourceAssetUrl?: string;
  errorMessage?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
  completedAt?: unknown;
}

export interface UploadedAssetRecord {
  id: string;
  userId: string;
  projectId?: string;
  fileName: string;
  fileType: 'image' | 'video';
  mimeType: string;
  fileSize: number;
  storageUrl: string;
  createdAt?: unknown;
}

export interface CharacterRecord {
  id: string;
  userId: string;
  name: string;
  description: string;
  styleNotes?: string;
  primaryImageUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CharacterReferenceRecord {
  id: string;
  characterId: string;
  userId: string;
  imageUrl: string;
  label?: string;
  createdAt?: unknown;
}

export interface CreditTransactionRecord {
  id: string;
  userId: string;
  amount: number;
  transactionType: 'signup_bonus' | 'generation_debit' | 'refund' | 'admin_adjustment' | 'purchase';
  description: string;
  generationId?: string;
  createdAt?: unknown;
}

export interface PromptPresetRecord {
  id: string;
  userId: string;
  name: string;
  positivePrompt: string;
  negativePrompt?: string;
  characterDescription?: string;
  motionDescription?: string;
  cameraMovement?: string;
  lighting?: string;
  sceneDescription?: string;
  visualStyle?: string;
  createdAt?: unknown;
}

export interface HealthStatus {
  status: string;
  product: string;
  defaultProvider: ProviderId;
  videoGenerationConfigured: boolean;
  promptRewriterConfigured: boolean;
  providers: ProviderCapabilities[];
}

export const BOOTSTRAPPED_ADMIN_EMAIL = 'macaranasjoefrey@gmail.com';
