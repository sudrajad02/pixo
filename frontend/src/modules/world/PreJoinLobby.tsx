import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Mic, MicOff, Video, VideoOff } from 'lucide-react'
import { PixoLogo } from '@/components/brand/PixoLogo'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { resolveAssetUrl } from '@/lib/utils'
import { useAuthStore } from '@/modules/auth/authStore'
import type { SpaceDetailDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

interface PreJoinLobbyProps {
  space: SpaceDetailDTO
  onBack: () => void
  onJoin: () => void
}

export function PreJoinLobby({ space, onBack, onJoin }: PreJoinLobbyProps) {
  const user = useAuthStore((s) => s.user)
  const micEnabled = useWorldStore((s) => s.micEnabled)
  const camEnabled = useWorldStore((s) => s.camEnabled)
  const audioDeviceId = useWorldStore((s) => s.audioDeviceId)
  const videoDeviceId = useWorldStore((s) => s.videoDeviceId)
  const setMediaPreferences = useWorldStore((s) => s.setMediaPreferences)

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const [audioDevices, setAudioDevices] = useState<MediaDeviceInfo[]>([])
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([])
  const [permissionNotice, setPermissionNotice] = useState('')

  useEffect(() => {
    let active = true

    async function setupPreview() {
      if (!navigator.mediaDevices?.enumerateDevices) {
        setPermissionNotice('Media devices unavailable in this browser context; you can still join muted.')
        return
      }
      try {
        const devices = await navigator.mediaDevices.enumerateDevices()
        if (!active) return
        setAudioDevices(devices.filter((d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default'))
        setVideoDevices(devices.filter((d) => d.kind === 'videoinput' && d.deviceId && d.deviceId !== 'default'))
      } catch {
        // ignore enumeration failure
      }
    }

    void setupPreview()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let cancelled = false

    async function updateStream() {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
      if (!camEnabled && !micEnabled) {
        if (videoRef.current) videoRef.current.srcObject = null
        return
      }
      if (!navigator.mediaDevices?.getUserMedia) return

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: micEnabled ? (audioDeviceId ? { deviceId: audioDeviceId } : true) : false,
          video: camEnabled ? (videoDeviceId ? { deviceId: videoDeviceId } : true) : false,
        })
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
        }
        setPermissionNotice('')
      } catch {
        setPermissionNotice('Camera/microphone permission not granted or device not found — joining with media off.')
        setMediaPreferences({ camEnabled: false, micEnabled: false })
      }
    }

    void updateStream()
    return () => {
      cancelled = true
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop())
        streamRef.current = null
      }
    }
  }, [camEnabled, micEnabled, audioDeviceId, videoDeviceId, setMediaPreferences])

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#0a0b10] bg-spatial-grid p-4">
      <Card className="w-full max-w-2xl border-white/[0.1] bg-[#12131b]/95 backdrop-blur-xl">
        <CardHeader>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <PixoLogo variant="mark" size="md" />
              <div>
                <CardTitle className="text-xl">{space.name}</CardTitle>
                <CardDescription>
                  Map: {space.map_detail.name} • {space.online_count} currently online
                </CardDescription>
              </div>
            </div>
            <Button variant="ghost" size="sm" onClick={onBack}>
              <ArrowLeft className="h-4 w-4" />
              Dashboard
            </Button>
          </div>
        </CardHeader>

        <CardContent className="grid gap-6 md:grid-cols-2">
          <div className="relative flex h-52 w-full min-w-0 items-center justify-center overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0b10]">
            {camEnabled ? (
              <video ref={videoRef} autoPlay muted playsInline className="h-full w-full -scale-x-100 object-cover" />
            ) : (
              <div className="flex flex-col items-center gap-1 pb-12 text-slate-400">
                <div
                  className="h-24 w-16 bg-no-repeat"
                  style={{
                    backgroundImage: `url(${resolveAssetUrl(`/assets/sprites/${user?.avatar_key || 'avatar_alex'}.png`)})`,
                    backgroundPosition: '0 0',
                    backgroundSize: '256px 384px',
                    imageRendering: 'pixelated',
                  }}
                />
                <span className="text-xs font-medium text-slate-300">{user?.name}</span>
              </div>
            )}

            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-2">
              <Button
                type="button"
                size="icon"
                variant={micEnabled ? 'secondary' : 'mutedDestructive'}
                aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
                onClick={() => setMediaPreferences({ micEnabled: !micEnabled })}
              >
                {micEnabled ? <Mic className="h-4 w-4 text-emerald-400" /> : <MicOff className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                size="icon"
                variant={camEnabled ? 'secondary' : 'mutedDestructive'}
                aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
                onClick={() => setMediaPreferences({ camEnabled: !camEnabled })}
              >
                {camEnabled ? <Video className="h-4 w-4 text-emerald-400" /> : <VideoOff className="h-4 w-4" />}
              </Button>
            </div>
          </div>

          <div className="min-w-0 space-y-4">
            <div className="space-y-1.5">
              <Label>Microphone</Label>
              <Select
                value={audioDeviceId || 'default'}
                onValueChange={(v) => setMediaPreferences({ audioDeviceId: v === 'default' ? '' : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Default Microphone" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default Microphone</SelectItem>
                  {audioDevices.map((d, idx) => (
                    <SelectItem key={d.deviceId || idx} value={d.deviceId || `mic-${idx}`}>
                      {d.label || `Microphone ${idx + 1}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Camera</Label>
              <Select
                value={videoDeviceId || 'default'}
                onValueChange={(v) => setMediaPreferences({ videoDeviceId: v === 'default' ? '' : v })}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Default Camera" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="default">Default Camera</SelectItem>
                  {videoDevices.map((d, idx) => (
                    <SelectItem key={d.deviceId || idx} value={d.deviceId || `cam-${idx}`}>
                      {d.label || `Camera ${idx + 1}`}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {permissionNotice ? (
              <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-200">
                {permissionNotice}
              </p>
            ) : (
              <p className="text-xs leading-relaxed text-slate-400">
                Move with <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-slate-200">WASD</kbd>{' '}
                or click any floor tile. Press{' '}
                <kbd className="rounded bg-white/[0.08] px-1.5 py-0.5 font-mono text-[11px] text-slate-200">E</kbd> near
                objects.
              </p>
            )}
          </div>
        </CardContent>

        <CardFooter className="justify-end border-t border-white/[0.08] pt-4">
          <Button size="lg" onClick={onJoin}>
            Join Space
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
