import { create } from 'zustand'

export type PresenceStatus = 'available' | 'busy' | 'away'

export interface UserDTO {
  id: string
  name: string
  email: string
  avatar_key: string
  avatar_url: string
  status: PresenceStatus
  status_text: string
}

interface AuthState {
  accessToken: string | null
  user: UserDTO | null
  bootstrapped: boolean
  setSession: (accessToken: string, user: UserDTO) => void
  setUser: (user: UserDTO) => void
  clearSession: () => void
  setBootstrapped: (value: boolean) => void
}

export const useAuthStore = create<AuthState>((set) => ({
  accessToken: null,
  user: null,
  bootstrapped: false,
  setSession: (accessToken, user) => set({ accessToken, user, bootstrapped: true }),
  setUser: (user) => set({ user }),
  clearSession: () => set({ accessToken: null, user: null, bootstrapped: true }),
  setBootstrapped: (bootstrapped) => set({ bootstrapped }),
}))
