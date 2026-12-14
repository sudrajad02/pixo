import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MapTemplatePicker } from '@/modules/space/MapTemplatePicker'
import { spaceApi, type SpaceDTO } from '@/modules/space/spaceApi'

interface EditSpaceModalProps {
  space: SpaceDTO | null
  onClose: () => void
}

export function EditSpaceModal({ space, onClose }: EditSpaceModalProps) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [mapUuid, setMapUuid] = useState('')

  const { data: maps = [] } = useQuery({
    queryKey: ['maps', 'templates'],
    queryFn: () => spaceApi.listTemplates(true),
    enabled: Boolean(space),
  })

  useEffect(() => {
    if (space) {
      setName(space.name)
      setMapUuid(space.map.id)
    }
  }, [space])

  const updateMut = useMutation({
    mutationFn: (payload: { slug: string; name: string; map_uuid: string }) =>
      spaceApi.updateSpace(payload.slug, { name: payload.name, map_uuid: payload.map_uuid }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['spaces'] })
      toast.success('Space updated')
      onClose()
    },
    onError: () => toast.error('Failed to update space'),
  })

  const deleteMut = useMutation({
    mutationFn: (slug: string) => spaceApi.deleteSpace(slug),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['spaces'] })
      toast.success('Space deleted')
      onClose()
    },
    onError: () => toast.error('Failed to delete space'),
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!space) return
    updateMut.mutate({ slug: space.slug, name: name.trim(), map_uuid: mapUuid })
  }

  return (
    <Dialog open={Boolean(space)} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Space Settings</DialogTitle>
          <DialogDescription>Rename this space, switch its map, or delete it.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-space-name">Space Name</Label>
            <Input id="edit-space-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} required />
          </div>

          <div className="space-y-2">
            <Label>Map</Label>
            <MapTemplatePicker maps={maps} selectedId={mapUuid} onSelect={setMapUuid} />
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={deleteMut.isPending}
              onClick={() => space && deleteMut.mutate(space.slug)}
            >
              <Trash2 className="h-4 w-4" />
              Delete Space
            </Button>

            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="submit" disabled={updateMut.isPending}>
                {updateMut.isPending ? 'Saving...' : 'Save Changes'}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
