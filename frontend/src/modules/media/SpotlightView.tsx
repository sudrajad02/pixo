import { useEffect } from 'react'
import { MonitorUp } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ParticipantAvatar } from '@/components/ui/participant-avatar'
import { eventBus } from '@/lib/eventBus'
import { cn } from '@/lib/utils'
import type { PeerTrackBundle } from '@/modules/media/LiveKitManager'
import { TrackMediaElement } from '@/modules/media/ProximityVideoBar'

interface SpotlightViewProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  bundles: PeerTrackBundle[]
}

export function SpotlightView({ open, onOpenChange, bundles }: SpotlightViewProps) {
  useEffect(() => {
    eventBus.emit('input:lock', { locked: open })
    return () => eventBus.emit('input:lock', { locked: false })
  }, [open])

  const screenShareBundle = bundles.find((b) => b.screenTrack !== null)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl bg-[#12131b]/95 p-5 backdrop-blur-xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MonitorUp className="h-4 w-4 text-cyan-400" />
            <span>Spotlight & Screen Share</span>
          </DialogTitle>
        </DialogHeader>

        {bundles.length === 0 ? (
          <div className="flex h-64 items-center justify-center rounded-xl border border-white/[0.08] bg-[#0d0e15] text-sm text-slate-400">
            No active proximity peers right now. Walk closer to someone or enter a Private Zone.
          </div>
        ) : screenShareBundle && screenShareBundle.screenTrack ? (
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
            <div className="aspect-video overflow-hidden rounded-xl border border-indigo-500/40 bg-black lg:col-span-3">
              <TrackMediaElement track={screenShareBundle.screenTrack} muted={screenShareBundle.isLocal} />
            </div>
            <div className="flex max-h-[55vh] flex-col gap-2 overflow-y-auto pr-1">
              {bundles.map((b) => (
                <div
                  key={b.identity}
                  className={cn(
                    'relative aspect-video shrink-0 overflow-hidden rounded-lg border bg-[#1a1c27]',
                    b.isSpeaking ? 'border-emerald-400 ring-2 ring-emerald-400/40' : 'border-white/[0.08]',
                  )}
                >
                  {b.videoTrack ? (
                    <TrackMediaElement track={b.videoTrack} muted={b.isLocal} />
                  ) : (
                    <div className="flex h-full items-center justify-center">
                      <ParticipantAvatar
                        name={b.name}
                        avatarKey={b.avatarKey}
                        avatarUrl={b.avatarUrl}
                        speaking={b.isSpeaking}
                        size="md"
                      />
                    </div>
                  )}
                  <span className="absolute bottom-1.5 left-2 rounded-md bg-black/75 px-2 py-0.5 text-xs text-white">
                    {b.name}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {bundles.map((b) => (
              <div
                key={b.identity}
                className={cn(
                  'relative aspect-video overflow-hidden rounded-xl border bg-[#1a1c27] transition-all',
                  b.isSpeaking
                    ? 'border-emerald-400 ring-2 ring-emerald-400/45 shadow-[0_0_20px_rgba(52,211,153,0.2)]'
                    : 'border-white/[0.08]',
                )}
              >
                {b.videoTrack ? (
                  <TrackMediaElement track={b.videoTrack} muted={b.isLocal} />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2.5 bg-gradient-to-b from-[#1a1c27] to-[#12131b]">
                    <ParticipantAvatar
                      name={b.name}
                      avatarKey={b.avatarKey}
                      avatarUrl={b.avatarUrl}
                      speaking={b.isSpeaking}
                      size="lg"
                    />
                    <span className="text-sm font-medium text-slate-200">{b.name}</span>
                  </div>
                )}
                <span className="absolute bottom-2 left-2 rounded-md bg-black/75 px-2 py-0.5 text-xs text-white">
                  {b.name}
                </span>
              </div>
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
