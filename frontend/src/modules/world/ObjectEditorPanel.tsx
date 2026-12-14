import { useEffect, useState, type FormEvent } from 'react'
import { useMutation } from '@tanstack/react-query'
import { toast } from 'sonner'
import { MapPin, MonitorPlay, Orbit, Pencil, PenTool, Plus, Save, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { eventBus } from '@/lib/eventBus'
import { spaceApi, type MapObjectDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

interface ObjectEditorPanelProps {
  slug: string
  onClose: () => void
}

function ObjectTypeIcon({ type }: { type: string }) {
  if (type === 'embed') return <MonitorPlay className="h-3.5 w-3.5 text-cyan-400" />
  if (type === 'portal') return <Orbit className="h-3.5 w-3.5 text-indigo-400" />
  return <PenTool className="h-3.5 w-3.5 text-emerald-400" />
}

export function ObjectEditorPanel({ slug, onClose }: ObjectEditorPanelProps) {
  const mapObjects = useWorldStore((s) => s.mapObjects)
  const setMapObjects = useWorldStore((s) => s.setMapObjects)

  const [editingObj, setEditingObj] = useState<MapObjectDTO | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null)
  const [objectType, setObjectType] = useState<'whiteboard' | 'embed' | 'portal'>('whiteboard')
  const [label, setLabel] = useState('')
  const [tileX, setTileX] = useState(5)
  const [tileY, setTileY] = useState(5)
  const [embedUrl, setEmbedUrl] = useState('https://en.wikipedia.org/wiki/Spatial_computing')
  const [targetX, setTargetX] = useState(14)
  const [targetY, setTargetY] = useState(11)

  const lockInput = () => eventBus.emit('input:lock', { locked: true })
  const unlockInput = () => eventBus.emit('input:lock', { locked: false })

  useEffect(() => {
    eventBus.emit('editor:mode', { enabled: true })
    const unsub = eventBus.on('editor:tile_clicked', ({ tileX: tx, tileY: ty }) => {
      setTileX(tx)
      setTileY(ty)
      toast.info(`Selected tile (${tx}, ${ty})`)
    })
    return () => {
      unsub()
      eventBus.emit('editor:mode', { enabled: false })
      eventBus.emit('input:lock', { locked: false })
    }
  }, [])

  function resetForm() {
    setEditingObj(null)
    setLabel('')
  }

  function startEditing(obj: MapObjectDTO) {
    setConfirmDeleteId(null)
    setEditingObj(obj)
    const t = obj.object_type === 'embed' || obj.object_type === 'portal' ? obj.object_type : 'whiteboard'
    setObjectType(t)
    setLabel(obj.label)
    setTileX(obj.tile_x)
    setTileY(obj.tile_y)
    if (t === 'embed') {
      setEmbedUrl(String(obj.config_json?.url || ''))
    } else if (t === 'portal') {
      setTargetX(Number(obj.config_json?.targetX ?? 14))
      setTargetY(Number(obj.config_json?.targetY ?? 11))
    }
  }

  const createMut = useMutation({
    mutationFn: () => {
      const config_json: Record<string, unknown> =
        objectType === 'embed'
          ? { url: embedUrl.trim() }
          : objectType === 'portal'
            ? { targetX, targetY }
            : { boardKey: `wb-${Date.now()}` }
      return spaceApi.createObject(slug, {
        object_type: objectType,
        label: label.trim(),
        tile_x: tileX,
        tile_y: tileY,
        config_json,
      })
    },
    onSuccess: (created) => {
      const next = [...mapObjects, created]
      setMapObjects(next)
      eventBus.emit('objects:updated', { objects: next })
      resetForm()
      toast.success(`Placed "${created.label}" at (${created.tile_x}, ${created.tile_y})`)
    },
    onError: () => toast.error('Failed to place object'),
  })

  const updateMut = useMutation({
    mutationFn: () => {
      if (!editingObj) throw new Error('no editing object')
      const config_json: Record<string, unknown> =
        objectType === 'embed'
          ? { ...(editingObj.config_json || {}), url: embedUrl.trim() }
          : objectType === 'portal'
            ? { ...(editingObj.config_json || {}), targetX, targetY }
            : editingObj.config_json || {}
      return spaceApi.updateObject(slug, editingObj.id, {
        label: label.trim(),
        tile_x: tileX,
        tile_y: tileY,
        config_json,
      })
    },
    onSuccess: (updated) => {
      const next = mapObjects.map((o) => (o.id === editingObj?.id || o.id === updated.id ? updated : o))
      setMapObjects(next)
      eventBus.emit('objects:updated', { objects: next })
      resetForm()
      toast.success(`Updated "${updated.label}"`)
    },
    onError: () => toast.error('Failed to update object'),
  })

  const deleteMut = useMutation({
    mutationFn: (obj: MapObjectDTO) => spaceApi.deleteObject(slug, obj.id).then(() => obj.id),
    onSuccess: (deletedId) => {
      const next = mapObjects.filter((o) => o.id !== deletedId)
      setMapObjects(next)
      eventBus.emit('objects:updated', { objects: next })
      if (editingObj?.id === deletedId) resetForm()
      setConfirmDeleteId(null)
      toast.success('Object removed')
    },
    onError: () => toast.error('Failed to remove object'),
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!label.trim()) return
    if (editingObj) {
      updateMut.mutate()
    } else {
      createMut.mutate()
    }
  }

  return (
    <aside
      aria-label="Map object editor"
      className="fixed bottom-20 left-4 top-4 z-30 flex w-[calc(100vw-2rem)] flex-col rounded-2xl border border-indigo-500/35 bg-[#12131b]/95 shadow-2xl shadow-black/60 backdrop-blur-xl animate-panel-left sm:w-80"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-indigo-300">Map Object Editor</h3>
          <p className="text-[11px] text-slate-400">Click any tile on the map to pick coordinates</p>
        </div>
        <Button size="icon" variant="ghost" className="h-7 w-7" onClick={onClose} aria-label="Close object editor">
          <X className="h-4 w-4" />
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3 border-b border-white/[0.08] p-4">
        <div className="space-y-1">
          <Label>Type</Label>
          <Select
            value={objectType}
            onValueChange={(v) => setObjectType(v as 'whiteboard' | 'embed' | 'portal')}
            disabled={Boolean(editingObj)}
          >
            <SelectTrigger className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="whiteboard">
                <span className="inline-flex items-center gap-2">
                  <PenTool className="h-3.5 w-3.5 text-emerald-400" />
                  Collaborative Whiteboard
                </span>
              </SelectItem>
              <SelectItem value="embed">
                <span className="inline-flex items-center gap-2">
                  <MonitorPlay className="h-3.5 w-3.5 text-cyan-400" />
                  Embed Link / Doc
                </span>
              </SelectItem>
              <SelectItem value="portal">
                <span className="inline-flex items-center gap-2">
                  <Orbit className="h-3.5 w-3.5 text-indigo-400" />
                  Portal Teleport
                </span>
              </SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label htmlFor="obj-label">Label</Label>
          <Input
            id="obj-label"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onFocus={lockInput}
            onBlur={unlockInput}
            placeholder="Design Whiteboard"
            className="h-9"
            required
          />
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <Label htmlFor="obj-tile-x">Tile X</Label>
            <Input
              id="obj-tile-x"
              type="number"
              min={0}
              value={tileX}
              onChange={(e) => setTileX(Number(e.target.value))}
              onFocus={lockInput}
              onBlur={unlockInput}
              className="h-9"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="obj-tile-y">Tile Y</Label>
            <Input
              id="obj-tile-y"
              type="number"
              min={0}
              value={tileY}
              onChange={(e) => setTileY(Number(e.target.value))}
              onFocus={lockInput}
              onBlur={unlockInput}
              className="h-9"
            />
          </div>
        </div>

        {objectType === 'embed' ? (
          <div className="space-y-1">
            <Label htmlFor="obj-embed-url">Embed URL</Label>
            <Input
              id="obj-embed-url"
              value={embedUrl}
              onChange={(e) => setEmbedUrl(e.target.value)}
              onFocus={lockInput}
              onBlur={unlockInput}
              placeholder="https://youtube.com/..., Figma, Google Docs..."
              className="h-9 text-xs"
            />
          </div>
        ) : objectType === 'portal' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label htmlFor="obj-target-x">Target X</Label>
              <Input
                id="obj-target-x"
                type="number"
                min={1}
                value={targetX}
                onChange={(e) => setTargetX(Number(e.target.value))}
                onFocus={lockInput}
                onBlur={unlockInput}
                className="h-9"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="obj-target-y">Target Y</Label>
              <Input
                id="obj-target-y"
                type="number"
                min={1}
                value={targetY}
                onChange={(e) => setTargetY(Number(e.target.value))}
                onFocus={lockInput}
                onBlur={unlockInput}
                className="h-9"
              />
            </div>
          </div>
        ) : null}

        <div className="flex gap-2">
          <Button type="submit" size="sm" className="flex-1" disabled={createMut.isPending || updateMut.isPending}>
            {editingObj ? (
              <>
                <Save className="h-4 w-4" />
                {updateMut.isPending ? 'Saving...' : 'Save Changes'}
              </>
            ) : (
              <>
                <Plus className="h-4 w-4" />
                {createMut.isPending ? 'Placing...' : 'Place Object'}
              </>
            )}
          </Button>
          {editingObj ? (
            <Button type="button" size="sm" variant="outline" onClick={resetForm}>
              Cancel
            </Button>
          ) : null}
        </div>
      </form>

      <div className="flex-1 space-y-2 overflow-y-auto p-3">
        <p className="text-xs font-medium text-slate-400">Placed Objects ({mapObjects.length})</p>
        {mapObjects.map((o) => {
          const isConfirming = confirmDeleteId === o.id
          return (
            <div
              key={o.id}
              className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 text-xs transition-colors ${
                editingObj?.id === o.id
                  ? 'border-indigo-500/60 bg-indigo-500/10'
                  : 'border-white/[0.06] bg-[#1a1c27]/75'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.05]">
                  <ObjectTypeIcon type={o.object_type} />
                </span>
                <div className="min-w-0">
                  <p className="truncate font-medium text-slate-100">{o.label}</p>
                  <p className="flex items-center gap-1 text-[11px] text-slate-400">
                    <MapPin className="h-3 w-3" />
                    {o.object_type} ({o.tile_x}, {o.tile_y})
                  </p>
                </div>
              </div>

              {isConfirming ? (
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    size="sm"
                    variant="destructive"
                    className="h-7 px-2 text-[11px]"
                    disabled={deleteMut.isPending}
                    onClick={() => deleteMut.mutate(o)}
                  >
                    Delete
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7"
                    aria-label="Cancel delete"
                    onClick={() => setConfirmDeleteId(null)}
                  >
                    <X className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ) : (
                <div className="flex shrink-0 items-center gap-0.5">
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-indigo-300 hover:text-indigo-200"
                    aria-label={`Edit ${o.label}`}
                    onClick={() => startEditing(o)}
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-7 w-7 text-rose-400 hover:text-rose-300"
                    aria-label={`Delete ${o.label}`}
                    onClick={() => setConfirmDeleteId(o.id)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </aside>
  )
}
