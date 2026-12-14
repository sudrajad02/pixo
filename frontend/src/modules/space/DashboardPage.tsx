import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import {
  ArrowRight,
  Copy,
  KeyRound,
  Layers,
  LogOut,
  Plus,
  Search,
  Settings,
  Users,
} from 'lucide-react'
import { PixoLogo } from '@/components/brand/PixoLogo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { ParticipantAvatar } from '@/components/ui/participant-avatar'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn, resolveAssetUrl } from '@/lib/utils'
import { ProfileModal } from '@/modules/auth/ProfileModal'
import { authApi } from '@/modules/auth/authApi'
import { useAuthStore } from '@/modules/auth/authStore'
import { CreateSpaceModal } from '@/modules/space/CreateSpaceModal'
import { EditSpaceModal } from '@/modules/space/EditSpaceModal'
import { JoinByCodeModal } from '@/modules/space/JoinByCodeModal'
import { UploadCustomMapModal } from '@/modules/space/UploadCustomMapModal'
import { spaceApi, type SpaceDTO } from '@/modules/space/spaceApi'

type FilterMode = 'all' | 'owned' | 'joined'

function formatSpaceMapName(mapName: string, spaceSlug: string): string {
  const suffix = ` (${spaceSlug})`
  return mapName.endsWith(suffix) ? mapName.slice(0, -suffix.length) : mapName
}

