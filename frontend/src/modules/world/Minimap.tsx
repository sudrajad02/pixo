import { LocateFixed, Minus, Plus } from 'lucide-react'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { eventBus } from '@/lib/eventBus'
import { cn, resolveAssetUrl } from '@/lib/utils'
import type { MapDetailDTO } from '@/modules/space/spaceApi'
import { useWorldStore } from '@/modules/world/worldStore'

export function Minimap({ mapDetail }: { mapDetail: MapDetailDTO }) {
  const showMinimap = useWorldStore((s) => s.showMinimap)
  const editorOpen = useWorldStore((s) => s.editorOpen)
  const participants = useWorldStore((s) => s.participants)
  const selfUuid = useWorldStore((s) => s.selfUuid)
  const mapObjects = useWorldStore((s) => s.mapObjects)
  const cameraZoom = useWorldStore((s) => s.cameraZoom)

  if (!showMinimap) return null

  const tileSize = mapDetail.tile_size || 32
  const mapW = mapDetail.width_tiles * tileSize
  const mapH = mapDetail.height_tiles * tileSize
  const zoomPercent = Math.round(cameraZoom * 100)

  return (
    <div
      aria-label="Map overview and camera controls"
      className={cn(
        'fixed bottom-20 left-4 z-20 flex flex-col gap-2 transition-all duration-200',
        editorOpen && 'hidden xl:flex xl:left-[21.5rem]',
      )}
    >
      <div className="overflow-hidden rounded-2xl border border-white/[0.1] bg-[#12131b]/90 p-2.5 shadow-2xl shadow-black/50 backdrop-blur-xl">
        <div className="mb-1.5 flex items-center justify-between text-[11px] font-medium text-slate-400">
          <span className="tracking-wider text-slate-300">MINIMAP</span>
          <span className="font-mono text-[10px] text-slate-500">
            {mapDetail.width_tiles}×{mapDetail.height_tiles}
          </span>
        </div>

        <div
          className="relative w-44 overflow-hidden rounded-xl border border-white/[0.08] bg-[#0a0b10]"
          style={{ aspectRatio: `${mapDetail.width_tiles} / ${mapDetail.height_tiles}` }}
        >
          {mapDetail.thumbnail_url ? (
            <img
              src={resolveAssetUrl(mapDetail.thumbnail_url)}
              alt={mapDetail.name}
              className="pointer-events-none absolute inset-0 h-full w-full object-fill opacity-85"
              style={{ imageRendering: 'pixelated' }}
            />
          ) : null}
          {mapObjects.map((obj) => (
            <div
              key={obj.id}
              title={obj.label}
              className="absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-xs bg-cyan-400 ring-1 ring-[#0a0b10]"
              style={{
                left: `${((obj.tile_x + 0.5) / mapDetail.width_tiles) * 100}%`,
                top: `${((obj.tile_y + 0.5) / mapDetail.height_tiles) * 100}%`,
              }}
            />
          ))}
          {Object.values(participants).map((p) => {
            const isSelf = p.userUuid === selfUuid
            return (
              <div
                key={p.userUuid}
                title={p.name}
                className={cn(
                  'absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-1 ring-[#0a0b10]',
                  isSelf
                    ? 'z-10 bg-indigo-400 shadow-[0_0_6px_rgba(129,140,248,0.9)]'
                    : 'bg-emerald-400',
                )}
                style={{
                  left: `${Math.max(2, Math.min(98, (p.x / mapW) * 100))}%`,
                  top: `${Math.max(2, Math.min(98, (p.y / mapH) * 100))}%`,
                }}
              />
            )
          })}
        </div>

        {/* Micro legend + Camera Zoom Controls */}
        <div className="mt-2 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[10px] text-slate-400">
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-indigo-400" />
              You
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Team
            </span>
          </div>

          <div className="flex items-center rounded-lg border border-white/[0.08] bg-[#1a1c27] p-0.5">
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => eventBus.emit('camera:zoom', { action: 'out' })}
                  aria-label="Zoom out"
                  className="flex h-5 w-5 items-center justify-center rounded text-slate-300 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
                >
                  <Minus className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Zoom out</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => eventBus.emit('camera:zoom', { action: 'reset' })}
                  aria-label="Reset zoom to 200%"
                  className="px-1.5 font-mono text-[10px] text-slate-300 transition hover:text-white cursor-pointer"
                >
                  {zoomPercent}%
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Reset zoom</TooltipContent>
            </Tooltip>

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => eventBus.emit('camera:zoom', { action: 'in' })}
                  aria-label="Zoom in"
                  className="flex h-5 w-5 items-center justify-center rounded text-slate-300 transition hover:bg-white/[0.08] hover:text-white cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Zoom in</TooltipContent>
            </Tooltip>

            <div className="mx-0.5 h-3 w-px bg-white/[0.1]" />

            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => eventBus.emit('camera:recenter', {})}
                  aria-label="Recenter camera on your avatar"
                  className="flex h-5 w-5 items-center justify-center rounded text-indigo-300 transition hover:bg-white/[0.08] hover:text-indigo-200 cursor-pointer"
                >
                  <LocateFixed className="h-3 w-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent side="top">Recenter camera</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </div>
    </div>
  )
}
