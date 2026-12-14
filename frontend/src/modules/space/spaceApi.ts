import { api } from '@/lib/api'

export interface MapSummaryDTO {
  id: string
  name: string
  slug: string
  description: string
  thumbnail_url: string
  is_template: boolean
  width_tiles: number
  height_tiles: number
  tile_size: number
  version: number
  created_at: string
  tileset_assets?: Array<{ name: string; url: string }>
}

export interface MapObjectDTO {
  id: string
  object_type: 'whiteboard' | 'embed' | 'portal' | string
  label: string
  tile_x: number
  tile_y: number
  width_tiles: number
  height_tiles: number
  config_json: Record<string, unknown>
}

export interface MapDetailDTO extends MapSummaryDTO {
  tilemap_json: Record<string, unknown>
  objects: MapObjectDTO[]
}

export interface SpaceMemberDTO {
  user_id: string
  name: string
  avatar_key: string
  avatar_url: string
  status: string
  role: string
  last_seen_at: string
}

export interface SpaceDTO {
  id: string
  name: string
  slug: string
  invite_code: string
  owner_id: string
  is_owner: boolean
  max_participants: number
  online_count: number
  settings_json: Record<string, unknown>
  map: MapSummaryDTO
  created_at: string
}

export interface SpaceDetailDTO extends SpaceDTO {
  map_detail: MapDetailDTO
  members: SpaceMemberDTO[]
}

export interface ChatMessageDTO {
  id: string
  sender_uuid: string
  sender_name: string
  scope: 'global' | 'nearby'
  zone_id?: string
  content: string
  created_at: string
}

export interface MediaTokenDTO {
  token: string
  url: string
  room_name: string
  identity: string
}

export const spaceApi = {
  async listTemplates(includeCustom = true): Promise<MapSummaryDTO[]> {
    const res = await api.get<{ data: MapSummaryDTO[] }>('/maps/templates', {
      params: { include_custom: includeCustom },
    })
    return res.data.data
  },

  async uploadCustomMap(formData: FormData): Promise<MapDetailDTO> {
    const res = await api.post<{ data: MapDetailDTO }>('/maps/custom', formData)
    return res.data.data
  },

  async listSpaces(): Promise<SpaceDTO[]> {
    const res = await api.get<{ data: SpaceDTO[] }>('/spaces')
    return res.data.data
  },

  async createSpace(payload: { name: string; map_uuid: string; max_participants?: number }): Promise<SpaceDTO> {
    const res = await api.post<{ data: SpaceDTO }>('/spaces', payload)
    return res.data.data
  },

  async getSpace(slug: string): Promise<SpaceDetailDTO> {
    const res = await api.get<{ data: SpaceDetailDTO }>(`/spaces/${slug}`)
    return res.data.data
  },

  async joinByCode(invite_code: string): Promise<SpaceDTO> {
    const res = await api.post<{ data: SpaceDTO }>('/spaces/join-by-code', { invite_code })
    return res.data.data
  },

  async updateSpace(slug: string, payload: { name?: string; map_uuid?: string; max_participants?: number }): Promise<SpaceDTO> {
    const res = await api.patch<{ data: SpaceDTO }>(`/spaces/${slug}`, payload)
    return res.data.data
  },

  async deleteSpace(slug: string): Promise<void> {
    await api.delete(`/spaces/${slug}`)
  },

  async getMediaToken(slug: string): Promise<MediaTokenDTO> {
    const res = await api.post<{ data: MediaTokenDTO }>(`/spaces/${slug}/media-token`)
    return res.data.data
  },

  async listMessages(slug: string, limit = 50): Promise<ChatMessageDTO[]> {
    const res = await api.get<{ data: ChatMessageDTO[] }>(`/spaces/${slug}/messages`, {
      params: { limit },
    })
    return res.data.data
  },

  async createObject(
    slug: string,
    payload: {
      object_type: 'whiteboard' | 'embed' | 'portal'
      label: string
      tile_x: number
      tile_y: number
      config_json: Record<string, unknown>
    },
  ): Promise<MapObjectDTO> {
    const res = await api.post<{ data: MapObjectDTO }>(`/spaces/${slug}/objects`, payload)
    return res.data.data
  },

  async updateObject(
    slug: string,
    objectUuid: string,
    payload: { label?: string; tile_x?: number; tile_y?: number; config_json?: Record<string, unknown> },
  ): Promise<MapObjectDTO> {
    const res = await api.patch<{ data: MapObjectDTO }>(`/spaces/${slug}/objects/${objectUuid}`, payload)
    return res.data.data
  },

  async deleteObject(slug: string, objectUuid: string): Promise<void> {
    await api.delete(`/spaces/${slug}/objects/${objectUuid}`)
  },

  async getWhiteboard(
    slug: string,
    objectUuid: string,
  ): Promise<{ object_uuid: string; elements: unknown[]; updated_at?: string }> {
    const res = await api.get<{ data: { object_uuid: string; elements: unknown[]; updated_at?: string } }>(
      `/spaces/${slug}/whiteboards/${objectUuid}`,
    )
    return res.data.data
  },

  async saveWhiteboard(
    slug: string,
    objectUuid: string,
    elements: readonly unknown[],
  ): Promise<{ object_uuid: string; elements: unknown[]; updated_at?: string }> {
    const res = await api.put<{ data: { object_uuid: string; elements: unknown[]; updated_at?: string } }>(
      `/spaces/${slug}/whiteboards/${objectUuid}`,
      { elements },
    )
    return res.data.data
  },
}
