import Phaser from 'phaser'

export interface ZoneArea {
  zoneId: string
  zoneName: string
  x: number
  y: number
  width: number
  height: number
}

interface TiledProp {
  name: string
  value: unknown
}

export class ZoneManager {
  private zones: ZoneArea[] = []

  loadFromTilemap(scene: Phaser.Scene, map: Phaser.Tilemaps.Tilemap): void {
    this.zones = []
    const objectLayer = map.getObjectLayer('zones')
    if (!objectLayer) return

    const graphics = scene.add.graphics()
    graphics.setDepth(5)

    for (const obj of objectLayer.objects) {
      const props = (obj.properties as TiledProp[] | undefined) || []
      const propMap = new Map(props.map((p) => [p.name, p.value]))
      const zoneId = String(propMap.get('zoneId') || obj.name || '')
      const zoneName = String(propMap.get('zoneName') || obj.name || zoneId)
      if (!zoneId) continue

      const x = obj.x ?? 0
      const y = obj.y ?? 0
      const width = obj.width ?? 0
      const height = obj.height ?? 0

      this.zones.push({ zoneId, zoneName, x, y, width, height })

      // Subtle translucent floor border for private zones
      graphics.lineStyle(1.5, 0x818cf8, 0.24)
      graphics.fillStyle(0x6366f1, 0.03)
      graphics.fillRect(x, y, width, height)
      graphics.strokeRect(x, y, width, height)

      // Place a clean floor-threshold nameplate right inside the room's doorway/entrance
      const anchor = this.findEntranceLabelPosition(map, x, y, width, height)
      const label = scene.add
        .text(anchor.x, anchor.y, zoneName, {
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#e0e7ff',
          backgroundColor: '#1e1b4bc8',
          padding: { x: 6, y: 2 },
          resolution: 2,
        })
        .setOrigin(0.5, 0.5)
        .setDepth(6)

      // Clamp label inside zone horizontally so long names stay neatly within the room
      const halfW = label.width / 2
      const minX = x + halfW + 4
      const maxX = x + width - halfW - 4
      if (minX <= maxX) {
        label.setX(Phaser.Math.Clamp(label.x, minX, maxX))
      }
    }
  }

  /**
   * Detects the room's doorway gap along the surrounding wall perimeter and returns
   * a position just inside the entrance threshold (where floor space is always clear).
   * Falls back to the centered bottom entrance for open-plan stages/zones.
   */
  private findEntranceLabelPosition(
    map: Phaser.Tilemaps.Tilemap,
    x: number,
    y: number,
    width: number,
    height: number,
  ): { x: number; y: number } {
    const ts = map.tileWidth || 32
    const tx0 = Math.round(x / ts)
    const ty0 = Math.round(y / ts)
    const tx1 = Math.round((x + width) / ts) - 1
    const ty1 = Math.round((y + height) / ts) - 1

    const wallsLayer = map.getLayer('walls')
    const collLayer = map.getLayer('collisions')

    const isWallTile = (tx: number, ty: number): boolean => {
      if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return true
      const wTile = wallsLayer?.data[ty]?.[tx]
      if (wTile && wTile.index > 0) return true
      const cTile = collLayer?.data[ty]?.[tx]
      return Boolean(cTile && cTile.index > 0)
    }

    const findGapCenter = (tiles: Array<{ tx: number; ty: number }>): { tx: number; ty: number } | null => {
      if (tiles.length === 0) return null
      let wallCount = 0
      const openRuns: Array<Array<{ tx: number; ty: number }>> = []
      let currentRun: Array<{ tx: number; ty: number }> = []

      for (const cell of tiles) {
        if (isWallTile(cell.tx, cell.ty)) {
          wallCount += 1
          if (currentRun.length > 0) {
            openRuns.push(currentRun)
            currentRun = []
          }
        } else {
          currentRun.push(cell)
        }
      }
      if (currentRun.length > 0) openRuns.push(currentRun)

      // A true doorway has wall tiles on the same edge plus a clean walkable gap
      if (wallCount === 0 || openRuns.length === 0) return null
      const bestRun = openRuns.sort((a, b) => a.length - b.length)[0]
      const first = bestRun[0]
      const last = bestRun[bestRun.length - 1]
      return {
        tx: (first.tx + last.tx + 1) / 2,
        ty: (first.ty + last.ty + 1) / 2,
      }
    }

    // Check bottom wall edge first (most common room entrance), then top, left, right
    const bottomEdge = Array.from({ length: tx1 - tx0 + 1 }, (_, i) => ({ tx: tx0 + i, ty: ty1 + 1 }))
    const bottomDoor = findGapCenter(bottomEdge)
    if (bottomDoor) {
      return { x: bottomDoor.tx * ts, y: y + height - ts * 0.45 }
    }

    const topEdge = Array.from({ length: tx1 - tx0 + 1 }, (_, i) => ({ tx: tx0 + i, ty: ty0 - 1 }))
    const topDoor = findGapCenter(topEdge)
    if (topDoor) {
      return { x: topDoor.tx * ts, y: y + ts * 0.45 }
    }

    const leftEdge = Array.from({ length: ty1 - ty0 + 1 }, (_, i) => ({ tx: tx0 - 1, ty: ty0 + i }))
    const leftDoor = findGapCenter(leftEdge)
    if (leftDoor) {
      return { x: x + ts * 1.1, y: leftDoor.ty * ts }
    }

    const rightEdge = Array.from({ length: ty1 - ty0 + 1 }, (_, i) => ({ tx: tx1 + 1, ty: ty0 + i }))
    const rightDoor = findGapCenter(rightEdge)
    if (rightDoor) {
      return { x: x + width - ts * 1.1, y: rightDoor.ty * ts }
    }

    // Open-plan zone (e.g., Workshop Hall stage): center along bottom entrance
    return { x: x + width / 2, y: y + height - ts * 0.42 }
  }

  detectZone(px: number, py: number): { zoneId: string; zoneName: string } {
    for (const z of this.zones) {
      if (px >= z.x && px <= z.x + z.width && py >= z.y && py <= z.y + z.height) {
        return { zoneId: z.zoneId, zoneName: z.zoneName }
      }
    }
    return { zoneId: '', zoneName: '' }
  }
}
