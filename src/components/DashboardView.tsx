import {
  ArrowRight,
  Coins,
  FolderKanban,
  History,
  ImagePlus,
  Play,
  Sparkles,
  Download,
  Video,
  CheckCircle2,
  Clock,
  AlertCircle,
} from 'lucide-react';
import { CreationModeArt, HeroCinemaIllustration } from './BrandLogo.tsx';
import { formatFirestoreTime } from '../lib/studioService.ts';
import type {
  GenerationRecord,
  HealthStatus,
  NavSection,
  ProjectRecord,
  UserProfile,
} from '../types/studio.ts';

interface DashboardViewProps {
  profile: UserProfile | null;
  generations: GenerationRecord[];
  projects: ProjectRecord[];
  health: HealthStatus | null;
  onNavigate: (section: NavSection) => void;
  onOpenProject: (projectId: string) => void;
  onPreviewGeneration: (gen: GenerationRecord) => void;
}

export function DashboardView({
  profile,
  generations,
  projects,
  health,
  onNavigate,
  onOpenProject,
  onPreviewGeneration,
}: DashboardViewProps) {
  const completedCount = generations.filter((g) => g.status === 'completed').length;
  const activeCount = generations.filter((g) => ['pending', 'queued', 'processing'].includes(g.status)).length;
  const recentGenerations = generations.slice(0, 4);

  return (
    <div className="space-y-8">
      {/* Hero Banner */}
      <section className="relative overflow-hidden rounded-2xl bg-[#111118] border border-white/10 grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-center space-y-4">
          <div className="text-xs font-medium text-[#EC4899]">
            Welcome back, {profile?.name || 'Creator'}
          </div>
          <h1 className="text-2xl sm:text-4xl font-bold tracking-tight text-white leading-tight">
            Create. Animate. Bring Stories to Life.
          </h1>
          <p className="text-sm text-[#A1A1AA] max-w-xl leading-relaxed">
            Turn natural language scripts, character portraits, and storyboard clips into cinematic AI videos using QLUEEN AI.
          </p>
          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('generator')}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-sm font-semibold text-white hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4" />
              Start Creating
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('projects')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#181820] border border-white/10 text-sm font-medium text-white hover:border-white/25 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FolderKanban className="w-4 h-4 text-[#A1A1AA]" />
              Open Storyboards
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 min-h-[180px] border-t lg:border-t-0 lg:border-l border-white/10">
          <HeroCinemaIllustration />
        </div>
      </section>

      {/* Studio Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl bg-[#181820] border border-white/10 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Available Credits</div>
          <div className="text-2xl font-bold text-white tabular-nums font-display">
            {profile?.creditBalance ?? 0}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-[#181820] border border-white/10 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Completed Videos</div>
          <div className="text-2xl font-bold text-white tabular-nums font-display">{completedCount}</div>
        </div>
        <div className="p-4 rounded-xl bg-[#181820] border border-white/10 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Active Jobs</div>
          <div className="text-2xl font-bold text-white tabular-nums font-display">{activeCount}</div>
        </div>
        <div className="p-4 rounded-xl bg-[#181820] border border-white/10 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Projects</div>
          <div className="text-2xl font-bold text-white tabular-nums font-display">{projects.length}</div>
        </div>
      </section>

      {health && !health.videoGenerationConfigured && (
        <div className="p-4 rounded-xl bg-[#181820] border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="text-sm font-semibold text-white">AI Video Provider Configuration Required</div>
              <div className="text-xs text-[#A1A1AA]">
                Video generation is not configured yet. Add Kling AI or Gemini Omni credentials in server secrets to submit live video jobs.
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('settings')}
            className="px-4 py-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-medium text-white whitespace-nowrap cursor-pointer"
          >
            View Provider Status
          </button>
        </div>
      )}

      {/* Main Content Split: Create Something New + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-8 space-y-6">
          <div className="space-y-4">
            <h2 className="text-lg font-semibold text-white">Create Something New</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <button
                type="button"
                onClick={() => onNavigate('text_to_video')}
                className="text-left p-4 rounded-xl bg-[#181820] border border-white/10 hover:border-[#8B5CF6]/60 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
              >
                <CreationModeArt mode="text" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white flex items-center justify-between">
                    <span>Text to Video</span>
                    <ArrowRight className="w-4 h-4 text-[#A1A1AA]" />
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    Turn written scripts and camera direction into cinematic video clips.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('image_to_video')}
                className="text-left p-4 rounded-xl bg-[#181820] border border-white/10 hover:border-[#8B5CF6]/60 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
              >
                <CreationModeArt mode="image" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white flex items-center justify-between">
                    <span>Image to Video</span>
                    <ArrowRight className="w-4 h-4 text-[#A1A1AA]" />
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    Animate uploaded artwork or portraits with natural motion prompts.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigate('video_to_video')}
                className="text-left p-4 rounded-xl bg-[#181820] border border-white/10 hover:border-[#8B5CF6]/60 transition-colors flex flex-col justify-between gap-4 cursor-pointer"
              >
                <CreationModeArt mode="video" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-white flex items-center justify-between">
                    <span>Video to Video</span>
                    <ArrowRight className="w-4 h-4 text-[#A1A1AA]" />
                  </div>
                  <p className="text-xs text-[#A1A1AA]">
                    Transform uploaded footage with supported AI video providers.
                  </p>
                </div>
              </button>
            </div>
          </div>

          {/* Recent Creations */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-white">Recent Creations</h2>
              <button
                type="button"
                onClick={() => onNavigate('creations')}
                className="text-xs font-medium text-[#8B5CF6] hover:text-[#EC4899] cursor-pointer"
              >
                View All
              </button>
            </div>

            {recentGenerations.length === 0 ? (
              <div className="p-8 rounded-xl bg-[#181820] border border-white/10 text-center space-y-3">
                <Video className="w-8 h-8 text-[#A1A1AA] mx-auto" />
                <div className="text-sm font-medium text-white">No generated videos yet</div>
                <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                  Your real AI video generations will appear here once submitted and processed by a configured video provider.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('generator')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white cursor-pointer"
                >
                  Open AI Video Generator
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {recentGenerations.map((gen) => (
                  <div
                    key={gen.id}
                    className="rounded-xl bg-[#181820] border border-white/10 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-video bg-[#09090D] relative flex items-center justify-center">
                      {gen.outputUrl ? (
                        <video
                          src={gen.outputUrl}
                          muted
                          playsInline
                          preload="metadata"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="text-xs text-[#A1A1AA] flex items-center gap-2">
                          <Clock className="w-4 h-4" />
                          <span className="capitalize">{gen.status}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-white truncate">{gen.title}</div>
                        <div className="text-xs text-[#A1A1AA] flex flex-wrap items-center gap-1.5 tabular-nums">
                          <span>{formatFirestoreTime(gen.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{gen.duration}s</span>
                          <span aria-hidden="true">·</span>
                          <span>{gen.resolution}</span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1 capitalize text-white">
                            {gen.status === 'completed' ? (
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                            ) : gen.status === 'failed' ? (
                              <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                            ) : (
                              <Clock className="w-3.5 h-3.5 text-amber-400" />
                            )}
                            {gen.status}
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onPreviewGeneration(gen)}
                          className="flex-1 py-2 px-3 rounded-lg bg-[#111118] border border-white/10 hover:border-white/25 text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Play className="w-3.5 h-3.5" />
                          Preview
                        </button>
                        {gen.outputUrl && (
                          <a
                            href={`${gen.outputUrl}${gen.outputUrl.includes('?') ? '&' : '?'}download=1`}
                            download
                            className="py-2 px-3 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Credits & Quick Actions + Recent Projects */}
        <div className="lg:col-span-4 space-y-6">
          <div className="p-5 rounded-xl bg-[#181820] border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">Your Credits</span>
              <Coins className="w-4 h-4 text-[#EC4899]" />
            </div>
            <div className="text-3xl font-bold text-white tabular-nums font-display">
              {profile?.creditBalance ?? 0}
            </div>
            <p className="text-xs text-[#A1A1AA]">
              Credits are deducted only after successful submission and automatically eligible for refund if a provider job fails.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('settings')}
              className="w-full py-2 px-3 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-xs font-medium text-white transition-colors cursor-pointer"
            >
              View Credit Transactions
            </button>
          </div>

          <div className="p-5 rounded-xl bg-[#181820] border border-white/10 space-y-3">
            <h3 className="text-sm font-semibold text-white">Quick Actions</h3>
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => onNavigate('text_to_video')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6]/60 text-xs font-medium text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#8B5CF6]" />
                  Create Video
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('image_to_video')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6]/60 text-xs font-medium text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <ImagePlus className="w-4 h-4 text-[#EC4899]" />
                  Upload Image
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6]/60 text-xs font-medium text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <FolderKanban className="w-4 h-4 text-[#8B5CF6]" />
                  Open Projects
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('history')}
                className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6]/60 text-xs font-medium text-white cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <History className="w-4 h-4 text-[#A1A1AA]" />
                  View History
                </span>
                <ArrowRight className="w-3.5 h-3.5 text-[#A1A1AA]" />
              </button>
            </div>
          </div>

          <div className="p-5 rounded-xl bg-[#181820] border border-white/10 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white">Recent Projects</h3>
              <button
                type="button"
                onClick={() => onNavigate('projects')}
                className="text-xs text-[#8B5CF6] hover:text-[#EC4899] cursor-pointer"
              >
                Manage
              </button>
            </div>
            {projects.length === 0 ? (
              <p className="text-xs text-[#A1A1AA]">No projects created yet.</p>
            ) : (
              <div className="space-y-2">
                {projects.slice(0, 3).map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    onClick={() => onOpenProject(proj.id)}
                    className="w-full text-left p-3 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6]/60 transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-semibold text-white truncate">{proj.name}</div>
                    <div className="text-[11px] text-[#A1A1AA] tabular-nums">
                      {proj.clipCount} clips · Updated {formatFirestoreTime(proj.updatedAt)}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
