import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Sparkles,
  Upload,
  Trash2,
  RefreshCw,
  Wand2,
  BookmarkPlus,
  Eraser,
  Play,
  AlertCircle,
  CheckCircle2,
  Clock,
  XCircle,
} from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase.ts';
import {
  deletePromptPresetDoc,
  recordGenerationSubmission,
  refundGenerationCredits,
  savePromptPresetDoc,
  saveUploadedAssetDoc,
  updateGenerationStatusDoc,
} from '../lib/studioService.ts';
import type {
  AspectRatio,
  CharacterRecord,
  GenerationMode,
  GenerationRecord,
  ProjectRecord,
  PromptPresetRecord,
  ProviderCapabilities,
  ProviderId,
  UserProfile,
  VideoDuration,
  VideoResolution,
} from '../types/studio.ts';

interface GeneratorViewProps {
  initialMode: 'text_to_video' | 'image_to_video' | 'video_to_video';
  profile: UserProfile | null;
  providers: ProviderCapabilities[];
  projects: ProjectRecord[];
  characters: CharacterRecord[];
  presets: PromptPresetRecord[];
  generations: GenerationRecord[];
  onRefreshData: () => Promise<void>;
  onPreviewGeneration: (gen: GenerationRecord) => void;
}

const CAMERA_MOVEMENTS = [
  'Static Camera',
  'Zoom In',
  'Zoom Out',
  'Pan Left',
  'Pan Right',
  'Tracking Shot',
  'Cinematic Camera Movement',
];

const VISUAL_STYLES = [
  'Cinematic Anime',
  'Realistic',
  '3D Animation',
  'Cartoon',
  'Fantasy',
  'Sci-Fi',
  'Anime Action',
  'Stylized 3D Feature',
];

