import { useState, type FormEvent } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { spaceApi } from '@/modules/space/spaceApi'

interface JoinByCodeModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onJoined: (slug: string) => void
}

export function JoinByCodeModal({ open, onOpenChange, onJoined }: JoinByCodeModalProps) {
  const qc = useQueryClient()
  const [code, setCode] = useState('')

  const mutation = useMutation({
    mutationFn: (inviteCode: string) => spaceApi.joinByCode(inviteCode),
    onSuccess: (sp) => {
      void qc.invalidateQueries({ queryKey: ['spaces'] })
      toast.success(`Joined "${sp.name}"`)
      setCode('')
      onOpenChange(false)
      onJoined(sp.slug)
    },
    onError: () => {
      toast.error('Invalid invite code')
    },
  })

  function handleSubmit(e: FormEvent) {
    e.preventDefault()
    const trimmed = code.trim().toUpperCase()
    if (!trimmed) return
    mutation.mutate(trimmed)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Join by Invite Code</DialogTitle>
          <DialogDescription>Enter the 8-character invite code shared by your teammate.</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="invite-code">Invite Code</Label>
            <Input
              id="invite-code"
              placeholder="A1B2C3D4"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              className="font-mono uppercase tracking-widest"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending ? 'Joining...' : 'Join Space'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
