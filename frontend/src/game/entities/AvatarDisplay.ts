import Phaser from 'phaser'

export const AVATAR_KEYS = [
  'avatar_alex',
  'avatar_maya',
  'avatar_kai',
  'avatar_luna',
  'avatar_leo',
  'avatar_zoe',
  'avatar_omar',
  'avatar_hana',
  'avatar_rio',
  'avatar_nina',
] as const

export const EMOTE_ICONS: Record<string, string> = {
  wave: '👋',
  thumbsup: '👍',
  clap: '👏',
  party: '🎉',
  coffee: '☕',
  fire: '🔥',
}

function getEmoteTextureKey(emoteId: string): string {
  return `pixo-emote-${emoteId}`
}

/**
 * Pre-bakes crisp high-DPI emote pill sprites into Phaser's texture cache once
 * with LINEAR filtering so triggering emotes never causes a canvas rasterization
 * hitch or jagged nearest-neighbor stepping.
 */
export function registerEmoteTextures(scene: Phaser.Scene): void {
  for (const [id, glyph] of Object.entries(EMOTE_ICONS)) {
    const texKey = getEmoteTextureKey(id)
    if (scene.textures.exists(texKey)) continue

    const size = 72
    const canvasTex = scene.textures.createCanvas(texKey, size, size)
    if (!canvasTex) continue

    const ctx = canvasTex.getContext()
    ctx.clearRect(0, 0, size, size)

    // Soft ambient shadow
    ctx.save()
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)'
    ctx.shadowBlur = 8
    ctx.shadowOffsetY = 3

    // Warm Obsidian badge circle
    ctx.beginPath()
    ctx.arc(size / 2, size / 2 - 2, 24, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(18, 19, 27, 0.94)'
    ctx.fill()
    ctx.restore()

    // Subtle Indigo-Cyan rim highlight
    const rim = ctx.createLinearGradient(12, 10, 60, 58)
    rim.addColorStop(0, 'rgba(129, 140, 248, 0.85)')
    rim.addColorStop(1, 'rgba(34, 211, 238, 0.65)')
    ctx.beginPath()
    ctx.arc(size / 2, size / 2 - 2, 24, 0, Math.PI * 2)
    ctx.lineWidth = 2.5
    ctx.strokeStyle = rim
    ctx.stroke()

    // Centered crisp emoji glyph
    ctx.font = '26px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(glyph, size / 2, size / 2 - 1)

    canvasTex.refresh()
    canvasTex.setFilter(Phaser.Textures.FilterMode.LINEAR)
  }
}

export function registerAvatarAnimations(scene: Phaser.Scene): void {
  const dirs = ['down', 'left', 'right', 'up'] as const
  for (const key of AVATAR_KEYS) {
    if (!scene.textures.exists(key)) continue
    dirs.forEach((dir, row) => {
      const start = row * 4
      const walkKey = `${key}-walk-${dir}`
      const idleKey = `${key}-idle-${dir}`
      if (!scene.anims.exists(walkKey)) {
        scene.anims.create({
          key: walkKey,
          frames: scene.anims.generateFrameNumbers(key, { start, end: start + 3 }),
          frameRate: 8,
          repeat: -1,
        })
      }
      if (!scene.anims.exists(idleKey)) {
        scene.anims.create({
          key: idleKey,
          frames: [{ key, frame: start }],
          frameRate: 1,
        })
      }
    })
  }
}

export function statusColorHex(status: string): number {
  switch (status) {
    case 'busy':
      return 0xf43f5e
    case 'away':
      return 0xf59e0b
    default:
      return 0x34d399
  }
}

