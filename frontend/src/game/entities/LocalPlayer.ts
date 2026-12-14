import Phaser from 'phaser'
import { AvatarDisplay } from './AvatarDisplay'

export class LocalPlayer {
  public readonly display: AvatarDisplay
  public x: number
  public y: number
  public dir: 'up' | 'down' | 'left' | 'right' = 'down'
  public moving = false

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    name: string,
    avatarKey: string,
    status: string,
    micOn: boolean,
  ) {
    this.x = x
    this.y = y
    this.display = new AvatarDisplay(scene, x, y, name, avatarKey, status, micOn, true)
    this.display.setDirection('down', false)
  }

  setPosition(x: number, y: number): void {
    this.x = x
    this.y = y
    this.display.container.setPosition(x, y)
    this.display.container.setDepth(y)
  }

  updateVisual(dir: 'up' | 'down' | 'left' | 'right', moving: boolean): void {
    this.dir = dir
    this.moving = moving
    this.display.setDirection(dir, moving)
  }

  destroy(): void {
    this.display.destroy()
  }
}
