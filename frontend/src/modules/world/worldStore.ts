import { create } from 'zustand'
import type { RemotePlayerState } from '@/lib/eventBus'
import type { ChatMessageDTO, MapObjectDTO } from '@/modules/space/spaceApi'
import type { WSStatus } from '@/lib/ws'

export interface OnlineParticipant {
  userUuid: string
  name: string
  avatarKey: string
  avatarUrl: string
  zoneId: string
  status: string
  statusText: string
  micOn: boolean
  camOn: boolean
  x: number
  y: number
}

interface WorldState {
  wsStatus: WSStatus
  selfUuid: string | null
  participants: Record<string, OnlineParticipant>
  proximityPeers: string[]
  speakingUuids: string[]
  activeZoneId: string
  activeZoneName: string
  nearbyObject: MapObjectDTO | null
  activeObject: MapObjectDTO | null
  mapObjects: MapObjectDTO[]
  globalMessages: ChatMessageDTO[]
  nearbyMessages: ChatMessageDTO[]
  unreadGlobalCount: number
  unreadNearbyCount: number
  activeChatScope: 'global' | 'nearby'
  micEnabled: boolean
  camEnabled: boolean
  screenSharing: boolean
  audioDeviceId: string
  videoDeviceId: string
  spotlightOpen: boolean
  activeSidebarTab: 'chat' | 'participants' | null
  showMinimap: boolean
  editorOpen: boolean
  shortcutsOpen: boolean
  cameraZoom: number

  setWsStatus: (status: WSStatus) => void
  setRoomSnapshot: (selfUuid: string, players: RemotePlayerState[], objects: MapObjectDTO[]) => void
  upsertParticipant: (p: RemotePlayerState) => void
  removeParticipant: (userUuid: string) => void
  updateParticipantPosZone: (userUuid: string, x: number, y: number, zoneId: string) => void
  updateParticipantStatus: (userUuid: string, status: string, statusText: string, micOn: boolean, camOn: boolean) => void
  updateParticipantProfile: (
    userUuid: string,
    profile: {
      name?: string
      avatarKey?: string
      avatarUrl?: string
      status?: string
      statusText?: string
    },
  ) => void
  setProximityPeers: (peerUuids: string[], activeZoneId: string) => void
  setSpeakingUuids: (uuids: string[]) => void
  setActiveZone: (zoneId: string, zoneName: string) => void
  setNearbyObject: (obj: MapObjectDTO | null) => void
  setActiveObject: (obj: MapObjectDTO | null) => void
  setMapObjects: (objects: MapObjectDTO[]) => void
  setGlobalHistory: (msgs: ChatMessageDTO[]) => void
  appendChatMessage: (msg: ChatMessageDTO) => void
  setActiveChatScope: (scope: 'global' | 'nearby') => void
  setMediaPreferences: (prefs: {
    micEnabled?: boolean
    camEnabled?: boolean
    screenSharing?: boolean
    audioDeviceId?: string
    videoDeviceId?: string
  }) => void
  setSpotlightOpen: (open: boolean) => void
  setActiveSidebarTab: (tab: 'chat' | 'participants' | null) => void
  setShowMinimap: (show: boolean) => void
  setEditorOpen: (open: boolean) => void
  setShortcutsOpen: (open: boolean) => void
  setCameraZoom: (zoom: number) => void
  resetWorld: () => void
}

