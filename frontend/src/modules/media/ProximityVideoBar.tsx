import { useEffect, useMemo, useRef } from 'react'
import type { Track } from 'livekit-client'
import { Lock, Maximize2, Mic, MicOff, MonitorUp, WifiOff } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ParticipantAvatar } from '@/components/ui/participant-avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import type { PeerTrackBundle } from '@/modules/media/LiveKitManager'
import { useWorldStore } from '@/modules/world/worldStore'

const MAX_INLINE_TILES = 4

export function TrackMediaElement({
  track,
  isAudio = false,
  muted = false,
}: {
  track: Track
  isAudio?: boolean
  muted?: boolean
}) {
  const ref = useRef<HTMLVideoElement | HTMLAudioElement | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    track.attach(el)
    return () => {
      track.detach(el)
    }
  }, [track])

  if (isAudio) {
    return <audio ref={ref as React.RefObject<HTMLAudioElement>} autoPlay playsInline />
  }
  return (
    <video
      ref={ref as React.RefObject<HTMLVideoElement>}
      autoPlay
      playsInline
      muted={muted}
      className="h-full w-full object-cover"
    />
  )
}

interface ProximityVideoBarProps {
  bundles: PeerTrackBundle[]
  mediaConfigured: boolean
  onExpand: () => void
}

export function ProximityVideoBar({ bundles, mediaConfigured, onExpand }: ProximityVideoBarProps) {
  const participants = useWorldStore((s) => s.participants)
  const activeZoneName = useWorldStore((s) => s.activeZoneName)

  // Prioritize screen shares, active speakers, and video-on peers when capping visible tiles
  const sortedBundles = useMemo(() => {
    return [...bundles].sort((a, b) => {
      const score = (x: PeerTrackBundle) =>
        (x.screenTrack ? 8 : 0) + (x.isSpeaking ? 4 : 0) + (x.videoTrack ? 2 : 0) + (x.isLocal ? 1 : 0)
      return score(b) - score(a)
    })
  }, [bundles])

  if (bundles.length === 0 && !activeZoneName && mediaConfigured) {
    return null
  }

  const visibleBundles = sortedBundles.slice(0, MAX_INLINE_TILES)
  const hiddenBundles = sortedBundles.slice(MAX_INLINE_TILES)

  return (
    <div className="pointer-events-none fixed left-1/2 top-4 z-30 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col items-center gap-2">
      {activeZoneName ? (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-indigo-500/40 bg-[#12131b]/92 px-3.5 py-1.5 text-xs font-medium text-indigo-200 shadow-lg shadow-black/40 backdrop-blur-md animate-fade-up">
          <Lock className="h-3.5 w-3.5 text-indigo-400" />
          <span>Private Zone: {activeZoneName}</span>
          {!mediaConfigured ? <span className="text-amber-300">(Audio/Video offline)</span> : null}
        </div>
      ) : !mediaConfigured ? (
        <div className="pointer-events-auto flex items-center gap-2 rounded-full border border-amber-500/30 bg-[#12131b]/92 px-3.5 py-1 text-xs text-amber-300 shadow-lg backdrop-blur-md">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span>LiveKit not configured — 2D spatial sync & chat active</span>
        </div>
      ) : null}

      {/* Keep audio tracks mounted even for peers collapsed into +N overflow */}
      {hiddenBundles.map((b) =>
        b.audioTrack ? <TrackMediaElement key={`audio-${b.identity}`} track={b.audioTrack} isAudio /> : null,
      )}

      {visibleBundles.length > 0 ? (
        <div className="pointer-events-auto flex max-w-full items-center gap-2 overflow-x-auto rounded-2xl border border-white/[0.1] bg-[#12131b]/90 p-2 shadow-2xl shadow-black/60 backdrop-blur-xl animate-fade-up">
          {visibleBundles.map((b) => {
            const p = participants[b.identity]
            return (
              <div
                key={b.identity}
                className={cn(
                  'relative h-24 w-36 shrink-0 overflow-hidden rounded-xl border bg-[#1a1c27] transition-all',
                  b.isSpeaking
                    ? 'border-emerald-400 ring-2 ring-emerald-400/50 shadow-[0_0_16px_rgba(52,211,153,0.28)]'
                    : 'border-white/[0.1]',
                )}
              >
                {b.screenTrack ? (
                  <TrackMediaElement track={b.screenTrack} muted={b.isLocal} />
                ) : b.videoTrack ? (
                  <TrackMediaElement track={b.videoTrack} muted={b.isLocal} />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-b from-[#1a1c27] to-[#12131b]">
                    <ParticipantAvatar
                      name={b.name}
                      avatarKey={b.avatarKey || p?.avatarKey}
                      avatarUrl={b.avatarUrl || p?.avatarUrl}
                      speaking={b.isSpeaking}
                      size="md"
                    />
                  </div>
                )}

                {b.audioTrack ? <TrackMediaElement track={b.audioTrack} isAudio /> : null}

                <div className="absolute inset-x-0 bottom-0 flex items-center justify-between gap-1 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 py-1.5">
                  <span className="truncate text-[11px] font-medium text-white">{b.name}</span>
                  <div className="flex shrink-0 items-center gap-1">
                    {b.screenTrack ? <MonitorUp className="h-3 w-3 text-cyan-400" /> : null}
                    {p?.micOn ? (
                      <Mic className={cn('h-3 w-3', b.isSpeaking ? 'text-emerald-300' : 'text-emerald-400')} />
                    ) : (
                      <MicOff className="h-3 w-3 text-rose-400" />
                    )}
                  </div>
                </div>
              </div>
            )
          })}

          {hiddenBundles.length > 0 ? (
            <button
              type="button"
              onClick={onExpand}
              className="flex h-24 w-16 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-white/[0.1] bg-[#1a1c27] text-xs font-semibold text-indigo-300 transition hover:border-indigo-500/50 hover:bg-indigo-500/15 cursor-pointer"
              aria-label={`View ${hiddenBundles.length} more participants in Spotlight`}
            >
              <span className="text-base">+{hiddenBundles.length}</span>
              <span className="text-[10px] font-normal text-slate-400">more</span>
            </button>
          ) : null}

          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                size="icon"
                variant="secondary"
                className="h-10 w-10 shrink-0 rounded-xl"
                onClick={onExpand}
                aria-label="Expand Spotlight view"
              >
                <Maximize2 className="h-4 w-4" />
              </Button>
            </TooltipTrigger>
            <TooltipContent side="bottom">Expand Spotlight View</TooltipContent>
          </Tooltip>
        </div>
      ) : null}
    </div>
  )
}
