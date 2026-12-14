import Phaser from 'phaser'
import type { MapObjectDTO } from '@/modules/space/spaceApi'
import { eventBus } from '@/lib/eventBus'

interface RenderedObject {
  dto: MapObjectDTO
  container: Phaser.GameObjects.Container
  ring: Phaser.GameObjects.Rectangle
  tooltip: Phaser.GameObjects.Text
  color: number
  hovered: boolean
}

export class ObjectManager {
  private scene: Phaser.Scene
  private tileSize: number
  private items: RenderedObject[] = []
  private currentNearbyId: string | null = null

  constructor(scene: Phaser.Scene, tileSize: number) {
    this.scene = scene
    this.tileSize = tileSize
  }

  syncObjects(objects: MapObjectDTO[]): void {
    for (const item of this.items) {
      item.container.destroy(true)
      item.tooltip.destroy()
    }
    this.items = []

    for (const dto of objects) {
      const wPx = (dto.width_tiles || 1) * this.tileSize
      const hPx = (dto.height_tiles || 1) * this.tileSize
      const cx = (dto.tile_x + (dto.width_tiles || 1) / 2) * this.tileSize
      const cy = (dto.tile_y + (dto.height_tiles || 1) / 2) * this.tileSize

      const container = this.scene.add.container(cx, cy)
      container.setDepth(4)

      const color = dto.object_type === 'whiteboard' ? 0x34d399 : dto.object_type === 'portal' ? 0xc084fc : 0x60a5fa

      // Crisp tile-aligned interaction outline hugging the object tightly
      const ring = this.scene.add.rectangle(0, 0, wPx - 2, hPx - 2, color, 0.05)
      ring.setStrokeStyle(1.5, color, 0.45)

      // Floating hover tooltip rendered strictly above all players & upper furniture (depth 6000)
      const placeBelow = dto.tile_y <= 2
      const tooltip = this.scene.add
        .text(cx, placeBelow ? cy + hPx / 2 + 4 : cy - hPx / 2 - 4, dto.label, {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '9px',
          color: '#f8fafc',
          backgroundColor: '#0f172ae6',
          padding: { x: 6, y: 2 },
          resolution: 2,
        })
        .setOrigin(0.5, placeBelow ? 0 : 1)
        .setDepth(6000)
        .setVisible(false)

      container.add([ring])
      container.setSize(wPx, hPx)
      container.setInteractive({ useHandCursor: true })

      const rendered: RenderedObject = { dto, container, ring, tooltip, color, hovered: false }

      container.on('pointerover', () => {
        rendered.hovered = true
        ring.setFillStyle(color, 0.2)
        ring.setStrokeStyle(2, color, 0.95)
        tooltip.setVisible(true)
      })
      container.on('pointerout', () => {
        rendered.hovered = false
        const isNear = this.currentNearbyId === dto.id
        ring.setFillStyle(color, isNear ? 0.16 : 0.05)
        ring.setStrokeStyle(isNear ? 2 : 1.5, color, isNear ? 0.9 : 0.45)
        tooltip.setVisible(false)
      })
      container.on('pointerdown', () => {
        eventBus.emit('object:interact', { object: dto })
      })

      this.items.push(rendered)
    }
  }

  updateProximity(px: number, py: number): MapObjectDTO | null {
    const maxDist = this.tileSize * 1.85
    let closest: RenderedObject | null = null
    let bestDist = Infinity

    for (const item of this.items) {
      const dist = Math.hypot(px - item.container.x, py - item.container.y)
      const near = dist <= maxDist
      if (near && dist < bestDist) {
        bestDist = dist
        closest = item
      }
    }

    const nextId = closest ? closest.dto.id : null
    if (nextId !== this.currentNearbyId) {
      this.currentNearbyId = nextId
      for (const item of this.items) {
        const isNear = item.dto.id === nextId
        if (!item.hovered) {
          item.ring.setFillStyle(item.color, isNear ? 0.16 : 0.05)
          item.ring.setStrokeStyle(isNear ? 2 : 1.5, item.color, isNear ? 0.9 : 0.45)
        }
      }
      eventBus.emit('object:nearby', { object: closest ? closest.dto : null })
    }

    return closest ? closest.dto : null
  }
}
