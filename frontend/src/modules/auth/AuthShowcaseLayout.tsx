import type { ReactNode } from 'react'
import { Lock, PenTool, Radio } from 'lucide-react'
import { PixoLogo } from '@/components/brand/PixoLogo'

interface AuthShowcaseLayoutProps {
  children: ReactNode
}

const HIGHLIGHTS = [
  {
    icon: Radio,
    color: 'text-emerald-400 bg-emerald-500/10 border-emerald-500/25',
    title: 'Proximity Audio & Video',
    desc: 'Walk up to teammates and talk naturally without scheduling another call link.',
  },
  {
    icon: Lock,
    color: 'text-indigo-400 bg-indigo-500/10 border-indigo-500/25',
    title: 'Isolated Private Zones',
    desc: 'Step into dedicated meeting rooms with automatic sound isolation.',
  },
  {
    icon: PenTool,
    color: 'text-cyan-400 bg-cyan-500/10 border-cyan-500/25',
    title: 'Interactive Whiteboards & Embeds',
    desc: 'Sketch together on Excalidraw boards, review Figma files, and customize maps.',
  },
]

export function AuthShowcaseLayout({ children }: AuthShowcaseLayoutProps) {
  return (
    <div className="grid min-h-screen bg-[#0a0b10] text-slate-100 lg:grid-cols-2">
      {/* Left Brand Showcase (Desktop) */}
      <div className="relative hidden flex-col justify-between overflow-hidden border-r border-white/[0.08] bg-[#0d0e15] bg-spatial-grid p-12 lg:flex">
        {/* Ambient brand radial glows */}
        <div className="pointer-events-none absolute -left-24 -top-24 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-80 w-80 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative z-10">
          <PixoLogo variant="horizontal" size="md" showTagline />
        </div>

        <div className="relative z-10 my-auto max-w-lg space-y-8 py-10">
          <div className="space-y-3">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-500/30 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Real-time 2D Spatial Workspace
            </span>
            <h1 className="text-4xl font-bold tracking-tight text-white">
              Your remote office,{' '}
              <span className="bg-gradient-to-r from-indigo-400 via-cyan-300 to-emerald-300 bg-clip-text text-transparent">
                alive in 2D.
              </span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-400">
              Move freely across customizable pixel offices, drop into spontaneous conversations, and collaborate on
              shared tools side by side.
            </p>
          </div>

          <div className="space-y-3">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon
              return (
                <div
                  key={item.title}
                  className="flex items-start gap-3.5 rounded-2xl border border-white/[0.07] bg-[#12131b]/85 p-4 backdrop-blur-md"
                >
                  <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border ${item.color}`}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-100">{item.title}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-slate-400">{item.desc}</p>
                  </div>
                </div>
              )
            })}
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-500">
          Built with Phaser 3, LiveKit Proximity A/V, and real-time spatial sync.
        </p>
      </div>

      {/* Right Focused Auth Column */}
      <div className="relative flex items-center justify-center bg-[#0a0b10] bg-spatial-grid p-4 sm:p-8">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_top,rgba(99,102,241,0.14),transparent_55%)] lg:hidden" />
        <div className="relative z-10 w-full max-w-md">{children}</div>
      </div>
    </div>
  )
}
