import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { spaceApi } from '@/modules/space/spaceApi'

interface UploadCustomMapModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onUploaded?: () => void
}

export function UploadCustomMapModal({ open, onOpenChange, onUploaded }: UploadCustomMapModalProps) {
  const qc = useQueryClient()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [tilemapFile, setTilemapFile] = useState<File | null>(null)
  const [tilesetFiles, setTilesetFiles] = useState<FileList | null>(null)
  const [thumbFile, setThumbFile] = useState<File | null>(null)

  const mutation = useMutation({
    mutationFn: (fd: FormData) => spaceApi.uploadCustomMap(fd),
    onSuccess: (created) => {
      void qc.invalidateQueries({ queryKey: ['maps', 'templates'] })
      toast.success(`Custom map "${created.name}" uploaded to local storage!`)
      setName('')
      setDescription('')
      setTilemapFile(null)
      setTilesetFiles(null)
      setThumbFile(null)
      onOpenChange(false)
      onUploaded?.()
    },
    onError: (err: unknown) => {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ||
        'Custom map upload failed'
      toast.error(msg)
    },
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!tilemapFile) {
      toast.error('Please select a Tiled JSON (.json / .tmj) file')
      return
    }
    const fd = new FormData()
    fd.append('name', name.trim())
    fd.append('description', description.trim())
    fd.append('tilemap', tilemapFile)
    if (tilesetFiles) {
      for (const f of Array.from(tilesetFiles)) {
        fd.append('tilesets', f)
      }
    }
    if (thumbFile) {
      fd.append('thumbnail', thumbFile)
    }
    mutation.mutate(fd)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Upload Custom Tiled Map</DialogTitle>
          <DialogDescription>
            Requires Tiled JSON layers: <code className="text-indigo-300">floor</code>,{' '}
            <code className="text-indigo-300">collisions</code>, and <code className="text-indigo-300">spawns</code>.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1">
            <Label htmlFor="cm-name">Map Name</Label>
            <Input id="cm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Design Studio" required />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-desc">Description</Label>
            <Input
              id="cm-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Custom studio floorplan"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-json">Tiled JSON File (.json / .tmj)</Label>
            <Input
              id="cm-json"
              type="file"
              accept=".json,.tmj,application/json"
              onChange={(e) => setTilemapFile(e.target.files?.[0] || null)}
              required
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-tilesets">Tileset Image(s) (.png / .jpg / .webp)</Label>
            <Input
              id="cm-tilesets"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              multiple
              onChange={(e) => setTilesetFiles(e.target.files)}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="cm-thumb">Thumbnail Preview (Optional)</Label>
            <Input
              id="cm-thumb"
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => setThumbFile(e.target.files?.[0] || null)}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Uploading...' : 'Upload Map'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
