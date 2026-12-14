import { cn, resolveAssetUrl } from '@/lib/utils'

interface ParticipantAvatarProps {
  name: string
  avatarKey?: string
  avatarUrl?: string
  status?: string
  speaking?: boolean
  size?: 'xs' | 'sm' | 'md' | 'lg'
  className?: string
}

const SIZE_STYLES = {
  xs: {
    box: 'h-6 w-6',
    sprite: 'h-6 w-4',
    bgSize: '64px 96px',
    text: 'text-[10px]',
    dot: 'h-2 w-2 -bottom-0.5 -right-0.5',
  },
  sm: {
    box: 'h-9 w-9',
    sprite: 'h-9 w-6',
    bgSize: '96px 144px',
    text: 'text-xs',
    dot: 'h-2.5 w-2.5 bottom-0 right-0',
  },
  md: {
    box: 'h-11 w-11',
    sprite: 'h-11 w-[29px]',
    bgSize: '116px 174px',
    text: 'text-sm',
    dot: 'h-3 w-3 bottom-0 right-0',
  },
  lg: {
    box: 'h-14 w-14',
    sprite: 'h-14 w-[37px]',
    bgSize: '148px 222px',
    text: 'text-lg',
    dot: 'h-3.5 w-3.5 bottom-0 right-0',
  },
} as const

export function statusDotColor(status?: string): string {
  switch (status) {
    case 'busy':
      return 'bg-rose-500'
    case 'away':
      return 'bg-amber-400'
    default:
      return 'bg-emerald-400'
  }
}

export function ParticipantAvatar({
  name,
  avatarKey,
  avatarUrl,
  status,
  speaking = false,
  size = 'sm',
  className,
}: ParticipantAvatarProps) {
  const s = SIZE_STYLES[size]

  return (
    <div
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center rounded-full bg-[#1c1e2b] ring-1 ring-white/[0.1] transition-shadow',
        s.box,
        speaking && 'ring-2 ring-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.45)]',
        className,
      )}
    >
      <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-gradient-to-b from-indigo-500/20 to-[#12131b]">
        {avatarUrl ? (
          <img
            src={resolveAssetUrl(avatarUrl)}
            alt={name}
            className="h-full w-full object-cover"
          />
        ) : avatarKey ? (
          <div
            className={cn('mt-1 bg-no-repeat', s.sprite)}
            style={{
              backgroundImage: `url(${resolveAssetUrl(`/assets/sprites/${avatarKey}.png`)})`,
              backgroundPosition: '0 0',
              backgroundSize: s.bgSize,
              imageRendering: 'pixelated',
            }}
            aria-hidden="true"
          />
        ) : (
          <span className={cn('font-bold text-indigo-200', s.text)}>
            {(name || 'U')[0].toUpperCase()}
          </span>
        )}
      </div>

      {status ? (
        <span
          className={cn(
            'absolute rounded-full ring-2 ring-[#12131b]',
            s.dot,
            statusDotColor(status),
          )}
          aria-label={`Status: ${status}`}
        />
      ) : null}
    </div>
  )
}
