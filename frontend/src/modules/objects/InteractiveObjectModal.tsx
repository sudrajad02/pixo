import { useEffect } from 'react'
import { MonitorPlay, PenTool } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { eventBus } from '@/lib/eventBus'
import type { PixoWSClient } from '@/lib/ws'
import { EmbedView } from '@/modules/objects/EmbedView'
import { ExcalidrawWhiteboard } from '@/modules/objects/ExcalidrawWhiteboard'
import { spaceApi, type MapObjectDTO } from '@/modules/space/spaceApi'

interface InteractiveObjectModalProps {
  slug: string
  isOwner: boolean
  object: MapObjectDTO | null
  wsClient: PixoWSClient | null
  onObjectUpdated: (updated: MapObjectDTO) => void
  onClose: () => void
}

export function InteractiveObjectModal({
  slug,
  isOwner,
  object,
  wsClient,
  onObjectUpdated,
  onClose,
}: InteractiveObjectModalProps) {
  useEffect(() => {
    eventBus.emit('input:lock', { locked: Boolean(object) })
    return () => eventBus.emit('input:lock', { locked: false })
  }, [object])

  if (!object || object.object_type === 'portal') return null

  const url = String(object.config_json?.url || '')

  return (
    <Dialog open={Boolean(object)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-5xl bg-[#12131b] p-5">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2.5 pr-8">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06]">
              {object.object_type === 'whiteboard' ? (
                <PenTool className="h-4 w-4 text-emerald-400" />
              ) : (
                <MonitorPlay className="h-4 w-4 text-cyan-400" />
              )}
            </span>
            <span className="truncate">{object.label}</span>
          </DialogTitle>
        </DialogHeader>

        {object.object_type === 'whiteboard' ? (
          <ExcalidrawWhiteboard slug={slug} objectUuid={object.id} wsClient={wsClient} />
        ) : (
          <EmbedView
            url={url}
            label={object.label}
            canEdit={isOwner}
            onSave={async ({ label, url: nextUrl }) => {
              const updated = await spaceApi.updateObject(slug, object.id, {
                label,
                config_json: {
                  ...(object.config_json || {}),
                  url: nextUrl,
                },
              })
              onObjectUpdated(updated)
            }}
          />
        )}
      </DialogContent>
    </Dialog>
  )
}