export class AvatarDisplay {
  public readonly container: Phaser.GameObjects.Container
  public readonly sprite: Phaser.GameObjects.Sprite
  private nameText: Phaser.GameObjects.Text
  private statusDot: Phaser.GameObjects.Arc
  private micBadge: Phaser.GameObjects.Text
  private emoteSprite: Phaser.GameObjects.Image | Phaser.GameObjects.Text | null = null
  private emoteChain: Phaser.Tweens.TweenChain | Phaser.Tweens.Tween | null = null
  private avatarKey: string
  private lastAnim = ''
  private lastDir = 'down'
  private lastMoving = false

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    name: string,
    avatarKey: string,
    status: string,
    micOn: boolean,
    isSelf = false,
  ) {
    this.avatarKey = AVATAR_KEYS.includes(avatarKey as (typeof AVATAR_KEYS)[number]) ? avatarKey : 'avatar_alex'
    this.container = scene.add.container(x, y)

    this.sprite = scene.add.sprite(0, 0, this.avatarKey, 0)
    this.sprite.setOrigin(0.5, 0.88)

    this.nameText = scene.add.text(0, -44, name, {
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: '10px',
      fontStyle: isSelf ? 'bold' : 'normal',
      color: isSelf ? '#c7d2fe' : '#f8fafc',
      backgroundColor: '#12131be6',
      padding: { x: 6, y: 2 },
      resolution: 2,
    })
    this.nameText.setOrigin(0.5, 1)

    const labelWidth = this.nameText.width
    this.statusDot = scene.add.circle(-labelWidth / 2 - 5, -51, 3, statusColorHex(status))
    this.statusDot.setStrokeStyle(1, 0x12131b, 0.95)

    this.micBadge = scene.add.text(labelWidth / 2 + 5, -51, micOn ? '' : '🔇', {
      fontSize: '9px',
      resolution: 2,
    })
    this.micBadge.setOrigin(0, 0.5)

    this.container.add([this.sprite, this.nameText, this.statusDot, this.micBadge])
    this.container.setDepth(y)
  }

  setDirection(dir: string, moving: boolean): void {
    const safeDir = dir === 'up' || dir === 'left' || dir === 'right' ? dir : 'down'
    this.lastDir = safeDir
    this.lastMoving = moving
    const animKey = `${this.avatarKey}-${moving ? 'walk' : 'idle'}-${safeDir}`
    if (this.lastAnim !== animKey && this.sprite.anims) {
      this.lastAnim = animKey
      this.sprite.play(animKey, true)
    }
  }

  setProfile(name: string, avatarKey: string): void {
    this.nameText.setText(name)
    const nextKey = AVATAR_KEYS.includes(avatarKey as (typeof AVATAR_KEYS)[number]) ? avatarKey : 'avatar_alex'
    if (nextKey !== this.avatarKey) {
      this.avatarKey = nextKey
      this.lastAnim = ''
      if (this.sprite.anims?.isPlaying) {
        this.sprite.stop()
      }
      this.sprite.setTexture(this.avatarKey, 0)
      this.setDirection(this.lastDir, this.lastMoving)
    }
    this.repositionBadges()
  }

  setStatus(status: string, micOn?: boolean): void {
    this.statusDot.setFillStyle(statusColorHex(status))
    if (micOn !== undefined) {
      this.micBadge.setText(micOn ? '' : '🔇')
    }
  }

  private repositionBadges(): void {
    const w = this.nameText.width
    this.statusDot.setPosition(-w / 2 - 5, -51)
    this.micBadge.setPosition(w / 2 + 5, -51)
  }

  showEmote(scene: Phaser.Scene, emoteId: string): void {
    if (this.emoteChain) {
      this.emoteChain.stop()
      this.emoteChain = null
    }
    if (this.emoteSprite) {
      this.emoteSprite.destroy()
      this.emoteSprite = null
    }

    const texKey = getEmoteTextureKey(emoteId)
    const targetScale = 0.48
    let obj: Phaser.GameObjects.Image | Phaser.GameObjects.Text

    if (scene.textures.exists(texKey)) {
      obj = scene.add.image(0, -56, texKey)
      obj.setOrigin(0.5, 0.5)
      obj.setScale(0.12)
      obj.setAlpha(0)
      obj.setAngle(-12)
    } else {
      const glyph = EMOTE_ICONS[emoteId] || emoteId
      obj = scene.add.text(0, -56, glyph, { fontSize: '18px', resolution: 2 })
      obj.setOrigin(0.5, 0.5)
      obj.setScale(0.35)
      obj.setAlpha(0)
    }

    this.emoteSprite = obj
    this.container.add(obj)

    const peakScale = scene.textures.exists(texKey) ? targetScale : 1

    // 3-stage 60 FPS choreographed animation:
    // 1) Snappy spring pop-in (high velocity -> zero roundPixels stepping)
    // 2) Expressive hover with gentle tilt & scale breath
    // 3) Crisp upward lift & fade out
    this.emoteChain = scene.tweens.chain({
      targets: obj,
      tweens: [
        {
          y: -74,
          scaleX: peakScale,
          scaleY: peakScale,
          alpha: 1,
          angle: 0,
          duration: 210,
          ease: 'Back.easeOut',
        },
        {
          angle: { from: -7, to: 7 },
          scaleX: peakScale * 1.07,
          scaleY: peakScale * 1.07,
          duration: 260,
          yoyo: true,
          repeat: 2,
          ease: 'Sine.easeInOut',
        },
        {
          y: -98,
          scaleX: peakScale * 0.72,
          scaleY: peakScale * 0.72,
          angle: 0,
          alpha: 0,
          duration: 320,
          ease: 'Cubic.easeIn',
        },
      ],
      onComplete: () => {
        if (this.emoteSprite === obj) {
          this.emoteSprite = null
          this.emoteChain = null
        }
        obj.destroy()
      },
    })
  }

  destroy(): void {
    this.emoteChain?.stop()
    this.container.destroy(true)
  }
}