export function DashboardPage() {
  const navigate = useNavigate()
  const user = useAuthStore((s) => s.user)
  const clearSession = useAuthStore((s) => s.clearSession)

  const [createOpen, setCreateOpen] = useState(false)
  const [joinOpen, setJoinOpen] = useState(false)
  const [uploadMapOpen, setUploadMapOpen] = useState(false)
  const [profileOpen, setProfileOpen] = useState(false)
  const [editingSpace, setEditingSpace] = useState<SpaceDTO | null>(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')

  const { data: spaces = [], isLoading } = useQuery({
    queryKey: ['spaces'],
    queryFn: spaceApi.listSpaces,
    refetchInterval: 15000,
  })

  const totalOnline = useMemo(() => spaces.reduce((acc, sp) => acc + sp.online_count, 0), [spaces])

  const filteredSpaces = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return spaces.filter((sp) => {
      if (filterMode === 'owned' && !sp.is_owner) return false
      if (filterMode === 'joined' && sp.is_owner) return false
      if (!q) return true
      return (
        sp.name.toLowerCase().includes(q) ||
        sp.slug.toLowerCase().includes(q) ||
        sp.map.name.toLowerCase().includes(q) ||
        sp.invite_code.toLowerCase().includes(q)
      )
    })
  }, [spaces, searchQuery, filterMode])

  async function handleLogout() {
    try {
      await authApi.logout()
    } finally {
      clearSession()
      navigate('/login', { replace: true })
    }
  }

  function copyInviteLink(sp: SpaceDTO) {
    const url = `${window.location.origin}/space/${sp.slug}`
    void navigator.clipboard.writeText(url)
    toast.success(`Invite link copied! Code: ${sp.invite_code}`)
  }

  return (
    <div className="min-h-screen bg-[#0a0b10] bg-spatial-grid text-slate-100">
      <header className="sticky top-0 z-20 border-b border-white/[0.08] bg-[#12131b]/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3.5 sm:px-6">
          <PixoLogo variant="horizontal" size="md" showTagline />

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-9 gap-2 rounded-full pl-1.5 pr-3"
              onClick={() => setProfileOpen(true)}
            >
              <ParticipantAvatar
                name={user?.name || 'User'}
                avatarKey={user?.avatar_key || 'avatar_alex'}
                avatarUrl={user?.avatar_url}
                status={user?.status || 'available'}
                size="xs"
              />
              <span className="max-w-28 truncate text-xs font-medium sm:max-w-40">{user?.name}</span>
            </Button>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="ghost" size="icon" onClick={handleLogout} aria-label="Log out">
                  <LogOut className="h-4 w-4" />
                </Button>
              </TooltipTrigger>
              <TooltipContent side="bottom">Log out</TooltipContent>
            </Tooltip>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="mb-1.5 flex flex-wrap items-center gap-2">
              <Badge variant="secondary" className="gap-1.5 text-[11px]">
                <Layers className="h-3 w-3 text-indigo-400" />
                {spaces.length} {spaces.length === 1 ? 'space' : 'spaces'}
              </Badge>
              <Badge variant={totalOnline > 0 ? 'success' : 'secondary'} className="gap-1.5 text-[11px]">
                <Users className="h-3 w-3" />
                {totalOnline} online now
              </Badge>
            </div>
            <h2 className="text-2xl font-bold tracking-tight text-white">Your Workspaces</h2>
            <p className="mt-1 text-sm text-slate-400">
              Jump into an active 2D office or spin up a fresh space for your team.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" onClick={() => setJoinOpen(true)}>
              <KeyRound className="h-4 w-4" />
              Join with Code
            </Button>
            <Button onClick={() => setCreateOpen(true)}>
              <Plus className="h-4 w-4" />
              Create Space
            </Button>
          </div>
        </div>

        {/* Search & Filter Controls */}
        {spaces.length > 0 ? (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search spaces, maps, or codes..."
                className="h-9 pl-9 text-xs"
                aria-label="Search spaces"
              />
            </div>

            <div className="flex items-center gap-1 rounded-xl border border-white/[0.08] bg-[#12131b] p-1">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'owned', label: 'Owned' },
                  { id: 'joined', label: 'Joined' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterMode(tab.id)}
                  className={cn(
                    'rounded-lg px-3 py-1 text-xs font-medium transition cursor-pointer',
                    filterMode === tab.id
                      ? 'bg-[#1f2233] text-white shadow-xs'
                      : 'text-slate-400 hover:text-slate-200',
                  )}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {isLoading ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-64 animate-pulse rounded-xl border border-white/[0.06] bg-[#12131b]/70"
              />
            ))}
          </div>
        ) : spaces.length === 0 ? (
          <Card className="border-dashed border-white/[0.12] bg-[#12131b]/60 bg-spatial-grid p-12 text-center">
            <PixoLogo variant="mark" size="lg" className="mx-auto mb-3 opacity-95 shadow-lg shadow-indigo-500/20" />
            <h3 className="text-lg font-semibold text-white">No spaces yet</h3>
            <p className="mx-auto mt-1 max-w-md text-sm text-slate-400">
              Create your first virtual office from a ready-made pixel template or join an existing team with an invite
              code.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-3">
              <Button variant="outline" onClick={() => setJoinOpen(true)}>
                Join with Code
              </Button>
              <Button onClick={() => setCreateOpen(true)}>Create First Space</Button>
            </div>
          </Card>
        ) : filteredSpaces.length === 0 ? (
          <Card className="border-white/[0.08] bg-[#12131b]/70 p-10 text-center">
            <p className="text-sm font-medium text-slate-200">No spaces match your current filter.</p>
            <Button
              variant="ghost"
              size="sm"
              className="mt-3"
              onClick={() => {
                setSearchQuery('')
                setFilterMode('all')
              }}
            >
              Reset filters
            </Button>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
            {filteredSpaces.map((sp) => {
              const mapDisplayName = formatSpaceMapName(sp.map.name, sp.slug)
              return (
                <Card
                  key={sp.id}
                  className="group flex flex-col overflow-hidden bg-[#12131b] transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-500/40 hover:shadow-indigo-950/30"
                >
                  <div className="relative isolate h-36 overflow-hidden bg-[#12131b]">
                    {sp.map.thumbnail_url ? (
                      <img
                        src={resolveAssetUrl(sp.map.thumbnail_url)}
                        alt={mapDisplayName}
                        className="block h-full w-full scale-[1.07] object-cover opacity-90 transition-transform duration-300 ease-out will-change-transform group-hover:scale-[1.12]"
                        style={{ imageRendering: 'pixelated' }}
                      />
                    ) : null}
                    <div className="pointer-events-none absolute -inset-x-px -bottom-1 top-0 z-10 bg-gradient-to-t from-[#12131b] from-[8%] via-[#12131b]/35 to-black/15" />
                    <div className="absolute left-3 top-3 z-20 flex gap-1.5">
                      <Badge
                        variant={sp.online_count > 0 ? 'success' : 'secondary'}
                        className={cn(
                          'backdrop-blur-md',
                          sp.online_count === 0 && 'border-white/[0.16] bg-[#0a0b10]/75 text-slate-100',
                        )}
                      >
                        <Users className="mr-1 h-3 w-3" />
                        {sp.online_count} online
                      </Badge>
                      {sp.is_owner ? (
                        <Badge className="border-indigo-400/40 bg-[#12131b]/80 text-indigo-200 backdrop-blur-md">
                          Owner
                        </Badge>
                      ) : null}
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 z-20 flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-medium text-slate-200">{mapDisplayName}</span>
                      <button
                        type="button"
                        onClick={() => copyInviteLink(sp)}
                        title="Copy invite code & link"
                        className="shrink-0 rounded-md border border-white/[0.1] bg-[#0a0b10]/85 px-2 py-0.5 font-mono text-[11px] text-cyan-300 backdrop-blur-md transition hover:border-cyan-400/50 cursor-pointer"
                      >
                        {sp.invite_code}
                      </button>
                    </div>
                  </div>

                  <CardHeader className="relative z-10 -mt-px bg-[#12131b] pb-2">
                    <CardTitle className="truncate text-base">{sp.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="flex-1 pb-3">
                    <p className="truncate font-mono text-[11px] text-slate-500">/space/{sp.slug}</p>
                  </CardContent>
                  <CardFooter className="gap-2 border-t border-white/[0.06] pt-3">
                    <Button className="flex-1" size="sm" onClick={() => navigate(`/space/${sp.slug}`)}>
                      Enter Space
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => copyInviteLink(sp)}
                          aria-label={`Copy invite link for ${sp.name}`}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>Copy invite link</TooltipContent>
                    </Tooltip>
                    {sp.is_owner ? (
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Button
                            variant="outline"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => setEditingSpace(sp)}
                            aria-label={`Settings for ${sp.name}`}
                          >
                            <Settings className="h-3.5 w-3.5" />
                          </Button>
                        </TooltipTrigger>
                        <TooltipContent>Space settings</TooltipContent>
                      </Tooltip>
                    ) : null}
                  </CardFooter>
                </Card>
              )
            })}
          </div>
        )}
      </main>

      <CreateSpaceModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        onOpenCustomUpload={() => setUploadMapOpen(true)}
        onCreated={(slug) => navigate(`/space/${slug}`)}
      />
      <JoinByCodeModal open={joinOpen} onOpenChange={setJoinOpen} onJoined={(slug) => navigate(`/space/${slug}`)} />
      <UploadCustomMapModal
        open={uploadMapOpen}
        onOpenChange={setUploadMapOpen}
        onUploaded={() => setCreateOpen(true)}
      />
      <EditSpaceModal space={editingSpace} onClose={() => setEditingSpace(null)} />
      <ProfileModal open={profileOpen} onOpenChange={setProfileOpen} />
    </div>
  )
}
