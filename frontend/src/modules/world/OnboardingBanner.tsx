import { useState } from 'react'
import { Compass, X } from 'lucide-react'
import { Button } from '@/components/ui/button'

const STORAGE_KEY = 'pixo_spatial_onboarding_v1'

export function OnboardingBanner() {
  const [dismissed, setDismissed] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) === '1'
    } catch {
      return false
    }
  })

  if (dismissed) return null

  function handleDismiss() {
    setDismissed(true)
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // ignore storage errors
    }
  }

  return (
    <div className="fixed left-4 top-4 z-20 max-w-xs rounded-2xl border border-indigo-500/30 bg-[#12131b]/92 p-3.5 shadow-2xl shadow-black/50 backdrop-blur-xl animate-fade-up">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
          <Compass className="h-4 w-4 text-cyan-400" />
          <span>Quick Spatial Tips</span>
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="h-6 w-6 -mr-1 -mt-1 text-slate-400 hover:text-slate-100"
          onClick={handleDismiss}
          aria-label="Dismiss spatial tips"
        >
          <X className="h-3.5 w-3.5" />
        </Button>
      </div>
      <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-slate-300">
        <li>
          • Use <kbd className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[10px]">WASD</kbd> or{' '}
          <strong className="text-cyan-300">click any floor tile</strong> to walk.
        </li>
        <li>• Walk near teammates or step into a Private Zone to start proximity audio/video.</li>
        <li>
          • Press <kbd className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[10px]">E</kbd> near boards or{' '}
          <kbd className="rounded bg-white/[0.08] px-1 py-0.5 font-mono text-[10px]">?</kbd> for all shortcuts.
        </li>
      </ul>
    </div>
  )
}
