import type { MapObjectDTO } from '@/modules/space/spaceApi'

export interface WorldMovePayload {
  x: number
  y: number
  dir: 'up' | 'down' | 'left' | 'right'
  moving: boolean
  zoneId: string
}

export interface RemotePlayerState {
  userUuid: string
  name: string
  avatarKey: string
  avatarUrl: string
  x: number
  y: number
  dir: string
  moving: boolean
  zoneId: string
  status: string
  statusText: string
  micOn: boolean
  camOn: boolean
}

export interface NearbyObjectEvent {
  object: MapObjectDTO | null
}

type Handler<T> = (payload: T) => void

export interface WorldEvents {
  // React / WS -> Phaser
  'room:snapshot': {
    selfUuid: string
    players: RemotePlayerState[]
    objects: MapObjectDTO[]
  }
  'player:joined': RemotePlayerState
  'player:left': { userUuid: string }
  'players:delta': {
    updates: Array<{
      userUuid: string
      x: number
      y: number
      dir: string
      moving: boolean
      zoneId: string
    }>
  }
  'player:status': {
    userUuid: string
    status: string
    statusText: string
    micOn: boolean
    camOn: boolean
  }
  'player:profile': {
    userUuid: string
    name: string
    avatarKey: string
    avatarUrl: string
    status: string
    statusText: string
  }
  'emote:show': { userUuid: string; emoteId: string }
  'objects:updated': { objects: MapObjectDTO[] }
  'camera:locate_user': { userUuid: string }
  'camera:zoom': { action: 'in' | 'out' | 'reset' }
  'camera:recenter': Record<string, never>
  'input:lock': { locked: boolean }
  'editor:mode': { enabled: boolean }
  'local:avatar_changed': { avatarKey: string; name: string }

  // Phaser -> React / WS
  'local:move': WorldMovePayload
  'zone:changed': { zoneId: string; zoneName: string }
  'object:nearby': NearbyObjectEvent
  'object:interact': { object: MapObjectDTO }
  'editor:tile_clicked': { tileX: number; tileY: number }
  'camera:zoom_changed': { zoom: number }
}

class TypedEventBus {
  private listeners = new Map<keyof WorldEvents, Set<Handler<never>>>()

  on<K extends keyof WorldEvents>(event: K, handler: Handler<WorldEvents[K]>): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    set.add(handler as Handler<never>)
    return () => {
      set?.delete(handler as Handler<never>)
    }
  }

  emit<K extends keyof WorldEvents>(event: K, payload: WorldEvents[K]): void {
    const set = this.listeners.get(event)
    if (!set) return
    for (const fn of [...set]) {
      try {
        ;(fn as Handler<WorldEvents[K]>)(payload)
      } catch (err) {
        console.error(`[eventBus] listener error on "${String(event)}"`, err)
      }
    }
  }
}

export const eventBus = new TypedEventBus()
