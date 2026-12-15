import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { PixoLogo } from '@/components/brand/PixoLogo'
import { Button } from '@/components/ui/button'
import { eventBus, type RemotePlayerState } from '@/lib/eventBus'
import { PixoWSClient } from '@/lib/ws'
import { ProfileModal } from '@/modules/auth/ProfileModal'
import { useAuthStore } from '@/modules/auth/authStore'
import { ChatPanel } from '@/modules/chat/ChatPanel'
import { ParticipantList } from '@/modules/chat/ParticipantList'
import { LiveKitManager } from '@/modules/media/LiveKitManager'
import { InteractiveObjectModal } from '@/modules/objects/InteractiveObjectModal'
import { spaceApi, type ChatMessageDTO, type MapObjectDTO } from '@/modules/space/spaceApi'
import { EMOTES, HUDToolbar } from '@/modules/world/HUDToolbar'
import { KeyboardShortcutsModal } from '@/modules/world/KeyboardShortcutsModal'
import { Minimap } from '@/modules/world/Minimap'
import { ObjectEditorPanel } from '@/modules/world/ObjectEditorPanel'
import { OnboardingBanner } from '@/modules/world/OnboardingBanner'
import { PreJoinLobby } from '@/modules/world/PreJoinLobby'
import { WorldCanvas } from '@/modules/world/WorldCanvas'
import { useWorldStore } from '@/modules/world/worldStore'

