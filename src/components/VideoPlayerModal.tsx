import { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  Volume2,
  VolumeX,
  Maximize2,
  Download,
  X,
} from 'lucide-react';
import type { GenerationRecord } from '../types/studio.ts';
import { formatFirestoreTime } from '../lib/studioService.ts';

interface VideoPlayerModalProps {
  generation: GenerationRecord | null;
  onClose: () => void;
}

function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function VideoPlayerModal({ generation, onClose }: VideoPlayerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [speed, setSpeed] = useState(1);

  useEffect(() => {
    setPlaying(false);
    setCurrentTime(0);
    setDuration(0);
  }, [generation?.id]);

  if (!generation) return null;

  const togglePlay = () => {
    const el = videoRef.current;
    if (!el) return;
    if (el.paused) {
      void el.play();
      setPlaying(true);
    } else {
      el.pause();
      setPlaying(false);
    }
  };

  const handleSeek = (nextTime: number) => {
    const el = videoRef.current;
    if (!el) return;
    el.currentTime = nextTime;
    setCurrentTime(nextTime);
  };

  const handleVolumeChange = (nextVol: number) => {
    const el = videoRef.current;
    setVolume(nextVol);
    setMuted(nextVol === 0);
    if (el) {
      el.volume = nextVol;
      el.muted = nextVol === 0;
    }
  };

  const toggleMute = () => {
    const el = videoRef.current;
    const nextMuted = !muted;
    setMuted(nextMuted);
    if (el) {
      el.muted = nextMuted;
    }
  };

  const cycleSpeed = () => {
    const speeds = [0.5, 1, 1.25, 1.5, 2];
    const next = speeds[(speeds.indexOf(speed) + 1) % speeds.length];
    setSpeed(next);
    if (videoRef.current) {
      videoRef.current.playbackRate = next;
    }
  };

  const toggleFullscreen = () => {
    const target = containerRef.current;
    if (!target) return;
    if (!document.fullscreenElement) {
      void target.requestFullscreen();
    } else {
      void document.exitFullscreen();
    }
  };

  const downloadHref = generation.outputUrl
    ? `${generation.outputUrl}${generation.outputUrl.includes('?') ? '&' : '?'}download=1`
    : undefined;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div
        ref={containerRef}
        className="w-full max-w-4xl bg-[#111118] border border-white/10 rounded-2xl overflow-hidden flex flex-col"
      >
        <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-white truncate">{generation.title}</h3>
            <div className="text-xs text-[#A1A1AA] flex items-center gap-2 tabular-nums">
              <span>{formatFirestoreTime(generation.createdAt)}</span>
              <span aria-hidden="true">·</span>
              <span>{generation.duration}s</span>
              <span aria-hidden="true">·</span>
              <span>{generation.resolution}</span>
              <span aria-hidden="true">·</span>
              <span>{generation.aspectRatio}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close video player"
            className="w-9 h-9 rounded-lg inline-flex items-center justify-center text-[#A1A1AA] hover:text-white hover:bg-white/5 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="bg-black aspect-video flex items-center justify-center relative">
          {generation.outputUrl ? (
            <video
              ref={videoRef}
              src={generation.outputUrl}
              playsInline
              onClick={togglePlay}
              onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime || 0)}
              onLoadedMetadata={() => setDuration(videoRef.current?.duration || generation.duration)}
              onEnded={() => setPlaying(false)}
              className="w-full h-full object-contain cursor-pointer"
            />
          ) : (
            <div className="text-center p-6 space-y-2">
              <div className="text-sm font-medium text-white">Video file unavailable</div>
              <div className="text-xs text-[#A1A1AA]">
                {generation.errorMessage || 'This generation has not produced a playable video yet.'}
              </div>
            </div>
          )}
        </div>

        {generation.outputUrl && (
          <div className="p-4 bg-[#181820] border-t border-white/10 space-y-3">
            <input
              type="range"
              min={0}
              max={duration || generation.duration || 5}
              step={0.05}
              value={currentTime}
              onChange={(e) => handleSeek(Number(e.target.value))}
              aria-label="Seek video timeline"
              className="w-full accent-[#8B5CF6] cursor-pointer"
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? 'Pause' : 'Play'}
                  className="w-9 h-9 rounded-lg bg-[#8B5CF6] hover:bg-[#7C3AED] text-white inline-flex items-center justify-center cursor-pointer"
                >
                  {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                </button>

                <span className="text-xs font-mono tabular-nums text-[#A1A1AA]">
                  {formatClock(currentTime)} / {formatClock(duration || generation.duration)}
                </span>

                <div className="flex items-center gap-2 ml-2">
                  <button
                    type="button"
                    onClick={toggleMute}
                    aria-label={muted ? 'Unmute' : 'Mute'}
                    className="text-[#A1A1AA] hover:text-white cursor-pointer"
                  >
                    {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => handleVolumeChange(Number(e.target.value))}
                    aria-label="Volume"
                    className="w-20 accent-[#8B5CF6] cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={cycleSpeed}
                  className="px-2.5 py-1.5 rounded-lg bg-[#111118] border border-white/10 text-xs font-mono tabular-nums text-white hover:border-[#8B5CF6] cursor-pointer"
                >
                  {speed}x
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  aria-label="Toggle fullscreen"
                  className="w-9 h-9 rounded-lg bg-[#111118] border border-white/10 text-[#A1A1AA] hover:text-white inline-flex items-center justify-center cursor-pointer"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>

                {downloadHref && (
                  <a
                    href={downloadHref}
                    download
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#8B5CF6] to-[#EC4899] text-xs font-semibold text-white hover:opacity-95"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download
                  </a>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
