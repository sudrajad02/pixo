import { useCallback, useEffect, useRef, useState } from 'react'
import { Excalidraw } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import { Check, Cloud, Loader2, Save } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import type { PixoWSClient } from '@/lib/ws'
import { spaceApi } from '@/modules/space/spaceApi'

interface ExcalidrawWhiteboardProps {
  slug: string
  objectUuid: string
  wsClient: PixoWSClient | null
}

function elementsSignature(elements: readonly unknown[]): string {
  return elements
    .map((raw) => {
      const el = raw as { id?: string; version?: number; versionNonce?: number; isDeleted?: boolean }
      return `${el.id ?? ''}:${el.version ?? 0}:${el.versionNonce ?? 0}:${el.isDeleted ? 1 : 0}`
    })
    .join('|')
}

export function ExcalidrawWhiteboard({ slug, objectUuid, wsClient }: ExcalidrawWhiteboardProps) {
  const storageKey = `pixo_wb_${slug}_${objectUuid}`
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const apiRef = useRef<any>(null)
  const applyingRemoteRef = useRef(false)
  const lastEmitRef = useRef(0)
  const lastSigRef = useRef('')
  const latestElementsRef = useRef<readonly unknown[] | null>(null)
  const dirtyRef = useRef(false)
  const saveTimerRef = useRef<number | null>(null)

  const [loading, setLoading] = useState(true)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [initialData, setInitialData] = useState<any>({ elements: [] })

  const persistNow = useCallback(
    async (elements: readonly unknown[], showToast = false) => {
      setSaveState('saving')
      try {
        await spaceApi.saveWhiteboard(slug, objectUuid, elements)
        dirtyRef.current = false
        setSaveState('saved')
        try {
          localStorage.setItem(storageKey, JSON.stringify(elements))
        } catch {
          // ignore localStorage quota
        }
        if (showToast) {
          toast.success('Whiteboard saved')
        }
      } catch {
        setSaveState('error')
        if (showToast) {
          toast.error('Failed to save whiteboard')
        }
      }
    },
    [slug, objectUuid, storageKey],
  )

  // Load persisted whiteboard state from backend (with localStorage fallback)
  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setSaveState('saved')
    dirtyRef.current = false
    latestElementsRef.current = null

    async function load() {
      try {
        const res = await spaceApi.getWhiteboard(slug, objectUuid)
        if (cancelled) return
        const els = Array.isArray(res.elements) ? res.elements : []
        lastSigRef.current = elementsSignature(els)
        latestElementsRef.current = els
        setInitialData({ elements: els })
        try {
          localStorage.setItem(storageKey, JSON.stringify(els))
        } catch {
          // ignore storage quota
        }
      } catch {
        if (cancelled) return
        let fallback: unknown[] = []
        try {
          const saved = localStorage.getItem(storageKey)
          if (saved) fallback = JSON.parse(saved)
        } catch {
          fallback = []
        }
        lastSigRef.current = elementsSignature(fallback)
        latestElementsRef.current = fallback
        setInitialData({ elements: fallback })
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [slug, objectUuid, storageKey])

  // Flush any pending unsaved changes when closing the whiteboard modal
  useEffect(() => {
    return () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current)
        saveTimerRef.current = null
      }
      if (dirtyRef.current && latestElementsRef.current) {
        void spaceApi.saveWhiteboard(slug, objectUuid, latestElementsRef.current).catch(() => {})
      }
    }
  }, [slug, objectUuid])

  // Real-time collaborative sync from teammates over WebSocket
  useEffect(() => {
    if (!wsClient) return
    return wsClient.onMessage((msg) => {
      if (msg.type !== 'whiteboard_sync') return
      const payload = msg.payload as { objectUuid?: string; elements?: unknown[] }
      if (payload.objectUuid !== objectUuid || !Array.isArray(payload.elements)) return

      applyingRemoteRef.current = true
      try {
        lastSigRef.current = elementsSignature(payload.elements)
        latestElementsRef.current = payload.elements
        try {
          localStorage.setItem(storageKey, JSON.stringify(payload.elements))
        } catch {
          // ignore storage quota
        }
        apiRef.current?.updateScene({ elements: payload.elements })
      } finally {
        window.setTimeout(() => {
          applyingRemoteRef.current = false
        }, 60)
      }
    })
  }, [wsClient, objectUuid, storageKey])

  if (loading) {
    return (
      <div className="flex h-[68vh] w-full items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-900/70 text-sm text-slate-300">
        <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
        <span>Loading saved whiteboard...</span>
      </div>
    )
  }

  return (
    <div className="flex h-[68vh] flex-col gap-2">
      <div className="flex items-center justify-between rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-1.5 text-xs">
        <div className="flex items-center gap-2 text-slate-300">
          {saveState === 'saving' ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
              <span>Saving to workspace...</span>
            </>
          ) : saveState === 'error' ? (
            <>
              <Cloud className="h-3.5 w-3.5 text-amber-400" />
              <span className="text-amber-300">Auto-save failed — click Save to retry</span>
            </>
          ) : (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" />
              <span className="text-slate-300">Auto-saved to workspace</span>
            </>
          )}
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-7 px-2.5 text-xs"
          disabled={saveState === 'saving'}
          onClick={() => {
            const els = apiRef.current?.getSceneElements?.() ?? latestElementsRef.current ?? []
            void persistNow(els, true)
          }}
        >
          <Save className="h-3.5 w-3.5" />
          Save
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden rounded-xl border border-slate-800 bg-white">
        <Excalidraw
          key={`${slug}:${objectUuid}`}
          excalidrawAPI={(api) => {
            apiRef.current = api
          }}
          initialData={initialData}
          onChange={(elements) => {
            if (applyingRemoteRef.current) return
            const sig = elementsSignature(elements)
            if (sig === lastSigRef.current) return
            lastSigRef.current = sig
            latestElementsRef.current = elements
            dirtyRef.current = true

            const now = Date.now()
            if (now - lastEmitRef.current >= 150) {
              lastEmitRef.current = now
              try {
                localStorage.setItem(storageKey, JSON.stringify(elements))
              } catch {
                // ignore storage quota
              }
              wsClient?.send('whiteboard_sync', {
                objectUuid,
                elements,
              })
            }

            if (saveTimerRef.current !== null) {
              window.clearTimeout(saveTimerRef.current)
            }
            setSaveState('saving')
            saveTimerRef.current = window.setTimeout(() => {
              saveTimerRef.current = null
              if (latestElementsRef.current) {
                void persistNow(latestElementsRef.current)
              }
            }, 700)
          }}
        />
      </div>
    </div>
  )
}
