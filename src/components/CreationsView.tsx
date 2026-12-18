import { useMemo, useState } from 'react';
import {
  Play,
  Download,
  Trash2,
  Pencil,
  FolderOpen,
  Search,
  Film,
  Check,
  X,
  CheckCircle2,
  AlertCircle,
  Clock,
} from 'lucide-react';
import {
  deleteGenerationDoc,
  formatFirestoreTime,
  renameGenerationDoc,
} from '../lib/studioService.ts';
import type { GenerationRecord } from '../types/studio.ts';

interface CreationsViewProps {
  generations: GenerationRecord[];
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onPreview: (gen: GenerationRecord) => void;
  onOpenProject: (projectId: string) => void;
  onRefresh: () => Promise<void>;
  onGoToGenerator: () => void;
}

export function CreationsView({
  generations,
  searchQuery,
  onSearchChange,
  onPreview,
  onOpenProject,
  onRefresh,
  onGoToGenerator,
}: CreationsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'all' | 'completed' | 'processing' | 'failed'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'updated'>('newest');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = generations.filter((g) => {
      if (statusFilter === 'completed' && g.status !== 'completed') return false;
      if (statusFilter === 'processing' && !['pending', 'queued', 'processing'].includes(g.status)) return false;
      if (statusFilter === 'failed' && !['failed', 'cancelled'].includes(g.status)) return false;
      if (q) {
        return g.title.toLowerCase().includes(q) || g.prompt.toLowerCase().includes(q);
      }
      return true;
    });

    if (sortBy === 'oldest') {
      return [...list].reverse();
    }
    return list;
  }, [generations, searchQuery, statusFilter, sortBy]);

  const handleSaveRename = async (id: string) => {
    if (!editingTitle.trim()) return;
    await renameGenerationDoc(id, editingTitle);
    setEditingId(null);
    await onRefresh();
  };

  const handleDelete = async (id: string) => {
    await deleteGenerationDoc(id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">My Creations</h1>
          <p className="text-sm text-[#A1A1AA]">Browse, preview, rename, and download your generated videos.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-[#A1A1AA] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Filter creations..."
              className="pl-9 pr-3 py-2 rounded-xl bg-[#181820] border border-white/10 text-xs text-white placeholder-[#A1A1AA]/60 focus:outline-none focus:border-[#8B5CF6]"
            />
          </div>

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            aria-label="Sort creations"
            className="px-3 py-2 rounded-xl bg-[#181820] border border-white/10 text-xs text-white focus:outline-none focus:border-[#8B5CF6]"
          >
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="updated">Recently Updated</option>
          </select>
        </div>
      </div>

      <div className="inline-flex items-center gap-1 p-1 bg-[#111118] border border-white/10 rounded-xl">
        {(
          [
            { id: 'all', label: 'All' },
            { id: 'completed', label: 'Completed' },
            { id: 'processing', label: 'Processing' },
            { id: 'failed', label: 'Failed' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
              statusFilter === tab.id ? 'bg-[#8B5CF6] text-white' : 'text-[#A1A1AA] hover:text-white'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="p-10 rounded-2xl bg-[#181820] border border-white/10 text-center space-y-3">
          <Film className="w-9 h-9 text-[#A1A1AA] mx-auto" />
          <div className="text-base font-semibold text-white">No creations match this filter</div>
          <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
            Submit a Text-to-Video or Image-to-Video prompt in the AI Video Generator to populate your library.
          </p>
          <button
            type="button"
            onClick={onGoToGenerator}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-semibold text-white cursor-pointer"
          >
            Create Video
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((gen) => (
            <div
              key={gen.id}
              className="rounded-2xl bg-[#181820] border border-white/10 overflow-hidden flex flex-col"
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
                <div className="space-y-1.5">
                  {editingId === gen.id ? (
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={editingTitle}
                        onChange={(e) => setEditingTitle(e.target.value)}
                        className="flex-1 px-2.5 py-1 rounded-lg bg-[#111118] border border-[#8B5CF6] text-xs text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveRename(gen.id)}
                        aria-label="Save title"
                        className="p-1.5 rounded-lg bg-emerald-500/20 text-emerald-300 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        aria-label="Cancel rename"
                        className="p-1.5 rounded-lg bg-white/5 text-[#A1A1AA] cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <h3 className="text-sm font-semibold text-white truncate">{gen.title}</h3>
                  )}

                  <div className="text-xs text-[#A1A1AA] flex flex-wrap items-center gap-1.5 tabular-nums">
                    <span>{formatFirestoreTime(gen.createdAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gen.duration}s</span>
                    <span aria-hidden="true">·</span>
                    <span>{gen.resolution}</span>
                    <span aria-hidden="true">·</span>
                    <span>{gen.aspectRatio}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 capitalize text-white">
                      {gen.status === 'completed' ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : gen.status === 'failed' || gen.status === 'cancelled' ? (
                        <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-400" />
                      )}
                      {gen.status}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => onPreview(gen)}
                    className="flex-1 py-2 px-3 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-xs font-medium text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Preview
                  </button>

                  {gen.outputUrl && (
                    <a
                      href={`${gen.outputUrl}${gen.outputUrl.includes('?') ? '&' : '?'}download=1`}
                      download
                      className="py-2 px-3 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-xs font-medium text-white inline-flex items-center gap-1.5"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                  )}

                  <button
                    type="button"
                    title="Rename"
                    aria-label="Rename creation"
                    onClick={() => {
                      setEditingId(gen.id);
                      setEditingTitle(gen.title);
                    }}
                    className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>

                  {gen.projectId && (
                    <button
                      type="button"
                      title="Open Project"
                      aria-label="Open Project"
                      onClick={() => onOpenProject(gen.projectId!)}
                      className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <button
                    type="button"
                    title="Delete"
                    aria-label="Delete creation"
                    onClick={() => void handleDelete(gen.id)}
                    className="p-2 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-rose-400 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