export function SpacePage() {
  const { slug = '' } = useParams()
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)

  const [joined, setJoined] = useState(false)
  const [wsClient, setWsClient] = useState<PixoWSClient | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const lastLocalEmoteRef = useRef<{ emoteId: string; at: number } | null>(null)

  const nearbyObject = useWorldStore((s) => s.nearbyObject)
  const activeObject = useWorldStore((s) => s.activeObject)
  const activeSidebarTab = useWorldStore((s) => s.activeSidebarTab)
  const editorOpen = useWorldStore((s) => s.editorOpen)
  const shortcutsOpen = useWorldStore((s) => s.shortcutsOpen)
  const setActiveObject = useWorldStore((s) => s.setActiveObject)
  const setActiveSidebarTab = useWorldStore((s) => s.setActiveSidebarTab)
  const setEditorOpen = useWorldStore((s) => s.setEditorOpen)
  const setShortcutsOpen = useWorldStore((s) => s.setShortcutsOpen)
  const setMediaPreferences = useWorldStore((s) => s.setMediaPreferences)
  const resetWorld = useWorldStore((s) => s.resetWorld)

  const { data: space, isLoading, isError } = useQuery({
    queryKey: ['space', slug],
    queryFn: () => spaceApi.getSpace(slug),
    enabled: Boolean(slug),
  })

  useEffect(() => {
    return () => {
      resetWorld()
    }
  }, [slug, resetWorld])

  const handleToggleMedia = useCallback(
    (next: { micEnabled?: boolean; camEnabled?: boolean; screenSharing?: boolean }) => {
      setMediaPreferences(next)
      const w = useWorldStore.getState()
      const nextMic = next.micEnabled ?? w.micEnabled
      const nextCam = next.camEnabled ?? w.camEnabled
      wsClient?.send('player_status', {
        status: user?.status || 'available',
        statusText: user?.status_text || '',
        micOn: nextMic,
        camOn: nextCam,
      })
      if (user) {
        eventBus.emit('player:status', {
          userUuid: user.id,
          status: user.status || 'available',
          statusText: user.status_text || '',
          micOn: nextMic,
          camOn: nextCam,
        })
      }
    },
    [setMediaPreferences, wsClient, user],
  )

  const handleSendEmote = useCallback(
    (emoteId: string) => {
      lastLocalEmoteRef.current = { emoteId, at: Date.now() }
      wsClient?.send('emote', { emoteId })
      if (user) {
        eventBus.emit('emote:show', { userUuid: user.id, emoteId })
      }
    },
    [wsClient, user],
  )

  const spaceSlug = space?.slug
  const spaceObjectsRef = useRef<MapObjectDTO[]>([])
  useEffect(() => {
    spaceObjectsRef.current = space?.map_detail.objects || []
  }, [space])

  useEffect(() => {
    if (!joined || !spaceSlug) return

    const client = new PixoWSClient(spaceSlug)
    setWsClient(client)

    void spaceApi
      .listMessages(spaceSlug, 50)
      .then((msgs) => useWorldStore.getState().setGlobalHistory(msgs))
      .catch(() => {})

    const unsubStatus = client.onStatus((st) => {
      useWorldStore.getState().setWsStatus(st)
      if (st === 'connected') {
        const curUser = useAuthStore.getState().user
        const w = useWorldStore.getState()
        client.send('player_status', {
          status: curUser?.status || 'available',
          statusText: curUser?.status_text || '',
          micOn: w.micEnabled,
          camOn: w.camEnabled,
        })
      }
    })

    const unsubMsg = client.onMessage((env) => {
      const store = useWorldStore.getState()
      switch (env.type) {
        case 'room_state': {
          const p = env.payload as { selfUuid: string; players: RemotePlayerState[] }
          const objs = spaceObjectsRef.current
          store.setRoomSnapshot(p.selfUuid, p.players, objs)
          eventBus.emit('room:snapshot', {
            selfUuid: p.selfUuid,
            players: p.players,
            objects: objs,
          })
          break
        }
        case 'player_joined': {
          const p = env.payload as RemotePlayerState
          store.upsertParticipant(p)
          eventBus.emit('player:joined', p)
          break
        }
        case 'player_left': {
          const p = env.payload as { userUuid: string }
          store.removeParticipant(p.userUuid)
          eventBus.emit('player:left', p)
          break
        }
        case 'players_delta': {
          const p = env.payload as {
            updates: Array<{ userUuid: string; x: number; y: number; dir: string; moving: boolean; zoneId: string }>
          }
          for (const u of p.updates) {
            store.updateParticipantPosZone(u.userUuid, u.x, u.y, u.zoneId)
          }
          eventBus.emit('players:delta', p)
          break
        }
        case 'player_status_update': {
          const p = env.payload as {
            userUuid: string
            status: string
            statusText: string
            micOn: boolean
            camOn: boolean
          }
          store.updateParticipantStatus(p.userUuid, p.status, p.statusText, p.micOn, p.camOn)
          eventBus.emit('player:status', p)
          break
        }
        case 'player_profile_update': {
          const p = env.payload as {
            userUuid: string
            name: string
            avatarKey: string
            avatarUrl: string
            status: string
            statusText: string
          }
          store.updateParticipantProfile(p.userUuid, {
            name: p.name,
            avatarKey: p.avatarKey,
            avatarUrl: p.avatarUrl,
            status: p.status,
            statusText: p.statusText,
          })
          const authState = useAuthStore.getState()
          if (authState.user && authState.user.id === p.userUuid) {
            authState.setUser({
              ...authState.user,
              name: p.name,
              avatar_key: p.avatarKey,
              avatar_url: p.avatarUrl,
              status: (p.status as 'available' | 'busy' | 'away') || authState.user.status,
              status_text: p.statusText,
            })
          }
          eventBus.emit('player:profile', p)
          break
        }
        case 'proximity_update': {
          const p = env.payload as { peerUuids: string[]; activeZoneId: string }
          store.setProximityPeers(p.peerUuids || [], p.activeZoneId || '')
          break
        }
        case 'chat_message': {
          const p = env.payload as {
            id: string
            senderUuid: string
            senderName: string
            scope: 'global' | 'nearby'
            zoneId?: string
            content: string
            createdAt: string
          }
          const msg: ChatMessageDTO = {
            id: p.id,
            sender_uuid: p.senderUuid,
            sender_name: p.senderName,
            scope: p.scope,
            zone_id: p.zoneId,
            content: p.content,
            created_at: p.createdAt,
          }
          store.appendChatMessage(msg)
          break
        }
        case 'emote_broadcast': {
          const p = env.payload as { userUuid: string; emoteId: string }
          const curUserId = useAuthStore.getState().user?.id
          const last = lastLocalEmoteRef.current
          // Skip redundant self-echo within 1s so local optimistic emote never restarts mid-pop
          if (
            curUserId &&
            p.userUuid === curUserId &&
            last &&
            last.emoteId === p.emoteId &&
            Date.now() - last.at < 1000
          ) {
            break
          }
          eventBus.emit('emote:show', p)
          break
        }
        case 'map_objects_updated': {
          const p = env.payload as { objects: MapObjectDTO[] }
          const nextObjs = p.objects || []
          store.setMapObjects(nextObjs)
          if (store.activeObject) {
            const refreshed =
              nextObjs.find((o) => o.id === store.activeObject?.id) ||
              nextObjs.find(
                (o) =>
                  o.tile_x === store.activeObject?.tile_x &&
                  o.tile_y === store.activeObject?.tile_y &&
                  o.object_type === store.activeObject?.object_type,
              )
            if (refreshed) {
              store.setActiveObject(refreshed)
            }
          }
          eventBus.emit('objects:updated', { objects: nextObjs })
          break
        }
      }
    })

    void client.connect()

    return () => {
      unsubStatus()
      unsubMsg()
      client.disconnect()
      setWsClient(null)
    }
  }, [joined, spaceSlug])

  // Global in-world keyboard shortcuts (disabled while typing in inputs or modal dialogs)
  useEffect(() => {
    if (!joined) return

    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return

      const el = document.activeElement
      const typing =
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        (el instanceof HTMLElement && el.isContentEditable)
      if (typing) return

      const store = useWorldStore.getState()
      if (profileOpen || store.activeObject || store.spotlightOpen) return

      if (e.key === 'Escape') {
        if (store.shortcutsOpen) {
          store.setShortcutsOpen(false)
        } else if (store.activeSidebarTab) {
          store.setActiveSidebarTab(null)
        } else if (store.editorOpen) {
          store.setEditorOpen(false)
        }
        return
      }

      if (e.key === '?') {
        e.preventDefault()
        store.setShortcutsOpen(!store.shortcutsOpen)
        return
      }

      if (store.shortcutsOpen) return

      const lower = e.key.toLowerCase()
      if (lower === 'm') {
        e.preventDefault()
        handleToggleMedia({ micEnabled: !store.micEnabled })
      } else if (lower === 'v') {
        e.preventDefault()
        handleToggleMedia({ camEnabled: !store.camEnabled })
      } else if (lower === 'c') {
        e.preventDefault()
        store.setActiveSidebarTab(store.activeSidebarTab === 'chat' ? null : 'chat')
      } else if (lower === 'p') {
        e.preventDefault()
        store.setActiveSidebarTab(store.activeSidebarTab === 'participants' ? null : 'participants')
      } else if (lower === 'g') {
        e.preventDefault()
        store.setShowMinimap(!store.showMinimap)
      } else if (e.key >= '1' && e.key <= '6') {
        const idx = Number(e.key) - 1
        const em = EMOTES[idx]
        if (em) {
          e.preventDefault()
          handleSendEmote(em.id)
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [joined, profileOpen, handleToggleMedia, handleSendEmote])

  if (isLoading) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0a0b10] bg-spatial-grid text-slate-300">
        <PixoLogo variant="mark" size="lg" animated />
        <span className="text-sm text-slate-400">Loading space...</span>
      </div>
    )
  }

  if (isError || !space) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0a0b10] bg-spatial-grid text-slate-200">
        <PixoLogo variant="mark" size="lg" />
        <p className="text-lg font-semibold">Space not found</p>
        <Button onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
      </div>
    )
  }

  if (!joined) {
    return (
      <PreJoinLobby
        space={space}
        onBack={() => navigate('/dashboard')}
        onJoin={() => setJoined(true)}
      />
    )
  }

  function handleLeave() {
    wsClient?.disconnect()
    resetWorld()
    navigate('/dashboard')
  }

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a0b10] bg-spatial-grid">
      {wsClient ? <WorldCanvas mapDetail={space.map_detail} wsClient={wsClient} /> : null}

      <LiveKitManager slug={space.slug} />

      <OnboardingBanner />

      {nearbyObject ? (
        <div className="fixed bottom-20 left-1/2 z-30 -translate-x-1/2 animate-fade-up">
          <button
            type="button"
            onClick={() => eventBus.emit('object:interact', { object: nearbyObject })}
            className="flex items-center gap-2 rounded-full border border-emerald-500/40 bg-[#12131b]/95 px-4 py-1.5 text-xs font-medium text-emerald-200 shadow-xl shadow-black/50 backdrop-blur-md transition hover:border-emerald-400/70 hover:bg-[#1a1c27] cursor-pointer"
          >
            <span>
              Press <kbd className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-emerald-300">E</kbd> to open{' '}
              <strong>{nearbyObject.label}</strong>
            </span>
          </button>
        </div>
      ) : null}

      <Minimap mapDetail={space.map_detail} />

      {activeSidebarTab === 'chat' ? (
        <ChatPanel
          onSend={(scope, content) => {
            if (!wsClient) {
              toast.error('Not connected')
              return
            }
            wsClient.send('chat_send', { scope, content })
          }}
          onClose={() => setActiveSidebarTab(null)}
        />
      ) : activeSidebarTab === 'participants' ? (
        <ParticipantList onClose={() => setActiveSidebarTab(null)} />
      ) : null}

      {editorOpen && space.is_owner ? (
        <ObjectEditorPanel slug={space.slug} onClose={() => setEditorOpen(false)} />
      ) : null}

      <HUDToolbar
        spaceName={space.name}
        inviteCode={space.invite_code}
        isOwner={space.is_owner}
        onToggleMedia={handleToggleMedia}
        onSendEmote={handleSendEmote}
        onOpenProfile={() => setProfileOpen(true)}
        onLeave={handleLeave}
      />

      <KeyboardShortcutsModal open={shortcutsOpen} onOpenChange={setShortcutsOpen} />

      <InteractiveObjectModal
        slug={space.slug}
        isOwner={space.is_owner}
        object={activeObject}
        wsClient={wsClient}
        onObjectUpdated={(updated) => {
          const cur = useWorldStore.getState().mapObjects
          const next = cur.some((o) => o.id === updated.id)
            ? cur.map((o) => (o.id === updated.id ? updated : o))
            : cur.map((o) =>
                o.tile_x === updated.tile_x && o.tile_y === updated.tile_y && o.object_type === updated.object_type
                  ? updated
                  : o,
              )
          useWorldStore.getState().setMapObjects(next)
          setActiveObject(updated)
          eventBus.emit('objects:updated', { objects: next })
        }}
        onClose={() => setActiveObject(null)}
      />

      <ProfileModal
        open={profileOpen}
        onOpenChange={setProfileOpen}
        onProfileSynced={(status, statusText) => {
          const w = useWorldStore.getState()
          wsClient?.send('player_status', {
            status,
            statusText,
            micOn: w.micEnabled,
            camOn: w.camEnabled,
          })
        }}
      />
    </div>
  )
}
