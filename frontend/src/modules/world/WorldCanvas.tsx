import { useEffect, useRef } from 'react'
import { createPixoGame } from '@/game/config'
import type { WorldScene } from '@/game/scenes/WorldScene'
import { eventBus } from '@/lib/eventBus'
import type { PixoWSClient } from '@/lib/ws'
import { useAuthStore } from '@/modules/auth/authStore'
import type { MapDetailDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

interface WorldCanvasProps {
  mapDetail: MapDetailDTO
  wsClient: PixoWSClient
}

export function WorldCanvas({ mapDetail, wsClient }: WorldCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const user = useAuthStore((s) => s.user)
  const micEnabled = useWorldStore((s) => s.micEnabled)

  useEffect(() => {
    const el = containerRef.current
    if (!el || !user) return

    const game = createPixoGame(el, {
      mapDetail,
      selfUser: {
        uuid: user.id,
        name: user.name,
        avatarKey: user.avatar_key || 'avatar_alex',
        status: user.status || 'available',
        micOn: micEnabled,
      },
    })

    const unsubMove = eventBus.on('local:move', (payload) => {
      wsClient.send('player_move', payload)
      if (user) {
        useWorldStore.getState().updateParticipantPosZone(user.id, payload.x, payload.y, payload.zoneId)
      }
    })

    const unsubZone = eventBus.on('zone:changed', ({ zoneId, zoneName }) => {
      useWorldStore.getState().setActiveZone(zoneId, zoneName)
    })

    const unsubNearby = eventBus.on('object:nearby', ({ object }) => {
      useWorldStore.getState().setNearbyObject(object)
    })

    const unsubInteract = eventBus.on('object:interact', ({ object }) => {
      if (object.object_type !== 'portal') {
        useWorldStore.getState().setActiveObject(object)
      }
    })

    const unsubZoom = eventBus.on('camera:zoom_changed', ({ zoom }) => {
      useWorldStore.getState().setCameraZoom(zoom)
    })

    return () => {
      unsubMove()
      unsubZone()
      unsubNearby()
      unsubInteract()
      unsubZoom()
      const worldScene = game.scene?.getScene('WorldScene') as WorldScene | null
      worldScene?.cleanup()
      game.destroy(true)
    }
    // Re-create canvas only when the underlying map ID changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mapDetail.id, wsClient])

  return <div ref={containerRef} className="h-full w-full overflow-hidden" />
}
