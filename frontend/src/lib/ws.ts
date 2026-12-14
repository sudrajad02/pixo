import { authApi } from '@/modules/auth/authApi'
import { getWsBaseUrl } from '@/lib/utils'

export interface WSEnvelope<T = unknown> {
  type: string
  payload: T
}

export type WSStatus = 'disconnected' | 'connecting' | 'connected' | 'reconnecting'

type MessageListener = (msg: WSEnvelope) => void
type StatusListener = (status: WSStatus) => void

export class PixoWSClient {
  private ws: WebSocket | null = null
  private slug: string
  private closedByUser = false
  private reconnectAttempts = 0
  private reconnectTimer: number | null = null
  private messageListeners = new Set<MessageListener>()
  private statusListeners = new Set<StatusListener>()
  private status: WSStatus = 'disconnected'

  constructor(slug: string) {
    this.slug = slug
  }

  private setStatus(next: WSStatus) {
    this.status = next
    for (const l of this.statusListeners) {
      l(next)
    }
  }

  onMessage(fn: MessageListener): () => void {
    this.messageListeners.add(fn)
    return () => this.messageListeners.delete(fn)
  }

  onStatus(fn: StatusListener): () => void {
    this.statusListeners.add(fn)
    fn(this.status)
    return () => this.statusListeners.delete(fn)
  }

  async connect(): Promise<void> {
    this.closedByUser = false
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting')

    try {
      const ticket = await authApi.getWSTicket()
      if (this.closedByUser) return

      const wsBase = getWsBaseUrl()
      const url = `${wsBase}/spaces/${encodeURIComponent(this.slug)}?ticket=${encodeURIComponent(ticket)}`
      const socket = new WebSocket(url)
      this.ws = socket

      socket.onopen = () => {
        this.reconnectAttempts = 0
        this.setStatus('connected')
      }

      socket.onmessage = (ev) => {
        try {
          const parsed = JSON.parse(ev.data as string) as WSEnvelope
          for (const l of this.messageListeners) {
            l(parsed)
          }
        } catch {
          // ignore malformed frames
        }
      }

      socket.onclose = () => {
        this.ws = null
        if (!this.closedByUser) {
          this.scheduleReconnect()
        } else {
          this.setStatus('disconnected')
        }
      }

      socket.onerror = () => {
        socket.close()
      }
    } catch {
      if (!this.closedByUser) {
        this.scheduleReconnect()
      }
    }
  }

  private scheduleReconnect() {
    this.setStatus('reconnecting')
    const delay = Math.min(10000, 750 * Math.pow(1.6, this.reconnectAttempts))
    this.reconnectAttempts += 1
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
    }
    this.reconnectTimer = window.setTimeout(() => {
      void this.connect()
    }, delay)
  }

  send(type: string, payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }))
    }
  }

  disconnect(): void {
    this.closedByUser = true
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
    if (this.ws) {
      this.ws.close(1000, 'user left')
      this.ws = null
    }
    this.setStatus('disconnected')
  }
}
