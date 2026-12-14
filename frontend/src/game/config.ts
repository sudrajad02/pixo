import Phaser from 'phaser'
import { BootScene, type GameLaunchConfig } from '@/game/scenes/BootScene'
import { WorldScene } from '@/game/scenes/WorldScene'

export function createPixoGame(parent: HTMLElement, launchConfig: GameLaunchConfig): Phaser.Game {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: parent.clientWidth || window.innerWidth,
    height: parent.clientHeight || window.innerHeight,
    transparent: true,
    pixelArt: true,
    antialias: false,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      autoCenter: Phaser.Scale.CENTER_BOTH,
    },
    scene: [BootScene, WorldScene],
  })

  game.registry.set('launchConfig', launchConfig)
  return game
}
