import { useState, type ReactNode } from 'react'
import {
  Copy,
  HelpCircle,
  LogOut,
  Map,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  PencilRuler,
  Smile,
  UserCog,
  Users,
  Video,
  VideoOff,
} from 'lucide-react'
import { toast } from 'sonner'
import { PixoLogo } from '@/components/brand/PixoLogo'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { useAuthStore } from '@/modules/auth/authStore'
import { useWorldStore } from '@/modules/world/worldStore'

export const EMOTES = [
  { id: 'wave', label: '👋', name: 'Wave', key: '1' },
  { id: 'thumbsup', label: '👍', name: 'Thumbs Up', key: '2' },
  { id: 'clap', label: '👏', name: 'Clap', key: '3' },
  { id: 'party', label: '🎉', name: 'Celebrate', key: '4' },
  { id: 'coffee', label: '☕', name: 'Coffee', key: '5' },
  { id: 'fire', label: '🔥', name: 'Fire', key: '6' },
] as const

interface HUDToolbarProps {
  spaceName: string
  spaceSlug: string
  inviteCode: string
  isOwner: boolean
  onToggleMedia: (next: { micEnabled?: boolean; camEnabled?: boolean; screenSharing?: boolean }) => void
  onSendEmote: (emoteId: string) => void
  onOpenProfile: () => void
  onLeave: () => void
}

function HUDTooltip({
  label,
  shortcut,
  children,
}: {
  label: string
  shortcut?: string
  children: ReactNode
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>{children}</TooltipTrigger>
      <TooltipContent side="top">
        <span>{label}</span>
        {shortcut ? (
          <kbd className="rounded bg-white/[0.1] px-1.5 py-0.5 font-mono text-[10px] text-slate-300">
            {shortcut}
          </kbd>
        ) : null}
      </TooltipContent>
    </Tooltip>
  )
}

