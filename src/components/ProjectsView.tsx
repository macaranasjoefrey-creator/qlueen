import { useEffect, useState, type FormEvent } from 'react';
import {
  Plus,
  FolderKanban,
  Trash2,
  Copy,
  Pencil,
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Play,
  Sparkles,
  Download,
  AlertCircle,
  Check,
  X,
  RotateCcw,
} from 'lucide-react';
import { authFetch, parseJsonResponse } from '../lib/firebase.ts';
import {
  createProjectDoc,
  createStoryboardClip,
  deleteProjectDoc,
  deleteStoryboardClip,
  duplicateProjectDoc,
  formatFirestoreTime,
  listProjectClips,
  recordGenerationSubmission,
  reorderStoryboardClips,
  updateProjectDoc,
  updateStoryboardClip,
} from '../lib/studioService.ts';
import type {
  AspectRatio,
  CharacterRecord,
  GenerationRecord,
  ProjectRecord,
  ProviderCapabilities,
  ProviderId,
  StoryboardClipRecord,
  UserProfile,
  VideoDuration,
} from '../types/studio.ts';

interface ProjectsViewProps {
  profile: UserProfile | null;
  projects: ProjectRecord[];
  characters: CharacterRecord[];
  providers: ProviderCapabilities[];
  selectedProjectId: string | null;
  onSelectProject: (id: string | null) => void;
  onRefreshData: () => Promise<void>;
  onPreviewGeneration: (gen: GenerationRecord) => void;
}

