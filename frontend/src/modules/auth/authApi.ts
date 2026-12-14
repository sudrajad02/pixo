import { api } from '@/lib/api'
import type { PresenceStatus, UserDTO } from '@/modules/auth/authStore'

export interface AuthResponse {
  access_token: string
  expires_in: number
  user: UserDTO
}

export const authApi = {
  async register(payload: { name: string; email: string; password: string }): Promise<AuthResponse> {
    const res = await api.post<{ data: AuthResponse }>('/auth/register', payload)
    return res.data.data
  },

  async login(payload: { email: string; password: string }): Promise<AuthResponse> {
    const res = await api.post<{ data: AuthResponse }>('/auth/login', payload)
    return res.data.data
  },

  async logout(): Promise<void> {
    await api.post('/auth/logout')
  },

  async getWSTicket(): Promise<string> {
    const res = await api.post<{ data: { ticket: string; expires_in: number } }>('/auth/ws-ticket')
    return res.data.data.ticket
  },

  async getMe(): Promise<UserDTO> {
    const res = await api.get<{ data: UserDTO }>('/users/me')
    return res.data.data
  },

  async updateProfile(payload: {
    name?: string
    avatar_key?: string
    status?: PresenceStatus
    status_text?: string
  }): Promise<UserDTO> {
    const res = await api.patch<{ data: UserDTO }>('/users/me', payload)
    return res.data.data
  },

  async uploadAvatar(file: File): Promise<UserDTO> {
    const form = new FormData()
    form.append('avatar', file)
    const res = await api.post<{ data: UserDTO }>('/users/me/avatar', form)
    return res.data.data
  },
}
