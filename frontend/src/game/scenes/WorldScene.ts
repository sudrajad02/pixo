import Phaser from 'phaser'
import { registerAvatarAnimations, registerEmoteTextures } from '@/game/entities/AvatarDisplay'
import { LocalPlayer } from '@/game/entities/LocalPlayer'
import { RemotePlayer } from '@/game/entities/RemotePlayer'
import { ObjectManager } from '@/game/managers/ObjectManager'
import { ZoneManager } from '@/game/managers/ZoneManager'
import type { GameLaunchConfig } from '@/game/scenes/BootScene'
import { eventBus } from '@/lib/eventBus'
import type { MapObjectDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

export class WorldScene extends Phaser.Scene {
  private map!: Phaser.Tilemaps.Tilemap
  private tileSize = 32
  private collisionGrid: boolean[][] = []
  private localPlayer: LocalPlayer | null = null
  private remotePlayers = new Map<string, RemotePlayer>()
  private zoneManager = new ZoneManager()
  private objectManager!: ObjectManager

  private keys!: {
    W: Phaser.Input.Keyboard.Key
    A: Phaser.Input.Keyboard.Key
    S: Phaser.Input.Keyboard.Key
    D: Phaser.Input.Keyboard.Key
    UP: Phaser.Input.Keyboard.Key
    DOWN: Phaser.Input.Keyboard.Key
    LEFT: Phaser.Input.Keyboard.Key
    RIGHT: Phaser.Input.Keyboard.Key
    E: Phaser.Input.Keyboard.Key
  }

  private inputLocked = false
  private editorMode = false
  private editorCursor: Phaser.GameObjects.Rectangle | null = null
  private movePath: Array<{ x: number; y: number }> = []
  private moveRipple: Phaser.GameObjects.Arc | null = null
  private moveRippleTween: Phaser.Tweens.Tween | null = null
  private zoomSteps = [1, 1.5, 2, 2.5]
  private currentZoomIdx = 2
  private applyCameraBoundsFn: ((zoom: number) => void) | null = null
  private resizeHandler: (() => void) | null = null
  private currentZoneId = ''
  private nearbyObject: MapObjectDTO | null = null
  private lastEmitTime = 0
  private lastSentMoving = false
  private lastSentDir = 'down'
  private unsubs: Array<() => void> = []
  private pendingSnapshot: {
    selfUuid: string
    players: Array<{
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
    }>
    objects: MapObjectDTO[]
  } | null = null

  constructor() {
    super({ key: 'WorldScene' })
  }

  create(): void {
    const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
    registerAvatarAnimations(this)
    registerEmoteTextures(this)

    this.map = this.make.tilemap({ key: 'world-map' })
    this.tileSize = this.map.tileWidth || 32

    const tilesetRefs: Phaser.Tilemaps.Tileset[] = []
    for (const ts of this.map.tilesets) {
      const added = this.addExtrudedTileset(ts)
      if (added) tilesetRefs.push(added)
    }

    const createLayerSafe = (name: string, depth: number, visible = true) => {
      if (!this.map.getLayer(name)) return null
      const layer = this.map.createLayer(name, tilesetRefs, 0, 0)
      if (layer) {
        layer.setDepth(depth)
        layer.setVisible(visible)
        layer.setCullPadding(2, 2)
      }
      return layer
    }

    createLayerSafe('floor', 1, true)
    createLayerSafe('walls', 2, true)
    createLayerSafe('furniture_below', 3, true)
    createLayerSafe('furniture_above', 5000, true)
    createLayerSafe('collisions', 0, false)

    this.buildCollisionGrid()

    this.zoneManager.loadFromTilemap(this, this.map)
    this.objectManager = new ObjectManager(this, this.tileSize)
    this.objectManager.syncObjects(launchCfg.mapDetail.objects || [])

    const spawn = this.findSpawnPoint()
    this.localPlayer = new LocalPlayer(
      this,
      spawn.x,
      spawn.y,
      launchCfg.selfUser.name,
      launchCfg.selfUser.avatarKey,
      launchCfg.selfUser.status,
      launchCfg.selfUser.micOn,
    )

    const worldWidth = this.map.widthInPixels
    const worldHeight = this.map.heightInPixels
    const cam = this.cameras.main
    cam.setRoundPixels(true)

    const applyCameraBounds = (zoom: number) => {
      cam.setZoom(zoom)
      const viewW = cam.width / zoom
      const viewH = cam.height / zoom
      const padX = Math.max(0, (viewW - worldWidth) / 2)
      const padY = Math.max(0, (viewH - worldHeight) / 2)
      cam.setBounds(-padX, -padY, worldWidth + padX * 2, worldHeight + padY * 2)
      eventBus.emit('camera:zoom_changed', { zoom })
    }
    this.applyCameraBoundsFn = applyCameraBounds

    this.currentZoomIdx = 2 // 2x crisp integer pixel scale (Gather.town style)
    applyCameraBounds(this.zoomSteps[this.currentZoomIdx])
    cam.startFollow(this.localPlayer.display.container, true, 0.14, 0.14)

    this.resizeHandler = () => {
      if (this.scene?.isActive()) {
        applyCameraBounds(this.zoomSteps[this.currentZoomIdx])
      }
    }
    this.scale.on('resize', this.resizeHandler)

    this.input.on('wheel', (_pointer: Phaser.Input.Pointer, _gos: unknown[], _dx: number, dy: number) => {
      if (dy > 0 && this.currentZoomIdx > 0) {
        this.currentZoomIdx -= 1
        applyCameraBounds(this.zoomSteps[this.currentZoomIdx])
      } else if (dy < 0 && this.currentZoomIdx < this.zoomSteps.length - 1) {
        this.currentZoomIdx += 1
        applyCameraBounds(this.zoomSteps[this.currentZoomIdx])
      }
    })

    // Register movement keys WITHOUT globally capturing them so text inputs work cleanly
    const kb = this.input.keyboard!
    this.keys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W, false),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A, false),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S, false),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D, false),
      UP: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP, false),
      DOWN: kb.addKey(Phaser.Input.Keyboard.KeyCodes.DOWN, false),
      LEFT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT, false),
      RIGHT: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT, false),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E, false),
    }

    this.editorCursor = this.add
      .rectangle(0, 0, this.tileSize, this.tileSize, 0x6366f1, 0.25)
      .setStrokeStyle(2, 0x818cf8, 0.9)
      .setDepth(4500)
      .setVisible(false)

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (!this.editorMode || !this.editorCursor) return
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
      const tx = Math.floor(wp.x / this.tileSize)
      const ty = Math.floor(wp.y / this.tileSize)
      this.editorCursor.setPosition((tx + 0.5) * this.tileSize, (ty + 0.5) * this.tileSize)
    })

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const wp = this.cameras.main.getWorldPoint(pointer.x, pointer.y)
      const tx = Math.max(0, Math.min(this.map.width - 1, Math.floor(wp.x / this.tileSize)))
      const ty = Math.max(0, Math.min(this.map.height - 1, Math.floor(wp.y / this.tileSize)))

      if (this.editorMode) {
        eventBus.emit('editor:tile_clicked', { tileX: tx, tileY: ty })
        return
      }

      if (this.inputLocked || !this.localPlayer || (pointer.button !== 0 && !pointer.wasTouch)) {
        return
      }

      // Compute smooth BFS click/tap-to-move path to clicked tile
      const startTx = Math.max(0, Math.min(this.map.width - 1, Math.floor(this.localPlayer.x / this.tileSize)))
      const startTy = Math.max(0, Math.min(this.map.height - 1, Math.floor(this.localPlayer.y / this.tileSize)))
      const path = this.findTilePath(startTx, startTy, tx, ty)
      if (path.length > 0) {
        this.movePath = path
        const dest = path[path.length - 1]
        this.showMoveRipple(dest.x, dest.y)
      }
    })

    this.bindEvents()
    if (this.pendingSnapshot) {
      this.applySnapshot(this.pendingSnapshot)
      this.pendingSnapshot = null
    } else {
      const store = useWorldStore.getState()
      if (store.selfUuid) {
        this.applySnapshot({
          selfUuid: store.selfUuid,
          players: Object.values(store.participants).map((p) => ({
            ...p,
            dir: 'down',
            moving: false,
          })),
          objects: store.mapObjects,
        })
      }
    }
  }

  private bindEvents(): void {
    this.unsubs.push(
      eventBus.on('room:snapshot', (snap) => {
        if (!this.localPlayer) {
          this.pendingSnapshot = snap
          return
        }
        this.applySnapshot(snap)
      }),
      eventBus.on('player:joined', (p) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        if (p.userUuid === launchCfg.selfUser.uuid) return
        this.upsertRemote(p)
      }),
      eventBus.on('player:left', ({ userUuid }) => {
        const rp = this.remotePlayers.get(userUuid)
        if (rp) {
          rp.destroy()
          this.remotePlayers.delete(userUuid)
        }
      }),
      eventBus.on('players:delta', ({ updates }) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        for (const u of updates) {
          if (u.userUuid === launchCfg.selfUser.uuid) continue
          let rp = this.remotePlayers.get(u.userUuid)
          if (!rp) {
            const p = useWorldStore.getState().participants[u.userUuid]
            if (p) {
              this.upsertRemote({ ...p, x: u.x, y: u.y, dir: u.dir })
              rp = this.remotePlayers.get(u.userUuid)
            }
          }
          if (rp) {
            rp.setTarget(u.x, u.y, u.dir, u.moving)
          }
        }
      }),
      eventBus.on('player:status', ({ userUuid, status, micOn }) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        if (userUuid === launchCfg.selfUser.uuid) {
          this.localPlayer?.display.setStatus(status, micOn)
          return
        }
        this.remotePlayers.get(userUuid)?.display.setStatus(status, micOn)
      }),
      eventBus.on('player:profile', ({ userUuid, name, avatarKey, status }) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        if (userUuid === launchCfg.selfUser.uuid) {
          launchCfg.selfUser.name = name
          launchCfg.selfUser.avatarKey = avatarKey
          if (status) launchCfg.selfUser.status = status
          this.localPlayer?.display.setProfile(name, avatarKey)
          if (status) {
            this.localPlayer?.display.setStatus(status)
          }
          return
        }
        const rp = this.remotePlayers.get(userUuid)
        if (rp) {
          rp.display.setProfile(name, avatarKey)
          if (status) {
            rp.display.setStatus(status)
          }
        }
      }),
      eventBus.on('emote:show', ({ userUuid, emoteId }) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        if (userUuid === launchCfg.selfUser.uuid) {
          this.localPlayer?.display.showEmote(this, emoteId)
          return
        }
        this.remotePlayers.get(userUuid)?.display.showEmote(this, emoteId)
      }),
      eventBus.on('objects:updated', ({ objects }) => {
        this.objectManager.syncObjects(objects)
      }),
      eventBus.on('camera:locate_user', ({ userUuid }) => {
        const target = this.remotePlayers.get(userUuid)
        if (!target || !this.localPlayer) return
        this.cameras.main.stopFollow()
        this.cameras.main.pan(target.x, target.y, 450, 'Power2')
        this.time.delayedCall(2000, () => {
          if (this.localPlayer && this.scene.isActive()) {
            this.cameras.main.startFollow(this.localPlayer.display.container, true, 0.14, 0.14)
          }
        })
      }),
      eventBus.on('camera:zoom', ({ action }) => {
        if (!this.applyCameraBoundsFn) return
        if (action === 'in' && this.currentZoomIdx < this.zoomSteps.length - 1) {
          this.currentZoomIdx += 1
        } else if (action === 'out' && this.currentZoomIdx > 0) {
          this.currentZoomIdx -= 1
        } else if (action === 'reset') {
          this.currentZoomIdx = 2
        }
        this.applyCameraBoundsFn(this.zoomSteps[this.currentZoomIdx])
      }),
      eventBus.on('camera:recenter', () => {
        if (this.localPlayer && this.scene.isActive()) {
          this.cameras.main.startFollow(this.localPlayer.display.container, true, 0.16, 0.16)
        }
      }),
      eventBus.on('input:lock', ({ locked }) => {
        this.inputLocked = locked
        if (locked) {
          this.movePath = []
          if (this.input.keyboard) {
            this.input.keyboard.resetKeys()
          }
        }
      }),
      eventBus.on('editor:mode', ({ enabled }) => {
        this.editorMode = enabled
        if (enabled) this.movePath = []
        this.editorCursor?.setVisible(enabled)
      }),
      eventBus.on('local:avatar_changed', ({ avatarKey, name }) => {
        const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig
        launchCfg.selfUser.name = name
        launchCfg.selfUser.avatarKey = avatarKey
        this.localPlayer?.display.setProfile(name, avatarKey)
      }),
      eventBus.on('object:interact', ({ object }) => {
        if (object.object_type === 'portal' && this.localPlayer) {
          const tx = Number(object.config_json?.targetX ?? 0)
          const ty = Number(object.config_json?.targetY ?? 0)
          if (tx > 0 && ty > 0) {
            const nx = (tx + 0.5) * this.tileSize
            const ny = (ty + 0.5) * this.tileSize
            this.localPlayer.setPosition(nx, ny)
            const z = this.zoneManager.detectZone(nx, ny)
            this.currentZoneId = z.zoneId
            eventBus.emit('zone:changed', z)
            eventBus.emit('local:move', {
              x: nx,
              y: ny,
              dir: this.localPlayer.dir,
              moving: false,
              zoneId: z.zoneId,
            })
          }
        }
      }),
    )

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanup())
    this.events.once(Phaser.Scenes.Events.DESTROY, () => this.cleanup())
  }

  public cleanup(): void {
    for (const unsub of this.unsubs) unsub()
    this.unsubs = []
    if (this.resizeHandler && this.scale) {
      this.scale.off('resize', this.resizeHandler)
    }
    this.resizeHandler = null
    this.applyCameraBoundsFn = null
  }

  private applySnapshot(snap: NonNullable<WorldScene['pendingSnapshot']>): void {
    for (const rp of this.remotePlayers.values()) rp.destroy()
    this.remotePlayers.clear()
    for (const p of snap.players) {
      if (p.userUuid === snap.selfUuid) {
        this.localPlayer?.setPosition(p.x, p.y)
        this.localPlayer?.display.setProfile(p.name, p.avatarKey)
        this.localPlayer?.display.setStatus(p.status, p.micOn)
      } else {
        this.upsertRemote(p)
      }
    }
    this.objectManager.syncObjects(snap.objects)
  }

  private upsertRemote(p: {
    userUuid: string
    name: string
    avatarKey: string
    x: number
    y: number
    dir: string
    status: string
    micOn: boolean
  }): void {
    const existing = this.remotePlayers.get(p.userUuid)
    if (existing) {
      existing.display.setProfile(p.name, p.avatarKey)
      existing.display.setStatus(p.status, p.micOn)
      existing.setTarget(p.x, p.y, p.dir, false)
      return
    }
    const rp = new RemotePlayer(this, p.userUuid, p.x, p.y, p.name, p.avatarKey, p.status, p.micOn, p.dir)
    this.remotePlayers.set(p.userUuid, rp)
  }

  update(time: number, delta: number): void {
    for (const rp of this.remotePlayers.values()) {
      rp.update(delta)
    }

    if (!this.localPlayer) return

    const activeEl = document.activeElement
    const typingInDom =
      activeEl instanceof HTMLInputElement ||
      activeEl instanceof HTMLTextAreaElement ||
      (activeEl instanceof HTMLElement && activeEl.isContentEditable)

    if (this.inputLocked || typingInDom) {
      if (this.lastSentMoving) {
        this.lastSentMoving = false
        this.localPlayer.updateVisual(this.localPlayer.dir, false)
        eventBus.emit('local:move', {
          x: this.localPlayer.x,
          y: this.localPlayer.y,
          dir: this.localPlayer.dir,
          moving: false,
          zoneId: this.currentZoneId,
        })
      }
      return
    }

    if (Phaser.Input.Keyboard.JustDown(this.keys.E) && this.nearbyObject) {
      eventBus.emit('object:interact', { object: this.nearbyObject })
    }

    let vx = 0
    let vy = 0
    if (this.keys.A.isDown || this.keys.LEFT.isDown) vx -= 1
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) vx += 1
    if (this.keys.W.isDown || this.keys.UP.isDown) vy -= 1
    if (this.keys.S.isDown || this.keys.DOWN.isDown) vy += 1

    const manualInput = vx !== 0 || vy !== 0
    if (manualInput && this.movePath.length > 0) {
      this.movePath = []
    }

    if (!manualInput && this.movePath.length > 0) {
      const target = this.movePath[0]
      const dx = target.x - this.localPlayer.x
      const dy = target.y - this.localPlayer.y
      const dist = Math.hypot(dx, dy)
      if (dist <= 4) {
        this.movePath.shift()
      } else {
        vx = dx / dist
        vy = dy / dist
      }
    }

    const moving = vx !== 0 || vy !== 0
    let dir = this.localPlayer.dir
    if (Math.abs(vx) > Math.abs(vy)) {
      dir = vx < 0 ? 'left' : 'right'
    } else if (vy !== 0) {
      dir = vy < 0 ? 'up' : 'down'
    } else if (vx !== 0) {
      dir = vx < 0 ? 'left' : 'right'
    }

    if (moving) {
      const speed = 165 // pixels/sec
      const len = Math.hypot(vx, vy)
      const stepX = (vx / len) * speed * (delta / 1000)
      const stepY = (vy / len) * speed * (delta / 1000)

      const prevX = this.localPlayer.x
      const prevY = this.localPlayer.y
      let nextX = this.localPlayer.x + stepX
      let nextY = this.localPlayer.y

      if (!this.isBlocked(nextX, nextY)) {
        this.localPlayer.x = nextX
      }
      nextX = this.localPlayer.x
      nextY = this.localPlayer.y + stepY
      if (!this.isBlocked(nextX, nextY)) {
        this.localPlayer.y = nextY
      }
      this.localPlayer.setPosition(this.localPlayer.x, this.localPlayer.y)

      // Abort auto-pathing cleanly if avatar couldn't advance
      if (!manualInput && Math.hypot(this.localPlayer.x - prevX, this.localPlayer.y - prevY) < 0.2) {
        this.movePath = []
      }
    }

    this.localPlayer.updateVisual(dir, moving)

    const zone = this.zoneManager.detectZone(this.localPlayer.x, this.localPlayer.y)
    const zoneChanged = zone.zoneId !== this.currentZoneId
    if (zoneChanged) {
      this.currentZoneId = zone.zoneId
      eventBus.emit('zone:changed', zone)
    }

    this.nearbyObject = this.objectManager.updateProximity(this.localPlayer.x, this.localPlayer.y)

    const shouldEmit =
      zoneChanged ||
      (moving && time - this.lastEmitTime >= 50) ||
      (!moving && this.lastSentMoving) ||
      dir !== this.lastSentDir

    if (shouldEmit) {
      this.lastEmitTime = time
      this.lastSentMoving = moving
      this.lastSentDir = dir
      eventBus.emit('local:move', {
        x: Math.round(this.localPlayer.x * 10) / 10,
        y: Math.round(this.localPlayer.y * 10) / 10,
        dir,
        moving,
        zoneId: this.currentZoneId,
      })
    }
  }

  private addExtrudedTileset(ts: Phaser.Tilemaps.Tileset): Phaser.Tilemaps.Tileset | null {
    if (!this.textures.exists(ts.name)) return null

    // If the tileset already has extrusion/spacing, use it directly
    if (ts.tileMargin > 0 || ts.tileSpacing > 0) {
      return this.map.addTilesetImage(ts.name, ts.name)
    }

    const src = this.textures.get(ts.name).getSourceImage() as HTMLImageElement | HTMLCanvasElement | null
    if (!src || !src.width || !src.height) {
      return this.map.addTilesetImage(ts.name, ts.name)
    }

    const tw = ts.tileWidth || this.tileSize
    const th = ts.tileHeight || this.tileSize
    const cols = Math.floor(src.width / tw)
    const rows = Math.floor(src.height / th)
    const extKey = `${ts.name}__extruded`

    if (!this.textures.exists(extKey)) {
      const canvasTex = this.textures.createCanvas(extKey, cols * (tw + 2), rows * (th + 2))
      if (!canvasTex) {
        return this.map.addTilesetImage(ts.name, ts.name)
      }
      const ctx = canvasTex.getContext()
      ctx.imageSmoothingEnabled = false

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const sx = col * tw
          const sy = row * th
          const dx = col * (tw + 2) + 1
          const dy = row * (th + 2) + 1

          // Main tile
          ctx.drawImage(src, sx, sy, tw, th, dx, dy, tw, th)
          // 1px extruded edges prevent WebGL tile bleeding / 1px seam lines during scrolling
          ctx.drawImage(src, sx, sy, tw, 1, dx, dy - 1, tw, 1)
          ctx.drawImage(src, sx, sy + th - 1, tw, 1, dx, dy + th, tw, 1)
          ctx.drawImage(src, sx, sy, 1, th, dx - 1, dy, 1, th)
          ctx.drawImage(src, sx + tw - 1, sy, 1, th, dx + tw, dy, 1, th)
          // 4 corners
          ctx.drawImage(src, sx, sy, 1, 1, dx - 1, dy - 1, 1, 1)
          ctx.drawImage(src, sx + tw - 1, sy, 1, 1, dx + tw, dy - 1, 1, 1)
          ctx.drawImage(src, sx, sy + th - 1, 1, 1, dx - 1, dy + th, 1, 1)
          ctx.drawImage(src, sx + tw - 1, sy + th - 1, 1, 1, dx + tw, dy + th, 1, 1)
        }
      }
      canvasTex.refresh()
      canvasTex.setFilter(Phaser.Textures.FilterMode.NEAREST)
    }

    return this.map.addTilesetImage(ts.name, extKey, tw, th, 1, 2)
  }

  private buildCollisionGrid(): void {
    this.collisionGrid = Array.from({ length: this.map.height }, () =>
      Array.from({ length: this.map.width }, () => false),
    )
    const collLayer = this.map.getLayer('collisions')
    if (!collLayer) return
    for (let y = 0; y < this.map.height; y++) {
      for (let x = 0; x < this.map.width; x++) {
        const tile = collLayer.data[y]?.[x]
        if (tile && tile.index > 0) {
          this.collisionGrid[y][x] = true
        }
      }
    }
  }

  private isBlocked(px: number, py: number): boolean {
    const halfW = 7
    const topH = 6
    const bottomH = 2
    const points = [
      [px - halfW, py - topH],
      [px + halfW, py - topH],
      [px - halfW, py + bottomH],
      [px + halfW, py + bottomH],
    ]
    for (const [cx, cy] of points) {
      const tx = Math.floor(cx / this.tileSize)
      const ty = Math.floor(cy / this.tileSize)
      if (tx < 0 || ty < 0 || tx >= this.map.width || ty >= this.map.height) {
        return true
      }
      if (this.collisionGrid[ty]?.[tx]) {
        return true
      }
    }
    return false
  }

  private showMoveRipple(x: number, y: number): void {
    this.moveRippleTween?.stop()
    this.moveRipple?.destroy()
    this.moveRipple = this.add
      .circle(x, y, 5, 0x22d3ee, 0.25)
      .setStrokeStyle(1.5, 0x22d3ee, 0.9)
      .setDepth(4400)
    this.moveRippleTween = this.tweens.add({
      targets: this.moveRipple,
      scale: 2.3,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        this.moveRipple?.destroy()
        this.moveRipple = null
        this.moveRippleTween = null
      },
    })
  }

  private findTilePath(
    startX: number,
    startY: number,
    goalX: number,
    goalY: number,
  ): Array<{ x: number; y: number }> {
    if (startX === goalX && startY === goalY) return []
    const w = this.map.width
    const h = this.map.height
    if (goalX < 0 || goalY < 0 || goalX >= w || goalY >= h) return []
    if (this.collisionGrid[goalY]?.[goalX]) return []

    const key = (x: number, y: number) => y * w + x
    const queue: Array<[number, number]> = [[startX, startY]]
    const cameFrom = new Map<number, number>()
    const startKey = key(startX, startY)
    const goalKey = key(goalX, goalY)
    cameFrom.set(startKey, -1)

    const dirs: Array<[number, number]> = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]

    let head = 0
    const maxVisited = 600
    while (head < queue.length && head < maxVisited) {
      const [cx, cy] = queue[head++]
      if (cx === goalX && cy === goalY) break
      const curKey = key(cx, cy)
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue
        if (this.collisionGrid[ny]?.[nx]) continue
        const nKey = key(nx, ny)
        if (cameFrom.has(nKey)) continue
        cameFrom.set(nKey, curKey)
        queue.push([nx, ny])
      }
    }

    if (!cameFrom.has(goalKey)) return []

    const tiles: Array<{ x: number; y: number }> = []
    let cur = goalKey
    while (cur !== -1 && cur !== startKey) {
      const tx = cur % w
      const ty = Math.floor(cur / w)
      tiles.push({
        x: (tx + 0.5) * this.tileSize,
        y: (ty + 0.5) * this.tileSize,
      })
      cur = cameFrom.get(cur) ?? -1
    }
    tiles.reverse()
    return tiles
  }

  private findSpawnPoint(): { x: number; y: number } {
    const spawns = this.map.getObjectLayer('spawns')
    if (spawns && spawns.objects.length > 0) {
      const obj = spawns.objects[0]
      return {
        x: (obj.x ?? this.tileSize * 4) + this.tileSize / 2,
        y: (obj.y ?? this.tileSize * 4) + this.tileSize / 2,
      }
    }
    return { x: this.tileSize * 4, y: this.tileSize * 4 }
  }
}