export function HUDToolbar({
  spaceName,
  spaceSlug,
  inviteCode,
  isOwner,
  onToggleMedia,
  onSendEmote,
  onOpenProfile,
  onLeave,
}: HUDToolbarProps) {
  const user = useAuthStore((s) => s.user)
  const micEnabled = useWorldStore((s) => s.micEnabled)
  const camEnabled = useWorldStore((s) => s.camEnabled)
  const screenSharing = useWorldStore((s) => s.screenSharing)
  const activeSidebarTab = useWorldStore((s) => s.activeSidebarTab)
  const showMinimap = useWorldStore((s) => s.showMinimap)
  const editorOpen = useWorldStore((s) => s.editorOpen)
  const shortcutsOpen = useWorldStore((s) => s.shortcutsOpen)
  const wsStatus = useWorldStore((s) => s.wsStatus)
  const participants = useWorldStore((s) => s.participants)
  const unreadGlobalCount = useWorldStore((s) => s.unreadGlobalCount)
  const unreadNearbyCount = useWorldStore((s) => s.unreadNearbyCount)

  const setActiveSidebarTab = useWorldStore((s) => s.setActiveSidebarTab)
  const setShowMinimap = useWorldStore((s) => s.setShowMinimap)
  const setEditorOpen = useWorldStore((s) => s.setEditorOpen)
  const setShortcutsOpen = useWorldStore((s) => s.setShortcutsOpen)

  const [emoteOpen, setEmoteOpen] = useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)

  const totalUnread = unreadGlobalCount + unreadNearbyCount
  const inActiveCall = micEnabled || camEnabled || screenSharing

  function copyInvite() {
    void navigator.clipboard.writeText(`${window.location.origin}/space/${spaceSlug}`)
    toast.success(`Invite copied! Code: ${inviteCode}`)
  }

  return (
    <div
      role="toolbar"
      aria-label="Space controls"
      className="fixed bottom-4 left-1/2 z-30 flex max-w-[calc(100vw-1rem)] -translate-x-1/2 items-center gap-1.5 overflow-x-auto rounded-2xl border border-white/[0.1] bg-[#12131b]/92 px-3 py-2 shadow-2xl shadow-black/60 backdrop-blur-xl"
    >
      {/* Space Identity & Connection Pill */}
      <div className="hidden items-center gap-2 border-r border-white/[0.08] pr-3 md:flex">
        <PixoLogo variant="mark" size="xs" />
        <HUDTooltip label={`Connection: ${wsStatus}`}>
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              wsStatus === 'connected'
                ? 'bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.65)]'
                : wsStatus === 'reconnecting'
                  ? 'animate-pulse bg-amber-400'
                  : 'bg-rose-500'
            }`}
            aria-label={`Connection: ${wsStatus}`}
          />
        </HUDTooltip>
        <span className="max-w-36 truncate text-xs font-semibold text-slate-100">{spaceName}</span>
        <HUDTooltip label={`Copy invite link (${inviteCode})`}>
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-slate-400 hover:text-slate-100"
            onClick={copyInvite}
            aria-label="Copy invite link"
          >
            <Copy className="h-3.5 w-3.5" />
          </Button>
        </HUDTooltip>
      </div>

      {/* Media Controls (Soft Rose when muted to avoid visual alarm fatigue) */}
      <HUDTooltip label={micEnabled ? 'Mute Microphone' : 'Unmute Microphone'} shortcut="M">
        <Button
          size="icon"
          variant={micEnabled ? 'secondary' : 'mutedDestructive'}
          onClick={() => onToggleMedia({ micEnabled: !micEnabled })}
          aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
          aria-pressed={micEnabled}
        >
          {micEnabled ? <Mic className="h-4 w-4 text-emerald-400" /> : <MicOff className="h-4 w-4" />}
        </Button>
      </HUDTooltip>

      <HUDTooltip label={camEnabled ? 'Turn Camera Off' : 'Turn Camera On'} shortcut="V">
        <Button
          size="icon"
          variant={camEnabled ? 'secondary' : 'mutedDestructive'}
          onClick={() => onToggleMedia({ camEnabled: !camEnabled })}
          aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          aria-pressed={camEnabled}
        >
          {camEnabled ? <Video className="h-4 w-4 text-emerald-400" /> : <VideoOff className="h-4 w-4" />}
        </Button>
      </HUDTooltip>

      <HUDTooltip label={screenSharing ? 'Stop Screen Share' : 'Share Screen'}>
        <Button
          size="icon"
          variant={screenSharing ? 'default' : 'ghost'}
          onClick={() => onToggleMedia({ screenSharing: !screenSharing })}
          aria-label={screenSharing ? 'Stop screen share' : 'Share screen'}
          aria-pressed={screenSharing}
        >
          <MonitorUp className="h-4 w-4" />
        </Button>
      </HUDTooltip>

      {/* Emote Quick Picker */}
      <Popover open={emoteOpen} onOpenChange={setEmoteOpen}>
        <HUDTooltip label="Send Emote" shortcut="1–6">
          <PopoverTrigger asChild>
            <Button size="icon" variant={emoteOpen ? 'secondary' : 'ghost'} aria-label="Send emote">
              <Smile className="h-4 w-4" />
            </Button>
          </PopoverTrigger>
        </HUDTooltip>
        <PopoverContent className="flex w-auto items-center gap-1 p-2" side="top">
          {EMOTES.map((em) => (
            <button
              key={em.id}
              type="button"
              onClick={() => {
                onSendEmote(em.id)
                setEmoteOpen(false)
              }}
              aria-label={`Emote ${em.name}`}
              title={`${em.name} (${em.key})`}
              className="group relative flex flex-col items-center rounded-xl px-2 py-1.5 transition hover:bg-white/[0.08] cursor-pointer"
            >
              <span className="text-lg transition-transform duration-150 group-hover:scale-125">{em.label}</span>
              <span className="mt-0.5 font-mono text-[9px] text-slate-500 group-hover:text-slate-300">{em.key}</span>
            </button>
          ))}
        </PopoverContent>
      </Popover>

      <div className="mx-1 h-6 w-px shrink-0 bg-white/[0.08]" />

      {/* Social & Spatial Controls */}
      <HUDTooltip label="Space Chat" shortcut="C">
        <Button
          size="icon"
          variant={activeSidebarTab === 'chat' ? 'default' : 'ghost'}
          onClick={() => setActiveSidebarTab(activeSidebarTab === 'chat' ? null : 'chat')}
          aria-label={totalUnread > 0 ? `Chat (${totalUnread} unread)` : 'Open chat'}
          aria-pressed={activeSidebarTab === 'chat'}
          className="relative"
        >
          <MessageSquare className="h-4 w-4" />
          {totalUnread > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-cyan-400 px-1 text-[10px] font-bold text-[#0a0b10] shadow-sm">
              {totalUnread > 9 ? '9+' : totalUnread}
            </span>
          ) : null}
        </Button>
      </HUDTooltip>

      <HUDTooltip label="Participants" shortcut="P">
        <Button
          size="sm"
          variant={activeSidebarTab === 'participants' ? 'default' : 'ghost'}
          onClick={() => setActiveSidebarTab(activeSidebarTab === 'participants' ? null : 'participants')}
          aria-label="Toggle participants list"
          aria-pressed={activeSidebarTab === 'participants'}
          className="px-2.5"
        >
          <Users className="h-4 w-4" />
          <span className="text-xs font-medium">{Object.keys(participants).length}</span>
        </Button>
      </HUDTooltip>

      <HUDTooltip label={showMinimap ? 'Hide Minimap' : 'Show Minimap'} shortcut="G">
        <Button
          size="icon"
          variant={showMinimap ? 'secondary' : 'ghost'}
          onClick={() => setShowMinimap(!showMinimap)}
          aria-label="Toggle minimap"
          aria-pressed={showMinimap}
        >
          <Map className="h-4 w-4" />
        </Button>
      </HUDTooltip>

      {isOwner ? (
        <HUDTooltip label="Map Object Editor">
          <Button
            size="icon"
            variant={editorOpen ? 'default' : 'ghost'}
            onClick={() => setEditorOpen(!editorOpen)}
            aria-label="Toggle object placement editor"
            aria-pressed={editorOpen}
          >
            <PencilRuler className="h-4 w-4" />
          </Button>
        </HUDTooltip>
      ) : null}

      <HUDTooltip label="Keyboard Shortcuts & Help" shortcut="?">
        <Button
          size="icon"
          variant={shortcutsOpen ? 'secondary' : 'ghost'}
          onClick={() => setShortcutsOpen(!shortcutsOpen)}
          aria-label="Keyboard shortcuts and help"
        >
          <HelpCircle className="h-4 w-4" />
        </Button>
      </HUDTooltip>

      <HUDTooltip label={`Profile & Avatar (${user?.name || 'You'})`}>
        <Button
          size="icon"
          variant="ghost"
          onClick={onOpenProfile}
          aria-label="Open profile and avatar settings"
        >
          <UserCog className="h-4 w-4" />
        </Button>
      </HUDTooltip>

      {/* Safe Leave Space Button */}
      {inActiveCall ? (
        <Popover open={leaveConfirmOpen} onOpenChange={setLeaveConfirmOpen}>
          <HUDTooltip label="Leave Space">
            <PopoverTrigger asChild>
              <Button size="icon" variant="destructive" aria-label="Leave space">
                <LogOut className="h-4 w-4" />
              </Button>
            </PopoverTrigger>
          </HUDTooltip>
          <PopoverContent side="top" align="end" className="w-60 space-y-2.5 p-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-100">Leave {spaceName}?</p>
              <p className="text-[11px] leading-relaxed text-slate-400">
                Your active mic, camera, or screen share will disconnect.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" className="h-7 px-2.5 text-xs" onClick={() => setLeaveConfirmOpen(false)}>
                Stay
              </Button>
              <Button size="sm" variant="destructive" className="h-7 px-2.5 text-xs" onClick={onLeave}>
                Leave Space
              </Button>
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <HUDTooltip label="Leave Space">
          <Button size="icon" variant="destructive" onClick={onLeave} aria-label="Leave space">
            <LogOut className="h-4 w-4" />
          </Button>
        </HUDTooltip>
      )}
    </div>
  )
}
