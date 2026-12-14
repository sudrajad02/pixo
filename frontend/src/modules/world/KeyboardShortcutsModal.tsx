import { useEffect } from 'react'
import { Keyboard } from 'lucide-react'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { eventBus } from '@/lib/eventBus'

interface KeyboardShortcutsModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

const GROUPS = [
  {
    title: 'Navigation & World',
    items: [
      { keys: ['W', 'A', 'S', 'D'], desc: 'Move around the office (or Arrow keys)' },
      { keys: ['Click'], desc: 'Click or tap any walkable tile to auto-walk' },
      { keys: ['Scroll'], desc: 'Zoom camera in / out' },
      { keys: ['E'], desc: 'Interact with nearby whiteboard, embed, or portal' },
    ],
  },
  {
    title: 'Audio, Video & Emotes',
    items: [
      { keys: ['M'], desc: 'Toggle microphone mute' },
      { keys: ['V'], desc: 'Toggle camera on / off' },
      { keys: ['1', '–', '6'], desc: 'Quick-send emotes (👋 👍 👏 🎉 ☕ 🔥)' },
    ],
  },
  {
    title: 'Interface Panels',
    items: [
      { keys: ['C'], desc: 'Toggle Space Chat sidebar' },
      { keys: ['P'], desc: 'Toggle Online Participants list' },
      { keys: ['G'], desc: 'Toggle Minimap & zoom bar' },
      { keys: ['?'], desc: 'Open or close this shortcuts guide' },
      { keys: ['Esc'], desc: 'Close active sidebar or overlay' },
    ],
  },
]

export function KeyboardShortcutsModal({ open, onOpenChange }: KeyboardShortcutsModalProps) {
  useEffect(() => {
    eventBus.emit('input:lock', { locked: open })
    return () => eventBus.emit('input:lock', { locked: false })
  }, [open])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg bg-[#12131b]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-indigo-400" />
            <span>Controls & Keyboard Shortcuts</span>
          </DialogTitle>
          <DialogDescription>Navigate Pixo faster with mouse, touch, or keyboard.</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {GROUPS.map((group) => (
            <div key={group.title} className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">{group.title}</p>
              <div className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-[#1a1c27]/70">
                {group.items.map((item) => (
                  <div key={item.desc} className="flex items-center justify-between gap-3 px-3 py-2 text-xs">
                    <span className="text-slate-300">{item.desc}</span>
                    <div className="flex shrink-0 items-center gap-1">
                      {item.keys.map((k, idx) =>
                        k === '–' ? (
                          <span key={idx} className="text-slate-500">
                            –
                          </span>
                        ) : (
                          <kbd
                            key={k}
                            className="rounded-md border border-white/[0.12] bg-[#0d0e15] px-1.5 py-0.5 font-mono text-[11px] text-slate-200"
                          >
                            {k}
                          </kbd>
                        ),
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  )
}