export function ProjectsView({
  profile,
  projects,
  characters,
  providers,
  selectedProjectId,
  onSelectProject,
  onRefreshData,
  onPreviewGeneration,
}: ProjectsViewProps) {
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [creating, setCreating] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState('');

  const [clips, setClips] = useState<StoryboardClipRecord[]>([]);
  const [loadingClips, setLoadingClips] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<ProviderId>('kling');

  const [clipTitle, setClipTitle] = useState('');
  const [clipPrompt, setClipPrompt] = useState('');
  const [clipDuration, setClipDuration] = useState<VideoDuration>(5);
  const [clipRatio, setClipRatio] = useState<AspectRatio>('16:9');
  const [clipCharId, setClipCharId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const activeProject = projects.find((p) => p.id === selectedProjectId) || null;
  const activeProviderCaps = providers.find((p) => p.id === selectedProvider) || providers[0];

  const loadClips = async (projId: string) => {
    setLoadingClips(true);
    try {
      const list = await listProjectClips(projId);
      setClips(list);
    } finally {
      setLoadingClips(false);
    }
  };

  useEffect(() => {
    if (selectedProjectId) {
      void loadClips(selectedProjectId);
    } else {
      setClips([]);
    }
  }, [selectedProjectId]);

  const handleCreateProject = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !newName.trim()) return;
    setCreating(true);
    setErrorMsg('');
    try {
      const id = await createProjectDoc(profile.uid, newName, newDesc);
      setNewName('');
      setNewDesc('');
      await onRefreshData();
      onSelectProject(id);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not create project.');
    } finally {
      setCreating(false);
    }
  };

  const handleAddClip = async (e: FormEvent) => {
    e.preventDefault();
    if (!profile || !activeProject || !clipPrompt.trim()) return;
    setErrorMsg('');
    try {
      const char = characters.find((c) => c.id === clipCharId);
      await createStoryboardClip({
        projectId: activeProject.id,
        uid: profile.uid,
        clipNumber: clips.length + 1,
        title: clipTitle.trim() || `Clip ${clips.length + 1}`,
        prompt: clipPrompt.trim(),
        duration: clipDuration,
        aspectRatio: clipRatio,
        characterId: clipCharId || undefined,
        referenceImageUrl: char?.primaryImageUrl,
      });
      setClipTitle('');
      setClipPrompt('');
      await loadClips(activeProject.id);
      await onRefreshData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to add clip.');
    }
  };

  const handleMoveClip = async (index: number, direction: -1 | 1) => {
    if (!activeProject) return;
    const target = index + direction;
    if (target < 0 || target >= clips.length) return;
    const reordered = [...clips];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setClips(reordered.map((c, idx) => ({ ...c, clipNumber: idx + 1 })));
    await reorderStoryboardClips(activeProject.id, reordered);
    await loadClips(activeProject.id);
  };

  const handleDeleteClip = async (clipId: string) => {
    if (!activeProject) return;
    const remaining = clips.filter((c) => c.id !== clipId);
    await deleteStoryboardClip(activeProject.id, clipId, remaining);
    await loadClips(activeProject.id);
    await onRefreshData();
  };

  const handleGenerateClip = async (clip: StoryboardClipRecord, extendFromClip?: StoryboardClipRecord) => {
    if (!profile || !activeProject) return;
    setErrorMsg('');

    const cost = clip.duration === 10 ? 50 : clip.duration === 6 ? 30 : 25;
    if (profile.creditBalance < cost) {
      setErrorMsg('Insufficient credits to generate this clip.');
      return;
    }

    const genId = `gen_${crypto.randomUUID().replace(/-/g, '').slice(0, 18)}`;
    const mode = extendFromClip?.previousInteractionId
      ? 'video_extension'
      : clip.referenceImageUrl
        ? 'image_to_video'
        : 'text_to_video';

    try {
      const resp = await authFetch('/api/generations', {
        method: 'POST',
        body: JSON.stringify({
          generationId: genId,
          provider: selectedProvider,
          mode,
          prompt: clip.prompt,
          duration: clip.duration,
          aspectRatio: clip.aspectRatio,
          resolution: '720p',
          sourceAssetUrl: clip.referenceImageUrl,
          previousInteractionId: extendFromClip?.previousInteractionId,
        }),
      });
      const data = await parseJsonResponse<{
        error?: string;
        providerTaskId?: string;
        status?: 'queued' | 'processing';
        creditCost?: number;
      }>(resp, 'Video generation failed.');
      if (!resp.ok || !data.providerTaskId) {
        throw new Error(data.error || 'Video generation is not configured.');
      }

      await recordGenerationSubmission({
        uid: profile.uid,
        currentBalance: profile.creditBalance,
        generationId: genId,
        providerTaskId: data.providerTaskId,
        provider: selectedProvider,
        mode,
        title: `${activeProject.name} - Clip ${clip.clipNumber}`,
        prompt: clip.prompt,
        duration: clip.duration,
        aspectRatio: clip.aspectRatio,
        resolution: '720p',
        creativityLevel: 65,
        motionStrength: 60,
        creditCost: data.creditCost ?? cost,
        status: data.status || 'queued',
        sourceAssetUrl: clip.referenceImageUrl,
        projectId: activeProject.id,
        clipId: clip.id,
      });

      await updateStoryboardClip(activeProject.id, clip.id, {
        status: data.status || 'queued',
        generationId: genId,
      });
      await loadClips(activeProject.id);
      await onRefreshData();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit clip.');
    }
  };

  if (activeProject) {
    return (
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onSelectProject(null)}
              className="w-9 h-9 rounded-xl bg-[#181820] border border-white/10 hover:border-white/25 inline-flex items-center justify-center text-white cursor-pointer"
              aria-label="Back to projects"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-2xl font-bold text-white">{activeProject.name}</h1>
              <p className="text-xs text-[#A1A1AA]">{activeProject.description || 'Multi-clip storyboard project'}</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <select
              value={selectedProvider}
              onChange={(e) => setSelectedProvider(e.target.value as ProviderId)}
              aria-label="Storyboard video provider"
              className="px-3 py-2 rounded-xl bg-[#181820] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
            >
              {providers.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.configured ? 'Configured' : 'Not Configured'})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#181820] border border-white/10 text-xs text-[#A1A1AA]">
          {activeProviderCaps?.supportsExtension
            ? `${activeProviderCaps.name} supports multi-turn clip extension from completed clips.`
            : `${activeProviderCaps?.name || 'Selected provider'} generates each storyboard clip independently; clips are not claimed to be seamlessly stitched automatically.`}
        </div>

        {errorMsg && (
          <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 flex items-start gap-3 text-xs text-rose-200">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Add Clip Form */}
        <form onSubmit={handleAddClip} className="p-5 rounded-2xl bg-[#181820] border border-white/10 space-y-4">
          <h2 className="text-sm font-semibold text-white">Add Storyboard Clip</h2>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <input
              type="text"
              value={clipTitle}
              onChange={(e) => setClipTitle(e.target.value)}
              placeholder={`Clip ${clips.length + 1} title`}
              className="px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
            />
            <select
              value={clipDuration}
              onChange={(e) => setClipDuration(Number(e.target.value) as VideoDuration)}
              className="px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white"
            >
              <option value={5}>5 seconds</option>
              <option value={6}>6 seconds</option>
              <option value={10}>10 seconds</option>
            </select>
            <select
              value={clipRatio}
              onChange={(e) => setClipRatio(e.target.value as AspectRatio)}
              className="px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white"
            >
              <option value="16:9">16:9 Landscape</option>
              <option value="9:16">9:16 Portrait</option>
              <option value="1:1">1:1 Square</option>
            </select>
            <select
              value={clipCharId}
              onChange={(e) => setClipCharId(e.target.value)}
              className="px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white"
            >
              <option value="">No character reference</option>
              {characters.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col sm:flex-row gap-3">
            <input
              type="text"
              required
              value={clipPrompt}
              onChange={(e) => setClipPrompt(e.target.value)}
              placeholder="Describe the action in this clip (e.g., Character A approaches Character B across the mist)..."
              className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
            />
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add Clip
            </button>
          </div>
        </form>

        {/* Storyboard Clip Timeline */}
        {loadingClips ? (
          <div className="p-8 text-center text-xs text-[#A1A1AA]">Loading storyboard clips...</div>
        ) : clips.length === 0 ? (
          <div className="p-8 rounded-2xl bg-[#181820] border border-white/10 text-center text-xs text-[#A1A1AA]">
            No clips in this storyboard yet. Add your first scene above.
          </div>
        ) : (
          <div className="space-y-4">
            {clips.map((clip, idx) => {
              const prevClip = idx > 0 ? clips[idx - 1] : undefined;
              const canExtendPrev =
                Boolean(activeProviderCaps?.supportsExtension) &&
                Boolean(prevClip?.previousInteractionId);

              return (
                <div
                  key={clip.id}
                  className="p-5 rounded-2xl bg-[#181820] border border-white/10 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                >
                  <div className="lg:col-span-3 aspect-video rounded-xl bg-[#09090D] border border-white/10 overflow-hidden flex items-center justify-center">
                    {clip.outputUrl ? (
                      <video src={clip.outputUrl} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                    ) : clip.referenceImageUrl ? (
                      <img src={clip.referenceImageUrl} alt={clip.title} referrerPolicy="no-referrer" className="w-full h-full object-cover opacity-80" />
                    ) : (
                      <span className="text-xs text-[#A1A1AA] font-mono tabular-nums">CLIP {clip.clipNumber}</span>
                    )}
                  </div>

                  <div className="lg:col-span-6 space-y-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA] tabular-nums">
                      <span className="font-semibold text-white">Clip {clip.clipNumber}: {clip.title}</span>
                      <span aria-hidden="true">·</span>
                      <span>{clip.duration}s</span>
                      <span aria-hidden="true">·</span>
                      <span>{clip.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span className="capitalize text-white">{clip.status}</span>
                    </div>

                    <textarea
                      rows={2}
                      defaultValue={clip.prompt}
                      onBlur={(e) => {
                        const val = e.target.value.trim();
                        if (val && val !== clip.prompt) {
                          void updateStoryboardClip(activeProject.id, clip.id, { prompt: val });
                        }
                      }}
                      className="w-full px-3 py-2 rounded-xl bg-[#111118] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
                    />
                  </div>

                  <div className="lg:col-span-3 flex flex-wrap lg:justify-end gap-2">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => void handleMoveClip(idx, -1)}
                      aria-label="Move clip up"
                      className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === clips.length - 1}
                      onClick={() => void handleMoveClip(idx, 1)}
                      aria-label="Move clip down"
                      className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white disabled:opacity-30 cursor-pointer"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleGenerateClip(clip)}
                      className="px-3 py-2 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {clip.status === 'completed' ? <RotateCcw className="w-3.5 h-3.5" /> : <Sparkles className="w-3.5 h-3.5" />}
                      {clip.status === 'completed' ? 'Regenerate' : 'Generate'}
                    </button>

                    {canExtendPrev && (
                      <button
                        type="button"
                        onClick={() => void handleGenerateClip(clip, prevClip)}
                        className="px-3 py-2 rounded-lg bg-[#111118] border border-[#8B5CF6]/50 text-xs font-medium text-white cursor-pointer"
                      >
                        Extend Prev
                      </button>
                    )}

                    {clip.outputUrl && (
                      <>
                        <button
                          type="button"
                          onClick={() =>
                            onPreviewGeneration({
                              id: clip.generationId || clip.id,
                              userId: clip.userId,
                              title: clip.title,
                              provider: selectedProvider,
                              prompt: clip.prompt,
                              generationType: 'text_to_video',
                              duration: clip.duration,
                              aspectRatio: clip.aspectRatio,
                              resolution: '720p',
                              creditCost: 25,
                              refunded: false,
                              status: 'completed',
                              outputUrl: clip.outputUrl,
                            })
                          }
                          className="p-2 rounded-lg bg-[#111118] border border-white/10 text-white hover:border-[#8B5CF6] cursor-pointer"
                          aria-label="Preview clip"
                        >
                          <Play className="w-3.5 h-3.5" />
                        </button>
                        <a
                          href={`${clip.outputUrl}${clip.outputUrl.includes('?') ? '&' : '?'}download=1`}
                          download
                          className="p-2 rounded-lg bg-[#111118] border border-white/10 text-white hover:border-[#8B5CF6]"
                          aria-label="Download clip"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleDeleteClip(clip.id)}
                      aria-label="Delete clip"
                      className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Projects & Storyboards</h1>
        <p className="text-sm text-[#A1A1AA]">Organize multi-clip AI video sequences and production workspaces.</p>
      </div>

      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-200">{errorMsg}</div>
      )}

      <form onSubmit={handleCreateProject} className="p-5 rounded-2xl bg-[#181820] border border-white/10 grid grid-cols-1 md:grid-cols-12 gap-3">
        <input
          type="text"
          required
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder="New project name (e.g., Anime Battle)"
          className="md:col-span-4 px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
        />
        <input
          type="text"
          value={newDesc}
          onChange={(e) => setNewDesc(e.target.value)}
          placeholder="Short description..."
          className="md:col-span-6 px-3.5 py-2.5 rounded-xl bg-[#111118] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/50 focus:outline-none focus:border-[#8B5CF6]"
        />
        <button
          type="submit"
          disabled={creating}
          className="md:col-span-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-xs font-semibold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Plus className="w-4 h-4" />
          Create Project
        </button>
      </form>

      {projects.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#181820] border border-white/10 text-center space-y-2">
          <FolderKanban className="w-8 h-8 text-[#A1A1AA] mx-auto" />
          <div className="text-sm font-semibold text-white">No projects yet</div>
          <p className="text-xs text-[#A1A1AA]">Create a storyboard project above to organize scenes into ordered clips.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.map((proj) => (
            <div key={proj.id} className="p-5 rounded-2xl bg-[#181820] border border-white/10 flex flex-col justify-between gap-4">
              <div className="space-y-2">
                {renamingId === proj.id ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={renameText}
                      onChange={(e) => setRenameText(e.target.value)}
                      className="flex-1 px-2.5 py-1 rounded-lg bg-[#111118] border border-[#8B5CF6] text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        if (renameText.trim()) {
                          await updateProjectDoc(proj.id, { name: renameText.trim() });
                          setRenamingId(null);
                          await onRefreshData();
                        }
                      }}
                      className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setRenamingId(null)}
                      className="p-1.5 rounded-lg bg-white/5 text-[#A1A1AA] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <h3 className="text-base font-semibold text-white truncate">{proj.name}</h3>
                )}
                <p className="text-xs text-[#A1A1AA] line-clamp-2">{proj.description || 'No description provided.'}</p>
                <div className="text-xs text-[#A1A1AA] tabular-nums">
                  {proj.clipCount} clips · Updated {formatFirestoreTime(proj.updatedAt)}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectProject(proj.id)}
                  className="flex-1 py-2 px-3 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white cursor-pointer"
                >
                  Open Storyboard
                </button>
                <button
                  type="button"
                  title="Rename Project"
                  onClick={() => {
                    setRenamingId(proj.id);
                    setRenameText(proj.name);
                  }}
                  className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Duplicate Project"
                  onClick={async () => {
                    if (profile) {
                      await duplicateProjectDoc(profile.uid, proj);
                      await onRefreshData();
                    }
                  }}
                  className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  title="Delete Project"
                  onClick={async () => {
                    await deleteProjectDoc(proj.id);
                    await onRefreshData();
                  }}
                  className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
