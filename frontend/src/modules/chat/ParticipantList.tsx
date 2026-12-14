import { useMemo, useState } from 'react'
import { Crosshair, Lock, Mic, MicOff, Search, Users, X } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ParticipantAvatar } from '@/components/ui/participant-avatar'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { eventBus } from '@/lib/eventBus'
import { useWorldStore, type OnlineParticipant } from '@/modules/world/worldStore'

interface ParticipantListProps {
  onClose: () => void
}

export function ParticipantList({ onClose }: ParticipantListProps) {
  const participants = useWorldStore((s) => s.participants)
  const selfUuid = useWorldStore((s) => s.selfUuid)
  const proximityPeers = useWorldStore((s) => s.proximityPeers)
  const speakingUuids = useWorldStore((s) => s.speakingUuids)
  const [query, setQuery] = useState('')

  const proximitySet = useMemo(() => new Set(proximityPeers), [proximityPeers])
  const speakingSet = useMemo(() => new Set(speakingUuids), [speakingUuids])

  const allList = Object.values(participants)

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return allList
    return allList.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.statusText || '').toLowerCase().includes(q) ||
        (p.zoneId || '').toLowerCase().includes(q),
    )
  }, [allList, query])

  const nearbyGroup = filtered.filter((p) => p.userUuid === selfUuid || proximitySet.has(p.userUuid))
  const elsewhereGroup = filtered.filter((p) => p.userUuid !== selfUuid && !proximitySet.has(p.userUuid))

  function renderRow(p: OnlineParticipant) {
    const isSelf = p.userUuid === selfUuid
    const isSpeaking = speakingSet.has(p.userUuid)

    return (
      <div
        key={p.userUuid}
        className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-[#1a1c27]/75 p-2.5 transition-colors hover:border-white/[0.12]"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <ParticipantAvatar
            name={p.name}
            avatarKey={p.avatarKey}
            avatarUrl={p.avatarUrl}
            status={p.status}
            speaking={isSpeaking}
            size="sm"
          />
          <div className="min-w-0">
            <p className="truncate text-xs font-semibold text-slate-100">
              {p.name}{' '}
              {isSelf ? <span className="font-normal text-indigo-300">(You)</span> : null}
            </p>
            <p className="truncate text-[11px] text-slate-400">{p.statusText || p.status}</p>
            {p.zoneId ? (
              <Badge className="mt-1 gap-1 px-1.5 py-0 text-[10px]" variant="default">
                <Lock className="h-2.5 w-2.5" />
                <span>{p.zoneId}</span>
              </Badge>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {p.micOn ? (
            <Mic className={`h-3.5 w-3.5 ${isSpeaking ? 'text-emerald-300' : 'text-emerald-400'}`} />
          ) : (
            <MicOff className="h-3.5 w-3.5 text-slate-500" />
          )}
          {!isSelf ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7 text-slate-400 hover:text-cyan-300"
                  aria-label={`Locate ${p.name} on map`}
                  onClick={() => eventBus.emit('camera:locate_user', { userUuid: p.userUuid })}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="left">Locate on map</TooltipContent>
            </Tooltip>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <aside
      aria-label="Online participants"
      className="fixed bottom-20 right-4 top-4 z-30 flex w-[calc(100vw-2rem)] flex-col rounded-2xl border border-white/[0.1] bg-[#12131b]/95 shadow-2xl shadow-black/60 backdrop-blur-xl animate-panel-right sm:w-80"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-400" />
          <h3 className="text-sm font-semibold text-slate-100">Participants ({allList.length})</h3>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose} aria-label="Close participants">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <div className="border-b border-white/[0.06] px-3 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => eventBus.emit('input:lock', { locked: true })}
            onBlur={() => eventBus.emit('input:lock', { locked: false })}
            placeholder="Find a teammate..."
            className="h-8 pl-8 text-xs"
            aria-label="Search participants"
          />
        </div>
      </div>

      <ScrollArea className="flex-1 p-3">
        <div className="space-y-4">
          {nearbyGroup.length > 0 ? (
            <div className="space-y-2">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-emerald-400/90">
                Nearby & You ({nearbyGroup.length})
              </p>
              <div className="space-y-2">{nearbyGroup.map(renderRow)}</div>
            </div>
          ) : null}

          {elsewhereGroup.length > 0 ? (
            <div className="space-y-2">
              <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Elsewhere in Space ({elsewhereGroup.length})
              </p>
              <div className="space-y-2">{elsewhereGroup.map(renderRow)}</div>
            </div>
          ) : null}

          {filtered.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">No teammates match &ldquo;{query}&rdquo;.</p>
          ) : null}
        </div>
      </ScrollArea>
    </aside>
  )
}
