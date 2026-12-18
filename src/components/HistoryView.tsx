import { Play, RotateCcw, XCircle, Coins, CheckCircle2, AlertCircle, Clock } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import {
  formatFirestoreTime,
  refundGenerationCredits,
  updateGenerationStatusDoc,
} from '../lib/studioService.ts';
import type { GenerationRecord, UserProfile } from '../types/studio.ts';

interface HistoryViewProps {
  profile: UserProfile | null;
  generations: GenerationRecord[];
  onRefresh: () => Promise<void>;
  onPreview: (gen: GenerationRecord) => void;
}

export function HistoryView({ profile, generations, onRefresh, onPreview }: HistoryViewProps) {
  const handleCancel = async (gen: GenerationRecord) => {
    if (!profile) return;
    await authFetch(`/api/generations/${encodeURIComponent(gen.id)}/cancel`, { method: 'POST' });
    await updateGenerationStatusDoc(gen.id, { status: 'cancelled', errorMessage: 'Cancelled by user.' });
    await refundGenerationCredits(profile.uid, profile.creditBalance, { ...gen, status: 'cancelled' });
    await onRefresh();
  };

  const handleRefund = async (gen: GenerationRecord) => {
    if (!profile) return;
    await refundGenerationCredits(profile.uid, profile.creditBalance, gen);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Generation History</h1>
        <p className="text-sm text-[#A1A1AA]">
          Full job audit log, provider status, credit costs, and eligible failure refunds.
        </p>
      </div>

      <div className="rounded-2xl bg-[#181820] border border-white/10 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-white/10 text-xs text-[#A1A1AA] bg-[#111118]">
                <th className="py-3 px-4 font-medium">Title / Prompt</th>
                <th className="py-3 px-4 font-medium">Mode</th>
                <th className="py-3 px-4 font-medium">Provider</th>
                <th className="py-3 px-4 font-medium">Specs</th>
                <th className="py-3 px-4 font-medium">Status</th>
                <th className="py-3 px-4 font-medium text-right">Credits</th>
                <th className="py-3 px-4 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 text-xs">
              {generations.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#A1A1AA]">
                    No generation jobs recorded yet.
                  </td>
                </tr>
              ) : (
                generations.map((gen) => (
                  <tr key={gen.id} className="hover:bg-white/[0.02]">
                    <td className="py-3.5 px-4 max-w-xs">
                      <div className="font-medium text-white truncate">{gen.title}</div>
                      <div className="text-[11px] text-[#A1A1AA] truncate">{gen.errorMessage || gen.prompt}</div>
                      <div className="text-[11px] text-[#A1A1AA] tabular-nums">{formatFirestoreTime(gen.createdAt)}</div>
                    </td>
                    <td className="py-3.5 px-4 capitalize text-[#A1A1AA] whitespace-nowrap">
                      {gen.generationType.replaceAll('_', ' ')}
                    </td>
                    <td className="py-3.5 px-4 text-white whitespace-nowrap">
                      {gen.provider === 'kling' ? 'Kling AI' : 'Gemini Omni'}
                    </td>
                    <td className="py-3.5 px-4 text-[#A1A1AA] tabular-nums whitespace-nowrap">
                      {gen.duration}s · {gen.resolution} · {gen.aspectRatio}
                    </td>
                    <td className="py-3.5 px-4 whitespace-nowrap">
                      <span className="inline-flex items-center gap-1.5 capitalize text-white">
                        {gen.status === 'completed' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        ) : gen.status === 'failed' || gen.status === 'cancelled' ? (
                          <AlertCircle className="w-3.5 h-3.5 text-rose-400" />
                        ) : (
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        {gen.status}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums text-white whitespace-nowrap">
                      {gen.creditCost} {gen.refunded ? '(Refunded)' : ''}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {gen.outputUrl && (
                          <button
                            type="button"
                            onClick={() => onPreview(gen)}
                            className="px-2.5 py-1.5 rounded-lg bg-[#111118] border border-white/10 hover:border-[#8B5CF6] text-white inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            Play
                          </button>
                        )}
                        {['pending', 'queued', 'processing'].includes(gen.status) && (
                          <button
                            type="button"
                            onClick={() => void handleCancel(gen)}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <XCircle className="w-3 h-3" />
                            Cancel
                          </button>
                        )}
                        {['failed', 'cancelled'].includes(gen.status) && !gen.refunded && (
                          <button
                            type="button"
                            onClick={() => void handleRefund(gen)}
                            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Coins className="w-3 h-3" />
                            Claim Refund
                          </button>
                        )}
                        {gen.status === 'failed' && (
                          <span className="text-[11px] text-[#A1A1AA] inline-flex items-center gap-1 pl-1">
                            <RotateCcw className="w-3 h-3" />
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