export const useWorldStore = create<WorldState>((set) => ({
  wsStatus: 'disconnected',
  selfUuid: null,
  participants: {},
  proximityPeers: [],
  speakingUuids: [],
  activeZoneId: '',
  activeZoneName: '',
  nearbyObject: null,
  activeObject: null,
  mapObjects: [],
  globalMessages: [],
  nearbyMessages: [],
  unreadGlobalCount: 0,
  unreadNearbyCount: 0,
  activeChatScope: 'global',
  micEnabled: false,
  camEnabled: false,
  screenSharing: false,
  audioDeviceId: '',
  videoDeviceId: '',
  spotlightOpen: false,
  activeSidebarTab: null,
  showMinimap: true,
  editorOpen: false,
  shortcutsOpen: false,
  cameraZoom: 2,

  setWsStatus: (wsStatus) => set({ wsStatus }),

  setRoomSnapshot: (selfUuid, players, objects) => {
    const map: Record<string, OnlineParticipant> = {}
    for (const p of players) {
      map[p.userUuid] = {
        userUuid: p.userUuid,
        name: p.name,
        avatarKey: p.avatarKey,
        avatarUrl: p.avatarUrl,
        zoneId: p.zoneId,
        status: p.status,
        statusText: p.statusText,
        micOn: p.micOn,
        camOn: p.camOn,
        x: p.x,
        y: p.y,
      }
    }
    set({ selfUuid, participants: map, mapObjects: objects })
  },

  upsertParticipant: (p) =>
    set((state) => ({
      participants: {
        ...state.participants,
        [p.userUuid]: {
          userUuid: p.userUuid,
          name: p.name,
          avatarKey: p.avatarKey,
          avatarUrl: p.avatarUrl,
          zoneId: p.zoneId,
          status: p.status,
          statusText: p.statusText,
          micOn: p.micOn,
          camOn: p.camOn,
          x: p.x,
          y: p.y,
        },
      },
    })),

  removeParticipant: (userUuid) =>
    set((state) => {
      const copy = { ...state.participants }
      delete copy[userUuid]
      return {
        participants: copy,
        proximityPeers: state.proximityPeers.filter((id) => id !== userUuid),
        speakingUuids: state.speakingUuids.filter((id) => id !== userUuid),
      }
    }),

  updateParticipantPosZone: (userUuid, x, y, zoneId) =>
    set((state) => {
      const existing = state.participants[userUuid]
      if (!existing) return state
      if (existing.zoneId === zoneId && Math.abs(existing.x - x) < 16 && Math.abs(existing.y - y) < 16) {
        return state
      }
      return {
        participants: {
          ...state.participants,
          [userUuid]: { ...existing, x, y, zoneId },
        },
      }
    }),

  updateParticipantStatus: (userUuid, status, statusText, micOn, camOn) =>
    set((state) => {
      const existing = state.participants[userUuid]
      if (!existing) return state
      return {
        participants: {
          ...state.participants,
          [userUuid]: { ...existing, status, statusText, micOn, camOn },
        },
      }
    }),

  updateParticipantProfile: (userUuid, profile) =>
    set((state) => {
      const existing = state.participants[userUuid]
      if (!existing) return state
      return {
        participants: {
          ...state.participants,
          [userUuid]: {
            ...existing,
            ...(profile.name !== undefined ? { name: profile.name } : {}),
            ...(profile.avatarKey !== undefined ? { avatarKey: profile.avatarKey } : {}),
            ...(profile.avatarUrl !== undefined ? { avatarUrl: profile.avatarUrl } : {}),
            ...(profile.status !== undefined ? { status: profile.status } : {}),
            ...(profile.statusText !== undefined ? { statusText: profile.statusText } : {}),
          },
        },
      }
    }),

  setProximityPeers: (proximityPeers, activeZoneId) =>
    set((state) => ({
      proximityPeers,
      activeZoneId: activeZoneId ?? state.activeZoneId,
    })),

  setSpeakingUuids: (speakingUuids) => set({ speakingUuids }),
  setActiveZone: (activeZoneId, activeZoneName) => set({ activeZoneId, activeZoneName }),
  setNearbyObject: (nearbyObject) => set({ nearbyObject }),
  setActiveObject: (activeObject) => set({ activeObject }),
  setMapObjects: (mapObjects) => set({ mapObjects }),
  setGlobalHistory: (globalMessages) => set({ globalMessages }),

  appendChatMessage: (msg) =>
    set((state) => {
      const isSelf = msg.sender_uuid === state.selfUuid
      const viewingChat = state.activeSidebarTab === 'chat'
      if (msg.scope === 'nearby') {
        const shouldCount = !isSelf && (!viewingChat || state.activeChatScope !== 'nearby')
        return {
          nearbyMessages: [...state.nearbyMessages.slice(-99), msg],
          unreadNearbyCount: shouldCount ? state.unreadNearbyCount + 1 : state.unreadNearbyCount,
        }
      }
      if (state.globalMessages.some((m) => m.id === msg.id)) {
        return state
      }
      const shouldCount = !isSelf && (!viewingChat || state.activeChatScope !== 'global')
      return {
        globalMessages: [...state.globalMessages.slice(-199), msg],
        unreadGlobalCount: shouldCount ? state.unreadGlobalCount + 1 : state.unreadGlobalCount,
      }
    }),

  setActiveChatScope: (activeChatScope) =>
    set((state) => ({
      activeChatScope,
      unreadGlobalCount: activeChatScope === 'global' ? 0 : state.unreadGlobalCount,
      unreadNearbyCount: activeChatScope === 'nearby' ? 0 : state.unreadNearbyCount,
    })),

  setMediaPreferences: (prefs) => set((state) => ({ ...state, ...prefs })),
  setSpotlightOpen: (spotlightOpen) => set({ spotlightOpen }),

  setActiveSidebarTab: (activeSidebarTab) =>
    set((state) => ({
      activeSidebarTab,
      unreadGlobalCount:
        activeSidebarTab === 'chat' && state.activeChatScope === 'global' ? 0 : state.unreadGlobalCount,
      unreadNearbyCount:
        activeSidebarTab === 'chat' && state.activeChatScope === 'nearby' ? 0 : state.unreadNearbyCount,
    })),

  setShowMinimap: (showMinimap) => set({ showMinimap }),
  setEditorOpen: (editorOpen) => set({ editorOpen }),
  setShortcutsOpen: (shortcutsOpen) => set({ shortcutsOpen }),
  setCameraZoom: (cameraZoom) => set({ cameraZoom }),

  resetWorld: () =>
    set({
      wsStatus: 'disconnected',
      selfUuid: null,
      participants: {},
      proximityPeers: [],
      speakingUuids: [],
      activeZoneId: '',
      activeZoneName: '',
      nearbyObject: null,
      activeObject: null,
      mapObjects: [],
      globalMessages: [],
      nearbyMessages: [],
      unreadGlobalCount: 0,
      unreadNearbyCount: 0,
      activeChatScope: 'global',
      screenSharing: false,
      spotlightOpen: false,
      activeSidebarTab: null,
      editorOpen: false,
      shortcutsOpen: false,
      cameraZoom: 2,
    }),
}))