export function GeneratorView({
  initialMode,
  profile,
  providers,
  projects,
  characters,
  presets,
  generations,
  onRefreshData,
  onPreviewGeneration,
}: GeneratorViewProps) {
  const [mode, setMode] = useState<'text_to_video' | 'image_to_video' | 'video_to_video'>(initialMode);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('kling');

  const [title, setTitle] = useState('');
  const [positivePrompt, setPositivePrompt] = useState('');
  const [negativePrompt, setNegativePrompt] = useState('');
  const [characterDescription, setCharacterDescription] = useState('');
  const [motionDescription, setMotionDescription] = useState('');
  const [cameraMovement, setCameraMovement] = useState(CAMERA_MOVEMENTS[0]);
  const [lighting, setLighting] = useState('');
  const [sceneDescription, setSceneDescription] = useState('');
  const [visualStyle, setVisualStyle] = useState(VISUAL_STYLES[0]);

  const [duration, setDuration] = useState<VideoDuration>(5);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [creativityLevel, setCreativityLevel] = useState(65);
  const [motionStrength, setMotionStrength] = useState(60);

  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [selectedCharacterId, setSelectedCharacterId] = useState('');

  const [uploadedAssetUrl, setUploadedAssetUrl] = useState('');
  const [uploadedAssetName, setUploadedAssetName] = useState('');
  const [uploading, setUploading] = useState(false);

  const [rewriting, setRewriting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [showPresetInput, setShowPresetInput] = useState(false);

  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setErrorMsg('');
  }, [initialMode]);

  const activeProviderCaps = useMemo(
    () => providers.find((p) => p.id === selectedProvider) || providers[0],
    [providers, selectedProvider],
  );

  // Sync settings to selected provider capabilities
  useEffect(() => {
    if (!activeProviderCaps) return;
    if (!activeProviderCaps.supportedDurations.includes(duration)) {
      setDuration(activeProviderCaps.supportedDurations[0] || 5);
    }
    if (!activeProviderCaps.supportedAspectRatios.includes(aspectRatio)) {
      setAspectRatio(activeProviderCaps.supportedAspectRatios[0] || '16:9');
    }
    if (!activeProviderCaps.supportedResolutions.includes(resolution)) {
      setResolution(activeProviderCaps.supportedResolutions[0] || '720p');
    }
  }, [activeProviderCaps, duration, aspectRatio, resolution]);

  const estimatedCost = useMemo(() => {
    const base = duration === 10 ? 50 : duration === 6 ? 30 : 25;
    let cost = resolution === '1080p' ? Math.round(base * 1.5) : base;
    if (mode === 'video_to_video') cost = Math.round(cost * 1.25);
    return cost;
  }, [duration, resolution, mode]);

  const activeCharacter = useMemo(
    () => characters.find((c) => c.id === selectedCharacterId),
    [characters, selectedCharacterId],
  );

  const modeSupported = activeProviderCaps ? activeProviderCaps.supportedModes.includes(mode) : false;

  // Poll active jobs in Firestore
  const activeJobs = useMemo(
    () => generations.filter((g) => ['pending', 'queued', 'processing'].includes(g.status)),
    [generations],
  );

  useEffect(() => {
    if (activeJobs.length === 0) return;
    const timer = window.setInterval(async () => {
      for (const job of activeJobs) {
        try {
          const resp = await authFetch(`/api/generations/${encodeURIComponent(job.id)}/status`);
          if (!resp.ok) continue;
          const data = await parseJsonResponse<{
            status: 'queued' | 'processing' | 'completed' | 'failed' | 'cancelled';
            outputUrl?: string;
            errorMessage?: string;
          }>(resp, 'Unable to check generation status.');
          if (data.status !== job.status || data.outputUrl) {
            await updateGenerationStatusDoc(job.id, {
              status: data.status,
              outputUrl: data.outputUrl,
              errorMessage: data.errorMessage,
              completed: data.status === 'completed',
            });
            await onRefreshData();
          }
        } catch {
          // ignore transient poll hiccup
        }
      }
    }, 5000);
    return () => window.clearInterval(timer);
  }, [activeJobs, onRefreshData]);

  const handleFileUpload = async (file: File) => {
    setErrorMsg('');
    setNoticeMsg('');

    const isImageMode = mode === 'image_to_video';
    const allowedImg = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    const allowedVid = ['video/mp4', 'video/webm', 'video/quicktime'];

    if (isImageMode) {
      if (!allowedImg.includes(file.type.toLowerCase())) {
        setErrorMsg('Unable to upload this image. Please select a PNG, JPG, JPEG, or WEBP file.');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        setErrorMsg('Image exceeds the 10 MB size limit.');
        return;
      }
    } else {
      if (!allowedVid.includes(file.type.toLowerCase())) {
        setErrorMsg('Please select an MP4, WEBM, or MOV video file.');
        return;
      }
      if (file.size > 50 * 1024 * 1024) {
        setErrorMsg('Video exceeds the 50 MB size limit.');
        return;
      }
    }

    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const resp = await authFetch('/api/assets/upload', {
        method: 'POST',
        body: formData,
      });
      const data = await parseJsonResponse<{
        error?: string;
        fileName?: string;
        fileType?: 'image' | 'video';
        mimeType?: string;
        fileSize?: number;
        storageUrl?: string;
      }>(resp, 'Unable to upload this media asset.');
      if (!resp.ok || !data.storageUrl) {
        throw new Error(data.error || 'Unable to upload this image.');
      }

      setUploadedAssetUrl(data.storageUrl);
      setUploadedAssetName(data.fileName || file.name);
      if (profile) {
        await saveUploadedAssetDoc(profile.uid, {
          fileName: data.fileName || file.name,
          fileType: data.fileType || (isImageMode ? 'image' : 'video'),
          mimeType: data.mimeType || file.type,
          fileSize: data.fileSize || file.size,
          storageUrl: data.storageUrl,
          projectId: selectedProjectId || undefined,
        });
      }
      setNoticeMsg('Reference media uploaded securely.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to upload this image.');
    } finally {
      setUploading(false);
    }
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const dropped = e.dataTransfer.files?.[0];
    if (dropped) {
      void handleFileUpload(dropped);
    }
  };

  const handleRewritePrompt = async () => {
    setErrorMsg('');
    setNoticeMsg('');
    if (!positivePrompt.trim()) {
      setErrorMsg('Enter a prompt description first before rewriting.');
      return;
    }
    setRewriting(true);
    try {
      const resp = await authFetch('/api/prompts/rewrite', {
        method: 'POST',
        body: JSON.stringify({
          positivePrompt,
          characterDescription,
          motionDescription,
          cameraMovement,
          lighting,
          sceneDescription,
          visualStyle,
        }),
      });
      const data = await parseJsonResponse<{
        error?: string;
        positivePrompt?: string;
        characterDescription?: string;
        motionDescription?: string;
        lighting?: string;
        sceneDescription?: string;
      }>(resp, 'Prompt rewrite unavailable.');
      if (!resp.ok) {
        throw new Error(data.error || 'Prompt rewrite unavailable.');
      }
      if (data.positivePrompt) setPositivePrompt(data.positivePrompt);
      if (data.characterDescription) setCharacterDescription(data.characterDescription);
      if (data.motionDescription) setMotionDescription(data.motionDescription);
      if (data.lighting) setLighting(data.lighting);
      if (data.sceneDescription) setSceneDescription(data.sceneDescription);
      setNoticeMsg('Prompt enhanced using Gemini AI direction.');
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Prompt rewrite failed.');
    } finally {
      setRewriting(false);
    }
  };

  const handleSavePreset = async () => {
    if (!profile || !presetName.trim() || !positivePrompt.trim()) return;
    try {
      await savePromptPresetDoc(profile.uid, {
        name: presetName.trim(),
        positivePrompt,
        negativePrompt,
        characterDescription,
        motionDescription,
        cameraMovement,
        lighting,
        sceneDescription,
        visualStyle,
      });
      setPresetName('');
      setShowPresetInput(false);
      setNoticeMsg('Prompt preset saved.');
      await onRefreshData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save preset.');
    }
  };

  const handleClearPrompt = () => {
    setTitle('');
    setPositivePrompt('');
    setNegativePrompt('');
    setCharacterDescription('');
    setMotionDescription('');
    setLighting('');
    setSceneDescription('');
    setErrorMsg('');
    setNoticeMsg('');
  };

  const composeFullPrompt = () => {
    const parts = [positivePrompt.trim()];
    if (activeCharacter) {
      parts.push(`Character (${activeCharacter.name}): ${activeCharacter.description}`);
    } else if (characterDescription.trim()) {
      parts.push(`Character: ${characterDescription.trim()}`);
    }
    if (sceneDescription.trim()) parts.push(`Environment: ${sceneDescription.trim()}`);
    if (motionDescription.trim()) parts.push(`Motion: ${motionDescription.trim()}`);
    if (cameraMovement) parts.push(`Camera: ${cameraMovement}`);
    if (lighting.trim()) parts.push(`Lighting: ${lighting.trim()}`);
    if (visualStyle) parts.push(`Visual style: ${visualStyle}`);
    return parts.filter(Boolean).join('. ');
  };

  const handleGenerateVideo = async () => {
    setErrorMsg('');
    setNoticeMsg('');

    if (!profile) {
      setErrorMsg('Please sign in to submit video generations.');
      return;
    }
    if (profile.accountStatus === 'suspended') {
      setErrorMsg('Your account is currently suspended. Contact an administrator.');
      return;
    }
    if (!positivePrompt.trim()) {
      setErrorMsg('Please enter a positive prompt describing the scene.');
      return;
    }
    if ((mode === 'image_to_video' || mode === 'video_to_video') && !uploadedAssetUrl) {
      setErrorMsg(
        mode === 'image_to_video'
          ? 'Please upload a reference image for Image-to-Video generation.'
          : 'Please upload a source video for Video-to-Video generation.',
      );
      return;
    }
    if (!modeSupported) {
      setErrorMsg(`${activeProviderCaps?.name || 'Selected provider'} does not support ${mode.replaceAll('_', ' ')}.`);
      return;
    }
    if (profile.creditBalance < estimatedCost) {
      setErrorMsg('Insufficient credits to generate this video.');
      return;
    }
    if (!activeProviderCaps?.configured) {
      setErrorMsg('Video generation is not configured. Please configure an AI video provider.');
      return;
    }

    setSubmitting(true);
    const generationId = `gen_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
    const composedPrompt = composeFullPrompt();
    const referenceImageUrls = activeCharacter?.primaryImageUrl ? [activeCharacter.primaryImageUrl] : [];

    try {
      const resp = await authFetch('/api/generations', {
        method: 'POST',
        body: JSON.stringify({
          generationId,
          provider: selectedProvider,
          mode,
          prompt: composedPrompt,
          negativePrompt,
          duration,
          aspectRatio,
          resolution,
          creativityLevel,
          motionStrength,
          cameraMovement,
          sourceAssetUrl: uploadedAssetUrl || undefined,
          referenceImageUrls,
        }),
      });
      const data = await parseJsonResponse<{
        error?: string;
        providerTaskId?: string;
        status?: 'queued' | 'processing';
        creditCost?: number;
      }>(resp, 'Video generation failed.');

      if (!resp.ok || !data.providerTaskId) {
        throw new Error(data.error || 'Video generation failed. Please try again.');
      }

      await recordGenerationSubmission({
        uid: profile.uid,
        currentBalance: profile.creditBalance,
        generationId,
        providerTaskId: data.providerTaskId,
        provider: selectedProvider,
        mode,
        title: title.trim() || positivePrompt.trim().slice(0, 60),
        prompt: positivePrompt.trim(),
        negativePrompt,
        characterDescription: activeCharacter ? activeCharacter.description : characterDescription,
        motionDescription,
        cameraMovement,
        lighting,
        sceneDescription,
        visualStyle,
        duration,
        aspectRatio,
        resolution,
        creativityLevel,
        motionStrength,
        creditCost: data.creditCost ?? estimatedCost,
        status: data.status || 'queued',
        sourceAssetUrl: uploadedAssetUrl || undefined,
        projectId: selectedProjectId || undefined,
      });

      setNoticeMsg('Generation submitted to AI provider queue.');
      await onRefreshData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Video generation failed. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancelJob = async (job: GenerationRecord) => {
    if (!profile) return;
    try {
      await authFetch(`/api/generations/${encodeURIComponent(job.id)}/cancel`, { method: 'POST' });
      await updateGenerationStatusDoc(job.id, { status: 'cancelled', errorMessage: 'Cancelled by user.' });
      await refundGenerationCredits(profile.uid, profile.creditBalance, { ...job, status: 'cancelled' });
      await onRefreshData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to cancel generation.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">AI Video Generator</h1>
          <p className="text-sm text-[#A1A1AA]">
            Direct cinematic scene composition, camera motion, and provider settings.
          </p>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#111118] border border-white/10 rounded-xl self-start">
          {(
            [
              { id: 'text_to_video', label: 'Text to Video' },
              { id: 'image_to_video', label: 'Image to Video' },
              { id: 'video_to_video', label: 'Video to Video' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setMode(tab.id);
                setUploadedAssetUrl('');
                setUploadedAssetName('');
                setErrorMsg('');
              }}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                mode === tab.id ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-sm text-rose-200">
          <AlertCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {noticeMsg && (
        <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3 text-sm text-emerald-200">
          <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <span>{noticeMsg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Prompt & Asset Workspace */}
        <div className="xl:col-span-8 space-y-6">
          {(mode === 'image_to_video' || mode === 'video_to_video') && (
            <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-white">
                  {mode === 'image_to_video' ? 'Reference Image Upload' : 'Source Video Upload'}
                </h2>
                <span className="text-xs text-[#A1A1AA]">
                  {mode === 'image_to_video' ? 'PNG, JPG, JPEG, WEBP · Max 10 MB' : 'MP4, WEBM, MOV · Max 50 MB'}
                </span>
              </div>

              {!modeSupported && (
                <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-xs text-amber-200">
                  {activeProviderCaps?.name} does not support Video-to-Video transformation. Switch to Gemini Omni Flash if configured.
                </div>
              )}

              {!uploadedAssetUrl ? (
                <div
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={handleDrop}
                  onClick={() => fileInputRef.current?.click()}
                  className="border border-dashed border-white/20 hover:border-[#8B5CF6] rounded-xl p-8 text-center space-y-3 bg-[#111118] transition-colors cursor-pointer"
                >
                  <Upload className="w-7 h-7 text-[#8B5CF6] mx-auto" />
                  <div className="text-sm font-medium text-white">
                    {uploading ? 'Uploading media...' : 'Drag and drop file here, or click to browse'}
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    {mode === 'image_to_video'
                      ? 'Upload a starting frame to animate with motion instructions.'
                      : 'Upload an existing video clip to transform.'}
                  </p>
                </div>
              ) : (
                <div className="rounded-xl overflow-hidden bg-[#09090D] border border-white/10">
                  <div className="aspect-video max-h-72 w-full flex items-center justify-center bg-black">
                    {mode === 'image_to_video' ? (
                      <img
                        src={uploadedAssetUrl}
                        alt={uploadedAssetName}
                        referrerPolicy="no-referrer"
                        className="max-h-72 w-auto object-contain"
                      />
                    ) : (
                      <video src={uploadedAssetUrl} controls className="max-h-72 w-full" />
                    )}
                  </div>
                  <div className="px-4 py-2.5 bg-[#111118] border-t border-white/10 flex items-center justify-between gap-3">
                    <span className="text-xs text-white truncate">{uploadedAssetName}</span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-white cursor-pointer"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Replace
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setUploadedAssetUrl('');
                          setUploadedAssetName('');
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-xs text-rose-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              )}

              <input
                ref={fileInputRef}
                type="file"
                accept={mode === 'image_to_video' ? 'image/png,image/jpeg,image/webp' : 'video/mp4,video/webm,video/quicktime'}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void handleFileUpload(file);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </div>
          )}

          {/* Prompt Editor */}
          <div className="p-5 sm:p-6 rounded-2xl bg-[#181820] border border-white/10 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">Prompt & Scene Direction</h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleClearPrompt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111118] border border-white/10 hover:border-white/25 text-xs text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  Clear Prompt
                </button>
                <button
                  type="button"
                  disabled={rewriting}
                  onClick={handleRewritePrompt}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111118] border border-[#8B5CF6]/50 hover:border-[#8B5CF6] text-xs font-medium text-white cursor-pointer disabled:opacity-50"
                >
                  <Wand2 className="w-3.5 h-3.5 text-[#EC4899]" />
                  {rewriting ? 'Rewriting...' : 'Rewrite Prompt'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowPresetInput((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111118] border border-white/10 hover:border-white/25 text-xs font-medium text-white cursor-pointer"
                >
                  <BookmarkPlus className="w-3.5 h-3.5 text-[#8B5CF6]" />
                  Save Prompt
                </button>
              </div>
            </div>

            {showPresetInput && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-[#111118] border border-white/10">
                <input
                  type="text"
                  value={presetName}
                  onChange={(e) => setPresetName(e.target.value)}
                  placeholder="Preset name (e.g., Rainy Mountain Scene)"
                  className="flex-1 bg-transparent text-xs text-white placeholder-[#A1A1AA]/60 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSavePreset}
                  className="px-3 py-1.5 rounded-lg bg-[#8B5CF6] text-xs font-medium text-white cursor-pointer"
                >
                  Save Preset
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="gen-title" className="block text-xs font-medium text-[#A1A1AA]">
                Clip Title (Optional)
              </label>
              <input
                id="gen-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Storm Peak Entrance"
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-sm text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="gen-positive" className="block text-xs font-medium text-[#A1A1AA]">
                Positive Prompt
              </label>
              <textarea
                id="gen-positive"
                rows={4}
                value={positivePrompt}
                onChange={(e) => setPositivePrompt(e.target.value)}
                placeholder="A cinematic anime warrior standing on a mountain during a thunderstorm. His coat moves with the wind. Camera slowly moves toward his face."
                className="w-full px-3.5 py-3 rounded-xl bg-[#111118] border border-white/10 text-sm text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="gen-character" className="block text-xs font-medium text-[#A1A1AA]">
                  Character Description
                </label>
                <textarea
                  id="gen-character"
                  rows={2}
                  value={characterDescription}
                  onChange={(e) => setCharacterDescription(e.target.value)}
                  placeholder="Appearance, wardrobe, silhouette..."
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="gen-scene" className="block text-xs font-medium text-[#A1A1AA]">
                  Scene Description
                </label>
                <textarea
                  id="gen-scene"
                  rows={2}
                  value={sceneDescription}
                  onChange={(e) => setSceneDescription(e.target.value)}
                  placeholder="Environment, weather, props, depth..."
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="gen-motion" className="block text-xs font-medium text-[#A1A1AA]">
                  Motion & Animation Instructions
                </label>
                <input
                  id="gen-motion"
                  type="text"
                  value={motionDescription}
                  onChange={(e) => setMotionDescription(e.target.value)}
                  placeholder="Hair and fabric ripple naturally in the wind..."
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="gen-lighting" className="block text-xs font-medium text-[#A1A1AA]">
                  Lighting & Atmosphere
                </label>
                <input
                  id="gen-lighting"
                  type="text"
                  value={lighting}
                  onChange={(e) => setLighting(e.target.value)}
                  placeholder="Volumetric lightning rim light, cool twilight mist..."
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="gen-negative" className="block text-xs font-medium text-[#A1A1AA]">
                Negative Prompt
              </label>
              <input
                id="gen-negative"
                type="text"
                value={negativePrompt}
                onChange={(e) => setNegativePrompt(e.target.value)}
                placeholder="blurry, distorted anatomy, watermark, flickering frames"
                className="w-full px-3.5 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
              />
            </div>

            {presets.length > 0 && (
              <div className="pt-2 border-t border-white/10 space-y-2">
                <div className="text-xs font-medium text-[#A1A1AA]">Saved Prompt Presets</div>
                <div className="flex flex-wrap gap-2">
                  {presets.map((preset) => (
                    <div
                      key={preset.id}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#111118] border border-white/10 text-xs text-white"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPositivePrompt(preset.positivePrompt);
                          setNegativePrompt(preset.negativePrompt || '');
                          setCharacterDescription(preset.characterDescription || '');
                          setMotionDescription(preset.motionDescription || '');
                          setLighting(preset.lighting || '');
                          setSceneDescription(preset.sceneDescription || '');
                          if (preset.cameraMovement) setCameraMovement(preset.cameraMovement);
                          if (preset.visualStyle) setVisualStyle(preset.visualStyle);
                        }}
                        className="hover:text-[#EC4899] cursor-pointer"
                      >
                        {preset.name}
                      </button>
                      <button
                        type="button"
                        aria-label={`Delete preset ${preset.name}`}
                        onClick={() => void deletePromptPresetDoc(preset.id).then(onRefreshData)}
                        className="text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right: Settings & Submit */}
        <div className="xl:col-span-4 space-y-6">
          <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-5">
            <h2 className="text-sm font-semibold text-white">Generation Settings</h2>

            {/* Provider Selector */}
            <div className="space-y-1.5">
              <label htmlFor="gen-provider" className="block text-xs font-medium text-[#A1A1AA]">
                AI Video Provider
              </label>
              <select
                id="gen-provider"
                value={selectedProvider}
                onChange={(e) => setSelectedProvider(e.target.value as ProviderId)}
                className="w-full px-3 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({p.configured ? 'Configured' : 'Not Configured'})
                  </option>
                ))}
              </select>
              {activeProviderCaps && (
                <p className="text-[11px] text-[#A1A1AA]">{activeProviderCaps.statusMessage}</p>
              )}
            </div>

            {/* Duration */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">Duration</div>
              <div className="grid grid-cols-3 gap-2">
                {(activeProviderCaps?.supportedDurations || [5, 10]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDuration(d)}
                    className={`py-2 rounded-lg text-xs font-medium tabular-nums border cursor-pointer ${
                      duration === d
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                        : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {d}s
                  </button>
                ))}
              </div>
            </div>

            {/* Aspect Ratio */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">Aspect Ratio</div>
              <div className="grid grid-cols-3 gap-2">
                {(activeProviderCaps?.supportedAspectRatios || ['16:9', '9:16', '1:1']).map((ar) => (
                  <button
                    key={ar}
                    type="button"
                    onClick={() => setAspectRatio(ar)}
                    className={`py-2 rounded-lg text-xs font-medium tabular-nums border cursor-pointer ${
                      aspectRatio === ar
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                        : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {ar}
                  </button>
                ))}
              </div>
            </div>

            {/* Resolution */}
            <div className="space-y-1.5">
              <div className="text-xs font-medium text-[#A1A1AA]">Resolution</div>
              <div className="grid grid-cols-2 gap-2">
                {(activeProviderCaps?.supportedResolutions || ['720p', '1080p']).map((resOption) => (
                  <button
                    key={resOption}
                    type="button"
                    onClick={() => setResolution(resOption)}
                    className={`py-2 rounded-lg text-xs font-medium tabular-nums border cursor-pointer ${
                      resolution === resOption
                        ? 'bg-[#8B5CF6]/20 border-[#8B5CF6] text-white'
                        : 'bg-[#111118] border-white/10 text-[#A1A1AA] hover:text-white'
                    }`}
                  >
                    {resOption}
                  </button>
                ))}
              </div>
            </div>

            {/* Camera & Visual Style */}
            <div className="grid grid-cols-1 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="gen-camera" className="block text-xs font-medium text-[#A1A1AA]">
                  Camera Movement
                </label>
                <select
                  id="gen-camera"
                  value={cameraMovement}
                  onChange={(e) => setCameraMovement(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                >
                  {CAMERA_MOVEMENTS.map((cm) => (
                    <option key={cm} value={cm}>
                      {cm}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gen-style" className="block text-xs font-medium text-[#A1A1AA]">
                  Visual Style
                </label>
                <select
                  id="gen-style"
                  value={visualStyle}
                  onChange={(e) => setVisualStyle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                >
                  {VISUAL_STYLES.map((vs) => (
                    <option key={vs} value={vs}>
                      {vs}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Sliders */}
            <div className="space-y-3">
              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#A1A1AA]">Creativity Level</span>
                  <span className="text-white tabular-nums">{creativityLevel}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={creativityLevel}
                  onChange={(e) => setCreativityLevel(Number(e.target.value))}
                  className="w-full accent-[#8B5CF6] cursor-pointer"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="text-[#A1A1AA]">Motion Strength</span>
                  <span className="text-white tabular-nums">{motionStrength}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={motionStrength}
                  onChange={(e) => setMotionStrength(Number(e.target.value))}
                  className="w-full accent-[#EC4899] cursor-pointer"
                />
              </div>
            </div>

            {/* Character & Project Association */}
            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="space-y-1.5">
                <label htmlFor="gen-char-select" className="block text-xs font-medium text-[#A1A1AA]">
                  Character Reference (Optional)
                </label>
                <select
                  id="gen-char-select"
                  value={selectedCharacterId}
                  onChange={(e) => setSelectedCharacterId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="">None</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {activeCharacter && (
                  <p className="text-[11px] text-[#A1A1AA]">
                    Character consistency varies by provider capability.
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="gen-proj-select" className="block text-xs font-medium text-[#A1A1AA]">
                  Assign to Project (Optional)
                </label>
                <select
                  id="gen-proj-select"
                  value={selectedProjectId}
                  onChange={(e) => setSelectedProjectId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                >
                  <option value="">Standalone Creation</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#A1A1AA]">Estimated Cost</span>
                <span className="font-semibold text-white tabular-nums">{estimatedCost} Credits</span>
              </div>

              <button
                type="button"
                disabled={submitting || uploading}
                onClick={handleGenerateVideo}
                className="w-full py-3 px-4 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] hover:opacity-95 text-sm font-semibold text-white flex items-center justify-center gap-2 transition-opacity cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                {submitting ? 'Submitting Job...' : 'Generate Video'}
              </button>
            </div>
          </div>

          {/* Active Jobs Monitor */}
          {activeJobs.length > 0 && (
            <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-3">
              <h3 className="text-sm font-semibold text-white">Active Generation Queue</h3>
              <div className="space-y-2.5">
                {activeJobs.map((job) => (
                  <div key={job.id} className="p-3 rounded-xl bg-[#111118] border border-white/10 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-white truncate">{job.title}</span>
                      <span className="text-[11px] text-amber-300 inline-flex items-center gap-1 capitalize shrink-0">
                        <Clock className="w-3 h-3" />
                        {job.status}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#A1A1AA]">
                      <span>{job.provider === 'kling' ? 'Kling AI' : 'Gemini Omni'}</span>
                      <button
                        type="button"
                        onClick={() => void handleCancelJob(job)}
                        className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {generations.slice(0, 2).some((g) => g.status === 'completed' && g.outputUrl) && (
            <div className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-3">
              <h3 className="text-sm font-semibold text-white">Latest Completed Clip</h3>
              {generations
                .filter((g) => g.status === 'completed' && g.outputUrl)
                .slice(0, 1)
                .map((gen) => (
                  <button
                    key={gen.id}
                    type="button"
                    onClick={() => onPreviewGeneration(gen)}
                    className="w-full text-left rounded-xl overflow-hidden bg-[#111118] border border-white/10 hover:border-[#8B5CF6] cursor-pointer"
                  >
                    <video src={gen.outputUrl} muted playsInline preload="metadata" className="w-full aspect-video object-cover" />
                    <div className="p-3 flex items-center justify-between text-xs text-white">
                      <span className="truncate">{gen.title}</span>
                      <Play className="w-3.5 h-3.5 shrink-0 text-[#EC4899]" />
                    </div>
                  </button>
                ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
