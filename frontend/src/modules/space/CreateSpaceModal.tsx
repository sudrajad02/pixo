import { useEffect, useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MapTemplatePicker } from '@/modules/space/MapTemplatePicker'
import { spaceApi } from '@/modules/space/spaceApi'

interface CreateSpaceModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onOpenCustomUpload: () => void
  onCreated: (slug: string) => void
}

export function CreateSpaceModal({ open, onOpenChange, onOpenCustomUpload, onCreated }: CreateSpaceModalProps) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [mapUuid, setMapUuid] = useState('')

  const { data: maps = [] } = useQuery({
    queryKey: ['maps', 'templates'],
    queryFn: () => spaceApi.listTemplates(true),
    enabled: open,
  })

  useEffect(() => {
    if (maps.length > 0 && !mapUuid) {
      setMapUuid(maps[0].id)
    }
  }, [maps, mapUuid])

  const mutation = useMutation({
    mutationFn: spaceApi.createSpace,
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['spaces'] })
      toast.success(`Space "${created.name}" created!`)
      setName('')
      onOpenChange(false)
      onCreated(created.slug)
    },
    onError: () => {
      toast.error('Failed to create space')
    },
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!mapUuid) {
      toast.error('Please select a map template')
      return
    }
    mutation.mutate({ name: name.trim(), map_uuid: mapUuid })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>Create Virtual Space</DialogTitle>
          <DialogDescription>Choose a ready-made template map or upload your own Tiled JSON map.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="space-name">Space Name</Label>
            <Input
              id="space-name"
              placeholder="Acme Engineering HQ"
              value={name}
              onChange={(e) => setName(e.target.value)}
              minLength={2}
              required
            />
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Select Map</Label>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => {
                  onOpenChange(false)
                  onOpenCustomUpload()
                }}
              >
                <Upload className="h-3.5 w-3.5" />
                Upload Custom Map
              </Button>
            </div>
            <MapTemplatePicker maps={maps} selectedId={mapUuid} onSelect={setMapUuid} />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Creating...' : 'Create & Enter'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
