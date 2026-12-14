import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  Room,
  RoomEvent,
  Track,
  type LocalParticipant,
  type LocalTrackPublication,
  type RemoteParticipant,
  type RemoteTrackPublication,
} from 'livekit-client'
import { toast } from 'sonner'
import { spaceApi } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'
import { ProximityVideoBar } from '@/modules/media/ProximityVideoBar'
import { SpotlightView } from '@/modules/media/SpotlightView'

export interface PeerTrackBundle {
  identity: string
  name: string
  avatarKey?: string
  avatarUrl?: string
  videoTrack: Track | null
  audioTrack: Track | null
  screenTrack: Track | null
  isLocal?: boolean
  isSpeaking?: boolean
}

interface LiveKitManagerProps {
  slug: string
  children?: ReactNode
}

export function LiveKitManager({ slug }: LiveKitManagerProps) {
  const roomRef = useRef<Room | null>(null)
  const [connected, setConnected] = useState(false)
  const [mediaConfigured, setMediaConfigured] = useState(true)
  const [tick, setTick] = useState(0)

  const proximityPeers = useWorldStore((s) => s.proximityPeers)
  const speakingUuids = useWorldStore((s) => s.speakingUuids)
  const micEnabled = useWorldStore((s) => s.micEnabled)
  const camEnabled = useWorldStore((s) => s.camEnabled)
  const screenSharing = useWorldStore((s) => s.screenSharing)
  const audioDeviceId = useWorldStore((s) => s.audioDeviceId)
  const videoDeviceId = useWorldStore((s) => s.videoDeviceId)
  const participants = useWorldStore((s) => s.participants)
  const selfUuid = useWorldStore((s) => s.selfUuid)
  const spotlightOpen = useWorldStore((s) => s.spotlightOpen)
  const setSpotlightOpen = useWorldStore((s) => s.setSpotlightOpen)
  const setMediaPreferences = useWorldStore((s) => s.setMediaPreferences)

  // Connect to LiveKit SFU with autoSubscribe: false
  useEffect(() => {
    let cancelled = false
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    })
    roomRef.current = room

    const bump = () => setTick((t) => t + 1)
    const handleLocalTrackUnpublished = (pub: LocalTrackPublication) => {
      if (pub.source === Track.Source.ScreenShare) {
        useWorldStore.getState().setMediaPreferences({ screenSharing: false })
      } else if (pub.source === Track.Source.Camera) {
        useWorldStore.getState().setMediaPreferences({ camEnabled: false })
      } else if (pub.source === Track.Source.Microphone) {
        useWorldStore.getState().setMediaPreferences({ micEnabled: false })
      }
      bump()
    }

    room
      .on(RoomEvent.ParticipantConnected, bump)
      .on(RoomEvent.ParticipantDisconnected, bump)
      .on(RoomEvent.TrackPublished, bump)
      .on(RoomEvent.TrackUnpublished, bump)
      .on(RoomEvent.TrackSubscribed, bump)
      .on(RoomEvent.TrackUnsubscribed, bump)
      .on(RoomEvent.TrackMuted, bump)
      .on(RoomEvent.TrackUnmuted, bump)
      .on(RoomEvent.LocalTrackPublished, bump)
      .on(RoomEvent.LocalTrackUnpublished, handleLocalTrackUnpublished)
      .on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        useWorldStore.getState().setSpeakingUuids(speakers.map((sp) => sp.identity))
      })

    async function init() {
      try {
        const tokenResp = await spaceApi.getMediaToken(slug)
        if (cancelled) return
        await room.connect(tokenResp.url, tokenResp.token, { autoSubscribe: false })
        if (cancelled) {
          await room.disconnect()
          return
        }
        setConnected(true)
        setMediaConfigured(true)
        bump()
      } catch (err: unknown) {
        if (cancelled) return
        const code = (err as { response?: { data?: { error?: { code?: string } } } })?.response?.data?.error?.code
        if (code === 'LIVEKIT_NOT_CONFIGURED') {
          setMediaConfigured(false)
        } else {
          toast.error('LiveKit connection unavailable; continuing in 2D mode')
        }
      }
    }

    void init()

    return () => {
      cancelled = true
      setConnected(false)
      void room.disconnect()
      roomRef.current = null
    }
  }, [slug])

  // Selective Track Subscription driven by server proximity_update
  useEffect(() => {
    const room = roomRef.current
    if (!room || !connected) return
    const peerSet = new Set(proximityPeers)

    for (const remote of room.remoteParticipants.values()) {
      const shouldSub = peerSet.has(remote.identity)
      for (const pub of remote.trackPublications.values()) {
        const remotePub = pub as RemoteTrackPublication
        if (remotePub.isDesired !== shouldSub) {
          remotePub.setSubscribed(shouldSub)
        }
      }
    }
  }, [proximityPeers, connected, tick])

  // Sync local mic/cam/screen share state
  useEffect(() => {
    const room = roomRef.current
    if (!room || !connected) return

    void room.localParticipant
      .setMicrophoneEnabled(micEnabled, audioDeviceId ? { deviceId: audioDeviceId } : undefined)
      .then(() => setTick((t) => t + 1))
      .catch(() => {
        if (micEnabled) {
          setMediaPreferences({ micEnabled: false })
        }
      })
  }, [micEnabled, audioDeviceId, connected, setMediaPreferences])

  useEffect(() => {
    const room = roomRef.current
    if (!room || !connected) return

    void room.localParticipant
      .setCameraEnabled(camEnabled, videoDeviceId ? { deviceId: videoDeviceId } : undefined)
      .then(() => setTick((t) => t + 1))
      .catch(() => {
        if (camEnabled) {
          setMediaPreferences({ camEnabled: false })
        }
      })
  }, [camEnabled, videoDeviceId, connected, setMediaPreferences])

  useEffect(() => {
    const room = roomRef.current
    if (!room || !connected) return

    void room.localParticipant
      .setScreenShareEnabled(screenSharing)
      .then(() => setTick((t) => t + 1))
      .catch(() => {
        if (screenSharing) {
          setMediaPreferences({ screenSharing: false })
        }
      })
  }, [screenSharing, connected, setMediaPreferences])

  const bundles: PeerTrackBundle[] = []
  const speakingSet = new Set(speakingUuids)
  const room = roomRef.current

  if (room && connected) {
    const lp: LocalParticipant = room.localParticipant
    const camPub = lp.getTrackPublication(Track.Source.Camera)
    const screenPub = lp.getTrackPublication(Track.Source.ScreenShare)
    const localVideo = camEnabled && camPub && !camPub.isMuted ? camPub.track ?? null : null
    const localScreen = screenSharing && screenPub && !screenPub.isMuted ? screenPub.track ?? null : null
    const selfId = selfUuid || lp.identity
    const selfP = participants[selfUuid || '']
    if (localVideo || localScreen || camEnabled || micEnabled) {
      bundles.push({
        identity: selfId,
        name: `${selfP?.name || 'You'} (You)`,
        avatarKey: selfP?.avatarKey,
        avatarUrl: selfP?.avatarUrl,
        videoTrack: localVideo,
        audioTrack: null,
        screenTrack: localScreen,
        isLocal: true,
        isSpeaking: speakingSet.has(lp.identity) || speakingSet.has(selfId),
      })
    }

    const peerSet = new Set(proximityPeers)
    for (const remote of room.remoteParticipants.values()) {
      if (!peerSet.has(remote.identity)) continue
      const r: RemoteParticipant = remote
      const vPub = r.getTrackPublication(Track.Source.Camera)
      const aPub = r.getTrackPublication(Track.Source.Microphone)
      const sPub = r.getTrackPublication(Track.Source.ScreenShare)
      const rp = participants[r.identity]
      bundles.push({
        identity: r.identity,
        name: rp?.name || r.name || 'Teammate',
        avatarKey: rp?.avatarKey,
        avatarUrl: rp?.avatarUrl,
        videoTrack: vPub?.isSubscribed && !vPub.isMuted ? vPub.track ?? null : null,
        audioTrack: aPub?.isSubscribed && !aPub.isMuted ? aPub.track ?? null : null,
        screenTrack: sPub?.isSubscribed && !sPub.isMuted ? sPub.track ?? null : null,
        isSpeaking: speakingSet.has(r.identity),
      })
    }
  } else {
    // Even without a live SFU, show connected proximity peer bubbles when nearby
    for (const pid of proximityPeers) {
      const p = participants[pid]
      if (!p) continue
      bundles.push({
        identity: p.userUuid,
        name: p.name,
        avatarKey: p.avatarKey,
        avatarUrl: p.avatarUrl,
        videoTrack: null,
        audioTrack: null,
        screenTrack: null,
        isSpeaking: false,
      })
    }
  }

  return (
    <>
      <ProximityVideoBar
        bundles={bundles}
        mediaConfigured={mediaConfigured}
        onExpand={() => setSpotlightOpen(true)}
      />
      <SpotlightView open={spotlightOpen} onOpenChange={setSpotlightOpen} bundles={bundles} />
    </>
  )
}
