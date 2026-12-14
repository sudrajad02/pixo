import { Badge } from '@/components/ui/badge'
import { cn, resolveAssetUrl } from '@/lib/utils'
import type { MapSummaryDTO } from '@/modules/space/spaceApi'

interface MapTemplatePickerProps {
  maps: MapSummaryDTO[]
  selectedId: string
  onSelect: (id: string) => void
}

export function MapTemplatePicker({ maps, selectedId, onSelect }: MapTemplatePickerProps) {
  return (
    <div className="grid max-h-64 grid-cols-1 gap-2.5 overflow-y-auto pr-1 sm:grid-cols-2">
      {maps.map((m) => (
        <button
          key={m.id}
          type="button"
          onClick={() => onSelect(m.id)}
          className={cn(
            'flex flex-col overflow-hidden rounded-lg border text-left transition cursor-pointer',
            selectedId === m.id
              ? 'border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500'
              : 'border-white/[0.08] bg-[#0d0e15] hover:border-white/[0.18]',
          )}
        >
          <div className="relative h-24 w-full overflow-hidden bg-[#0a0b10]">
            {m.thumbnail_url ? (
              <img
                src={resolveAssetUrl(m.thumbnail_url)}
                alt={m.name}
                className="h-full w-full scale-[1.07] object-cover"
                style={{ imageRendering: 'pixelated' }}
              />
            ) : null}
            <Badge className="absolute right-2 top-2" variant={m.is_template ? 'default' : 'success'}>
              {m.is_template ? 'Template' : 'Custom'}
            </Badge>
          </div>
          <div className="p-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-sm font-medium text-slate-100">{m.name}</p>
              <span className="text-[11px] text-slate-400">
                {m.width_tiles}×{m.height_tiles}
              </span>
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs text-slate-400">{m.description || '2D spatial map'}</p>
          </div>
        </button>
      ))}
    </div>
  )
}
