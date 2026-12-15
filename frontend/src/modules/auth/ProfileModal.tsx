import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { toast } from 'sonner'
import { Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { eventBus } from '@/lib/eventBus'
import { cn, resolveAssetUrl } from '@/lib/utils'
import { authApi } from '@/modules/auth/authApi'
import { useAuthStore, type PresenceStatus, type UserDTO } from '@/modules/auth/authStore'
import { useWorldStore } from '@/modules/world/worldStore'

const PRESET_AVATARS = [
  { key: 'avatar_alex', label: 'Alex', color: 'Blue' },
  { key: 'avatar_maya', label: 'Maya', color: 'Pink' },
  { key: 'avatar_kai', label: 'Kai', color: 'Emerald' },
  { key: 'avatar_luna', label: 'Luna', color: 'Amber' },
  { key: 'avatar_leo', label: 'Leo', color: 'Crimson' },
  { key: 'avatar_zoe', label: 'Zoe', color: 'Violet' },
  { key: 'avatar_omar', label: 'Omar', color: 'Olive' },
  { key: 'avatar_hana', label: 'Hana', color: 'Coral' },
  { key: 'avatar_rio', label: 'Rio', color: 'Cyan' },
  { key: 'avatar_nina', label: 'Nina', color: 'Terracotta' },
]

interface ProfileModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onProfileSynced?: (status: PresenceStatus, statusText: string) => void
}

export function ProfileModal({ open, onOpenChange, onProfileSynced }: ProfileModalProps) {
  const user = useAuthStore((s) => s.user)
  const setUser = useAuthStore((s) => s.setUser)

  const [name, setName] = useState(user?.name || '')
  const [avatarKey, setAvatarKey] = useState(user?.avatar_key || 'avatar_alex')
  const [status, setStatus] = useState<PresenceStatus>(user?.status || 'available')
  const [statusText, setStatusText] = useState(user?.status_text || '')
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)

  useEffect(() => {
    eventBus.emit('input:lock', { locked: open })
    if (open) {
      const cur = useAuthStore.getState().user
      if (cur) {
        setName(cur.name)
        setAvatarKey(cur.avatar_key || 'avatar_alex')
        setStatus(cur.status || 'available')
        setStatusText(cur.status_text || '')
      }
    }
    return () => eventBus.emit('input:lock', { locked: false })
  }, [open])

  function applyLocalProfileUpdate(updated: UserDTO) {
    setUser(updated)
    useWorldStore.getState().updateParticipantProfile(updated.id, {
      name: updated.name,
      avatarKey: updated.avatar_key,
      avatarUrl: updated.avatar_url,
      status: updated.status,
      statusText: updated.status_text,
    })
    eventBus.emit('player:profile', {
      userUuid: updated.id,
      name: updated.name,
      avatarKey: updated.avatar_key,
      avatarUrl: updated.avatar_url,
      status: updated.status,
      statusText: updated.status_text,
    })
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    try {
      const updated = await authApi.updateProfile({
        name: name.trim(),
        avatar_key: avatarKey,
        status,
        status_text: statusText.trim(),
      })
      applyLocalProfileUpdate(updated)
      onProfileSynced?.(updated.status, updated.status_text)
      toast.success('Profile updated')
      onOpenChange(false)
    } catch {
      toast.error('Failed to update profile')
    } finally {
      setSaving(false)
    }
  }

  async function handleAvatarUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setUploading(true)
    try {
      const updated = await authApi.uploadAvatar(file)
      applyLocalProfileUpdate(updated)
      toast.success('Profile photo uploaded')
    } catch {
      toast.error('Upload failed (max 2MB PNG/JPEG/WebP)')
    } finally {
      setUploading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Profile & Avatar</DialogTitle>
          <DialogDescription>Customize your 2D character sprite, display name, and status.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4 rounded-xl border border-white/[0.08] bg-[#0d0e15] p-3">
            {user?.avatar_url ? (
              <img
                src={resolveAssetUrl(user.avatar_url)}
                alt={user.name}
                className="h-12 w-12 rounded-full object-cover ring-2 ring-indigo-500/40"
              />
            ) : (
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-600/30 text-lg font-bold text-indigo-300">
                {(name || 'U')[0].toUpperCase()}
              </div>
            )}
            <div className="flex-1">
              <p className="text-sm font-medium text-slate-200">{user?.email}</p>
              <label className="mt-1 inline-flex cursor-pointer items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300">
                <Upload className="h-3.5 w-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload avatar photo'}</span>
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={handleAvatarUpload} />
              </label>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="profile-name">Display Name</Label>
            <Input id="profile-name" value={name} onChange={(e) => setName(e.target.value)} minLength={2} required />
          </div>

          <div className="space-y-1.5">
            <Label>2D Character Sprite</Label>
            <div className="grid grid-cols-5 gap-2">
              {PRESET_AVATARS.map((av) => (
                <button
                  key={av.key}
                  type="button"
                  onClick={() => setAvatarKey(av.key)}
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-lg border p-2 transition cursor-pointer',
                    avatarKey === av.key
                      ? 'border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/50'
                      : 'border-white/[0.08] bg-[#0d0e15] hover:border-white/[0.18]',
                  )}
                >
                  <div
                    className="h-12 w-8 bg-no-repeat"
                    style={{
                      backgroundImage: `url(${resolveAssetUrl(`/assets/sprites/${av.key}.png`)})`,
                      backgroundPosition: '0 0',
                      backgroundSize: '128px 192px',
                      imageRendering: 'pixelated',
                    }}
                  />
                  <span className="text-xs font-medium text-slate-200">{av.label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <Select value={status} onValueChange={(v) => setStatus(v as PresenceStatus)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="available">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-emerald-400" />
                      Available
                    </span>
                  </SelectItem>
                  <SelectItem value="busy">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-rose-500" />
                      Busy
                    </span>
                  </SelectItem>
                  <SelectItem value="away">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                      Away
                    </span>
                  </SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="status-text">Status Note</Label>
              <Input
                id="status-text"
                placeholder="In deep focus..."
                value={statusText}
                onChange={(e) => setStatusText(e.target.value)}
                maxLength={140}
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Changes'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
