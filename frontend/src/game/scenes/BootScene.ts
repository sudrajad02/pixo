import Phaser from 'phaser'
import { AVATAR_KEYS } from '@/game/entities/AvatarDisplay'
import { resolveAssetUrl } from '@/lib/utils'
import type { MapDetailDTO } from '@/modules/space/spaceApi'

export interface GameLaunchConfig {
  mapDetail: MapDetailDTO
  selfUser: {
    uuid: string
    name: string
    avatarKey: string
    status: string
    micOn: boolean
  }
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' })
  }

  preload(): void {
    const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig | undefined
    if (!launchCfg) return

    for (const key of AVATAR_KEYS) {
      this.load.spritesheet(key, resolveAssetUrl(`/assets/sprites/${key}.png`), {
        frameWidth: 32,
        frameHeight: 48,
      })
    }

    const rawMap = launchCfg.mapDetail.tilemap_json as {
      tilesets?: Array<{ name: string; image?: string }>
    }

    const tilesets = rawMap.tilesets || []
    for (const ts of tilesets) {
      if (ts.name && ts.image) {
        this.load.image(ts.name, resolveAssetUrl(ts.image))
      }
    }
    if (tilesets.length === 0) {
      this.load.image('office_tileset', resolveAssetUrl('/assets/maps/office_tileset.png'))
    }
  }

  create(): void {
    const launchCfg = this.registry.get('launchConfig') as GameLaunchConfig | undefined
    if (!launchCfg) return

    if (this.cache.tilemap.exists('world-map')) {
      this.cache.tilemap.remove('world-map')
    }
    this.cache.tilemap.add('world-map', {
      format: Phaser.Tilemaps.Formats.TILED_JSON,
      data: launchCfg.mapDetail.tilemap_json,
    })

    this.scene.start('WorldScene')
  }
}
