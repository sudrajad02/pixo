import { useEffect, useRef, useState, type FormEvent } from 'react'
import { MessageSquare, Send, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { eventBus } from '@/lib/eventBus'
import type { ChatMessageDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

interface ChatPanelProps {
  onSend: (scope: 'global' | 'nearby', content: string) => void
  onClose: () => void
}

function MessageList({ messages, emptyText }: { messages: ChatMessageDTO[]; emptyText: string }) {
  const selfUuid = useWorldStore((s) => s.selfUuid)
  const endRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length])

  if (messages.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
        <MessageSquare className="h-6 w-6 text-slate-600" />
        <p className="max-w-52 text-xs leading-relaxed text-slate-500">{emptyText}</p>
      </div>
    )
  }

  return (
    <div className="space-y-3 pr-2">
      {messages.map((m) => {
        const isSelf = m.sender_uuid === selfUuid
        return (
          <div key={m.id} className={`flex flex-col ${isSelf ? 'items-end' : 'items-start'}`}>
            <div className="mb-1 flex items-center gap-1.5 text-[11px] text-slate-400">
              <span className="font-medium text-slate-300">{m.sender_name}</span>
              <span className="text-slate-500">
                {new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <div
              className={`max-w-[85%] break-words rounded-2xl px-3.5 py-2 text-xs leading-relaxed ${
                isSelf
                  ? 'rounded-br-sm bg-indigo-600 text-white shadow-sm shadow-indigo-950/50'
                  : 'rounded-bl-sm border border-white/[0.06] bg-[#1a1c27] text-slate-100'
              }`}
            >
              {m.content}
            </div>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}

export function ChatPanel({ onSend, onClose }: ChatPanelProps) {
  const [draft, setDraft] = useState('')
  const scope = useWorldStore((s) => s.activeChatScope)
  const setScope = useWorldStore((s) => s.setActiveChatScope)
  const globalMessages = useWorldStore((s) => s.globalMessages)
  const nearbyMessages = useWorldStore((s) => s.nearbyMessages)
  const unreadGlobalCount = useWorldStore((s) => s.unreadGlobalCount)
  const unreadNearbyCount = useWorldStore((s) => s.unreadNearbyCount)
  const proximityPeers = useWorldStore((s) => s.proximityPeers)

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onSend(scope, text)
    setDraft('')
  }

  return (
    <aside
      aria-label="Space chat"
      className="fixed bottom-20 right-4 top-4 z-30 flex w-[calc(100vw-2rem)] flex-col rounded-2xl border border-white/[0.1] bg-[#12131b]/95 shadow-2xl shadow-black/60 backdrop-blur-xl animate-panel-right sm:w-80"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-indigo-400" />
          <h3 className="text-sm font-semibold text-slate-100">Space Chat</h3>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose} aria-label="Close chat">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <Tabs
        value={scope}
        onValueChange={(v) => setScope(v as 'global' | 'nearby')}
        className="flex flex-1 flex-col overflow-hidden p-3"
      >
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="global" className="gap-1.5">
            <span>Global</span>
            {unreadGlobalCount > 0 ? (
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-label="Unread global messages" />
            ) : null}
          </TabsTrigger>
          <TabsTrigger value="nearby" className="gap-1.5">
            <span>Nearby ({proximityPeers.length})</span>
            {unreadNearbyCount > 0 ? (
              <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" aria-label="Unread nearby messages" />
            ) : null}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="global" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full pr-1">
            <MessageList messages={globalMessages} emptyText="No global messages yet. Say hello to the office!" />
          </ScrollArea>
        </TabsContent>

        <TabsContent value="nearby" className="flex-1 overflow-hidden">
          <ScrollArea className="h-full pr-1">
            <MessageList
              messages={nearbyMessages}
              emptyText="Messages here only reach teammates within your proximity or private zone."
            />
          </ScrollArea>
        </TabsContent>
      </Tabs>

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-white/[0.08] p-3">
        <Input
          placeholder={scope === 'global' ? 'Message everyone...' : 'Message nearby peers...'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={() => eventBus.emit('input:lock', { locked: true })}
          onBlur={() => eventBus.emit('input:lock', { locked: false })}
          className="h-9 text-xs"
          aria-label="Chat message"
        />
        <Button type="submit" size="icon" className="h-9 w-9 shrink-0" aria-label="Send message">
          <Send className="h-3.5 w-3.5" />
        </Button>
      </form>
    </aside>
  )
}
