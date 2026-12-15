import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function getApiBaseUrl(): string {
  return (import.meta.env.VITE_API_URL as string | undefined) || 'http://localhost:8080/api/v1'
}

export function getBackendOrigin(): string {
  const apiUrl = getApiBaseUrl()
  if (apiUrl.startsWith('/')) {
    return window.location.origin
  }
  try {
    const parsed = new URL(apiUrl)
    return parsed.origin
  } catch {
    return window.location.origin
  }
}

export function getWsBaseUrl(): string {
  const raw = ((import.meta.env.VITE_WS_URL as string | undefined) || 'ws://localhost:8080/ws').replace(/\/$/, '')
  if (raw.startsWith('/')) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return `${proto}//${window.location.host}${raw}`
  }
  return raw
}

export const ASSET_REV = 'v2'

export function resolveAssetUrl(path?: string | null): string {
  if (!path) return ''
  if (path.startsWith('http://') || path.startsWith('https://')) {
    return path
  }
  if (path.startsWith('/uploads/')) {
    return `${getBackendOrigin()}${path}`
  }
  if (path.startsWith('/assets/') && !path.includes('?')) {
    return `${path}?${ASSET_REV}`
  }
  return path
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      // Fallback below for non-secure contexts
    }
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = text
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.focus()
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}
