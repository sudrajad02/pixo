import { useEffect, useState, type FormEvent } from 'react'
import { AlertTriangle, Check, Copy, ExternalLink, Globe, Loader2, Pencil, ShieldAlert, X } from 'lucide-react'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

const KNOWN_FRAME_BLOCKED_HOSTS = new Set([
  'google.com',
  'www.google.com',
  'mail.google.com',
  'accounts.google.com',
  'github.com',
  'www.github.com',
  'gitlab.com',
  'x.com',
  'www.x.com',
  'twitter.com',
  'www.twitter.com',
  'linkedin.com',
  'www.linkedin.com',
  'instagram.com',
  'www.instagram.com',
  'facebook.com',
  'www.facebook.com',
  'discord.com',
  'slack.com',
  'linear.app',
  'notion.so',
  'www.notion.so',
  'chatgpt.com',
  'claude.ai',
])

const EMBED_EXAMPLES = [
  { name: 'YouTube', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  { name: 'Wikipedia', url: 'https://en.wikipedia.org/wiki/Spatial_computing' },
  { name: 'Excalidraw', url: 'https://excalidraw.com' },
]

function parseHost(rawUrl: string): string {
  try {
    const cleaned = /^https?:\/\//i.test(rawUrl.trim()) ? rawUrl.trim() : `https://${rawUrl.trim()}`
    return new URL(cleaned).hostname.toLowerCase()
  } catch {
    return ''
  }
}

function isKnownFrameBlockedHost(rawUrl: string): boolean {
  const host = parseHost(rawUrl)
  if (!host) return false
  return KNOWN_FRAME_BLOCKED_HOSTS.has(host)
}

function normalizeEmbedUrl(rawUrl: string): string {
  try {
    const parsed = new URL(rawUrl)
    const host = parsed.hostname.toLowerCase()

    // YouTube: watch?v=, /shorts/, /live/, youtu.be/
    if (host.includes('youtube.com')) {
      const v = parsed.searchParams.get('v')
      if (v) return `https://www.youtube.com/embed/${v}`
      const shortsMatch = parsed.pathname.match(/^\/(?:shorts|live)\/([^/?]+)/)
      if (shortsMatch?.[1]) return `https://www.youtube.com/embed/${shortsMatch[1]}`
    }
    if (host === 'youtu.be' && parsed.pathname.length > 1) {
      return `https://www.youtube.com/embed/${parsed.pathname.slice(1)}`
    }

    // Google Docs / Sheets / Slides
    if (host === 'docs.google.com') {
      const docMatch = parsed.pathname.match(/^\/(document|spreadsheets|presentation)\/d\/([^/]+)/)
      if (docMatch) {
        return `https://docs.google.com/${docMatch[1]}/d/${docMatch[2]}/preview`
      }
      if (parsed.pathname.includes('/edit')) {
        return rawUrl.replace('/edit', '/preview')
      }
    }

    // Google Drive file links
    if (host === 'drive.google.com') {
      const fileMatch = parsed.pathname.match(/^\/file\/d\/([^/]+)/)
      if (fileMatch?.[1]) {
        return `https://drive.google.com/file/d/${fileMatch[1]}/preview`
      }
    }

    // Figma
    if (host === 'www.figma.com' || host === 'figma.com') {
      if (!parsed.pathname.startsWith('/embed')) {
        return `https://www.figma.com/embed?embed_host=pixo&url=${encodeURIComponent(rawUrl)}`
      }
    }

    // Loom
    if (host === 'www.loom.com' || host === 'loom.com') {
      const loomMatch = parsed.pathname.match(/^\/share\/([^/?]+)/)
      if (loomMatch?.[1]) return `https://www.loom.com/embed/${loomMatch[1]}`
    }

    // Vimeo
    if (host === 'vimeo.com' || host === 'www.vimeo.com') {
      const vimeoMatch = parsed.pathname.match(/^\/(\d+)/)
      if (vimeoMatch?.[1]) return `https://player.vimeo.com/video/${vimeoMatch[1]}`
    }

    // Miro
    if (host === 'miro.com' || host === 'www.miro.com') {
      const miroMatch = parsed.pathname.match(/^\/app\/board\/([^/?]+)/)
      if (miroMatch?.[1]) return `https://miro.com/app/live-embed/${miroMatch[1]}`
    }

    // Spotify
    if (host === 'open.spotify.com' && !parsed.pathname.startsWith('/embed/')) {
      return `https://open.spotify.com/embed${parsed.pathname}`
    }

    return rawUrl
  } catch {
    return rawUrl
  }
}

interface EmbedViewProps {
  url: string
  label: string
  canEdit?: boolean
  onSave?: (next: { label: string; url: string }) => Promise<void>
}

export function EmbedView({ url, label, canEdit = false, onSave }: EmbedViewProps) {
  const [editing, setEditing] = useState(false)
  const [draftLabel, setDraftLabel] = useState(label)
  const [draftUrl, setDraftUrl] = useState(url)
  const [saving, setSaving] = useState(false)
  const [iframeLoaded, setIframeLoaded] = useState(false)
  const [forceIframe, setForceIframe] = useState(false)

  useEffect(() => {
    setDraftLabel(label)
    setDraftUrl(url)
    setEditing(false)
    setForceIframe(false)
    setIframeLoaded(false)
  }, [label, url])

  const safeUrl = url || 'https://en.wikipedia.org/wiki/Spatial_computing'
  const embedUrl = normalizeEmbedUrl(safeUrl)
  const hostname = parseHost(safeUrl)
  const frameBlocked = isKnownFrameBlockedHost(safeUrl) && !forceIframe
  const draftFrameBlocked = isKnownFrameBlockedHost(draftUrl)

  function copyLink() {
    void navigator.clipboard.writeText(safeUrl)
    toast.success('Link copied to clipboard')
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    if (!onSave) return
    let cleaned = draftUrl.trim()
    if (!cleaned) {
      toast.error('URL cannot be empty')
      return
    }
    if (!/^https?:\/\//i.test(cleaned)) {
      cleaned = `https://${cleaned}`
    }
    try {
      new URL(cleaned)
    } catch {
      toast.error('Please enter a valid URL (e.g. https://...)')
      return
    }

    setSaving(true)
    try {
      await onSave({
        label: draftLabel.trim() || label,
        url: cleaned,
      })
      setEditing(false)
      setForceIframe(false)
      setIframeLoaded(false)
      toast.success('Embed link updated')
    } catch {
      toast.error('Failed to update embed link')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex h-[68vh] flex-col gap-3">
      {editing ? (
        <form
          onSubmit={handleSubmit}
          className="space-y-2.5 rounded-xl border border-indigo-500/40 bg-[#1a1c27] p-3"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={draftLabel}
              onChange={(e) => setDraftLabel(e.target.value)}
              placeholder="Title (e.g. Sprint Roadmap)"
              className="h-8 w-44 text-xs"
              maxLength={120}
              required
            />
            <Input
              value={draftUrl}
              onChange={(e) => setDraftUrl(e.target.value)}
              placeholder="YouTube, Google Docs/Drive, Figma, Loom, Miro, or URL..."
              className="h-8 min-w-56 flex-1 text-xs"
              required
            />
            <div className="flex items-center gap-1.5">
              <Button type="submit" size="sm" className="h-8 px-3 text-xs" disabled={saving}>
                <Check className="h-3.5 w-3.5" />
                {saving ? 'Saving...' : 'Save'}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 px-2 text-xs"
                aria-label="Cancel editing link"
                onClick={() => {
                  setDraftLabel(label)
                  setDraftUrl(url)
                  setEditing(false)
                }}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {draftFrameBlocked ? (
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>
                <strong>{parseHost(draftUrl)}</strong> blocks iframe embedding via browser security headers. It will
                appear as a clean Link Card with an Open in New Tab button.
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-slate-400">
              <span>Embed-friendly:</span>
              {EMBED_EXAMPLES.map((ex) => (
                <button
                  key={ex.name}
                  type="button"
                  onClick={() => setDraftUrl(ex.url)}
                  className="rounded-md border border-white/[0.08] bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300 transition hover:border-cyan-500/40 hover:text-cyan-300 cursor-pointer"
                >
                  {ex.name}
                </button>
              ))}
              <span className="text-slate-500">+ Google Docs/Drive, Figma, Loom, Miro, Spotify</span>
            </div>
          )}
        </form>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#1a1c27]/80 px-3 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <Globe className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
            <span className="truncate text-slate-300">{safeUrl}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2" onClick={copyLink} aria-label="Copy URL">
              <Copy className="h-3.5 w-3.5" />
            </Button>
            {canEdit && onSave ? (
              <Button type="button" size="sm" variant="secondary" className="h-7 px-2.5" onClick={() => setEditing(true)}>
                <Pencil className="h-3.5 w-3.5" />
                Edit Link
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline" className="h-7 px-2.5">
              <a href={safeUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="h-3.5 w-3.5" />
                Open in New Tab
              </a>
            </Button>
          </div>
        </div>
      )}

      {frameBlocked ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0d0e15] bg-spatial-grid p-8 text-center">
          <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/30 bg-amber-500/10 text-amber-300 shadow-lg">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <Badge variant="warning" className="mb-3">
            {hostname} blocks inline iframe
          </Badge>
          <h4 className="text-lg font-semibold text-slate-100">{label}</h4>
          <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
            <strong>{hostname}</strong> restricts embedding inside other apps via browser security headers (
            <code className="rounded bg-white/[0.06] px-1 py-0.5 text-[11px] text-slate-300">X-Frame-Options</code>).
            Open it directly in a new tab, or switch to an embed-friendly link like YouTube, Google Docs, Figma, or
            Loom.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            <Button asChild>
              <a href={safeUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="h-4 w-4" />
                Open {hostname}
              </a>
            </Button>
            <Button type="button" variant="outline" onClick={copyLink}>
              <Copy className="h-4 w-4" />
              Copy Link
            </Button>
            {canEdit && onSave ? (
              <Button type="button" variant="secondary" onClick={() => setEditing(true)}>
                <Pencil className="h-4 w-4" />
                Change Link
              </Button>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => {
              setForceIframe(true)
              setIframeLoaded(false)
            }}
            className="mt-5 text-[11px] text-slate-500 underline-offset-4 transition hover:text-slate-300 hover:underline cursor-pointer"
          >
            Try loading inside iframe anyway
          </button>
        </div>
      ) : (
        <div className="relative flex flex-1 flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-[#0d0e15]">
          {!iframeLoaded ? (
            <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 bg-[#0d0e15]/95 text-xs text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin text-indigo-400" />
              <span>Loading {hostname || 'embedded content'}...</span>
            </div>
          ) : null}
          <iframe
            key={embedUrl}
            title={label}
            src={embedUrl}
            onLoad={() => setIframeLoaded(true)}
            className="h-full w-full flex-1 bg-white"
            sandbox="allow-scripts allow-same-origin allow-popups allow-forms allow-presentation"
            allowFullScreen
          />
          <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] bg-[#12131b] px-3 py-1.5 text-[11px] text-slate-400">
            <span>Blank or refused to connect? Some websites block iframe embedding.</span>
            <a
              href={safeUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex shrink-0 items-center gap-1 font-medium text-cyan-400 hover:text-cyan-300 hover:underline"
            >
              Open in New Tab
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  )
}
