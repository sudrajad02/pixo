import { useId } from 'react'
import { cn } from '@/lib/utils'

export type PixoLogoVariant = 'mark' | 'horizontal' | 'stacked'
export type PixoLogoSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl'

interface PixoLogoProps {
  variant?: PixoLogoVariant
  size?: PixoLogoSize
  showTagline?: boolean
  animated?: boolean
  className?: string
}

const MARK_SIZE_PX: Record<PixoLogoSize, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 52,
  xl: 68,
}

const WORDMARK_HEIGHT_PX: Record<PixoLogoSize, number> = {
  xs: 15,
  sm: 19,
  md: 23,
  lg: 29,
  xl: 36,
}

function PixoMarkSvg({ sizePx, animated }: { sizePx: number; animated?: boolean }) {
  const uid = useId().replace(/:/g, '')
  const bgId = `pixo-bg-${uid}`
  const borderId = `pixo-border-${uid}`
  const stemId = `pixo-stem-${uid}`
  const cyanId = `pixo-cyan-${uid}`
  const emeraldId = `pixo-emerald-${uid}`
  const glowId = `pixo-glow-${uid}`

  return (
    <svg
      width={sizePx}
      height={sizePx}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={bgId} x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1E1B4B" />
          <stop offset="55%" stopColor="#0F172A" />
          <stop offset="100%" stopColor="#020617" />
        </linearGradient>
        <linearGradient id={borderId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" stopOpacity="0.6" />
          <stop offset="50%" stopColor="#6366F1" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#22D3EE" stopOpacity="0.48" />
        </linearGradient>
        <linearGradient id={stemId} x1="16" y1="12" x2="46" y2="52" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#818CF8" />
          <stop offset="55%" stopColor="#6366F1" />
          <stop offset="100%" stopColor="#4F46E5" />
        </linearGradient>
        <linearGradient id={cyanId} x1="38" y1="11" x2="48" y2="21" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#67E8F9" />
          <stop offset="100%" stopColor="#06B6D4" />
        </linearGradient>
        <linearGradient id={emeraldId} x1="28" y1="22" x2="36" y2="30" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#6EE7B7" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
        <radialGradient id={glowId} cx="50%" cy="42%" r="48%">
          <stop offset="0%" stopColor="#6366F1" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#6366F1" stopOpacity="0" />
        </radialGradient>
      </defs>

      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${bgId})`} />
      <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${glowId})`} />
      <rect x="2.75" y="2.75" width="58.5" height="58.5" rx="14.25" stroke={`url(#${borderId})`} strokeWidth="1.5" />

      {/* Pixel-Geometric "P" */}
      <rect x="16.6" y="11.2" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <rect x="16.6" y="22.0" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <rect x="16.6" y="32.8" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <rect x="16.6" y="43.6" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />

      <rect x="27.4" y="11.2" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <rect x="38.2" y="11.2" width="9.2" height="9.2" rx="2.4" fill={`url(#${cyanId})`} />

      <rect x="38.2" y="22.0" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <circle
        cx="32.0"
        cy="26.6"
        r="5.2"
        fill="#34D399"
        fillOpacity="0.22"
        className={animated ? 'animate-pulse' : undefined}
      />
      <circle cx="32.0" cy="26.6" r="3.1" fill={`url(#${emeraldId})`} />

      <rect x="27.4" y="32.8" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} />
      <rect x="38.2" y="32.8" width="9.2" height="9.2" rx="2.4" fill={`url(#${stemId})`} fillOpacity="0.88" />

      <rect x="39.8" y="45.2" width="6" height="6" rx="1.6" fill="#22D3EE" fillOpacity="0.5" />
    </svg>
  )
}

function PixoWordmarkSvg({ heightPx }: { heightPx: number }) {
  // Natural viewBox: 98 x 32 (matches our custom geometric "Pixo" paths)
  const widthPx = Math.round((heightPx * 98) / 32)
  return (
    <svg
      width={widthPx}
      height={heightPx}
      viewBox="0 0 98 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className="shrink-0"
      aria-hidden="true"
    >
      <path
        fill="#F8FAFC"
        fillRule="evenodd"
        d="M2 3.2C2 1.98 2.98 1 4.2 1H15.8C22.4 1 26.8 4.85 26.8 10.8C26.8 16.75 22.4 20.6 15.8 20.6H7.5V28.6C7.5 29.7 6.6 30.6 5.5 30.6H4C2.9 30.6 2 29.7 2 28.6V3.2ZM7.5 5.8V15.8H15.3C18.95 15.8 21.2 13.9 21.2 10.8C21.2 7.7 18.95 5.8 15.3 5.8H7.5Z"
      />
      <rect x="33.2" y="0.4" width="5.8" height="5.8" rx="1.6" fill="#22D3EE" />
      <rect x="33.4" y="9.6" width="5.4" height="21" rx="1.8" fill="#F8FAFC" />
      <line x1="48.2" y1="12.1" x2="65.6" y2="28.1" stroke="#F8FAFC" strokeWidth="5.2" strokeLinecap="round" />
      <line x1="65.6" y1="12.1" x2="48.2" y2="28.1" stroke="#F8FAFC" strokeWidth="5.2" strokeLinecap="round" />
      <circle cx="85.5" cy="20.1" r="8.2" stroke="#F8FAFC" strokeWidth="5.2" />
    </svg>
  )
}

export function PixoLogo({
  variant = 'horizontal',
  size = 'md',
  showTagline = false,
  animated = false,
  className,
}: PixoLogoProps) {
  const markPx = MARK_SIZE_PX[size]
  const wordmarkPx = WORDMARK_HEIGHT_PX[size]

  if (variant === 'mark') {
    return (
      <span
        className={cn('inline-flex items-center justify-center rounded-2xl', className)}
        role="img"
        aria-label="Pixo"
      >
        <PixoMarkSvg sizePx={markPx} animated={animated} />
      </span>
    )
  }

  if (variant === 'stacked') {
    return (
      <div className={cn('inline-flex flex-col items-center gap-2.5', className)} role="img" aria-label="Pixo">
        <PixoMarkSvg sizePx={markPx} animated={animated} />
        <div className="flex flex-col items-center gap-1">
          <PixoWordmarkSvg heightPx={wordmarkPx} />
          {showTagline ? (
            <span className="text-xs font-medium tracking-wide text-slate-400">2D Spatial Virtual Office</span>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className={cn('inline-flex items-center gap-3', className)} role="img" aria-label="Pixo">
      <PixoMarkSvg sizePx={markPx} animated={animated} />
      <div className="flex flex-col justify-center">
        <PixoWordmarkSvg heightPx={wordmarkPx} />
        {showTagline ? (
          <span className="mt-0.5 text-[11px] font-medium leading-none tracking-wide text-slate-400">
            2D Spatial Virtual Office
          </span>
        ) : null}
      </div>
    </div>
  )
}
