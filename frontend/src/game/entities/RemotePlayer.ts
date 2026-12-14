import Phaser from 'phaser'
import { AvatarDisplay } from './AvatarDisplay'

export class RemotePlayer {
  public readonly userUuid: string
  public readonly display: AvatarDisplay
  public x: number
  public y: number
  public targetX: number
  public targetY: number
  public dir: string
  public moving: boolean

  constructor(
    scene: Phaser.Scene,
    userUuid: string,
    x: number,
    y: number,
    name: string,
    avatarKey: string,
    status: string,
    micOn: boolean,
    dir = 'down',
  ) {
    this.userUuid = userUuid
    this.x = x
    this.y = y
    this.targetX = x
    this.targetY = y
    this.dir = dir
    this.moving = false
    this.display = new AvatarDisplay(scene, x, y, name, avatarKey, status, micOn, false)
    this.display.setDirection(dir, false)
  }

  setTarget(x: number, y: number, dir: string, moving: boolean): void {
    this.targetX = x
    this.targetY = y
    this.dir = dir
    this.moving = moving
  }

  update(dt: number): void {
    const factor = Math.min(1, dt * 0.014)
    this.x = Phaser.Math.Linear(this.x, this.targetX, factor)
    this.y = Phaser.Math.Linear(this.y, this.targetY, factor)

    const dist = Math.hypot(this.targetX - this.x, this.targetY - this.y)
    const visuallyMoving = this.moving || dist > 2.5
    if (dist < 0.5) {
      this.x = this.targetX
      this.y = this.targetY
    }

    this.display.container.setPosition(this.x, this.y)
    this.display.container.setDepth(this.y)
    this.display.setDirection(this.dir, visuallyMoving)
  }

  destroy(): void {
    this.display.destroy()
  }
}
