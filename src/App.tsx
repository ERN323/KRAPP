import { useState, useEffect, useRef } from 'react'
import {
  Check,
  Trophy,
  Flag,
  Medal,
  Lock,
  Globe,
  Upload,
  UserCog,
  Users,
  CalendarPlus,
  Trash2,
  UserPlus,
  ShieldPlus,
  Send,
  ChevronDown,
  Search,
  LogOut,
  BellRing,
  CheckCircle2,
  Palette,
  ImagePlus,
  Shield,
  Pencil,
  UserMinus,
  ChevronLeft,
  ChevronRight,
  Clock,
  MapPin,
  Navigation,
  ExternalLink,
  Download,
} from 'lucide-react'
import { Session } from '@supabase/supabase-js'
import { DriverProfile, ProfileModal } from './components/ProfileModal'
import { HELMET_OPTIONS, HelmetSvg } from './components/HelmetIcons'
import { COUNTRIES, CountryFlagCircle } from './components/CountryFlags'
import { TrackDayHeader, CardGraphicSvg } from './components/TrackDayTheme'
import { AuthScreen } from './components/AuthScreen'
import { LogoCropModal } from './components/LogoCropModal'
import { InviteRacersModal } from './components/InviteRacersModal'
import { UploadRaceResultsScreen } from './components/UploadRaceResultsScreen'
import { LeagueStandingsScreen } from './components/LeagueStandingsScreen'
import { RaceStandingsScreen } from './components/RaceStandingsScreen'
import { LeagueHallOfFameScreen } from './components/LeagueHallOfFameScreen'
import {
  computeAlphabeticalFinalsSplit,
  exportFinalGridCsv,
} from './lib/speedhiveParser'
import {
  KartingTrackInfo,
  TrackConfigCode,
  filterKartingTracks,
  findKartingTrack,
  getTrackSvgUrl,
  getTrackNavigationLinks,
} from './components/KartingTracks'
import {
  supabase,
  League,
  LeagueRole,
  ALL_LEAGUE_ROLES,
  LeagueMemberItem,
  LeagueTeam,
  LeagueRaceEvent,
  AppNotification,
  fetchAllLeagues,
  createNewLeague,
  joinLeagueInSupabase,
  ensureAndLoadDriverProfile,
  saveDriverProfileToSupabase,
  fetchLeagueMembers,
  assignLeagueMemberRole,
  fetchMyNotifications,
  markAllNotificationsRead,
  createLeagueTeamInSupabase,
  fetchLeagueTeamsWithRosters,
  updateLeagueTeamInSupabase,
  deleteLeagueTeamInSupabase,
  assignRacerToTeamInSupabase,
  removeRacerFromLeagueInSupabase,
  toggleDriverTagInSupabase,
  fetchLeagueEventsInSupabase,
  assignDriverPenaltyInSupabase,
  scheduleLeagueRaceInSupabase,
  updateLeagueRaceInSupabase,
  deleteLeagueRaceInSupabase,
  setRaceRsvpInSupabase,
  fetchLeagueInviteInfoInSupabase,
  fetchEventUploadStateInSupabase,
  PENDING_INVITE_STORAGE_KEY,
  signOutUser,
} from './lib/leaguesRepo'

const STORAGE_KEY = 'krapp_driver_profile_v1'

const DEFAULT_PROFILE: DriverProfile = {
  username: 'USERNAME',
  name: '',
  surname: '',
  driverNumber: '',
  weightKg: '',
  bio: '',
  avatarType: 'none',
  helmetId: 'track-orange',
  customAvatarDataUrl: null,
}

const PRESET_TEAM_COLORS = [
  '#FF6B00',
  '#38BDF8',
  '#EF4444',
  '#22C55E',
  '#EAB308',
  '#A855F7',
  '#EC4899',
  '#FFFFFF',
]

export type AppView =
  | 'home'
  | 'history'
  | 'leagues'
  | 'create-league'
  | 'join-league'
  | 'join-league-password'
  | 'league-detail'
  | 'league-standing'
  | 'league-races'
  | 'league-race-detail'
  | 'league-race-standing'
  | 'league-hall-of-fame'
  | 'league-options'
  | 'my-team'
  | 'my-team-manage-racers'
  | 'assign-roles'
  | 'manage-racers'
  | 'schedule-race'
  | 'upload-race-results'
  | 'create-team'
  | 'create-team-manage-racers'
  | 'league-setting-action'
  | 'notifications'

export type ManageRacersStep =
  | 'list'
  | 'actions'
  | 'select-team'
  | 'remove-confirm'
  | 'tag'
  | 'penalty-races'
  | 'penalty-type'

export function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [authLoading, setAuthLoading] = useState(true)

  const [profile, setProfile] = useState<DriverProfile>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      return saved ? { ...DEFAULT_PROFILE, ...JSON.parse(saved) } : DEFAULT_PROFILE
    } catch {
      return DEFAULT_PROFILE
    }
  })

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)
  const [activeView, setActiveView] = useState<AppView>('home')

  // Leagues state synced directly with Supabase (`leagues` + `league_members`)
  const [allLeagues, setAllLeagues] = useState<League[]>([])
  const [selectedLeague, setSelectedLeague] = useState<League | null>(null)
  const [selectedSettingActionTitle, setSelectedSettingActionTitle] = useState('')

  // Role preview override on the Settings page so user can test Admin / Team Captain / Racer views easily
  const [rolePreviewOverride, setRolePreviewOverride] = useState<LeagueRole | null>(
    null
  )

  // Assign Roles & League Members State
  const [leagueMembers, setLeagueMembers] = useState<LeagueMemberItem[]>([])
  const [loadingMembers, setLoadingMembers] = useState(false)
  const [memberSearchQuery, setMemberSearchQuery] = useState('')
  const [selectedMemberForRole, setSelectedMemberForRole] =
    useState<LeagueMemberItem | null>(null)
  const [assigningRoleLoading, setAssigningRoleLoading] = useState(false)
  const [roleAssignSuccessMsg, setRoleAssignSuccessMsg] = useState('')

  // Create Team / Edit Team Screen State
  const [teamName, setTeamName] = useState('')
  const [teamColorHex, setTeamColorHex] = useState('#FF6B00')
  const [isColorPickerOpen, setIsColorPickerOpen] = useState(false)
  const [teamLogoDataUrl, setTeamLogoDataUrl] = useState<string | null>(null)
  const [rawLogoForCrop, setRawLogoForCrop] = useState<string | null>(null)
  const [isLogoCropModalOpen, setIsLogoCropModalOpen] = useState(false)
  const [selectedTeamDriverIds, setSelectedTeamDriverIds] = useState<string[]>([])
  const [teamRacerSearchQuery, setTeamRacerSearchQuery] = useState('')
  const [teamCreateError, setTeamCreateError] = useState('')
  const [isCreatingTeam, setIsCreatingTeam] = useState(false)
  const teamLogoInputRef = useRef<HTMLInputElement>(null)

  // My Team Inspection & Edit State
  const [leagueTeams, setLeagueTeams] = useState<LeagueTeam[]>([])
  const [loadingTeams, setLoadingTeams] = useState(false)
  const [selectedMyTeamId, setSelectedMyTeamId] = useState<string | null>(null)
  const [isEditingMyTeam, setIsEditingMyTeam] = useState(false)
  const [confirmDeleteTeamId, setConfirmDeleteTeamId] = useState<string | null>(
    null
  )
  const [myTeamSaveMsg, setMyTeamSaveMsg] = useState('')

  // Manage Racers Screen State
  const [manageRacersStep, setManageRacersStep] =
    useState<ManageRacersStep>('list')
  const [selectedManagedRacer, setSelectedManagedRacer] =
    useState<LeagueMemberItem | null>(null)
  const [manageTeamSearchQuery, setManageTeamSearchQuery] = useState('')
  const [leagueRaceEvents, setLeagueRaceEvents] = useState<LeagueRaceEvent[]>([])
  const [selectedPenaltyEvent, setSelectedPenaltyEvent] =
    useState<LeagueRaceEvent | null>(null)
  const [customPenaltyRaceDate, setCustomPenaltyRaceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [customPenaltyRaceName, setCustomPenaltyRaceName] =
    useState('Round 1 Race')
  const [penaltyKind, setPenaltyKind] = useState<'TIME' | 'DSQ'>('TIME')
  const [penaltySecondsInput, setPenaltySecondsInput] = useState('5')
  const [penaltyReasonInput, setPenaltyReasonInput] = useState('')
  const [manageRacerActionLoading, setManageRacerActionLoading] = useState(false)
  const [manageRacerSuccessMsg, setManageRacerSuccessMsg] = useState('')
  const [manageRacerErrorMsg, setManageRacerErrorMsg] = useState('')

  // Schedule Race & League Races State
  const [scheduleCalendarYear, setScheduleCalendarYear] = useState(() =>
    new Date().getFullYear()
  )
  const [scheduleCalendarMonth, setScheduleCalendarMonth] = useState(() =>
    new Date().getMonth()
  )
  const [scheduleRaceDate, setScheduleRaceDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  )
  const [scheduleRaceTime, setScheduleRaceTime] = useState('19:00')
  const [scheduleRaceLocation, setScheduleRaceLocation] = useState('')
  const [scheduleRaceTitle, setScheduleRaceTitle] = useState('')
  const [selectedScheduleTrack, setSelectedScheduleTrack] =
    useState<KartingTrackInfo | null>(null)
  const [scheduleTrackConfig, setScheduleTrackConfig] =
    useState<TrackConfigCode>('A')
  const [isTrackDropdownOpen, setIsTrackDropdownOpen] = useState(false)
  const [trackSearchQuery, setTrackSearchQuery] = useState('')
  const [isDirectionsOpen, setIsDirectionsOpen] = useState(false)
  const [isSchedulingRace, setIsSchedulingRace] = useState(false)
  const [scheduleRaceError, setScheduleRaceError] = useState('')
  const [racesYearFilter, setRacesYearFilter] = useState<string>('ALL')
  const [racesTrackFilter, setRacesTrackFilter] = useState<string>('ALL')
  const [isRacesFilterOpen, setIsRacesFilterOpen] = useState(false)
  const [loadingRaces, setLoadingRaces] = useState(false)
  const [selectedRaceForDetail, setSelectedRaceForDetail] =
    useState<LeagueRaceEvent | null>(null)
  const [isChangingRaceRsvp, setIsChangingRaceRsvp] = useState(false)
  const [savingRaceRsvp, setSavingRaceRsvp] = useState(false)
  const [editingRaceId, setEditingRaceId] = useState<string | null>(null)
  const [confirmDeleteRaceId, setConfirmDeleteRaceId] = useState<string | null>(
    null
  )
  const [isDeletingRace, setIsDeletingRace] = useState(false)
  const [isExportingFinalGrid, setIsExportingFinalGrid] = useState(false)
  const [finalGridExportFeedback, setFinalGridExportFeedback] = useState<{
    type: 'success' | 'error'
    text: string
  } | null>(null)

  // Notifications State
  const [notifications, setNotifications] = useState<AppNotification[]>([])

  // Create League Form State
  const [createName, setCreateName] = useState('')
  const [createCountry, setCreateCountry] = useState('')
  const [createCountrySearch, setCreateCountrySearch] = useState('')
  const [isCreateCountryOpen, setIsCreateCountryOpen] = useState(false)
  const [createIsPrivate, setCreateIsPrivate] = useState(false)
  const [createPassword, setCreatePassword] = useState('')
  const [createError, setCreateError] = useState('')
  const [isSubmittingLeague, setIsSubmittingLeague] = useState(false)

  // Join League Search State
  const [searchLeagueQuery, setSearchLeagueQuery] = useState('')
  const [searchCountryFilter, setSearchCountryFilter] = useState('')
  const [searchCountryInput, setSearchCountryInput] = useState('')
  const [isSearchCountryOpen, setIsSearchCountryOpen] = useState(false)

  // Private League Password Prompt State
  const [pendingJoinLeague, setPendingJoinLeague] = useState<League | null>(null)
  const [joinPasswordInput, setJoinPasswordInput] = useState('')
  const [joinPasswordError, setJoinPasswordError] = useState('')

  // Invite Racers Modal State
  const [isInviteRacersModalOpen, setIsInviteRacersModalOpen] = useState(false)
  const [inviteLeaguePassword, setInviteLeaguePassword] = useState<string | null>(
    null
  )
  const [loadingInvitePassword, setLoadingInvitePassword] = useState(false)

  // Listen to Supabase Auth session (Google OAuth + Email) and persist any URL invite params before OAuth redirect
  useEffect(() => {
    const initialParams = new URLSearchParams(window.location.search)
    const initialInviteLeague = initialParams.get('inviteLeague')
    const initialInvitePwd = initialParams.get('pwd')
    if (initialInviteLeague) {
      try {
        localStorage.setItem(
          PENDING_INVITE_STORAGE_KEY,
          JSON.stringify({
            inviteLeague: initialInviteLeague,
            pwd: initialInvitePwd || '',
          })
        )
      } catch {
        // ignore storage errors
      }
    }

    supabase.auth.getSession().then(({ data: { session: currentSession } }) => {
      setSession(currentSession)
      setAuthLoading(false)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession)
      setAuthLoading(false)
    })

    return () => subscription.unsubscribe()
  }, [])

  // Whenever the user signs in, ensure their `drivers` row exists in Supabase, load all leagues & notifications
  useEffect(() => {
    if (!session?.user) return

    const meta = session.user.user_metadata || {}
    ensureAndLoadDriverProfile({
      fullName: meta.full_name || meta.name,
      email: session.user.email,
      avatarUrl: meta.avatar_url || meta.picture,
    }).then(async (dbProfile) => {
      if (!dbProfile) return

      // Check if localStorage still has previously entered profile details that weren't synced to DB yet
      let localSaved: Partial<DriverProfile> = {}
      try {
        const raw = localStorage.getItem(STORAGE_KEY)
        if (raw) localSaved = JSON.parse(raw)
      } catch {
        // ignore
      }

      const dbIsBlank =
        !dbProfile.name &&
        !dbProfile.surname &&
        !dbProfile.driverNumber &&
        !dbProfile.weightKg
      const localHasData = Boolean(
        localSaved.name ||
          localSaved.surname ||
          localSaved.driverNumber ||
          localSaved.weightKg
      )

      if (dbIsBlank && localHasData) {
        const merged: DriverProfile = {
          username:
            localSaved.username && localSaved.username !== 'USERNAME'
              ? localSaved.username
              : dbProfile.username,
          name: localSaved.name || dbProfile.name,
          surname: localSaved.surname || dbProfile.surname,
          driverNumber: localSaved.driverNumber || dbProfile.driverNumber || '',
          weightKg: localSaved.weightKg || dbProfile.weightKg,
          bio: localSaved.bio || dbProfile.bio,
          avatarType:
            localSaved.avatarType && localSaved.avatarType !== 'none'
              ? localSaved.avatarType
              : dbProfile.avatarType,
          helmetId: localSaved.helmetId || dbProfile.helmetId || 'track-orange',
          customAvatarDataUrl:
            localSaved.customAvatarDataUrl || dbProfile.customAvatarDataUrl,
        }
        setProfile(merged)
        localStorage.setItem(STORAGE_KEY, JSON.stringify(merged))
        await saveDriverProfileToSupabase(merged)
      } else {
        setProfile(dbProfile)
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(dbProfile))
        } catch {
          // ignore
        }
      }
    })

    fetchAllLeagues().then(async (loaded) => {
      setAllLeagues(loaded)

      // Handle QR / Link Invite Deep Link (`?inviteLeague=<uuid>&pwd=<password>`)
      // Works both when already signed in AND after a brand-new user signs up / logs in via Google OAuth
      const params = new URLSearchParams(window.location.search)
      let inviteLeagueId = params.get('inviteLeague')
      let invitePwd = params.get('pwd')

      if (!inviteLeagueId) {
        try {
          const savedInviteRaw = localStorage.getItem(
            PENDING_INVITE_STORAGE_KEY
          )
          if (savedInviteRaw) {
            const parsed = JSON.parse(savedInviteRaw) as {
              inviteLeague?: string
              pwd?: string
            }
            if (parsed.inviteLeague) {
              inviteLeagueId = parsed.inviteLeague
              invitePwd = parsed.pwd || null
            }
          }
        } catch {
          // ignore
        }
      }

      if (inviteLeagueId) {
        // Clear query params & pending invite from storage so refreshes don't re-trigger
        window.history.replaceState({}, '', window.location.pathname)
        try {
          localStorage.removeItem(PENDING_INVITE_STORAGE_KEY)
        } catch {
          // ignore
        }

        const targetLeague = loaded.find((l) => l.id === inviteLeagueId)
        if (targetLeague?.isMember) {
          setSelectedLeague(targetLeague)
          setRolePreviewOverride(null)
          setActiveView('league-detail')
          return
        }

        try {
          const assignedRole = await joinLeagueInSupabase(
            inviteLeagueId,
            invitePwd || undefined
          )
          const refreshed = await fetchAllLeagues()
          setAllLeagues(refreshed)
          const joined = refreshed.find((l) => l.id === inviteLeagueId)
          if (joined) {
            setSelectedLeague({
              ...joined,
              isMember: true,
              myRole: assignedRole,
            })
            setRolePreviewOverride(null)
            setActiveView('league-detail')
          }
        } catch {
          if (targetLeague && targetLeague.isPrivate) {
            setPendingJoinLeague(targetLeague)
            setJoinPasswordInput(invitePwd || '')
            setJoinPasswordError('')
            setActiveView('join-league-password')
          }
        }
      }
    })
    fetchMyNotifications().then((loaded) => setNotifications(loaded))
  }, [session])

  // Refresh leagues or notifications when navigating
  useEffect(() => {
    if (!session) return
    if (activeView === 'leagues' || activeView === 'join-league') {
      fetchAllLeagues().then((loaded) => setAllLeagues(loaded))
    }
    if (activeView === 'home' || activeView === 'notifications') {
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    }
  }, [activeView, session])

  const unreadNotificationsCount = notifications.filter((n) => !n.isRead).length

  const handleOpenNotifications = async () => {
    setActiveView('notifications')
    const latest = await fetchMyNotifications()
    setNotifications(latest.map((n) => ({ ...n, isRead: true })))
    await markAllNotificationsRead()
  }

  const handleSaveProfile = async (updated: DriverProfile) => {
    setProfile(updated)
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
    } catch (e) {
      console.error('Failed to save profile to localStorage', e)
    }
    const savedFromDb = await saveDriverProfileToSupabase(updated)
    if (savedFromDb) {
      setProfile(savedFromDb)
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(savedFromDb))
      } catch {
        // ignore
      }
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen w-full bg-[#0d1114] text-white flex items-center justify-center">
        <span className="font-display font-extrabold text-xl tracking-wider text-[#FF6B00] uppercase animate-pulse">
          LOADING KRAPP TELEMETRY...
        </span>
      </div>
    )
  }

  if (!session) {
    return <AuthScreen />
  }

  const selectedHelmet =
    HELMET_OPTIONS.find((h) => h.id === profile.helmetId) || HELMET_OPTIONS[0]

  const hasConfiguredProfile =
    profile.avatarType !== 'none' ||
    Boolean(profile.name || profile.surname || profile.weightKg || profile.bio)

  // Only show leagues the user is a member of in "MY LEAGUES"
  const myLeagues = allLeagues.filter((l) => l.isMember)

  // All leagues in "JOIN LEAGUE" search screen
  const filteredSearchLeagues = allLeagues.filter((league) => {
    const matchesName =
      !searchLeagueQuery.trim() ||
      league.name.toLowerCase().includes(searchLeagueQuery.trim().toLowerCase())
    const matchesCountry =
      !searchCountryFilter ||
      league.country.toUpperCase() === searchCountryFilter.toUpperCase()
    return matchesName && matchesCountry
  })

  // Filtered countries for Create League dropdown
  const filteredCreateCountries = COUNTRIES.filter(
    (c) =>
      !createCountrySearch.trim() ||
      c.name.toLowerCase().includes(createCountrySearch.trim().toLowerCase())
  )

  // Filtered countries for Join League dropdown
  const filteredSearchCountries = COUNTRIES.filter(
    (c) =>
      !searchCountryInput.trim() ||
      c.name.toLowerCase().includes(searchCountryInput.trim().toLowerCase())
  )

  // Format a member row as "NAME SURNAME - NUMBER" matching the skeleton mockup
  const formatMemberLabel = (member: LeagueMemberItem, index: number) => {
    const fullName =
      `${member.firstName} ${member.surname}`.trim() ||
      member.displayName ||
      member.handle.replace(/^@/, '')
    const num = member.driverNumber.trim() || String(index + 1)
    return `${fullName.toUpperCase()} - ${num}`
  }

  // Build standardized Racer fields + combined "Driver ID" ("E.Adlers - 33") for Track Owners & CSV Export
  const buildRacerExportData = (member: LeagueMemberItem, index: number) => {
    const toTitleWords = (raw: string) =>
      raw
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
        .join(' ')

    let first = (member.firstName || '').trim()
    let last = (member.surname || '').trim()
    const cleanNumber = (member.driverNumber || '').trim() || String(index + 1)
    const teamFromRoster = leagueTeams.find((t) =>
      t.members.some((m) => m.driverId === member.driverId)
    )?.name
    const cleanTeam = (member.teamName || teamFromRoster || '').trim()

    if (!first && !last) {
      const fallbackFull = (
        member.displayName || member.handle.replace(/^@/, '')
      ).trim()

      // Preserve already-formatted guest/track Driver IDs like "G.Racer36 - 40"
      const alreadyTrackIdMatch = fallbackFull.match(
        /^([^\s.]+)\.([^\s-]+)\s*-\s*(\d+)$/i
      )
      if (alreadyTrackIdMatch) {
        return {
          name: alreadyTrackIdMatch[1],
          surname: alreadyTrackIdMatch[2],
          number: alreadyTrackIdMatch[3] || cleanNumber,
          team: cleanTeam,
          driverId: `${alreadyTrackIdMatch[1]}.${alreadyTrackIdMatch[2]} - ${alreadyTrackIdMatch[3]}`,
        }
      }

      const withoutNum = fallbackFull.replace(/\s*-\s*\d+\s*$/, '').trim()
      const parts = withoutNum.split(/\s+/).filter(Boolean)
      first = parts[0] || 'Driver'
      last = parts.slice(1).join(' ')
    }

    const cleanName = toTitleWords(first)
    const cleanSurname = toTitleWords(last)

    // Format: [first letter of name].[surname] - [driver number] -> e.g. "E.Adlers - 33"
    const firstInitial = cleanName ? cleanName.charAt(0).toUpperCase() : ''
    const driverIdTrackFormat =
      firstInitial && cleanSurname
        ? `${firstInitial}.${cleanSurname} - ${cleanNumber}`
        : `${cleanName || cleanSurname || 'Driver'} - ${cleanNumber}`

    return {
      name: cleanName,
      surname: cleanSurname,
      number: cleanNumber,
      team: cleanTeam,
      driverId: driverIdTrackFormat,
    }
  }

  const handleExportLeagueRacersCsv = () => {
    if (!selectedLeague || leagueMembers.length === 0) return

    const escapeCsvField = (val: string) => {
      const str = String(val ?? '')
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`
      }
      return str
    }

    const headers = ['Name', 'Surname', 'Number', 'Team', 'Driver ID']
    const rows = leagueMembers.map((member, idx) => {
      const row = buildRacerExportData(member, idx)
      return [
        escapeCsvField(row.name),
        escapeCsvField(row.surname),
        escapeCsvField(row.number),
        escapeCsvField(row.team),
        escapeCsvField(row.driverId),
      ].join(',')
    })

    // Include UTF-8 BOM (\uFEFF) so Excel opens Latvian/Lithuanian characters accurately
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n')
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    const safeLeagueSlug =
      selectedLeague.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'league'
    link.href = url
    link.setAttribute('download', `${safeLeagueSlug}_racers.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    URL.revokeObjectURL(url)

    setManageRacerSuccessMsg(
      `Exported ${leagueMembers.length} racers to ${safeLeagueSlug}_racers.csv!`
    )
  }

  // Filtered league members for "ASSIGN ROLES" search box
  const filteredLeagueMembers = leagueMembers.filter((member, idx) => {
    if (!memberSearchQuery.trim()) return true
    const label = formatMemberLabel(member, idx).toLowerCase()
    const handle = member.handle.toLowerCase()
    const q = memberSearchQuery.trim().toLowerCase()
    return label.includes(q) || handle.includes(q)
  })

  // Filtered league members for "CREATE TEAM -> MANAGE RACERS"
  const filteredTeamRacers = leagueMembers.filter((member, idx) => {
    if (!teamRacerSearchQuery.trim()) return true
    const label = formatMemberLabel(member, idx).toLowerCase()
    const handle = member.handle.toLowerCase()
    const q = teamRacerSearchQuery.trim().toLowerCase()
    return label.includes(q) || handle.includes(q)
  })

  // Selected members shown in "TEAM SUMMARY" box on Create Team screen
  const selectedTeamMembers = leagueMembers.filter((m) =>
    selectedTeamDriverIds.includes(m.driverId)
  )

  const handleOpenCreateLeague = () => {
    setCreateName('')
    setCreateCountry('')
    setCreateCountrySearch('')
    setIsCreateCountryOpen(false)
    setCreateIsPrivate(false)
    setCreatePassword('')
    setCreateError('')
    setActiveView('create-league')
  }

  const handleConfirmCreateLeague = async () => {
    if (!createName.trim()) {
      setCreateError('Please enter a league name')
      return
    }
    if (!createCountry.trim()) {
      setCreateError('Please select a country')
      return
    }
    if (createIsPrivate && !createPassword.trim()) {
      setCreateError('Please enter a password for this private league')
      return
    }

    setIsSubmittingLeague(true)
    setCreateError('')
    try {
      const created = await createNewLeague({
        name: createName,
        country: createCountry,
        isPrivate: createIsPrivate,
        password: createIsPrivate ? createPassword : undefined,
      })

      const refreshed = await fetchAllLeagues()
      setAllLeagues(refreshed.length > 0 ? refreshed : [created, ...allLeagues])
      setSelectedLeague(created)
      setRolePreviewOverride(null)
      setActiveView('league-detail')
    } catch (err: unknown) {
      setCreateError(
        err instanceof Error ? err.message : 'Failed to create league in Supabase'
      )
    } finally {
      setIsSubmittingLeague(false)
    }
  }

  const handleSelectLeagueFromSearch = async (league: League) => {
    if (league.isMember) {
      setSelectedLeague(league)
      setRolePreviewOverride(null)
      setActiveView('league-detail')
      return
    }

    if (!league.isPrivate) {
      try {
        const assignedRole = await joinLeagueInSupabase(league.id)
        const updatedLeague: League = {
          ...league,
          isMember: true,
          myRole: assignedRole,
        }
        setAllLeagues((prev) =>
          prev.map((l) => (l.id === league.id ? updatedLeague : l))
        )
        setSelectedLeague(updatedLeague)
        setRolePreviewOverride(null)
        setActiveView('league-detail')
      } catch (err: unknown) {
        alert(err instanceof Error ? err.message : 'Could not join league')
      }
      return
    }

    setPendingJoinLeague(league)
    setJoinPasswordInput('')
    setJoinPasswordError('')
    setActiveView('join-league-password')
  }

  const handleSubmitJoinPassword = async (e?: React.FormEvent) => {
    if (e) e.preventDefault()
    if (!pendingJoinLeague) return

    setJoinPasswordError('')
    try {
      const assignedRole = await joinLeagueInSupabase(
        pendingJoinLeague.id,
        joinPasswordInput
      )
      const updatedLeague: League = {
        ...pendingJoinLeague,
        isMember: true,
        myRole: assignedRole,
      }
      setAllLeagues((prev) =>
        prev.map((l) => (l.id === pendingJoinLeague.id ? updatedLeague : l))
      )
      setSelectedLeague(updatedLeague)
      setRolePreviewOverride(null)
      setActiveView('league-detail')
    } catch (err: unknown) {
      setJoinPasswordError(
        err instanceof Error ? err.message : 'Incorrect password'
      )
    }
  }

  const handleOpenAssignRoles = async () => {
    if (!selectedLeague) return
    setMemberSearchQuery('')
    setSelectedMemberForRole(null)
    setRoleAssignSuccessMsg('')
    setActiveView('assign-roles')
    setLoadingMembers(true)
    const members = await fetchLeagueMembers(selectedLeague.id)
    setLeagueMembers(members)
    setLoadingMembers(false)
  }

  const handleAssignRoleToMember = async (newRole: LeagueRole) => {
    if (!selectedLeague || !selectedMemberForRole) return
    setAssigningRoleLoading(true)
    setRoleAssignSuccessMsg('')
    try {
      await assignLeagueMemberRole(
        selectedLeague.id,
        selectedMemberForRole.driverId,
        newRole
      )

      const updatedMember: LeagueMemberItem = {
        ...selectedMemberForRole,
        appRole: newRole,
      }
      setSelectedMemberForRole(updatedMember)
      setLeagueMembers((prev) =>
        prev.map((m) =>
          m.driverId === updatedMember.driverId ? updatedMember : m
        )
      )
      setRoleAssignSuccessMsg(
        `Assigned ${newRole} & sent notification to ${
          updatedMember.displayName || updatedMember.handle
        }`
      )
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to assign role')
    } finally {
      setAssigningRoleLoading(false)
    }
  }

  const handleOpenCreateTeam = async () => {
    if (!selectedLeague) return
    setTeamName('')
    setTeamColorHex('#FF6B00')
    setIsColorPickerOpen(false)
    setTeamLogoDataUrl(null)
    setRawLogoForCrop(null)
    setSelectedTeamDriverIds([])
    setTeamRacerSearchQuery('')
    setTeamCreateError('')
    setActiveView('create-team')
    setLoadingMembers(true)
    const members = await fetchLeagueMembers(selectedLeague.id)
    setLeagueMembers(members)
    setLoadingMembers(false)
  }

  const handleLogoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setRawLogoForCrop(reader.result)
        setIsLogoCropModalOpen(true)
      }
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleToggleTeamRacer = (driverId: string) => {
    setSelectedTeamDriverIds((prev) =>
      prev.includes(driverId)
        ? prev.filter((id) => id !== driverId)
        : [...prev, driverId]
    )
  }

  const handleConfirmCreateTeam = async () => {
    if (!selectedLeague) return
    if (!teamName.trim()) {
      setTeamCreateError('Please enter a team name')
      return
    }
    const cleanHex = teamColorHex.trim().startsWith('#')
      ? teamColorHex.trim()
      : `#${teamColorHex.trim()}`

    setIsCreatingTeam(true)
    setTeamCreateError('')
    try {
      await createLeagueTeamInSupabase({
        leagueId: selectedLeague.id,
        name: teamName,
        colorHex: cleanHex,
        logoUrl: teamLogoDataUrl,
        driverIds: selectedTeamDriverIds,
      })

      // Refresh notifications in case the creator added themselves to the team
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
      setActiveView('league-options')
    } catch (err: unknown) {
      setTeamCreateError(
        err instanceof Error ? err.message : 'Failed to create team'
      )
    } finally {
      setIsCreatingTeam(false)
    }
  }

  const populateTeamEditFields = (team: LeagueTeam) => {
    setTeamName(team.name)
    setTeamColorHex(team.colorHex || '#FF6B00')
    setTeamLogoDataUrl(team.logoUrl)
    setSelectedTeamDriverIds(team.members.map((m) => m.driverId))
    setTeamCreateError('')
  }

  const handleOpenMyTeam = async () => {
    if (!selectedLeague) return
    setIsEditingMyTeam(false)
    setMyTeamSaveMsg('')
    setTeamCreateError('')
    setActiveView('my-team')
    setLoadingTeams(true)
    const [teams, members] = await Promise.all([
      fetchLeagueTeamsWithRosters(selectedLeague.id),
      fetchLeagueMembers(selectedLeague.id),
    ])
    setLeagueTeams(teams)
    setLeagueMembers(members)
    const myTeam = teams.find((t) => t.isMyTeam) || teams[0] || null
    if (myTeam) {
      setSelectedMyTeamId(myTeam.id)
      populateTeamEditFields(myTeam)
    } else {
      setSelectedMyTeamId(null)
    }
    setLoadingTeams(false)
  }

  const handleSelectTeamToInspect = (team: LeagueTeam) => {
    setSelectedMyTeamId(team.id)
    setIsEditingMyTeam(false)
    setConfirmDeleteTeamId(null)
    setMyTeamSaveMsg('')
    populateTeamEditFields(team)
  }

  const handleDeleteTeam = async (teamId: string) => {
    if (!selectedLeague) return
    setIsCreatingTeam(true)
    setTeamCreateError('')
    setMyTeamSaveMsg('')
    try {
      await deleteLeagueTeamInSupabase(teamId)
      const refreshed = await fetchLeagueTeamsWithRosters(selectedLeague.id)
      setLeagueTeams(refreshed)
      setIsEditingMyTeam(false)
      setConfirmDeleteTeamId(null)
      const nextTeam = refreshed.find((t) => t.isMyTeam) || refreshed[0] || null
      if (nextTeam) {
        setSelectedMyTeamId(nextTeam.id)
        populateTeamEditFields(nextTeam)
        setMyTeamSaveMsg('Team deleted.')
      } else {
        setSelectedMyTeamId(null)
      }
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setTeamCreateError(
        err instanceof Error ? err.message : 'Failed to delete team'
      )
    } finally {
      setIsCreatingTeam(false)
    }
  }

  const handleKickTeamMemberDirect = async (
    team: LeagueTeam,
    driverIdToKick: string
  ) => {
    if (!selectedLeague) return
    const updatedDriverIds = team.members
      .map((m) => m.driverId)
      .filter((id) => id !== driverIdToKick)

    setIsCreatingTeam(true)
    setMyTeamSaveMsg('')
    setTeamCreateError('')
    try {
      await updateLeagueTeamInSupabase({
        teamId: team.id,
        name: isEditingMyTeam ? teamName : team.name,
        colorHex: isEditingMyTeam ? teamColorHex : team.colorHex,
        logoUrl: isEditingMyTeam ? teamLogoDataUrl : team.logoUrl,
        driverIds: updatedDriverIds,
      })

      setSelectedTeamDriverIds(updatedDriverIds)
      const refreshed = await fetchLeagueTeamsWithRosters(selectedLeague.id)
      setLeagueTeams(refreshed)
      setMyTeamSaveMsg('Teammate removed from team.')
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setTeamCreateError(
        err instanceof Error ? err.message : 'Failed to remove teammate'
      )
    } finally {
      setIsCreatingTeam(false)
    }
  }

  const handleSaveMyTeamChanges = async () => {
    if (!selectedLeague || !selectedMyTeamId) return
    if (!teamName.trim()) {
      setTeamCreateError('Team name cannot be empty')
      return
    }
    const cleanHex = teamColorHex.trim().startsWith('#')
      ? teamColorHex.trim()
      : `#${teamColorHex.trim()}`

    setIsCreatingTeam(true)
    setTeamCreateError('')
    setMyTeamSaveMsg('')
    try {
      await updateLeagueTeamInSupabase({
        teamId: selectedMyTeamId,
        name: teamName,
        colorHex: cleanHex,
        logoUrl: teamLogoDataUrl,
        driverIds: selectedTeamDriverIds,
      })

      const refreshed = await fetchLeagueTeamsWithRosters(selectedLeague.id)
      setLeagueTeams(refreshed)
      setIsEditingMyTeam(false)
      setMyTeamSaveMsg('Team updated & notifications sent!')
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setTeamCreateError(
        err instanceof Error ? err.message : 'Failed to update team'
      )
    } finally {
      setIsCreatingTeam(false)
    }
  }

  const handleOpenManageRacers = async () => {
    if (!selectedLeague) return
    setMemberSearchQuery('')
    setSelectedManagedRacer(null)
    setManageRacersStep('list')
    setManageTeamSearchQuery('')
    setManageRacerSuccessMsg('')
    setManageRacerErrorMsg('')
    setActiveView('manage-racers')
    setLoadingMembers(true)
    const [members, teams, events] = await Promise.all([
      fetchLeagueMembers(selectedLeague.id),
      fetchLeagueTeamsWithRosters(selectedLeague.id),
      fetchLeagueEventsInSupabase(selectedLeague.id),
    ])
    setLeagueMembers(members)
    setLeagueTeams(teams)
    setLeagueRaceEvents(events)
    setLoadingMembers(false)
  }

  const handleAssignRacerToTeam = async (teamId: string | null) => {
    if (!selectedLeague || !selectedManagedRacer) return
    setManageRacerActionLoading(true)
    setManageRacerErrorMsg('')
    setManageRacerSuccessMsg('')
    try {
      await assignRacerToTeamInSupabase(
        selectedLeague.id,
        selectedManagedRacer.driverId,
        teamId
      )
      const [members, teams] = await Promise.all([
        fetchLeagueMembers(selectedLeague.id),
        fetchLeagueTeamsWithRosters(selectedLeague.id),
      ])
      setLeagueMembers(members)
      setLeagueTeams(teams)
      const updatedRacer =
        members.find((m) => m.driverId === selectedManagedRacer.driverId) ||
        selectedManagedRacer
      setSelectedManagedRacer(updatedRacer)
      const assignedTeam = teams.find((t) => t.id === teamId)
      setManageRacerSuccessMsg(
        assignedTeam
          ? `Assigned to team ${assignedTeam.name}!`
          : 'Removed from team.'
      )
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setManageRacerErrorMsg(
        err instanceof Error ? err.message : 'Failed to update team assignment'
      )
    } finally {
      setManageRacerActionLoading(false)
    }
  }

  const handleConfirmRemoveRacerFromLeague = async () => {
    if (!selectedLeague || !selectedManagedRacer) return
    setManageRacerActionLoading(true)
    setManageRacerErrorMsg('')
    setManageRacerSuccessMsg('')
    try {
      await removeRacerFromLeagueInSupabase(
        selectedLeague.id,
        selectedManagedRacer.driverId
      )
      const [members, teams] = await Promise.all([
        fetchLeagueMembers(selectedLeague.id),
        fetchLeagueTeamsWithRosters(selectedLeague.id),
      ])
      setLeagueMembers(members)
      setLeagueTeams(teams)
      setSelectedManagedRacer(null)
      setManageRacersStep('list')
    } catch (err: unknown) {
      setManageRacerErrorMsg(
        err instanceof Error ? err.message : 'Failed to remove racer from league'
      )
    } finally {
      setManageRacerActionLoading(false)
    }
  }

  const handleToggleRacerTag = async (tag: '#debitant' | '#heavyweight') => {
    if (!selectedLeague || !selectedManagedRacer) return
    setManageRacerActionLoading(true)
    setManageRacerErrorMsg('')
    setManageRacerSuccessMsg('')
    try {
      const updatedTags = await toggleDriverTagInSupabase(
        selectedLeague.id,
        selectedManagedRacer.driverId,
        tag
      )
      const updatedRacer: LeagueMemberItem = {
        ...selectedManagedRacer,
        tags: updatedTags,
      }
      setSelectedManagedRacer(updatedRacer)
      setLeagueMembers((prev) =>
        prev.map((m) =>
          m.driverId === updatedRacer.driverId ? updatedRacer : m
        )
      )
      setManageRacerSuccessMsg(
        updatedTags.includes(tag)
          ? `Added ${tag.toUpperCase()} tag!`
          : `Removed ${tag.toUpperCase()} tag.`
      )
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setManageRacerErrorMsg(
        err instanceof Error ? err.message : 'Failed to toggle tag'
      )
    } finally {
      setManageRacerActionLoading(false)
    }
  }

  const handleConfirmAssignPenalty = async () => {
    if (!selectedLeague || !selectedManagedRacer) return
    const parsedSeconds = parseFloat(penaltySecondsInput)
    if (penaltyKind === 'TIME' && (Number.isNaN(parsedSeconds) || parsedSeconds <= 0)) {
      setManageRacerErrorMsg('Please enter valid penalty seconds (> 0)')
      return
    }

    setManageRacerActionLoading(true)
    setManageRacerErrorMsg('')
    setManageRacerSuccessMsg('')
    try {
      await assignDriverPenaltyInSupabase({
        leagueId: selectedLeague.id,
        targetDriverId: selectedManagedRacer.driverId,
        eventId: selectedPenaltyEvent ? selectedPenaltyEvent.id : null,
        kind: penaltyKind,
        seconds: penaltyKind === 'TIME' ? parsedSeconds : 0,
        reason: penaltyReasonInput.trim(),
        fallbackDate: customPenaltyRaceDate,
        fallbackName: customPenaltyRaceName.trim() || 'Race Event',
      })

      const refreshedEvents = await fetchLeagueEventsInSupabase(
        selectedLeague.id
      )
      setLeagueRaceEvents(refreshedEvents)
      setManageRacerSuccessMsg(
        penaltyKind === 'TIME'
          ? `Assigned +${parsedSeconds}s time penalty!`
          : 'Assigned Disqualification (DSQ — banned for next race)!'
      )
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
    } catch (err: unknown) {
      setManageRacerErrorMsg(
        err instanceof Error ? err.message : 'Failed to assign penalty'
      )
    } finally {
      setManageRacerActionLoading(false)
    }
  }

  const handleOpenScheduleRace = () => {
    if (!selectedLeague) return
    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = now.getMonth()
    const dd = String(now.getDate()).padStart(2, '0')
    setEditingRaceId(null)
    setScheduleCalendarYear(yyyy)
    setScheduleCalendarMonth(mm)
    setScheduleRaceDate(`${yyyy}-${String(mm + 1).padStart(2, '0')}-${dd}`)
    setScheduleRaceTime('19:00')
    setScheduleRaceLocation('')
    setScheduleRaceTitle('')
    setSelectedScheduleTrack(null)
    setScheduleTrackConfig('A')
    setIsTrackDropdownOpen(false)
    setTrackSearchQuery('')
    setScheduleRaceError('')
    setActiveView('schedule-race')
  }

  const handleOpenEditRace = (race: LeagueRaceEvent) => {
    if (!selectedLeague) return
    setEditingRaceId(race.id)
    const parts = (race.eventDate || '').split('-')
    const parsedYear =
      parts.length === 3 ? parseInt(parts[0], 10) : new Date().getFullYear()
    const parsedMonth =
      parts.length === 3 ? parseInt(parts[1], 10) - 1 : new Date().getMonth()
    setScheduleCalendarYear(
      Number.isNaN(parsedYear) ? new Date().getFullYear() : parsedYear
    )
    setScheduleCalendarMonth(
      Number.isNaN(parsedMonth) ? new Date().getMonth() : parsedMonth
    )
    setScheduleRaceDate(
      race.eventDate || new Date().toISOString().slice(0, 10)
    )
    setScheduleRaceTime(race.eventTime || '19:00')

    const matchedTrack =
      findKartingTrack(race.trackSlug) ||
      findKartingTrack(race.location) ||
      findKartingTrack(race.name)

    setSelectedScheduleTrack(matchedTrack)
    setScheduleTrackConfig(
      ((race.trackConfig || 'A').toUpperCase() as TrackConfigCode) || 'A'
    )
    setScheduleRaceLocation(
      matchedTrack ? matchedTrack.name : race.location || race.name
    )
    setScheduleRaceTitle(race.name)
    setIsTrackDropdownOpen(false)
    setTrackSearchQuery('')
    setScheduleRaceError('')
    setConfirmDeleteRaceId(null)
    setActiveView('schedule-race')
  }

  const handleConfirmScheduleRace = async () => {
    if (!selectedLeague) return
    if (!selectedScheduleTrack && !scheduleRaceLocation.trim()) {
      setScheduleRaceError('Please select a track location from the dropdown')
      return
    }
    const cleanLocation = selectedScheduleTrack
      ? selectedScheduleTrack.name
      : scheduleRaceLocation.trim()
    const cleanTitle = scheduleRaceTitle.trim() || cleanLocation
    const cleanAddress = selectedScheduleTrack
      ? selectedScheduleTrack.address
      : ''
    const cleanSlug = selectedScheduleTrack ? selectedScheduleTrack.slug : ''

    if (!scheduleRaceDate) {
      setScheduleRaceError('Please select a date on the calendar')
      return
    }

    setIsSchedulingRace(true)
    setScheduleRaceError('')
    try {
      if (editingRaceId) {
        await updateLeagueRaceInSupabase({
          eventId: editingRaceId,
          name: cleanTitle,
          location: cleanLocation,
          trackConfig: scheduleTrackConfig,
          trackAddress: cleanAddress,
          trackSlug: cleanSlug,
          eventDate: scheduleRaceDate,
          eventTime: scheduleRaceTime.trim() || '19:00',
        })
        const refreshedEvents = await fetchLeagueEventsInSupabase(
          selectedLeague.id
        )
        setLeagueRaceEvents(refreshedEvents)
        const updatedRace =
          refreshedEvents.find((r) => r.id === editingRaceId) || null
        setSelectedRaceForDetail(updatedRace)
        setEditingRaceId(null)
        fetchMyNotifications().then((loaded) => setNotifications(loaded))
        setActiveView(updatedRace ? 'league-race-detail' : 'league-races')
      } else {
        await scheduleLeagueRaceInSupabase({
          leagueId: selectedLeague.id,
          name: cleanTitle,
          location: cleanLocation,
          trackConfig: scheduleTrackConfig,
          trackAddress: cleanAddress,
          trackSlug: cleanSlug,
          eventDate: scheduleRaceDate,
          eventTime: scheduleRaceTime.trim() || '19:00',
        })
        const refreshedEvents = await fetchLeagueEventsInSupabase(
          selectedLeague.id
        )
        setLeagueRaceEvents(refreshedEvents)
        fetchMyNotifications().then((loaded) => setNotifications(loaded))
        setRacesYearFilter('ALL')
        setRacesTrackFilter('ALL')
        setIsRacesFilterOpen(false)
        setActiveView('league-races')
      }
    } catch (err: unknown) {
      setScheduleRaceError(
        err instanceof Error ? err.message : 'Failed to save race'
      )
    } finally {
      setIsSchedulingRace(false)
    }
  }

  const handleDeleteRace = async (eventId: string) => {
    if (!selectedLeague) return
    setIsDeletingRace(true)
    try {
      await deleteLeagueRaceInSupabase(eventId)
      const refreshedEvents = await fetchLeagueEventsInSupabase(
        selectedLeague.id
      )
      setLeagueRaceEvents(refreshedEvents)
      setSelectedRaceForDetail(null)
      setEditingRaceId(null)
      setConfirmDeleteRaceId(null)
      fetchMyNotifications().then((loaded) => setNotifications(loaded))
      setActiveView('league-races')
    } catch (err: unknown) {
      alert(err instanceof Error ? err.message : 'Failed to delete race')
    } finally {
      setIsDeletingRace(false)
    }
  }

  const handleOpenLeagueRaces = async () => {
    if (!selectedLeague) return
    setIsRacesFilterOpen(false)
    setActiveView('league-races')
    setLoadingRaces(true)
    const events = await fetchLeagueEventsInSupabase(selectedLeague.id)
    setLeagueRaceEvents(events)
    setLoadingRaces(false)
  }

  const handleOpenLeagueStandings = async () => {
    if (!selectedLeague) return
    setActiveView('league-standing')
    const [members, teams, events] = await Promise.all([
      fetchLeagueMembers(selectedLeague.id),
      fetchLeagueTeamsWithRosters(selectedLeague.id),
      fetchLeagueEventsInSupabase(selectedLeague.id),
    ])
    setLeagueMembers(members)
    setLeagueTeams(teams)
    setLeagueRaceEvents(events)
  }

  const handleOpenLeagueHallOfFame = async () => {
    if (!selectedLeague) return
    setActiveView('league-hall-of-fame')
    const [members, teams, events] = await Promise.all([
      fetchLeagueMembers(selectedLeague.id),
      fetchLeagueTeamsWithRosters(selectedLeague.id),
      fetchLeagueEventsInSupabase(selectedLeague.id),
    ])
    setLeagueMembers(members)
    setLeagueTeams(teams)
    setLeagueRaceEvents(events)
  }

  const handleExportRaceFinalGrid = async (race: LeagueRaceEvent) => {
    if (!selectedLeague) return
    setIsExportingFinalGrid(true)
    setFinalGridExportFeedback(null)
    try {
      const [uploadState, loadedMembers, loadedTeams] = await Promise.all([
        fetchEventUploadStateInSupabase(race.id),
        leagueMembers.length > 0
          ? Promise.resolve(leagueMembers)
          : fetchLeagueMembers(selectedLeague.id),
        leagueTeams.length > 0
          ? Promise.resolve(leagueTeams)
          : fetchLeagueTeamsWithRosters(selectedLeague.id),
      ])

      if (leagueMembers.length === 0 && loadedMembers.length > 0) {
        setLeagueMembers(loadedMembers)
      }
      if (leagueTeams.length === 0 && loadedTeams.length > 0) {
        setLeagueTeams(loadedTeams)
      }

      if (uploadState.combinedQuali.length === 0) {
        setFinalGridExportFeedback({
          type: 'error',
          text: 'No qualification results uploaded yet. Upload Qualification results first to generate the Final grid.',
        })
        return
      }

      let maxKarts = 12
      try {
        const storedRaw = localStorage.getItem(
          `krapp_qualy_randomizer_v1_${selectedLeague.id}_${race.id}`
        )
        if (storedRaw) {
          const parsed = JSON.parse(storedRaw) as { availableKartCount?: number }
          if (parsed.availableKartCount && parsed.availableKartCount > 0) {
            maxKarts = parsed.availableKartCount
          }
        }
      } catch {
        // default to 12 karts per final
      }

      const finalsGroups = computeAlphabeticalFinalsSplit(
        uploadState.combinedQuali,
        maxKarts
      )
      if (finalsGroups.length === 0) {
        setFinalGridExportFeedback({
          type: 'error',
          text: 'No eligible (non-DSQ) drivers found in Qualification results.',
        })
        return
      }

      const res = exportFinalGridCsv({
        raceName: race.name,
        finalsGroups,
        members: loadedMembers,
        teamLookup: (driverId) =>
          loadedTeams.find((t) =>
            t.members.some((tm) => tm.driverId === driverId)
          )?.name || '',
      })

      setFinalGridExportFeedback({
        type: 'success',
        text: `Exported ${res.driverCount} drivers across ${res.finalCount} Final${
          res.finalCount === 1 ? '' : 's'
        } (${res.fileName})`,
      })
    } catch (err: unknown) {
      setFinalGridExportFeedback({
        type: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Failed to export Final grid CSV',
      })
    } finally {
      setIsExportingFinalGrid(false)
    }
  }

  const handleSetRaceRsvp = async (status: 'PARTICIPATE' | 'PASS') => {
    if (!selectedLeague || !selectedRaceForDetail) return
    setSavingRaceRsvp(true)
    try {
      await setRaceRsvpInSupabase(selectedRaceForDetail.id, status)
      const updatedRace: LeagueRaceEvent = {
        ...selectedRaceForDetail,
        myRsvp: status,
      }
      setSelectedRaceForDetail(updatedRace)
      setLeagueRaceEvents((prev) =>
        prev.map((ev) => (ev.id === updatedRace.id ? updatedRace : ev))
      )
      setIsChangingRaceRsvp(false)
    } catch (err: unknown) {
      alert(
        err instanceof Error
          ? err.message
          : 'Failed to save your participation status'
      )
    } finally {
      setSavingRaceRsvp(false)
    }
  }

  const handleOpenInviteRacers = async () => {
    if (!selectedLeague) return
    setInviteLeaguePassword(null)
    setIsInviteRacersModalOpen(true)
    if (selectedLeague.isPrivate) {
      setLoadingInvitePassword(true)
      try {
        const info = await fetchLeagueInviteInfoInSupabase(selectedLeague.id)
        setInviteLeaguePassword(info.invitePassword)
      } finally {
        setLoadingInvitePassword(false)
      }
    }
  }

  const handleOpenUploadRaceResults = async () => {
    if (!selectedLeague) return
    setActiveView('upload-race-results')
    setLoadingMembers(true)
    const [members, teams, events] = await Promise.all([
      fetchLeagueMembers(selectedLeague.id),
      fetchLeagueTeamsWithRosters(selectedLeague.id),
      fetchLeagueEventsInSupabase(selectedLeague.id),
    ])
    setLeagueMembers(members)
    setLeagueTeams(teams)
    setLeagueRaceEvents(events)
    setLoadingMembers(false)
  }

  const handleOpenSettingAction = (actionTitle: string) => {
    if (actionTitle === 'TEAMS' || actionTitle === 'MY TEAM') {
      handleOpenMyTeam()
      return
    }
    if (actionTitle === 'UPLOAD RACE RESULTS') {
      handleOpenUploadRaceResults()
      return
    }
    if (actionTitle === 'ASSIGN ROLES') {
      handleOpenAssignRoles()
      return
    }
    if (actionTitle === 'MANAGE RACERS') {
      handleOpenManageRacers()
      return
    }
    if (actionTitle === 'SCHEDULE RACE') {
      handleOpenScheduleRace()
      return
    }
    if (actionTitle === 'INVITE RACERS') {
      handleOpenInviteRacers()
      return
    }
    if (actionTitle === 'CREATE TEAM') {
      handleOpenCreateTeam()
      return
    }
    setSelectedSettingActionTitle(actionTitle)
    setActiveView('league-setting-action')
  }

  const actualUserRole: LeagueRole = selectedLeague?.myRole || 'RACER'
  const effectiveRole: LeagueRole = rolePreviewOverride || actualUserRole
  const isEffectiveAdmin =
    effectiveRole === 'ADMIN' || effectiveRole === 'CO-ADMIN'
  const isEffectiveCaptainOrAbove =
    isEffectiveAdmin || effectiveRole === 'TEAM CAPTAIN'

  // Reusable Track Day Pro League Card component
  const renderLeagueCard = (
    league: League,
    idx: number,
    onClick: () => void,
    showAccessBadge = false
  ) => {
    const isCyanAccent = idx % 4 === 3
    const accentColorClass = isCyanAccent ? 'text-[#38BDF8]' : 'text-[#FF6B00]'
    const userRoleInCard = league.myRole || 'RACER'

    return (
      <button
        key={league.id}
        type="button"
        onClick={onClick}
        className="group bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.98] transition-all rounded-2xl p-3.5 flex flex-col justify-between text-left shadow-lg cursor-pointer"
      >
        <div className="w-full flex items-start justify-between mb-2">
          <CardGraphicSvg index={idx} className="w-11 h-8" />
          <div className="flex items-center gap-1.5">
            {showAccessBadge && (
              <CountryFlagCircle country={league.country} className="w-5 h-5" />
            )}
            <span className="text-xs font-extrabold tracking-tighter">
              <span className="text-[#8A99AD]">↑</span>
              <span className={accentColorClass}>↓</span>
            </span>
          </div>
        </div>

        <h3 className="font-display font-extrabold text-xl leading-[1.05] tracking-wide text-white uppercase line-clamp-2 my-1">
          {league.name}
        </h3>

        <div className="w-full grid grid-cols-2 gap-2 pt-2 mt-1 border-t border-[#2A323B]">
          <div>
            <span className="block text-[10px] text-[#8A99AD] leading-tight">
              {showAccessBadge ? 'Access' : 'Statistics'}
            </span>
            <span className="text-xs font-bold text-white">
              {showAccessBadge
                ? league.isPrivate
                  ? 'Private'
                  : 'Public'
                : '0 races'}
            </span>
          </div>
          <div className="border-l border-[#2A323B] pl-2">
            <span className="block text-[10px] text-[#8A99AD] leading-tight">
              Country
            </span>
            <span
              className={`text-xs font-extrabold uppercase truncate block ${accentColorClass}`}
            >
              {league.country}
            </span>
          </div>
        </div>

        <div className="w-full flex items-center justify-between pt-2 mt-2 border-t border-[#2A323B]/60">
          <div>
            <span className="block text-[10px] text-[#8A99AD] leading-tight">
              {showAccessBadge ? 'Status:' : 'Role:'}
            </span>
            <span className={`text-xs font-extrabold uppercase ${accentColorClass}`}>
              {showAccessBadge
                ? league.isMember
                  ? 'Joined'
                  : league.isPrivate
                    ? 'Locked'
                    : 'Open'
                : userRoleInCard}
            </span>
          </div>
          {showAccessBadge ? (
            league.isPrivate ? (
              <Lock className="w-4 h-4 text-[#FF6B00]" />
            ) : (
              <Globe className="w-4 h-4 text-[#38BDF8]" />
            )
          ) : (
            <CountryFlagCircle country={league.country} className="w-5 h-5" />
          )}
        </div>
      </button>
    )
  }

  return (
    <div className="min-h-screen w-full bg-[#0d1114] text-white flex justify-center">
      {/* Mobile-first Track Day Pro frame */}
      <main className="w-full max-w-md min-h-screen bg-[#14191E] border-x border-[#222A32] flex flex-col justify-between pb-6 select-none shadow-2xl">
        {/* ================= 1. HOMESCREEN ================= */}
        {activeView === 'home' && (
          <div className="flex flex-col flex-1 justify-between">
            <TrackDayHeader
              sectionTitle={`@${profile.username}`}
              sectionSubtitle="DRIVER DASHBOARD"
              onMenuClick={() => setIsProfileModalOpen(true)}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <section className="my-auto px-5 py-4 flex flex-col items-center justify-center">
              <button
                type="button"
                onClick={() => setIsProfileModalOpen(true)}
                className="group relative w-60 h-60 sm:w-64 sm:h-64 rounded-full p-1.5 bg-gradient-to-b from-[#FF6B00] via-[#2A323B] to-[#38BDF8] active:scale-[0.98] transition-all shadow-2xl shadow-black/80 cursor-pointer"
              >
                <div className="w-full h-full rounded-full bg-[#1C2228] flex flex-col items-center justify-center overflow-hidden relative">
                  {profile.avatarType === 'custom' && profile.customAvatarDataUrl ? (
                    <img
                      src={profile.customAvatarDataUrl}
                      alt={profile.username}
                      className="w-full h-full object-cover"
                    />
                  ) : profile.avatarType === 'helmet' ? (
                    <div className="flex flex-col items-center justify-center p-4">
                      <HelmetSvg helmet={selectedHelmet} className="w-24 h-24" />
                      {(profile.name || profile.surname) && (
                        <span className="mt-1 font-display text-lg font-extrabold tracking-wider text-white uppercase">
                          {profile.name} {profile.surname}{' '}
                          {profile.driverNumber ? `#${profile.driverNumber}` : ''}
                        </span>
                      )}
                      {profile.weightKg && (
                        <span className="text-xs font-extrabold text-[#FF6B00] uppercase">
                          {profile.weightKg} KG
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="px-6 text-center flex flex-col items-center">
                      <HelmetSvg
                        helmet={selectedHelmet}
                        className="w-14 h-14 mb-1.5"
                      />
                      <span className="font-display text-2xl font-extrabold text-white tracking-wider">
                        DRIVER AVATAR
                      </span>
                      <p className="text-[11px] font-semibold text-[#8A99AD] leading-snug max-w-[170px] mt-1">
                        Tap to edit profile, number, weight & helmet
                      </p>
                    </div>
                  )}

                  <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="text-xs font-extrabold uppercase tracking-wider bg-[#FF6B00] text-black px-4 py-1.5 rounded-full shadow-lg">
                      Edit Driver Profile
                    </span>
                  </div>
                </div>
              </button>

              <div className="mt-4 flex items-center gap-3 bg-[#1C2228] border border-[#2A323B] rounded-full px-4 py-1.5">
                <span className="text-[11px] text-[#8A99AD] font-semibold uppercase">
                  Driver:{' '}
                  <strong className="text-white">
                    {profile.name || profile.surname
                      ? `${profile.name} ${profile.surname}`.trim()
                      : `@${profile.username}`}
                    {profile.driverNumber ? ` - ${profile.driverNumber}` : ''}
                  </strong>
                </span>
                <span className="text-[#2A323B]">|</span>
                <span className="text-[11px] text-[#8A99AD] font-semibold uppercase">
                  Weight:{' '}
                  <strong className="text-[#FF6B00]">
                    {profile.weightKg ? `${profile.weightKg} kg` : '-- kg'}
                  </strong>
                </span>
                <span className="text-[#2A323B]">|</span>
                <button
                  type="button"
                  onClick={signOutUser}
                  title="Sign out"
                  className="text-[11px] text-[#8A99AD] hover:text-red-400 flex items-center gap-1 font-bold uppercase cursor-pointer"
                >
                  <LogOut className="w-3 h-3" />
                </button>
              </div>

              {hasConfiguredProfile && profile.bio && (
                <p className="mt-2 text-xs text-[#8A99AD] text-center max-w-xs italic line-clamp-2">
                  "{profile.bio}"
                </p>
              )}
            </section>

            <nav className="grid grid-cols-2 gap-3.5 px-5 w-full">
              <button
                type="button"
                onClick={() => setActiveView('history')}
                className="bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#38BDF8]/60 active:scale-[0.98] transition-all rounded-2xl h-48 p-4 flex flex-col justify-between text-left shadow-lg cursor-pointer"
              >
                <div className="w-full flex items-center justify-between">
                  <CardGraphicSvg index={1} className="w-10 h-8" />
                  <span className="text-xs font-extrabold text-[#38BDF8]">↑↓</span>
                </div>
                <div>
                  <span className="font-display font-extrabold text-2xl tracking-wide text-white uppercase block leading-none">
                    RACE
                  </span>
                  <span className="font-display font-extrabold text-2xl tracking-wide text-[#38BDF8] uppercase block leading-tight">
                    HISTORY
                  </span>
                </div>
                <div className="pt-2 border-t border-[#2A323B] flex items-center justify-between text-[11px]">
                  <span className="text-[#8A99AD]">Telemetry</span>
                  <span className="font-bold text-white">Logs & CSV</span>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setActiveView('leagues')}
                className="bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.98] transition-all rounded-2xl h-48 p-4 flex flex-col justify-between text-left shadow-lg cursor-pointer"
              >
                <div className="w-full flex items-center justify-between">
                  <CardGraphicSvg index={0} className="w-10 h-8" />
                  <span className="text-xs font-extrabold text-[#FF6B00]">↑↓</span>
                </div>
                <div>
                  <span className="font-display font-extrabold text-2xl tracking-wide text-white uppercase block leading-none">
                    MY
                  </span>
                  <span className="font-display font-extrabold text-2xl tracking-wide text-[#FF6B00] uppercase block leading-tight">
                    LEAGUES
                  </span>
                </div>
                <div className="pt-2 border-t border-[#2A323B] flex items-center justify-between text-[11px]">
                  <span className="text-[#8A99AD]">Joined</span>
                  <span className="font-bold text-[#FF6B00]">
                    {myLeagues.length} {myLeagues.length === 1 ? 'League' : 'Leagues'}
                  </span>
                </div>
              </button>
            </nav>
          </div>
        )}

        {/* ================= 2. MY LEAGUES SCREEN ================= */}
        {activeView === 'leagues' && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle="MY LEAGUES"
              onBack={() => setActiveView('home')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="flex flex-col items-center gap-3 px-8 mb-6">
              <button
                type="button"
                onClick={handleOpenCreateLeague}
                className="w-full bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.98] transition-all rounded-full h-11 px-6 flex items-center justify-center shadow-lg shadow-[#FF6B00]/20 cursor-pointer"
              >
                <span className="font-display font-extrabold text-base tracking-wider text-black uppercase">
                  CREATE LEAGUE +
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSearchLeagueQuery('')
                  setSearchCountryFilter('')
                  setSearchCountryInput('')
                  setIsSearchCountryOpen(false)
                  setActiveView('join-league')
                }}
                className="w-full bg-transparent hover:bg-white/5 active:scale-[0.98] transition-all rounded-full h-11 px-6 border-[1.5px] border-white/80 flex items-center justify-center cursor-pointer"
              >
                <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                  JOIN LEAGUE
                </span>
              </button>
            </div>

            {myLeagues.length > 0 ? (
              <section className="grid grid-cols-2 gap-3.5 px-5 content-start flex-1">
                {myLeagues.map((league, idx) =>
                  renderLeagueCard(league, idx, () => {
                    setSelectedLeague(league)
                    setRolePreviewOverride(null)
                    setActiveView('league-detail')
                  })
                )}
              </section>
            ) : (
              <div className="flex-1 mx-5 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                <CardGraphicSvg index={0} className="w-14 h-10 mb-3 opacity-60" />
                <p className="font-display font-extrabold text-lg text-white uppercase tracking-wider mb-1">
                  NO JOINED LEAGUES YET
                </p>
                <p className="text-xs text-[#8A99AD] max-w-xs">
                  Tap <strong className="text-[#FF6B00]">CREATE LEAGUE +</strong> or{' '}
                  <strong className="text-white">JOIN LEAGUE</strong> above to start racing.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= 3. CREATE LEAGUE SCREEN ================= */}
        {activeView === 'create-league' && (
          <div className="flex flex-col flex-1 w-full justify-between">
            <div className="flex flex-col w-full">
              <TrackDayHeader
                sectionTitle="CREATE LEAGUE +"
                onBack={() => setActiveView('leagues')}
                onBellClick={handleOpenNotifications}
                unreadNotificationsCount={unreadNotificationsCount}
              />

              <div className="px-5 flex flex-col gap-4 mt-2">
                <div className="bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-2xl p-3.5 transition">
                  <label className="block text-[10px] font-bold uppercase tracking-wider text-[#8A99AD] mb-1">
                    League Name
                  </label>
                  <input
                    type="text"
                    value={createName}
                    onChange={(e) => {
                      setCreateName(e.target.value)
                      setCreateError('')
                    }}
                    placeholder="E.G. GĀZĒJU KAUSS"
                    className="w-full bg-transparent font-display font-extrabold text-xl tracking-wider text-white placeholder-[#8A99AD]/40 uppercase focus:outline-none"
                  />
                </div>

                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setIsCreateCountryOpen((prev) => !prev)}
                    className="w-full bg-[#1C2228] border border-[#2A323B] hover:border-[#FF6B00]/60 rounded-2xl p-3.5 flex items-center justify-between text-left transition cursor-pointer"
                  >
                    <div>
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8A99AD] mb-0.5">
                        Country
                      </span>
                      <span className="font-display font-extrabold text-lg tracking-wider text-white uppercase">
                        {createCountry || 'SELECT COUNTRY'}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      {createCountry && (
                        <CountryFlagCircle country={createCountry} className="w-6 h-6" />
                      )}
                      <ChevronDown className="w-5 h-5 text-[#FF6B00]" />
                    </div>
                  </button>

                  {isCreateCountryOpen && (
                    <div className="absolute left-0 right-0 top-[76px] z-30 bg-[#1C2228] border border-[#FF6B00] rounded-2xl overflow-hidden shadow-2xl">
                      <div className="bg-[#14191E] px-3.5 py-2.5 border-b border-[#2A323B] flex items-center gap-2">
                        <Search className="w-4 h-4 text-[#FF6B00]" />
                        <input
                          type="text"
                          value={createCountrySearch}
                          onChange={(e) => setCreateCountrySearch(e.target.value)}
                          placeholder="Search all countries..."
                          autoFocus
                          className="w-full bg-transparent text-xs font-bold text-white placeholder-[#8A99AD] uppercase focus:outline-none"
                        />
                      </div>
                      <div className="max-h-56 overflow-y-auto divide-y divide-[#2A323B]">
                        {filteredCreateCountries.map((c) => {
                          const isSelected = createCountry === c.name
                          return (
                            <button
                              key={c.code}
                              type="button"
                              onClick={() => {
                                setCreateCountry(c.name)
                                setIsCreateCountryOpen(false)
                                setCreateError('')
                              }}
                              className={`w-full px-4 py-2.5 flex items-center justify-between text-left font-display font-bold text-base tracking-wider uppercase transition cursor-pointer ${
                                isSelected
                                  ? 'bg-[#FF6B00] text-black'
                                  : 'bg-[#1C2228] hover:bg-[#252D35] text-white'
                              }`}
                            >
                              <span>{c.name}</span>
                              <CountryFlagCircle country={c.name} className="w-5 h-5" />
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCreateIsPrivate((prev) => !prev)
                    setCreateError('')
                  }}
                  className="w-full bg-[#1C2228] border border-[#2A323B] hover:border-[#FF6B00]/60 rounded-2xl p-3.5 flex items-center justify-between transition cursor-pointer"
                >
                  <div className="text-left">
                    <span className="block text-[10px] font-bold uppercase tracking-wider text-[#8A99AD] mb-0.5">
                      Access Control
                    </span>
                    <span className="font-display font-extrabold text-lg tracking-wider text-white uppercase">
                      PRIVATE LEAGUE
                    </span>
                  </div>
                  <span
                    className={`w-7 h-7 rounded-lg border-2 flex items-center justify-center transition ${
                      createIsPrivate
                        ? 'bg-[#FF6B00] border-[#FF6B00] text-black'
                        : 'border-[#8A99AD] bg-transparent'
                    }`}
                  >
                    {createIsPrivate && <Check className="w-4 h-4 stroke-[3.5]" />}
                  </span>
                </button>

                {createIsPrivate && (
                  <div className="bg-[#1C2228] border border-[#FF6B00]/60 rounded-2xl p-3.5 transition">
                    <label className="block text-[10px] font-bold uppercase tracking-wider text-[#FF6B00] mb-1">
                      League Password
                    </label>
                    <input
                      type="password"
                      value={createPassword}
                      onChange={(e) => {
                        setCreatePassword(e.target.value)
                        setCreateError('')
                      }}
                      placeholder="ENTER SECRET PASSWORD"
                      className="w-full bg-transparent font-display font-extrabold text-lg tracking-wider text-white placeholder-[#8A99AD]/40 focus:outline-none"
                    />
                  </div>
                )}

                {createError && (
                  <p className="text-xs font-bold text-red-400 text-center">
                    {createError}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3.5 px-5 w-full mt-auto pt-6">
              <button
                type="button"
                onClick={() => setActiveView('leagues')}
                className="bg-[#1C2228] hover:bg-[#252D35] border-[1.5px] border-white/80 active:scale-[0.98] transition-all rounded-2xl h-36 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer"
              >
                <span className="font-display font-extrabold text-2xl tracking-wider text-white uppercase">
                  CANCEL
                </span>
                <span className="text-[10px] text-[#8A99AD] uppercase mt-1">
                  Discard changes
                </span>
              </button>

              <button
                type="button"
                disabled={isSubmittingLeague}
                onClick={handleConfirmCreateLeague}
                className="bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.98] transition-all rounded-2xl h-36 p-4 flex flex-col items-center justify-center shadow-lg shadow-[#FF6B00]/20 cursor-pointer disabled:opacity-50"
              >
                <span className="font-display font-extrabold text-2xl tracking-wider text-black uppercase">
                  {isSubmittingLeague ? 'SAVING...' : 'CONFIRM'}
                </span>
                <span className="text-[10px] text-black/80 font-bold uppercase mt-1">
                  Create & Open
                </span>
              </button>
            </div>
          </div>
        )}

        {/* ================= 4. JOIN LEAGUE (SEARCH) SCREEN ================= */}
        {activeView === 'join-league' && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle="JOIN LEAGUE"
              onBack={() => setActiveView('leagues')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="flex flex-col items-center gap-3 px-8 mb-6">
              <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-5 flex items-center gap-2 shadow-md">
                <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <input
                  type="text"
                  value={searchLeagueQuery}
                  onChange={(e) => setSearchLeagueQuery(e.target.value)}
                  placeholder="SEARCH LEAGUE"
                  className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-white/80 uppercase focus:outline-none pr-4"
                />
              </div>

              <div className="relative w-full">
                <button
                  type="button"
                  onClick={() => setIsSearchCountryOpen((prev) => !prev)}
                  className="w-full bg-transparent hover:bg-white/5 border-[1.5px] border-white/80 rounded-full h-11 px-5 flex items-center justify-between cursor-pointer"
                >
                  <span className="w-4" />
                  <span className="font-display font-extrabold text-base tracking-wider text-white uppercase truncate">
                    {searchCountryFilter || 'SEARCH COUNTRY'}
                  </span>
                  <ChevronDown className="w-4 h-4 text-[#FF6B00] shrink-0" />
                </button>

                {isSearchCountryOpen && (
                  <div className="absolute left-0 right-0 top-12 z-30 bg-[#1C2228] border border-[#FF6B00] rounded-2xl overflow-hidden shadow-2xl">
                    <div className="bg-[#14191E] px-3.5 py-2 border-b border-[#2A323B] flex items-center gap-2">
                      <Search className="w-3.5 h-3.5 text-[#FF6B00]" />
                      <input
                        type="text"
                        value={searchCountryInput}
                        onChange={(e) => setSearchCountryInput(e.target.value)}
                        placeholder="Type country name..."
                        autoFocus
                        className="w-full bg-transparent text-xs font-bold text-white placeholder-[#8A99AD] uppercase focus:outline-none"
                      />
                    </div>
                    <div className="max-h-56 overflow-y-auto divide-y divide-[#2A323B]">
                      {searchCountryFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            setSearchCountryFilter('')
                            setIsSearchCountryOpen(false)
                          }}
                          className="w-full px-4 py-2 text-left font-display font-bold text-sm tracking-wider uppercase bg-[#14191E] text-[#38BDF8] cursor-pointer"
                        >
                          ALL COUNTRIES
                        </button>
                      )}
                      {filteredSearchCountries.map((c) => {
                        const isSelected = searchCountryFilter === c.name
                        return (
                          <button
                            key={c.code}
                            type="button"
                            onClick={() => {
                              setSearchCountryFilter(c.name)
                              setIsSearchCountryOpen(false)
                            }}
                            className={`w-full px-4 py-2.5 flex items-center justify-between text-left font-display font-bold text-base tracking-wider uppercase transition cursor-pointer ${
                              isSelected
                                ? 'bg-[#FF6B00] text-black'
                                : 'bg-[#1C2228] hover:bg-[#252D35] text-white'
                            }`}
                          >
                            <span>{c.name}</span>
                            <CountryFlagCircle country={c.name} className="w-5 h-5" />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {filteredSearchLeagues.length > 0 ? (
              <section className="grid grid-cols-2 gap-3.5 px-5 content-start flex-1">
                {filteredSearchLeagues.map((league, idx) =>
                  renderLeagueCard(
                    league,
                    idx,
                    () => handleSelectLeagueFromSearch(league),
                    true
                  )
                )}
              </section>
            ) : (
              <div className="flex-1 mx-5 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                <p className="font-display font-extrabold text-lg text-white uppercase tracking-wider mb-1">
                  NO LEAGUES FOUND
                </p>
                <p className="text-xs text-[#8A99AD] max-w-xs">
                  Create a new league first or adjust your search filters.
                </p>
              </div>
            )}
          </div>
        )}

        {/* ================= 5. PRIVATE LEAGUE PASSWORD PROMPT SCREEN ================= */}
        {activeView === 'join-league-password' && pendingJoinLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={pendingJoinLeague.name}
              sectionSubtitle="PRIVATE LEAGUE ACCESS"
              onBack={() => setActiveView('join-league')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="px-6 flex flex-col items-center flex-1 justify-center">
              <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl p-6 flex flex-col items-center text-center shadow-xl">
                <div className="w-12 h-12 rounded-full bg-[#FF6B00]/15 border border-[#FF6B00] flex items-center justify-center text-[#FF6B00] mb-3">
                  <Lock className="w-6 h-6" />
                </div>

                <h2 className="font-display font-extrabold text-2xl text-white uppercase tracking-wide">
                  {pendingJoinLeague.name}
                </h2>

                <div className="mt-1 mb-6 flex items-center gap-2 px-3 py-1 rounded-full bg-[#14191E] border border-[#2A323B]">
                  <CountryFlagCircle
                    country={pendingJoinLeague.country}
                    className="w-4 h-4"
                  />
                  <span className="text-xs font-extrabold text-[#FF6B00] uppercase tracking-wider">
                    {pendingJoinLeague.country}
                  </span>
                </div>

                <form onSubmit={handleSubmitJoinPassword} className="w-full space-y-4">
                  <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-12 px-5 flex items-center justify-center">
                    <input
                      type="password"
                      value={joinPasswordInput}
                      onChange={(e) => {
                        setJoinPasswordInput(e.target.value)
                        setJoinPasswordError('')
                      }}
                      placeholder="PASSWORD"
                      autoFocus
                      className="w-full bg-transparent text-center font-display font-extrabold text-lg tracking-wider text-white placeholder-[#8A99AD] focus:outline-none"
                    />
                  </div>

                  {joinPasswordError && (
                    <p className="text-xs font-bold text-red-400">
                      {joinPasswordError}
                    </p>
                  )}

                  <button
                    type="submit"
                    className="w-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-base tracking-wider uppercase h-11 rounded-full shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
                  >
                    UNLOCK & JOIN LEAGUE
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* ================= 6. LEAGUE HOME PAGE SCREEN ================= */}
        {activeView === 'league-detail' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="HOME PAGE"
              onBack={() => setActiveView('leagues')}
              showMoreButton
              onMoreClick={() => setActiveView('league-options')}
            />

            <div className="flex flex-col gap-4 px-5 flex-1 justify-between">
              <button
                type="button"
                onClick={handleOpenLeagueStandings}
                className="w-full flex-1 bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.99] transition-all rounded-2xl p-5 flex items-center justify-between text-left shadow-lg cursor-pointer"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF6B00] block mb-1">
                    CHAMPIONSHIP TABLE
                  </span>
                  <span className="font-display font-extrabold text-3xl tracking-wide text-white uppercase block leading-none">
                    STANDING
                  </span>
                  <span className="text-xs text-[#8A99AD] mt-2 block">
                    Driver & Team points leaderboard
                  </span>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-[#14191E] border border-[#2A323B] flex items-center justify-center text-[#FF6B00]">
                  <Trophy className="w-7 h-7" />
                </div>
              </button>

              <button
                type="button"
                onClick={handleOpenLeagueRaces}
                className="w-full flex-1 bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#38BDF8]/60 active:scale-[0.99] transition-all rounded-2xl p-5 flex items-center justify-between text-left shadow-lg cursor-pointer"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#38BDF8] block mb-1">
                    CALENDAR & RESULTS
                  </span>
                  <span className="font-display font-extrabold text-3xl tracking-wide text-white uppercase block leading-none">
                    RACES
                  </span>
                  <span className="text-xs text-[#8A99AD] mt-2 block">
                    Upcoming schedules & lap sessions
                  </span>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-[#14191E] border border-[#2A323B] flex items-center justify-center text-[#38BDF8]">
                  <Flag className="w-7 h-7" />
                </div>
              </button>

              <button
                type="button"
                onClick={handleOpenLeagueHallOfFame}
                className="w-full flex-1 bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.99] transition-all rounded-2xl p-5 flex items-center justify-between text-left shadow-lg cursor-pointer"
              >
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#FF6B00] block mb-1">
                    LEAGUE ARCHIVE
                  </span>
                  <span className="font-display font-extrabold text-2xl sm:text-3xl tracking-wide text-white uppercase block leading-none">
                    HISTORY <span className="text-[#FF6B00]">(HALL OF FAME)</span>
                  </span>
                  <span className="text-xs text-[#8A99AD] mt-2 block">
                    All-time records, champions & fastest laps
                  </span>
                </div>
                <div className="w-14 h-14 rounded-2xl bg-[#14191E] border border-[#2A323B] flex items-center justify-center text-[#FF6B00]">
                  <Medal className="w-7 h-7" />
                </div>
              </button>
            </div>
          </div>
        )}

        {/* ================= 7. LEAGUE SETTINGS SCREEN (Role-Based) ================= */}
        {activeView === 'league-options' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="SETTINGS"
              onBack={() => setActiveView('league-detail')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="flex flex-col gap-4 px-5 flex-1 justify-start">
              {/* 0. TEAMS BUTTON — Located just above all settings of the league, visible to everyone */}
              <button
                type="button"
                onClick={handleOpenMyTeam}
                className="w-full bg-[#1C2228] hover:bg-[#242C35] border-2 border-[#FF6B00]/80 hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-full h-12 px-5 flex items-center justify-center gap-2.5 shadow-lg shadow-[#FF6B00]/10 cursor-pointer"
              >
                <Shield className="w-4 h-4 text-[#FF6B00]" />
                <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase">
                  TEAMS
                </span>
              </button>

              {/* 1. ONLY ADMINS BOX — Visible only when user is ADMIN or CO-ADMIN */}
              {isEffectiveAdmin && (
                <section className="w-full bg-[#1C2228] rounded-2xl border border-[#2A323B] p-4 flex flex-col gap-2.5 shadow-lg">
                  <div className="flex items-center justify-between border-b border-[#2A323B] pb-2 mb-1">
                    <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#FF6B00]">
                      ONLY ADMINS
                    </span>
                    <span className="text-[10px] text-[#8A99AD] font-semibold">
                      League Control
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenSettingAction('UPLOAD RACE RESULTS')}
                    className="w-full bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 shadow-md shadow-[#FF6B00]/20 cursor-pointer"
                  >
                    <Upload className="w-4 h-4 text-black stroke-[2.5]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-black uppercase">
                      UPLOAD RACE RESULTS
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenAssignRoles}
                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserCog className="w-4 h-4 text-[#FF6B00]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      ASSIGN ROLES
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSettingAction('MANAGE RACERS')}
                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Users className="w-4 h-4 text-[#FF6B00]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      MANAGE RACERS
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSettingAction('SCHEDULE RACE')}
                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <CalendarPlus className="w-4 h-4 text-[#FF6B00]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      SCHEDULE RACE
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenSettingAction('DELETE LEAGUE')}
                    className="w-full bg-[#dc2626] hover:bg-[#b91c1c] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 shadow-md cursor-pointer mt-1"
                  >
                    <Trash2 className="w-4 h-4 text-white" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      DELETE LEAGUE
                    </span>
                  </button>
                </section>
              )}

              {/* 2. ONLY TEAM CAPTAINS BOX — Visible to Admins & Team Captains */}
              {isEffectiveCaptainOrAbove && (
                <section className="w-full bg-[#1C2228] rounded-2xl border border-[#2A323B] p-4 flex flex-col gap-2.5 shadow-lg">
                  <div className="flex items-center justify-between border-b border-[#2A323B] pb-2 mb-1">
                    <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#38BDF8]">
                      ONLY TEAM CAPTAINS
                    </span>
                    <span className="text-[10px] text-[#8A99AD] font-semibold">
                      Team Management
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleOpenSettingAction('INVITE RACERS')}
                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4 text-[#38BDF8]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      INVITE RACERS
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleOpenCreateTeam}
                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#38BDF8]/60 active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <ShieldPlus className="w-4 h-4 text-[#38BDF8]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                      CREATE TEAM
                    </span>
                  </button>
                </section>
              )}

              {/* 3. ONLY RACERS BOX — Visible to Everyone */}
              <section className="w-full bg-[#1C2228] rounded-2xl border border-[#2A323B] p-4 flex flex-col gap-2.5 shadow-lg">
                <div className="flex items-center justify-between border-b border-[#2A323B] pb-2 mb-1">
                  <span className="text-[10px] font-extrabold tracking-widest uppercase text-[#8A99AD]">
                    ONLY RACERS
                  </span>
                  <span className="text-[10px] text-[#8A99AD] font-semibold">
                    Driver Actions
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleOpenSettingAction('REQUEST TO JOIN TEAM')}
                  className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Send className="w-4 h-4 text-[#FF6B00]" />
                  <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                    REQUEST TO JOIN TEAM
                  </span>
                </button>
              </section>
            </div>

            {/* Subtle Role Preview Bar at the bottom for testing what each role sees */}
            <div className="mx-5 mt-5 pt-3 border-t border-[#2A323B] flex items-center justify-between text-[10px] text-[#8A99AD]">
              <span>
                Role: <strong className="text-[#FF6B00] uppercase">{actualUserRole}</strong>
              </span>
              <div className="flex items-center gap-1">
                <span>View as:</span>
                {(['ADMIN', 'TEAM CAPTAIN', 'RACER'] as LeagueRole[]).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() =>
                      setRolePreviewOverride(r === actualUserRole ? null : r)
                    }
                    className={`px-2 py-0.5 rounded-full uppercase font-bold cursor-pointer transition ${
                      effectiveRole === r
                        ? 'bg-[#FF6B00] text-black'
                        : 'bg-[#1C2228] text-[#8A99AD] hover:text-white'
                    }`}
                  >
                    {r === 'TEAM CAPTAIN' ? 'Captain' : r}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ================= 7B. TEAMS SCREEN (Inspect & Edit Team) ================= */}
        {activeView === 'my-team' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="TEAMS"
              onBack={() => {
                setIsEditingMyTeam(false)
                setActiveView('league-options')
              }}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between gap-4">
              {loadingTeams ? (
                <div className="flex-1 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
                  Loading team details...
                </div>
              ) : leagueTeams.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-6">
                  <div className="w-16 h-16 rounded-full bg-[#14191E] border-2 border-[#2A323B] flex items-center justify-center text-[#8A99AD] mb-3">
                    <Shield className="w-8 h-8" />
                  </div>
                  <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
                    NO TEAMS CREATED YET
                  </h2>
                  <p className="text-xs text-[#8A99AD] max-w-xs mb-5">
                    No teams have been created in this league yet. Team Captains and Admins can create a team from League Settings.
                  </p>
                  {isEffectiveCaptainOrAbove && (
                    <button
                      type="button"
                      onClick={handleOpenCreateTeam}
                      className="px-6 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-sm tracking-wider uppercase shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
                    >
                      CREATE TEAM NOW
                    </button>
                  )}
                </div>
              ) : (
                (() => {
                  const activeTeam =
                    leagueTeams.find((t) => t.id === selectedMyTeamId) ||
                    leagueTeams[0]
                  const displayColor = isEditingMyTeam
                    ? teamColorHex
                    : activeTeam.colorHex || '#FF6B00'
                  const displayLogo = isEditingMyTeam
                    ? teamLogoDataUrl
                    : activeTeam.logoUrl

                  return (
                    <>
                      <div className="flex flex-col gap-3.5">
                        {/* Team Switcher Pills (if league has multiple teams) */}
                        {leagueTeams.length > 1 && (
                          <div className="flex items-center gap-2 overflow-x-auto pb-1">
                            {leagueTeams.map((t) => {
                              const isSelected = t.id === activeTeam.id
                              return (
                                <button
                                  key={t.id}
                                  type="button"
                                  onClick={() => handleSelectTeamToInspect(t)}
                                  className={`px-3 py-1.5 rounded-full text-xs font-display font-extrabold uppercase tracking-wider flex items-center gap-1.5 shrink-0 border transition cursor-pointer ${
                                    isSelected
                                      ? 'bg-[#14191E] text-white border-[#FF6B00]'
                                      : 'bg-[#14191E]/50 text-[#8A99AD] border-[#2A323B] hover:text-white'
                                  }`}
                                >
                                  <span
                                    className="w-2.5 h-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: t.colorHex }}
                                  />
                                  <span>{t.name}</span>
                                  {t.isMyTeam && (
                                    <span className="text-[9px] px-1.5 py-0.2 rounded-full bg-[#FF6B00] text-black font-extrabold">
                                      MY TEAM
                                    </span>
                                  )}
                                </button>
                              )
                            })}
                          </div>
                        )}

                        {/* Team Identity Banner: Circular Logo + Team Name + Color + Edit Toggle */}
                        <div className="bg-[#14191E] border border-[#2A323B] rounded-2xl p-4 flex flex-col items-center text-center relative">
                          {isEffectiveCaptainOrAbove && !isEditingMyTeam && (
                            <button
                              type="button"
                              onClick={() => {
                                populateTeamEditFields(activeTeam)
                                setIsEditingMyTeam(true)
                                setMyTeamSaveMsg('')
                              }}
                              className="absolute top-3 right-3 px-3 py-1 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#FF6B00]/60 text-[#FF6B00] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 transition cursor-pointer"
                            >
                              <Pencil className="w-3 h-3" />
                              Edit Team
                            </button>
                          )}

                          {/* Team Circular Logo */}
                          <div
                            className="w-24 h-24 rounded-full bg-[#1C2228] flex items-center justify-center overflow-hidden shadow-xl mb-2.5 relative"
                            style={{
                              borderWidth: '3px',
                              borderStyle: 'solid',
                              borderColor: displayColor,
                            }}
                          >
                            {displayLogo ? (
                              <img
                                src={displayLogo}
                                alt={activeTeam.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Shield
                                className="w-11 h-11"
                                style={{ color: displayColor }}
                              />
                            )}
                          </div>

                          {!isEditingMyTeam ? (
                            <>
                              <h2 className="font-display font-extrabold text-2xl tracking-wider text-white uppercase">
                                {activeTeam.name}
                              </h2>
                              <div className="flex items-center gap-2 mt-1">
                                <span
                                  className="w-3 h-3 rounded-full border border-white/40"
                                  style={{ backgroundColor: activeTeam.colorHex }}
                                />
                                <span className="text-[11px] font-mono font-bold text-[#8A99AD] uppercase">
                                  {activeTeam.colorHex}
                                </span>
                                <span className="text-[#2A323B]">•</span>
                                <span className="text-[11px] font-bold text-[#FF6B00] uppercase">
                                  {activeTeam.members.length}{' '}
                                  {activeTeam.members.length === 1
                                    ? 'Member'
                                    : 'Members'}
                                </span>
                              </div>
                            </>
                          ) : (
                            /* ADMIN / TEAM CAPTAIN EDIT CONTROLS */
                            <div className="w-full flex flex-col gap-2.5 mt-2">
                              {/* Upload / Adjust Logo Controls */}
                              <input
                                ref={teamLogoInputRef}
                                type="file"
                                accept="image/*"
                                onChange={handleLogoFileSelected}
                                className="hidden"
                              />
                              <div className="flex items-center justify-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => teamLogoInputRef.current?.click()}
                                  className="px-3.5 py-1.5 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] text-xs font-extrabold uppercase tracking-wider text-[#FF6B00] flex items-center gap-1.5 cursor-pointer"
                                >
                                  <ImagePlus className="w-3.5 h-3.5" />
                                  {teamLogoDataUrl ? 'Change Logo' : 'Upload Logo'}
                                </button>
                                {teamLogoDataUrl && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setRawLogoForCrop(teamLogoDataUrl)
                                      setIsLogoCropModalOpen(true)
                                    }}
                                    className="px-3 py-1.5 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#38BDF8]/50 text-xs font-extrabold uppercase tracking-wider text-[#38BDF8] cursor-pointer"
                                  >
                                    Adjust Circle
                                  </button>
                                )}
                              </div>

                              {/* Edit Team Name */}
                              <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-10 px-4 flex items-center">
                                <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] mr-2 shrink-0">
                                  NAME:
                                </span>
                                <input
                                  type="text"
                                  value={teamName}
                                  onChange={(e) => setTeamName(e.target.value)}
                                  placeholder="TEAM NAME"
                                  className="w-full bg-transparent font-display font-extrabold text-base tracking-wider text-white uppercase focus:outline-none"
                                />
                              </div>

                              {/* Edit Team HEX Color */}
                              <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-10 px-4 flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <Palette className="w-3.5 h-3.5 text-[#FF6B00]" />
                                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
                                    HEX:
                                  </span>
                                </div>
                                <input
                                  type="text"
                                  value={teamColorHex}
                                  maxLength={7}
                                  onChange={(e) => setTeamColorHex(e.target.value)}
                                  className="w-24 bg-[#14191E] border border-[#2A323B] rounded-lg px-2 py-0.5 text-xs font-mono font-bold text-white uppercase text-center focus:outline-none focus:border-[#FF6B00]"
                                />
                                <label
                                  className="w-6 h-6 rounded-full border-2 border-white shadow cursor-pointer shrink-0 relative overflow-hidden"
                                  style={{ backgroundColor: teamColorHex || '#FF6B00' }}
                                >
                                  <input
                                    type="color"
                                    value={
                                      /^#[0-9A-Fa-f]{6}$/.test(teamColorHex)
                                        ? teamColorHex
                                        : '#FF6B00'
                                    }
                                    onChange={(e) =>
                                      setTeamColorHex(e.target.value.toUpperCase())
                                    }
                                    className="opacity-0 absolute inset-0 w-full h-full cursor-pointer"
                                  />
                                </label>
                              </div>
                            </div>
                          )}
                        </div>

                        {/* TEAM MEMBERS ROSTER SECTION */}
                        <div className="bg-[#14191E]/80 border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col">
                          <div className="flex items-center justify-between mb-2.5 px-1">
                            <span className="font-display font-extrabold text-sm tracking-widest text-[#FF6B00] uppercase">
                              TEAM MEMBERS
                            </span>
                            {isEffectiveCaptainOrAbove && (
                              <button
                                type="button"
                                onClick={() => {
                                  if (!isEditingMyTeam) {
                                    populateTeamEditFields(activeTeam)
                                    setIsEditingMyTeam(true)
                                  }
                                  setTeamRacerSearchQuery('')
                                  setActiveView('my-team-manage-racers')
                                }}
                                className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#38BDF8]/50 text-[#38BDF8] flex items-center gap-1 cursor-pointer"
                              >
                                <UserPlus className="w-3 h-3" />
                                Add / Manage Racers
                              </button>
                            )}
                          </div>

                          {/* Member Rows */}
                          {(() => {
                            const displayedMembers = isEditingMyTeam
                              ? leagueMembers
                                  .filter((m) =>
                                    selectedTeamDriverIds.includes(m.driverId)
                                  )
                                  .map((m) => ({
                                    driverId: m.driverId,
                                    displayName: m.displayName,
                                    firstName: m.firstName,
                                    surname: m.surname,
                                    handle: m.handle,
                                    driverNumber: m.driverNumber,
                                    appRole: m.appRole,
                                  }))
                              : activeTeam.members

                            if (displayedMembers.length === 0) {
                              return (
                                <div className="py-6 text-center text-xs text-[#8A99AD]">
                                  No racers assigned to this team yet.
                                </div>
                              )
                            }

                            return (
                              <div className="flex flex-col gap-2 max-h-56 overflow-y-auto pr-0.5">
                                {displayedMembers.map((member, idx) => {
                                  const fullName =
                                    `${member.firstName} ${member.surname}`.trim() ||
                                    member.displayName ||
                                    member.handle
                                  const num = member.driverNumber || String(idx + 1)

                                  return (
                                    <div
                                      key={member.driverId}
                                      className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-11 px-4 flex items-center justify-between gap-2"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-[#FF6B00] uppercase truncate">
                                          {fullName.toUpperCase()} - {num}
                                        </span>
                                        <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#14191E] border border-[#2A323B] text-[#8A99AD] shrink-0">
                                          {member.appRole}
                                        </span>
                                      </div>

                                      {/* Admin / Team Captain Kick / Remove Teammate Button */}
                                      {isEffectiveCaptainOrAbove && (
                                        <button
                                          type="button"
                                          disabled={isCreatingTeam}
                                          onClick={() => {
                                            if (isEditingMyTeam) {
                                              handleToggleTeamRacer(member.driverId)
                                            } else {
                                              handleKickTeamMemberDirect(
                                                activeTeam,
                                                member.driverId
                                              )
                                            }
                                          }}
                                          title="Kick / Remove from team"
                                          className="px-2.5 py-1 rounded-full bg-[#dc2626]/15 hover:bg-[#dc2626] text-red-400 hover:text-white border border-red-800/50 text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 transition shrink-0 cursor-pointer disabled:opacity-50"
                                        >
                                          <UserMinus className="w-3 h-3" />
                                          <span>Kick</span>
                                        </button>
                                      )}
                                    </div>
                                  )
                                })}
                              </div>
                            )
                          })()}
                        </div>

                        {myTeamSaveMsg && (
                          <div className="flex items-center gap-2 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-2xl p-2.5 text-xs text-[#38BDF8] font-semibold">
                            <CheckCircle2 className="w-4 h-4 shrink-0" />
                            <span>{myTeamSaveMsg}</span>
                          </div>
                        )}

                        {teamCreateError && (
                          <p className="text-xs text-red-400 text-center font-semibold">
                            {teamCreateError}
                          </p>
                        )}
                      </div>

                      {/* Bottom Action Bar: Save/Cancel when editing + Delete Team for Admins & Captains */}
                      <div className="flex flex-col gap-2.5 pt-2">
                        {isEditingMyTeam && (
                          <div className="grid grid-cols-2 gap-3">
                            <button
                              type="button"
                              onClick={() => {
                                setIsEditingMyTeam(false)
                                setConfirmDeleteTeamId(null)
                                populateTeamEditFields(activeTeam)
                              }}
                              className="bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-red-500/60 active:scale-[0.98] transition-all rounded-2xl h-12 flex items-center justify-center cursor-pointer"
                            >
                              <span className="font-display font-extrabold text-base tracking-wider text-[#EF4444] uppercase">
                                CANCEL
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={isCreatingTeam}
                              onClick={handleSaveMyTeamChanges}
                              className="bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.98] transition-all rounded-2xl h-12 flex items-center justify-center shadow-lg shadow-[#FF6B00]/20 cursor-pointer disabled:opacity-50"
                            >
                              <span className="font-display font-extrabold text-base tracking-wider text-black uppercase">
                                {isCreatingTeam ? 'SAVING...' : 'SAVE CHANGES'}
                              </span>
                            </button>
                          </div>
                        )}

                        {isEffectiveCaptainOrAbove && (
                          confirmDeleteTeamId === activeTeam.id ? (
                            <div className="bg-[#14191E] border border-red-500/60 rounded-2xl p-3 flex flex-col gap-2">
                              <p className="text-xs font-bold text-center text-red-400 uppercase tracking-wider">
                                Delete team "{activeTeam.name}" permanently?
                              </p>
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteTeamId(null)}
                                  className="h-10 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] text-xs font-extrabold uppercase tracking-wider text-white cursor-pointer"
                                >
                                  Keep Team
                                </button>
                                <button
                                  type="button"
                                  disabled={isCreatingTeam}
                                  onClick={() => handleDeleteTeam(activeTeam.id)}
                                  className="h-10 rounded-full bg-[#dc2626] hover:bg-[#b91c1c] text-xs font-extrabold uppercase tracking-wider text-white flex items-center justify-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  {isCreatingTeam ? 'Deleting...' : 'Confirm Delete'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteTeamId(activeTeam.id)}
                              className="w-full bg-[#dc2626] hover:bg-[#b91c1c] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center gap-2 shadow-md cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4 text-white" />
                              <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                                DELETE TEAM
                              </span>
                            </button>
                          )
                        )}
                      </div>
                    </>
                  )
                })()
              )}
            </div>
          </div>
        )}

        {/* ================= 7C. MY TEAM — MANAGE RACERS PICKER ================= */}
        {activeView === 'my-team-manage-racers' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="EDIT TEAM ROSTER"
              onBack={() => setActiveView('my-team')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between">
              <div className="flex flex-col flex-1">
                <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center mb-1">
                  MANAGE TEAM RACERS
                </h2>
                <p className="text-[11px] text-[#8A99AD] text-center mb-3">
                  Tap members to add or kick them from{' '}
                  <strong className="text-white">{teamName || 'YOUR TEAM'}</strong>
                </p>

                <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-4 flex items-center gap-2 mb-3">
                  <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                  <input
                    type="text"
                    value={teamRacerSearchQuery}
                    onChange={(e) => setTeamRacerSearchQuery(e.target.value)}
                    placeholder="SEARCH NAME - NUMBER"
                    className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                  />
                </div>

                <div className="flex-1 bg-[#14191E]/70 border-2 border-[#2A323B] rounded-3xl p-3 flex flex-col gap-2.5 overflow-y-auto max-h-80">
                  {filteredTeamRacers.length > 0 ? (
                    filteredTeamRacers.map((member, idx) => {
                      const isSelected = selectedTeamDriverIds.includes(
                        member.driverId
                      )
                      return (
                        <button
                          key={member.driverId}
                          type="button"
                          onClick={() => handleToggleTeamRacer(member.driverId)}
                          className={`w-full rounded-full h-11 px-5 flex items-center justify-between transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#FF6B00] text-black border-2 border-white shadow-md shadow-[#FF6B00]/20'
                              : 'bg-[#1C2228] hover:bg-[#242C35] text-[#FF6B00] border border-[#2A323B]'
                          }`}
                        >
                          <span className="font-display font-extrabold text-base tracking-wider uppercase truncate">
                            {formatMemberLabel(member, idx)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ml-2 ${
                              isSelected
                                ? 'bg-black border-black text-[#FF6B00]'
                                : 'border-[#8A99AD]'
                            }`}
                          >
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 stroke-[3.5]" />
                            )}
                          </span>
                        </button>
                      )
                    })
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-[#8A99AD] text-center">
                      No league members found.
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('my-team')}
                className="w-full mt-4 bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-base tracking-wider uppercase h-12 rounded-full shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
              >
                DONE ({selectedTeamDriverIds.length} IN TEAM)
              </button>
            </div>
          </div>
        )}

        {/* ================= 8. ASSIGN ROLES SCREEN ================= */}
        {activeView === 'assign-roles' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="SETTINGS"
              onBack={() => {
                if (selectedMemberForRole) {
                  setSelectedMemberForRole(null)
                  setRoleAssignSuccessMsg('')
                } else {
                  setActiveView('league-options')
                }
              }}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col">
              <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center mb-3">
                ASSIGN ROLES
              </h2>

              <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-4 flex items-center gap-2 mb-4 shadow-inner">
                <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <input
                  type="text"
                  value={memberSearchQuery}
                  onChange={(e) => {
                    setMemberSearchQuery(e.target.value)
                    if (selectedMemberForRole) {
                      setSelectedMemberForRole(null)
                      setRoleAssignSuccessMsg('')
                    }
                  }}
                  placeholder="SEARCH NAME - NUMBER"
                  className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                />
              </div>

              <div className="flex-1 bg-[#14191E]/70 border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col">
                {loadingMembers ? (
                  <div className="flex-1 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
                    Loading league members...
                  </div>
                ) : selectedMemberForRole ? (
                  <div className="flex flex-col flex-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMemberForRole(null)
                        setRoleAssignSuccessMsg('')
                      }}
                      className="w-full bg-[#1C2228] border border-[#FF6B00] rounded-full h-11 px-5 flex items-center justify-between mb-4 shadow-md cursor-pointer"
                    >
                      <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase truncate">
                        {formatMemberLabel(
                          selectedMemberForRole,
                          leagueMembers.findIndex(
                            (m) => m.driverId === selectedMemberForRole.driverId
                          )
                        )}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-[#8A99AD]">
                        Change driver
                      </span>
                    </button>

                    <div className="bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col gap-3">
                      {ALL_LEAGUE_ROLES.map((roleOption) => {
                        const isCurrentRole =
                          selectedMemberForRole.appRole === roleOption
                        return (
                          <button
                            key={roleOption}
                            type="button"
                            disabled={assigningRoleLoading}
                            onClick={() => handleAssignRoleToMember(roleOption)}
                            className={`w-full rounded-full h-11 px-5 flex items-center justify-center relative transition-all cursor-pointer disabled:opacity-50 ${
                              isCurrentRole
                                ? 'bg-[#FF6B00] text-black border-2 border-white shadow-lg shadow-[#FF6B00]/25'
                                : 'bg-[#14191E] hover:bg-[#222930] text-[#FF6B00] border border-[#2A323B] hover:border-[#FF6B00]/60'
                            }`}
                          >
                            <span className="font-display font-extrabold text-base tracking-wider uppercase">
                              {roleOption}
                            </span>
                            {isCurrentRole && (
                              <Check className="w-4 h-4 text-black stroke-[3] absolute right-4" />
                            )}
                          </button>
                        )
                      })}
                    </div>

                    {roleAssignSuccessMsg && (
                      <div className="mt-4 flex items-center gap-2 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-2xl p-3 text-xs text-[#38BDF8] font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{roleAssignSuccessMsg}</span>
                      </div>
                    )}
                  </div>
                ) : filteredLeagueMembers.length > 0 ? (
                  <div className="flex flex-col gap-3 overflow-y-auto">
                    {filteredLeagueMembers.map((member, idx) => (
                      <button
                        key={member.driverId}
                        type="button"
                        onClick={() => {
                          setSelectedMemberForRole(member)
                          setRoleAssignSuccessMsg('')
                        }}
                        className="w-full bg-[#1C2228] hover:bg-[#242C35] border border-[#2A323B] hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-between shadow-md cursor-pointer"
                      >
                        <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase truncate">
                          {formatMemberLabel(member, idx)}
                        </span>
                        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full bg-[#14191E] border border-[#2A323B] text-[#8A99AD] shrink-0 ml-2">
                          {member.appRole}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col items-center justify-center text-center p-4">
                    <p className="font-display font-extrabold text-base text-white uppercase tracking-wider mb-1">
                      NO MEMBERS MATCHING SEARCH
                    </p>
                    <p className="text-xs text-[#8A99AD]">
                      Try searching by driver name, handle, or driver number.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ================= 8B. MANAGE RACERS SCREEN (Team, Remove, #Tag, Penalty) ================= */}
        {activeView === 'manage-racers' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="SETTINGS"
              onBack={() => {
                setManageRacerSuccessMsg('')
                setManageRacerErrorMsg('')
                if (manageRacersStep === 'penalty-type') {
                  setManageRacersStep('penalty-races')
                } else if (
                  manageRacersStep === 'select-team' ||
                  manageRacersStep === 'remove-confirm' ||
                  manageRacersStep === 'tag' ||
                  manageRacersStep === 'penalty-races'
                ) {
                  setManageRacersStep('actions')
                } else if (manageRacersStep === 'actions') {
                  setSelectedManagedRacer(null)
                  setManageRacersStep('list')
                } else {
                  setActiveView('league-options')
                }
              }}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col">
              <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center mb-3">
                MANAGE RACERS
              </h2>

              {/* STEP 1: RACER LIST WITH SEARCH BAR & EXPORT CSV FOR TRACK OWNERS */}
              {manageRacersStep === 'list' && (
                <>
                  <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-4 flex items-center gap-2 mb-3 shadow-inner">
                    <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                    <input
                      type="text"
                      value={memberSearchQuery}
                      onChange={(e) => setMemberSearchQuery(e.target.value)}
                      placeholder="SEARCH NAME - NUMBER"
                      className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                    />
                  </div>

                  {/* Export Racers CSV Button for Track Timing System */}
                  <button
                    type="button"
                    disabled={loadingMembers || leagueMembers.length === 0}
                    onClick={handleExportLeagueRacersCsv}
                    className="w-full mb-3 bg-[#14191E] hover:bg-[#222930] border-2 border-[#38BDF8]/70 hover:border-[#38BDF8] active:scale-[0.99] transition-all rounded-full h-11 px-4 flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50"
                  >
                    <Download className="w-4 h-4 text-[#38BDF8] shrink-0" />
                    <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-[#38BDF8] uppercase">
                      EXPORT RACERS CSV ({leagueMembers.length})
                    </span>
                  </button>

                  {manageRacerSuccessMsg && (
                    <div className="mb-3 flex items-center gap-2 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-2xl p-2.5 text-xs text-[#38BDF8] font-semibold">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>{manageRacerSuccessMsg}</span>
                    </div>
                  )}

                  <div className="flex-1 bg-[#14191E]/70 border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col">
                    {loadingMembers ? (
                      <div className="flex-1 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
                        Loading league racers...
                      </div>
                    ) : filteredLeagueMembers.length > 0 ? (
                      <div className="flex flex-col gap-3 overflow-y-auto">
                        {filteredLeagueMembers.map((member, idx) => {
                          const exportRow = buildRacerExportData(member, idx)
                          const teamFromRoster = leagueTeams.find((t) =>
                            t.members.some((m) => m.driverId === member.driverId)
                          )
                          const displayTeamName =
                            member.teamName || teamFromRoster?.name || null
                          const displayTeamColor =
                            member.teamColorHex ||
                            teamFromRoster?.colorHex ||
                            '#FF6B00'

                          return (
                            <button
                              key={member.driverId}
                              type="button"
                              onClick={() => {
                                setSelectedManagedRacer(member)
                                setManageRacersStep('actions')
                                setManageRacerSuccessMsg('')
                                setManageRacerErrorMsg('')
                              }}
                              className="w-full bg-[#1C2228] hover:bg-[#242C35] border border-[#2A323B] hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-2xl py-2.5 px-4 flex items-center justify-between gap-2 shadow-md cursor-pointer text-left"
                            >
                              <div className="flex flex-col min-w-0">
                                <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase truncate leading-tight">
                                  {formatMemberLabel(member, idx)}
                                </span>
                                <span className="text-[11px] font-mono font-bold text-[#8A99AD] truncate">
                                  Driver ID:{' '}
                                  <strong className="text-white">
                                    {exportRow.driverId}
                                  </strong>
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {displayTeamName && (
                                  <span
                                    className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#14191E] border text-white flex items-center gap-1"
                                    style={{
                                      borderColor: displayTeamColor,
                                    }}
                                  >
                                    <span
                                      className="w-1.5 h-1.5 rounded-full"
                                      style={{
                                        backgroundColor: displayTeamColor,
                                      }}
                                    />
                                    {displayTeamName}
                                  </span>
                                )}
                                {member.tags?.map((tg) => (
                                  <span
                                    key={tg}
                                    className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8]"
                                  >
                                    {tg}
                                  </span>
                                ))}
                              </div>
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-4">
                        <p className="font-display font-extrabold text-base text-white uppercase tracking-wider mb-1">
                          NO RACERS MATCHING SEARCH
                        </p>
                        <p className="text-xs text-[#8A99AD]">
                          Try searching by driver name, handle, or driver number.
                        </p>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* SELECTED RACER HEADER PILL (Shown on all sub-steps once a racer is clicked) */}
              {manageRacersStep !== 'list' && selectedManagedRacer && (
                <div className="flex flex-col flex-1">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedManagedRacer(null)
                      setManageRacersStep('list')
                      setManageRacerSuccessMsg('')
                      setManageRacerErrorMsg('')
                    }}
                    className="w-full bg-[#14191E] border border-[#FF6B00] rounded-full h-11 px-5 flex items-center justify-center relative mb-4 shadow-md cursor-pointer"
                  >
                    <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase truncate">
                      {formatMemberLabel(
                        selectedManagedRacer,
                        leagueMembers.findIndex(
                          (m) => m.driverId === selectedManagedRacer.driverId
                        )
                      )}
                    </span>
                  </button>

                  {/* Outer Sub-Step Container */}
                  <div className="flex-1 bg-[#14191E]/70 border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-center">
                    {/* STEP 2: 4 MAIN ACTIONS (SELECT TEAM, REMOVE FROM LEAGUE, #TAG, ASSIGN PENALTY) */}
                    {manageRacersStep === 'actions' && (
                      <div className="bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            setManageTeamSearchQuery('')
                            setManageRacerSuccessMsg('')
                            setManageRacerErrorMsg('')
                            setManageRacersStep('select-team')
                          }}
                          className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer"
                        >
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            SELECT TEAM
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setManageRacerSuccessMsg('')
                            setManageRacerErrorMsg('')
                            setManageRacersStep('remove-confirm')
                          }}
                          className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-red-500 active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer"
                        >
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            REMOVE FROM LEAGUE
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setManageRacerSuccessMsg('')
                            setManageRacerErrorMsg('')
                            setManageRacersStep('tag')
                          }}
                          className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#38BDF8] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer"
                        >
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            #TAG
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setManageRacerSuccessMsg('')
                            setManageRacerErrorMsg('')
                            setSelectedPenaltyEvent(null)
                            setManageRacersStep('penalty-races')
                          }}
                          className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer"
                        >
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            ASSIGN PENALTY
                          </span>
                        </button>
                      </div>
                    )}

                    {/* STEP 3A: SELECT TEAM (Search Team + Team Cards with Name, Logo, Racer Count) */}
                    {manageRacersStep === 'select-team' && (
                      <div className="flex flex-col flex-1">
                        <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-4 flex items-center gap-2 mb-3">
                          <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                          <input
                            type="text"
                            value={manageTeamSearchQuery}
                            onChange={(e) =>
                              setManageTeamSearchQuery(e.target.value)
                            }
                            placeholder="SEARCH TEAM"
                            className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                          />
                        </div>

                        <div className="flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col gap-2.5 overflow-y-auto max-h-80">
                          {(() => {
                            const q = manageTeamSearchQuery.trim().toLowerCase()
                            const matchingTeams = leagueTeams.filter(
                              (t) => !q || t.name.toLowerCase().includes(q)
                            )

                            if (matchingTeams.length === 0) {
                              return (
                                <div className="py-8 text-center text-xs text-[#8A99AD]">
                                  {leagueTeams.length === 0
                                    ? 'No teams have been created in this league yet.'
                                    : 'No teams match your search.'}
                                </div>
                              )
                            }

                            return matchingTeams.map((team) => {
                              const isCurrentTeam =
                                selectedManagedRacer.teamId === team.id ||
                                team.members.some(
                                  (m) =>
                                    m.driverId === selectedManagedRacer.driverId
                                )

                              return (
                                <button
                                  key={team.id}
                                  type="button"
                                  disabled={manageRacerActionLoading}
                                  onClick={() => handleAssignRacerToTeam(team.id)}
                                  className={`w-full rounded-2xl p-3 flex items-center justify-between gap-3 border transition-all cursor-pointer disabled:opacity-50 ${
                                    isCurrentTeam
                                      ? 'bg-[#FF6B00] text-black border-2 border-white shadow-lg shadow-[#FF6B00]/25'
                                      : 'bg-[#14191E] hover:bg-[#222930] text-white border-[#2A323B] hover:border-[#FF6B00]'
                                  }`}
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    {/* Team Circular Logo */}
                                    <div
                                      className="w-11 h-11 rounded-full bg-[#1C2228] flex items-center justify-center overflow-hidden shrink-0"
                                      style={{
                                        borderWidth: '2px',
                                        borderStyle: 'solid',
                                        borderColor: isCurrentTeam
                                          ? '#000000'
                                          : team.colorHex || '#FF6B00',
                                      }}
                                    >
                                      {team.logoUrl ? (
                                        <img
                                          src={team.logoUrl}
                                          alt={team.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        <Shield
                                          className="w-5 h-5"
                                          style={{
                                            color: team.colorHex || '#FF6B00',
                                          }}
                                        />
                                      )}
                                    </div>

                                    <div className="text-left min-w-0">
                                      <span
                                        className={`font-display font-extrabold text-lg tracking-wider uppercase block truncate ${
                                          isCurrentTeam
                                            ? 'text-black'
                                            : 'text-[#FF6B00]'
                                        }`}
                                      >
                                        {team.name}
                                      </span>
                                      <span
                                        className={`text-[10px] font-bold uppercase tracking-wider block ${
                                          isCurrentTeam
                                            ? 'text-black/80'
                                            : 'text-[#8A99AD]'
                                        }`}
                                      >
                                        {team.members.length}{' '}
                                        {team.members.length === 1
                                          ? 'RACER'
                                          : 'RACERS'}
                                      </span>
                                    </div>
                                  </div>

                                  {isCurrentTeam && (
                                    <Check className="w-5 h-5 text-black stroke-[3] shrink-0" />
                                  )}
                                </button>
                              )
                            })
                          })()}

                          {selectedManagedRacer.teamId && (
                            <button
                              type="button"
                              disabled={manageRacerActionLoading}
                              onClick={() => handleAssignRacerToTeam(null)}
                              className="w-full mt-1 py-2 rounded-full border border-red-500/50 text-red-400 hover:bg-red-500/10 text-xs font-extrabold uppercase tracking-wider transition cursor-pointer"
                            >
                              Remove from Current Team
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* STEP 3B: REMOVE FROM LEAGUE CONFIRMATION */}
                    {manageRacersStep === 'remove-confirm' && (
                      <div className="flex flex-col flex-1 justify-center">
                        <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-11 px-5 flex items-center justify-center mb-4">
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            REMOVE FROM LEAGUE
                          </span>
                        </div>

                        <div className="bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-5 flex flex-col gap-3">
                          <p className="text-xs text-[#8A99AD] text-center mb-1">
                            Are you sure you want to remove{' '}
                            <strong className="text-white uppercase">
                              {selectedManagedRacer.displayName}
                            </strong>{' '}
                            from <strong className="text-[#FF6B00]">{selectedLeague.name}</strong>?
                          </p>

                          <button
                            type="button"
                            disabled={manageRacerActionLoading}
                            onClick={handleConfirmRemoveRacerFromLeague}
                            className="w-full bg-[#14191E] hover:bg-[#dc2626] text-[#FF6B00] hover:text-white border border-[#2A323B] hover:border-red-400 active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer disabled:opacity-50"
                          >
                            <span className="font-display font-extrabold text-base tracking-wider uppercase">
                              {manageRacerActionLoading ? 'REMOVING...' : 'CONFIRM'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={manageRacerActionLoading}
                            onClick={() => setManageRacersStep('actions')}
                            className="w-full bg-[#14191E] hover:bg-[#222930] text-[#FF6B00] border border-[#2A323B] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-center cursor-pointer"
                          >
                            <span className="font-display font-extrabold text-base tracking-wider uppercase">
                              CANCEL
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* STEP 3C: #TAG (#debitant & #heavyweight) */}
                    {manageRacersStep === 'tag' && (
                      <div className="flex flex-col flex-1 justify-center">
                        <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-11 px-5 flex items-center justify-center mb-4">
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            #TAG
                          </span>
                        </div>

                        <div className="bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col gap-3">
                          {(
                            [
                              {
                                tag: '#debitant' as const,
                                label: '#DEBITANT',
                                desc: 'First-season newcomer — filterable in race performance',
                              },
                              {
                                tag: '#heavyweight' as const,
                                label: '#HEAVYWEIGHT',
                                desc: 'Heavyweight class — filterable to see fastest heavyweights',
                              },
                            ]
                          ).map((item) => {
                            const hasTag = Boolean(
                              selectedManagedRacer.tags?.includes(item.tag)
                            )
                            return (
                              <button
                                key={item.tag}
                                type="button"
                                disabled={manageRacerActionLoading}
                                onClick={() => handleToggleRacerTag(item.tag)}
                                className={`w-full rounded-2xl p-3.5 flex items-center justify-between gap-3 border transition-all cursor-pointer disabled:opacity-50 ${
                                  hasTag
                                    ? 'bg-[#FF6B00] text-black border-2 border-white shadow-lg shadow-[#FF6B00]/20'
                                    : 'bg-[#14191E] hover:bg-[#222930] text-[#FF6B00] border-[#2A323B] hover:border-[#FF6B00]'
                                }`}
                              >
                                <div className="text-left">
                                  <span className="font-display font-extrabold text-lg tracking-wider uppercase block">
                                    {item.label}
                                  </span>
                                  <span
                                    className={`text-[10px] font-semibold block ${
                                      hasTag ? 'text-black/80' : 'text-[#8A99AD]'
                                    }`}
                                  >
                                    {item.desc}
                                  </span>
                                </div>
                                <span
                                  className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 ${
                                    hasTag
                                      ? 'bg-black border-black text-[#FF6B00]'
                                      : 'border-[#8A99AD]'
                                  }`}
                                >
                                  {hasTag && (
                                    <Check className="w-3.5 h-3.5 stroke-[3.5]" />
                                  )}
                                </span>
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    )}

                    {/* STEP 3D: ASSIGN PENALTY — STEP 1: PICK RACE (Date & Title) */}
                    {manageRacersStep === 'penalty-races' && (
                      <div className="flex flex-col flex-1">
                        <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-10 px-5 flex items-center justify-center mb-3">
                          <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                            ASSIGN PENALTY
                          </span>
                        </div>

                        <div className="flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col gap-2.5">
                          <div className="w-full bg-[#14191E] border border-[#2A323B] rounded-full h-10 px-5 flex items-center justify-center">
                            <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                              RACES
                            </span>
                          </div>

                          {leagueRaceEvents.length > 0 ? (
                            <div className="flex flex-col gap-2.5 overflow-y-auto max-h-56">
                              {leagueRaceEvents.map((ev) => {
                                const formattedDate = ev.eventDate
                                  ? ev.eventDate.split('-').reverse().join('.')
                                  : ev.eventDate
                                return (
                                  <button
                                    key={ev.id}
                                    type="button"
                                    onClick={() => {
                                      setSelectedPenaltyEvent(ev)
                                      setPenaltyKind('TIME')
                                      setPenaltySecondsInput('5')
                                      setPenaltyReasonInput('')
                                      setManageRacerSuccessMsg('')
                                      setManageRacerErrorMsg('')
                                      setManageRacersStep('penalty-type')
                                    }}
                                    className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-full h-11 px-5 flex items-center justify-between cursor-pointer"
                                  >
                                    <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                                      {formattedDate}
                                    </span>
                                    <span className="text-xs font-bold text-white uppercase truncate ml-2">
                                      {ev.name}
                                    </span>
                                  </button>
                                )
                              })}
                            </div>
                          ) : (
                            <div className="py-2 text-center text-[11px] text-[#8A99AD]">
                              No races scheduled yet — pick or create a race date below to apply a penalty:
                            </div>
                          )}

                          {/* Quick Race Date Picker (works even before Schedule Race is used) */}
                          <div className="mt-auto pt-2 border-t border-[#2A323B] flex flex-col gap-2">
                            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] text-center">
                              Or Select / Enter Race Date &amp; Title
                            </span>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                type="date"
                                value={customPenaltyRaceDate}
                                onChange={(e) =>
                                  setCustomPenaltyRaceDate(e.target.value)
                                }
                                className="bg-[#14191E] border border-[#2A323B] rounded-full h-9 px-3 text-xs font-bold text-[#FF6B00] focus:outline-none focus:border-[#FF6B00]"
                              />
                              <input
                                type="text"
                                value={customPenaltyRaceName}
                                onChange={(e) =>
                                  setCustomPenaltyRaceName(e.target.value)
                                }
                                placeholder="Race Title"
                                className="bg-[#14191E] border border-[#2A323B] rounded-full h-9 px-3 text-xs font-bold text-white uppercase focus:outline-none focus:border-[#FF6B00]"
                              />
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedPenaltyEvent(null)
                                setPenaltyKind('TIME')
                                setPenaltySecondsInput('5')
                                setPenaltyReasonInput('')
                                setManageRacerSuccessMsg('')
                                setManageRacerErrorMsg('')
                                setManageRacersStep('penalty-type')
                              }}
                              className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#FF6B00]/60 rounded-full h-10 px-4 flex items-center justify-center cursor-pointer"
                            >
                              <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase">
                                USE {customPenaltyRaceDate.split('-').reverse().join('.')} — {customPenaltyRaceName || 'RACE'}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* STEP 3E: ASSIGN PENALTY — STEP 2: CHOOSE SECONDS OR DISQUALIFICATION */}
                    {manageRacersStep === 'penalty-type' && (
                      <div className="flex flex-col flex-1 justify-between gap-3">
                        <div className="flex flex-col gap-2.5">
                          <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-10 px-4 flex items-center justify-between">
                            <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase">
                              RACE:
                            </span>
                            <span className="font-display font-extrabold text-sm tracking-wider text-white uppercase truncate ml-2">
                              {selectedPenaltyEvent
                                ? `${selectedPenaltyEvent.eventDate
                                    .split('-')
                                    .reverse()
                                    .join('.')} — ${selectedPenaltyEvent.name}`
                                : `${customPenaltyRaceDate
                                    .split('-')
                                    .reverse()
                                    .join('.')} — ${customPenaltyRaceName}`}
                            </span>
                          </div>

                          {/* Penalty Kind Toggle: SECONDS vs DISQUALIFICATION */}
                          <div className="grid grid-cols-2 gap-2.5">
                            <button
                              type="button"
                              onClick={() => setPenaltyKind('TIME')}
                              className={`rounded-2xl p-3 border flex flex-col items-center justify-center text-center transition cursor-pointer ${
                                penaltyKind === 'TIME'
                                  ? 'bg-[#FF6B00] text-black border-2 border-white shadow-lg shadow-[#FF6B00]/25'
                                  : 'bg-[#1C2228] text-[#FF6B00] border-[#2A323B] hover:border-[#FF6B00]'
                              }`}
                            >
                              <span className="font-display font-extrabold text-base tracking-wider uppercase">
                                + SECONDS
                              </span>
                              <span
                                className={`text-[10px] font-semibold mt-0.5 ${
                                  penaltyKind === 'TIME'
                                    ? 'text-black/80'
                                    : 'text-[#8A99AD]'
                                }`}
                              >
                                Adds time to drive &amp; adjusts position
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() => setPenaltyKind('DSQ')}
                              className={`rounded-2xl p-3 border flex flex-col items-center justify-center text-center transition cursor-pointer ${
                                penaltyKind === 'DSQ'
                                  ? 'bg-[#dc2626] text-white border-2 border-white shadow-lg shadow-red-600/25'
                                  : 'bg-[#1C2228] text-red-400 border-[#2A323B] hover:border-red-500'
                              }`}
                            >
                              <span className="font-display font-extrabold text-base tracking-wider uppercase">
                                DISQUALIFICATION
                              </span>
                              <span
                                className={`text-[10px] font-semibold mt-0.5 ${
                                  penaltyKind === 'DSQ'
                                    ? 'text-white/90'
                                    : 'text-[#8A99AD]'
                                }`}
                              >
                                DSQ — cannot race in next event
                              </span>
                            </button>
                          </div>

                          {penaltyKind === 'TIME' ? (
                            <div className="bg-[#1C2228] border border-[#2A323B] rounded-2xl p-3 flex flex-col gap-2">
                              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] text-center">
                                Select or Enter Extra Penalty Seconds
                              </span>
                              <div className="grid grid-cols-4 gap-2">
                                {['3', '5', '10', '15'].map((sec) => (
                                  <button
                                    key={sec}
                                    type="button"
                                    onClick={() => setPenaltySecondsInput(sec)}
                                    className={`h-9 rounded-full font-display font-extrabold text-sm tracking-wider uppercase border transition cursor-pointer ${
                                      penaltySecondsInput === sec
                                        ? 'bg-[#FF6B00] text-black border-white'
                                        : 'bg-[#14191E] text-[#FF6B00] border-[#2A323B]'
                                    }`}
                                  >
                                    +{sec}S
                                  </button>
                                ))}
                              </div>
                              <div className="flex items-center gap-2 mt-1">
                                <span className="text-xs font-bold uppercase text-[#8A99AD] shrink-0">
                                  Custom Seconds:
                                </span>
                                <input
                                  type="number"
                                  min="1"
                                  step="1"
                                  value={penaltySecondsInput}
                                  onChange={(e) =>
                                    setPenaltySecondsInput(e.target.value)
                                  }
                                  className="w-full bg-[#14191E] border border-[#2A323B] rounded-full h-9 px-3 text-center font-display font-extrabold text-base text-white focus:outline-none focus:border-[#FF6B00]"
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="bg-red-950/30 border border-red-800/50 rounded-2xl p-3 text-center">
                              <p className="text-xs font-bold text-red-300 uppercase tracking-wide">
                                Disqualification (DSQ)
                              </p>
                              <p className="text-[11px] text-[#8A99AD] mt-1">
                                This driver will be disqualified from this race and flagged as unable to participate in the next race.
                              </p>
                            </div>
                          )}

                          <input
                            type="text"
                            value={penaltyReasonInput}
                            onChange={(e) => setPenaltyReasonInput(e.target.value)}
                            placeholder="Optional reason (e.g. Track limits / Contact)"
                            className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-10 px-4 text-xs text-white placeholder-[#8A99AD] focus:outline-none focus:border-[#FF6B00]"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-3 pt-1">
                          <button
                            type="button"
                            onClick={() => setManageRacersStep('penalty-races')}
                            className="bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] rounded-full h-11 flex items-center justify-center cursor-pointer"
                          >
                            <span className="font-display font-extrabold text-base tracking-wider text-[#EF4444] uppercase">
                              CANCEL
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={manageRacerActionLoading}
                            onClick={handleConfirmAssignPenalty}
                            className="bg-[#FF6B00] hover:bg-[#ff7b1a] rounded-full h-11 flex items-center justify-center shadow-lg shadow-[#FF6B00]/20 cursor-pointer disabled:opacity-50"
                          >
                            <span className="font-display font-extrabold text-base tracking-wider text-black uppercase">
                              {manageRacerActionLoading ? 'APPLYING...' : 'CONFIRM'}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Status & Error Alerts inside Manage Racers */}
                    {manageRacerSuccessMsg && (
                      <div className="mt-3 flex items-center gap-2 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-2xl p-2.5 text-xs text-[#38BDF8] font-semibold">
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                        <span>{manageRacerSuccessMsg}</span>
                      </div>
                    )}

                    {manageRacerErrorMsg && (
                      <p className="mt-3 text-xs text-red-400 text-center font-semibold">
                        {manageRacerErrorMsg}
                      </p>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= 9. CREATE TEAM SCREEN (Matches Skeleton Mockup) ================= */}
        {activeView === 'create-team' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="SETTINGS"
              onBack={() => setActiveView('league-options')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            {/* Outer Container: CREATE TEAM */}
            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between">
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-center gap-2.5 mb-1">
                  {teamLogoDataUrl && (
                    <img
                      src={teamLogoDataUrl}
                      alt="Team Logo"
                      className="w-8 h-8 rounded-full border-2 object-cover"
                      style={{ borderColor: teamColorHex }}
                    />
                  )}
                  <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center">
                    CREATE TEAM
                  </h2>
                </div>

                {/* 1. NAME Pill Input */}
                <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-5 flex items-center justify-center shadow-inner">
                  <input
                    type="text"
                    value={teamName}
                    onChange={(e) => {
                      setTeamName(e.target.value)
                      setTeamCreateError('')
                    }}
                    placeholder="NAME"
                    className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none"
                  />
                </div>

                {/* 2. COLOR Pill (Supports HEX Code input + Native Color Picker + Presets) */}
                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={() => setIsColorPickerOpen((prev) => !prev)}
                    className="w-full bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] rounded-full h-11 px-5 flex items-center justify-center gap-2.5 shadow-inner cursor-pointer"
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/60 shrink-0"
                      style={{ backgroundColor: teamColorHex }}
                    />
                    <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                      COLOR ({teamColorHex.toUpperCase()})
                    </span>
                    <Palette className="w-4 h-4 text-[#8A99AD]" />
                  </button>

                  {isColorPickerOpen && (
                    <div className="bg-[#14191E] border border-[#FF6B00]/60 rounded-2xl p-3 flex flex-col gap-2.5">
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A99AD]">
                          HEX Code:
                        </span>
                        <input
                          type="text"
                          value={teamColorHex}
                          onChange={(e) => setTeamColorHex(e.target.value)}
                          placeholder="#FF6B00"
                          maxLength={7}
                          className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-lg px-3 py-1 text-xs font-mono font-bold text-white uppercase focus:outline-none focus:border-[#FF6B00]"
                        />
                        <input
                          type="color"
                          value={
                            /^#[0-9A-Fa-f]{6}$/.test(teamColorHex)
                              ? teamColorHex
                              : '#FF6B00'
                          }
                          onChange={(e) => setTeamColorHex(e.target.value)}
                          className="w-8 h-7 rounded cursor-pointer bg-transparent border-0"
                          title="Pick custom color"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-1.5 pt-1">
                        {PRESET_TEAM_COLORS.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            onClick={() => setTeamColorHex(hex)}
                            className={`w-6 h-6 rounded-full border-2 transition cursor-pointer ${
                              teamColorHex.toUpperCase() === hex
                                ? 'border-white scale-110'
                                : 'border-transparent opacity-80 hover:opacity-100'
                            }`}
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* 3. ADD LOGO Pill (Upload only -> Opens circular cropper modal) */}
                <input
                  ref={teamLogoInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleLogoFileSelected}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => teamLogoInputRef.current?.click()}
                  className="w-full bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] rounded-full h-11 px-5 flex items-center justify-center gap-2.5 shadow-inner cursor-pointer"
                >
                  {teamLogoDataUrl ? (
                    <>
                      <img
                        src={teamLogoDataUrl}
                        alt="Team Logo"
                        className="w-6 h-6 rounded-full object-cover border border-[#FF6B00]"
                      />
                      <span className="font-display font-extrabold text-base tracking-wider text-[#38BDF8] uppercase">
                        CHANGE / ADJUST LOGO
                      </span>
                    </>
                  ) : (
                    <>
                      <ImagePlus className="w-4 h-4 text-[#FF6B00]" />
                      <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                        ADD LOGO
                      </span>
                    </>
                  )}
                </button>

                {/* 4. MANAGE RACERS Pill (Opens league member selector) */}
                <button
                  type="button"
                  onClick={() => setActiveView('create-team-manage-racers')}
                  className="w-full bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] hover:border-[#FF6B00]/60 rounded-full h-11 px-5 flex items-center justify-center gap-2 shadow-inner cursor-pointer"
                >
                  <Users className="w-4 h-4 text-[#FF6B00]" />
                  <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                    MANAGE RACERS ({selectedTeamDriverIds.length})
                  </span>
                </button>

                {/* 5. TEAM SUMMARY Box */}
                <div className="bg-[#14191E]/80 border-2 border-[#2A323B] rounded-3xl p-3.5 min-h-[150px] flex flex-col">
                  <span className="font-display font-extrabold text-xs tracking-wider text-[#FF6B00] uppercase text-center mb-2.5">
                    TEAM SUMMARY
                  </span>

                  {selectedTeamMembers.length > 0 ? (
                    <div className="flex flex-col gap-2.5 max-h-44 overflow-y-auto">
                      {selectedTeamMembers.map((member) => {
                        const originalIdx = leagueMembers.findIndex(
                          (m) => m.driverId === member.driverId
                        )
                        return (
                          <div
                            key={member.driverId}
                            className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-10 px-4 flex items-center justify-between"
                          >
                            <span
                              className="font-display font-extrabold text-sm sm:text-base tracking-wider uppercase truncate"
                              style={{ color: teamColorHex || '#FF6B00' }}
                            >
                              {formatMemberLabel(
                                member,
                                originalIdx >= 0 ? originalIdx : 0
                              )}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                handleToggleTeamRacer(member.driverId)
                              }
                              className="text-[10px] font-bold uppercase text-[#8A99AD] hover:text-red-400 ml-2 cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-center px-4">
                      <p className="text-xs text-[#8A99AD]">
                        Tap <strong className="text-[#FF6B00]">MANAGE RACERS</strong> above to select league members for this team.
                      </p>
                    </div>
                  )}
                </div>

                {teamCreateError && (
                  <p className="text-xs font-bold text-red-400 text-center">
                    {teamCreateError}
                  </p>
                )}
              </div>

              {/* 6. Bottom Two Cards: CANCEL & CONFIRM */}
              <div className="grid grid-cols-2 gap-3.5 w-full mt-4 pt-2">
                <button
                  type="button"
                  onClick={() => setActiveView('league-options')}
                  className="bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] active:scale-[0.98] transition-all rounded-3xl h-36 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer"
                >
                  <span className="font-display font-extrabold text-2xl tracking-wider text-[#EF4444] uppercase">
                    CANCEL
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isCreatingTeam}
                  onClick={handleConfirmCreateTeam}
                  className="bg-[#14191E] hover:bg-[#192026] border border-[#FF6B00]/60 active:scale-[0.98] transition-all rounded-3xl h-36 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer disabled:opacity-50"
                >
                  <span className="font-display font-extrabold text-2xl tracking-wider text-[#FF6B00] uppercase">
                    {isCreatingTeam ? 'SAVING...' : 'CONFIRM'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 10. CREATE TEAM -> MANAGE RACERS PICKER SCREEN ================= */}
        {activeView === 'create-team-manage-racers' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle="CREATE TEAM · MANAGE RACERS"
              onBack={() => setActiveView('create-team')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between">
              <div className="flex flex-col flex-1">
                <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center mb-3">
                  SELECT TEAM RACERS
                </h2>

                {/* Search Input */}
                <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-11 px-4 flex items-center gap-2 mb-4 shadow-inner">
                  <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
                  <input
                    type="text"
                    value={teamRacerSearchQuery}
                    onChange={(e) => setTeamRacerSearchQuery(e.target.value)}
                    placeholder="SEARCH NAME - NUMBER"
                    className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                  />
                </div>

                {/* Member Multi-Select List */}
                <div className="flex-1 bg-[#14191E]/70 border-2 border-[#2A323B] rounded-3xl p-3.5 flex flex-col gap-3 overflow-y-auto max-h-[380px]">
                  {loadingMembers ? (
                    <div className="flex-1 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
                      Loading league members...
                    </div>
                  ) : filteredTeamRacers.length > 0 ? (
                    filteredTeamRacers.map((member, idx) => {
                      const isSelected = selectedTeamDriverIds.includes(
                        member.driverId
                      )
                      return (
                        <button
                          key={member.driverId}
                          type="button"
                          onClick={() => handleToggleTeamRacer(member.driverId)}
                          className={`w-full rounded-full h-11 px-5 flex items-center justify-between transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-[#FF6B00] text-black border-2 border-white shadow-md'
                              : 'bg-[#1C2228] hover:bg-[#242C35] text-[#FF6B00] border border-[#2A323B]'
                          }`}
                        >
                          <span className="font-display font-extrabold text-base tracking-wider uppercase truncate">
                            {formatMemberLabel(member, idx)}
                          </span>
                          <span
                            className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ml-2 ${
                              isSelected
                                ? 'bg-black border-black text-[#FF6B00]'
                                : 'border-[#8A99AD]'
                            }`}
                          >
                            {isSelected && (
                              <Check className="w-3.5 h-3.5 stroke-[3.5]" />
                            )}
                          </span>
                        </button>
                      )
                    })
                  ) : (
                    <div className="flex-1 flex items-center justify-center text-xs text-[#8A99AD] text-center">
                      No league members found.
                    </div>
                  )}
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveView('create-team')}
                className="w-full mt-4 bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-base tracking-wider uppercase h-12 rounded-full shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
              >
                DONE ({selectedTeamDriverIds.length} SELECTED)
              </button>
            </div>
          </div>
        )}

        {/* ================= 10B. SCHEDULE / EDIT RACE SCREEN (Admin Only) ================= */}
        {activeView === 'schedule-race' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={selectedLeague.name}
              sectionSubtitle={editingRaceId ? 'EDIT RACE' : 'SETTINGS'}
              onBack={() =>
                setActiveView(
                  editingRaceId && selectedRaceForDetail
                    ? 'league-race-detail'
                    : 'league-options'
                )
              }
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between gap-3.5 shadow-2xl">
              <div className="flex flex-col gap-3">
                <h2 className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase text-center">
                  {editingRaceId ? 'EDIT SCHEDULED RACE' : 'SCHEDULE RACE'}
                </h2>

                {/* 1. DATE CALENDAR CARD */}
                <div className="w-full bg-[#14191E] border border-[#2A323B] rounded-3xl p-3.5 flex flex-col items-center shadow-inner">
                  <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase mb-2">
                    DATE
                  </span>

                  {/* Calendar Month / Year Header */}
                  {(() => {
                    const monthNames = [
                      'JANUARY',
                      'FEBRUARY',
                      'MARCH',
                      'APRIL',
                      'MAY',
                      'JUNE',
                      'JULY',
                      'AUGUST',
                      'SEPTEMBER',
                      'OCTOBER',
                      'NOVEMBER',
                      'DECEMBER',
                    ]
                    const daysInMonth = new Date(
                      scheduleCalendarYear,
                      scheduleCalendarMonth + 1,
                      0
                    ).getDate()
                    const dayNumbers = Array.from(
                      { length: daysInMonth },
                      (_, i) => i + 1
                    )
                    const trailingEmptyCells =
                      (7 - (daysInMonth % 7)) % 7

                    const handlePrevMonth = () => {
                      if (scheduleCalendarMonth === 0) {
                        setScheduleCalendarMonth(11)
                        setScheduleCalendarYear((y) => y - 1)
                      } else {
                        setScheduleCalendarMonth((m) => m - 1)
                      }
                    }

                    const handleNextMonth = () => {
                      if (scheduleCalendarMonth === 11) {
                        setScheduleCalendarMonth(0)
                        setScheduleCalendarYear((y) => y + 1)
                      } else {
                        setScheduleCalendarMonth((m) => m + 1)
                      }
                    }

                    const selectCalendarDay = (day: number) => {
                      const yyyy = scheduleCalendarYear
                      const mm = String(scheduleCalendarMonth + 1).padStart(
                        2,
                        '0'
                      )
                      const dd = String(day).padStart(2, '0')
                      setScheduleRaceDate(`${yyyy}-${mm}-${dd}`)
                    }

                    return (
                      <div className="w-full max-w-[270px] border-2 border-[#2A323B] rounded-xl overflow-hidden bg-[#1C2228]">
                        {/* Top Bar inside Calendar Box */}
                        <div className="flex items-center justify-between px-2.5 py-2 bg-[#14191E] border-b-2 border-[#2A323B]">
                          <button
                            type="button"
                            onClick={handlePrevMonth}
                            className="w-6 h-6 rounded-md bg-[#1C2228] hover:bg-[#252D35] flex items-center justify-center text-[#8A99AD] hover:text-white cursor-pointer"
                          >
                            <ChevronLeft className="w-4 h-4" />
                          </button>
                          <span className="font-display font-extrabold text-sm tracking-wider text-white uppercase">
                            {monthNames[scheduleCalendarMonth]}{' '}
                            {scheduleCalendarYear}
                          </span>
                          <button
                            type="button"
                            onClick={handleNextMonth}
                            className="w-6 h-6 rounded-md bg-[#1C2228] hover:bg-[#252D35] flex items-center justify-center text-[#8A99AD] hover:text-white cursor-pointer"
                          >
                            <ChevronRight className="w-4 h-4" />
                          </button>
                        </div>

                        {/* 7-Column Day Grid (1..31) matching wireframe */}
                        <div className="grid grid-cols-7">
                          {dayNumbers.map((day) => {
                            const candidateIso = `${scheduleCalendarYear}-${String(
                              scheduleCalendarMonth + 1
                            ).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                            const isSelectedDay =
                              scheduleRaceDate === candidateIso

                            return (
                              <button
                                key={day}
                                type="button"
                                onClick={() => selectCalendarDay(day)}
                                className={`h-8 border border-[#2A323B]/80 font-display font-extrabold text-xs flex items-center justify-center transition cursor-pointer ${
                                  isSelectedDay
                                    ? 'bg-[#FF6B00] text-black font-black shadow-inner'
                                    : 'bg-[#1C2228] text-white hover:bg-[#252D35] hover:text-[#FF6B00]'
                                }`}
                              >
                                {day}
                              </button>
                            )
                          })}
                          {Array.from({ length: trailingEmptyCells }).map(
                            (_, idx) => (
                              <div
                                key={`empty-${idx}`}
                                className="h-8 border border-[#2A323B]/60 bg-[#14191E]/60"
                              />
                            )
                          )}
                        </div>
                      </div>
                    )
                  })()}

                  {scheduleRaceDate && (
                    <span className="mt-2 text-[11px] font-bold text-[#8A99AD] uppercase tracking-wider">
                      Selected:{' '}
                      <strong className="text-[#FF6B00]">
                        {scheduleRaceDate.split('-').reverse().join('.')}
                      </strong>
                    </span>
                  )}
                </div>

                {/* 2. RACE TITLE PILL */}
                <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-12 px-5 flex items-center justify-between gap-2 shadow-inner">
                  <Flag className="w-4 h-4 text-[#FF6B00] shrink-0" />
                  <input
                    type="text"
                    value={scheduleRaceTitle}
                    onChange={(e) => setScheduleRaceTitle(e.target.value)}
                    placeholder="RACE TITLE (E.G. KANDAVA)"
                    className="w-full bg-transparent text-center font-display font-extrabold text-base tracking-wider text-white placeholder-[#FF6B00] uppercase focus:outline-none pr-4"
                  />
                </div>

                {/* 3. TIME PILL */}
                <div className="w-full bg-[#14191E] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-12 px-5 flex items-center justify-between gap-2 shadow-inner">
                  <div className="flex items-center gap-2 shrink-0">
                    <Clock className="w-4 h-4 text-[#FF6B00]" />
                    <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                      TIME
                    </span>
                  </div>
                  <input
                    type="time"
                    value={scheduleRaceTime}
                    onChange={(e) => setScheduleRaceTime(e.target.value)}
                    className="bg-transparent font-display font-extrabold text-base tracking-wider text-white uppercase focus:outline-none text-right cursor-pointer"
                  />
                </div>

                {/* 4. LOCATION SEARCHABLE DROPDOWN (7 OFFICIAL KARTING TRACKS) */}
                <div className="relative w-full">
                  <button
                    type="button"
                    onClick={() => setIsTrackDropdownOpen((o) => !o)}
                    className="w-full bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] focus:border-[#FF6B00] rounded-full h-12 px-5 flex items-center justify-between gap-2 shadow-inner cursor-pointer transition"
                  >
                    <MapPin className="w-4 h-4 text-[#FF6B00] shrink-0" />
                    <span
                      className={`font-display font-extrabold text-sm sm:text-base tracking-wider uppercase truncate ${
                        selectedScheduleTrack
                          ? 'text-white'
                          : 'text-[#FF6B00]'
                      }`}
                    >
                      {selectedScheduleTrack
                        ? `${selectedScheduleTrack.name} (CONFIG ${scheduleTrackConfig})`
                        : 'SELECT TRACK LOCATION'}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 text-[#FF6B00] shrink-0 transition-transform ${
                        isTrackDropdownOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>

                  {isTrackDropdownOpen && (
                    <div className="mt-2 w-full bg-[#14191E] border-2 border-[#FF6B00]/70 rounded-3xl p-3 shadow-2xl z-30 flex flex-col gap-2">
                      {/* Search bar inside dropdown */}
                      <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-10 px-3.5 flex items-center gap-2">
                        <Search className="w-3.5 h-3.5 text-[#FF6B00] shrink-0" />
                        <input
                          type="text"
                          value={trackSearchQuery}
                          onChange={(e) => setTrackSearchQuery(e.target.value)}
                          placeholder="Search track or address..."
                          autoFocus
                          className="w-full bg-transparent text-xs font-bold text-white placeholder-[#8A99AD] focus:outline-none"
                        />
                      </div>

                      {/* Track options list */}
                      <div className="max-h-56 overflow-y-auto flex flex-col gap-1.5 pr-0.5">
                        {filterKartingTracks(trackSearchQuery).map((track) => {
                          const isSelected =
                            selectedScheduleTrack?.slug === track.slug
                          return (
                            <button
                              key={track.slug}
                              type="button"
                              onClick={() => {
                                setSelectedScheduleTrack(track)
                                setScheduleRaceLocation(track.name)
                                if (
                                  !track.configurations.includes(
                                    scheduleTrackConfig
                                  )
                                ) {
                                  setScheduleTrackConfig(
                                    track.configurations[0] || 'A'
                                  )
                                }
                                if (!scheduleRaceTitle.trim()) {
                                  setScheduleRaceTitle(track.name)
                                }
                                setIsTrackDropdownOpen(false)
                              }}
                              className={`w-full text-left rounded-2xl p-2.5 border transition cursor-pointer flex flex-col gap-0.5 ${
                                isSelected
                                  ? 'bg-[#FF6B00]/15 border-[#FF6B00] text-white'
                                  : 'bg-[#1C2228] hover:bg-[#242C35] border-[#2A323B] text-white'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase">
                                  {track.name}
                                </span>
                                <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#14191E] border border-[#2A323B] text-[#38BDF8] shrink-0">
                                  Configs: {track.configurations.join(', ')}
                                </span>
                              </div>
                              <span className="text-[11px] text-[#8A99AD] leading-snug">
                                {track.address}
                              </span>
                            </button>
                          )
                        })}
                        {filterKartingTracks(trackSearchQuery).length === 0 && (
                          <div className="py-4 text-center text-xs text-[#8A99AD]">
                            No matching tracks found.
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. AUTOMATIC TRACK PREVIEW & CONFIGURATION SELECTOR (A, B, C, D, E, F) */}
                {selectedScheduleTrack && (
                  <div className="w-full bg-[#14191E] border border-[#2A323B] rounded-3xl p-3.5 flex flex-col items-center text-center gap-2 shadow-inner">
                    <div className="flex flex-col items-center">
                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8]">
                        SELECTED TRACK & CONFIGURATION
                      </span>
                      <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                        {selectedScheduleTrack.name} — CONFIG{' '}
                        <span className="text-[#FF6B00]">
                          {scheduleTrackConfig}
                        </span>
                      </span>
                      <span className="text-[11px] text-[#8A99AD] mt-0.5">
                        {selectedScheduleTrack.address}
                      </span>
                    </div>

                    {/* Live Animated Track Configuration SVG */}
                    <div className="w-full h-36 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-2 flex items-center justify-center overflow-hidden">
                      <img
                        key={`${selectedScheduleTrack.slug}-${scheduleTrackConfig}`}
                        src={getTrackSvgUrl(
                          selectedScheduleTrack,
                          scheduleTrackConfig
                        )}
                        alt={`${selectedScheduleTrack.name} Configuration ${scheduleTrackConfig}`}
                        className="w-full h-full object-contain"
                      />
                    </div>

                    {/* Configuration Picker Buttons (A, B, C, D, E, F) */}
                    <div className="w-full flex flex-col items-center gap-1.5 pt-1">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
                        Choose Track Configuration:
                      </span>
                      <div className="flex items-center justify-center flex-wrap gap-2">
                        {selectedScheduleTrack.configurations.map((cfg) => {
                          const isActive = scheduleTrackConfig === cfg
                          return (
                            <button
                              key={cfg}
                              type="button"
                              onClick={() => setScheduleTrackConfig(cfg)}
                              className={`min-w-[44px] h-9 px-3.5 rounded-full font-display font-extrabold text-sm tracking-wider uppercase transition cursor-pointer ${
                                isActive
                                  ? 'bg-[#FF6B00] text-black border-2 border-white shadow-md shadow-[#FF6B00]/30'
                                  : 'bg-[#1C2228] hover:bg-[#252D35] text-white border border-[#2A323B]'
                              }`}
                            >
                              {cfg}
                            </button>
                          )
                        })}
                        {selectedScheduleTrack.inProgressConfigurations?.map(
                          (cfg) => (
                            <span
                              key={cfg}
                              title="Configuration in progress"
                              className="h-9 px-3 rounded-full bg-[#1C2228]/50 border border-[#2A323B]/60 text-[10px] font-display font-bold text-[#8A99AD]/60 flex items-center justify-center uppercase cursor-not-allowed"
                            >
                              {cfg} (Soon)
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {scheduleRaceError && (
                  <p className="text-xs font-bold text-red-400 text-center">
                    {scheduleRaceError}
                  </p>
                )}
              </div>

              {/* 5. BOTTOM CANCEL & CONFIRM CARDS */}
              <div className="grid grid-cols-2 gap-3.5 w-full pt-1">
                <button
                  type="button"
                  onClick={() =>
                    setActiveView(
                      editingRaceId && selectedRaceForDetail
                        ? 'league-race-detail'
                        : 'league-options'
                    )
                  }
                  className="bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] hover:border-red-500/50 active:scale-[0.98] transition-all rounded-3xl h-36 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer"
                >
                  <span className="font-display font-extrabold text-2xl tracking-wider text-[#EF4444] uppercase">
                    CANCEL
                  </span>
                </button>

                <button
                  type="button"
                  disabled={isSchedulingRace}
                  onClick={handleConfirmScheduleRace}
                  className="bg-[#14191E] hover:bg-[#192026] border border-[#FF6B00]/60 hover:border-[#FF6B00] active:scale-[0.98] transition-all rounded-3xl h-36 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer disabled:opacity-50"
                >
                  <span className="font-display font-extrabold text-2xl tracking-wider text-[#FF6B00] uppercase">
                    {isSchedulingRace ? 'SAVING...' : 'CONFIRM'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ================= 10C. LEAGUE RACES LIST SCREEN ================= */}
        {activeView === 'league-races' && selectedLeague && (
          <div className="flex flex-col flex-1 w-full">
            {/* Custom Top Header: BACK | RACES | FILTER */}
            {(() => {
              const resolveRaceTrackLabel = (ev: LeagueRaceEvent): string => {
                const matched =
                  findKartingTrack(ev.trackSlug) ||
                  findKartingTrack(ev.location) ||
                  findKartingTrack(ev.name)
                if (matched) return matched.name
                return (ev.location || ev.name || 'UNKNOWN TRACK').toUpperCase()
              }

              const yearsSet = new Set<string>()
              const tracksSet = new Set<string>()
              leagueRaceEvents.forEach((ev) => {
                if (ev.eventDate && ev.eventDate.length >= 4) {
                  yearsSet.add(ev.eventDate.slice(0, 4))
                }
                tracksSet.add(resolveRaceTrackLabel(ev))
              })
              const availableYears = Array.from(yearsSet).sort((a, b) =>
                b.localeCompare(a)
              )
              const availableTracks = Array.from(tracksSet).sort()
              const hasActiveFilter =
                racesYearFilter !== 'ALL' || racesTrackFilter !== 'ALL'

              const filteredRaces = leagueRaceEvents.filter((ev) => {
                const matchesYear =
                  racesYearFilter === 'ALL' ||
                  ev.eventDate.startsWith(racesYearFilter)
                const matchesTrack =
                  racesTrackFilter === 'ALL' ||
                  resolveRaceTrackLabel(ev) === racesTrackFilter
                return matchesYear && matchesTrack
              })

              return (
                <>
                  <header className="px-5 pt-4 pb-3 flex flex-col gap-2.5">
                    <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl px-4 py-3.5 flex items-center justify-between shadow-lg">
                      <button
                        type="button"
                        onClick={() => setActiveView('league-detail')}
                        className="px-4 py-1.5 rounded-full bg-[#252D35] hover:bg-[#2E3842] border border-[#36414D] active:scale-95 transition cursor-pointer"
                      >
                        <span className="font-display font-extrabold text-xs tracking-wider text-[#EF4444] uppercase">
                          BACK
                        </span>
                      </button>

                      <div className="text-center">
                        <h1 className="font-display font-extrabold text-2xl tracking-wider text-[#FF6B00] uppercase leading-none">
                          RACES
                        </h1>
                        <span className="text-[10px] font-bold uppercase tracking-widest text-[#8A99AD] block mt-0.5">
                          {selectedLeague.name}
                        </span>
                      </div>

                      {/* FILTER Pill Button */}
                      <button
                        type="button"
                        onClick={() => setIsRacesFilterOpen((o) => !o)}
                        className={`px-4 py-1.5 rounded-full border active:scale-95 transition flex items-center gap-1.5 cursor-pointer ${
                          isRacesFilterOpen || hasActiveFilter
                            ? 'bg-[#FF6B00] border-white text-black shadow-md shadow-[#FF6B00]/20'
                            : 'bg-[#252D35] hover:bg-[#2E3842] border-[#36414D] text-[#FF6B00]'
                        }`}
                      >
                        <span className="font-display font-extrabold text-xs tracking-wider uppercase">
                          FILTER
                        </span>
                        {hasActiveFilter && (
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isRacesFilterOpen ? 'bg-black' : 'bg-[#38BDF8]'
                            }`}
                          />
                        )}
                      </button>
                    </div>

                    {/* Expandable Filter Panel: Filter by Year or by Tracks in this League */}
                    {isRacesFilterOpen && (
                      <div className="w-full bg-[#1C2228] border-2 border-[#FF6B00]/70 rounded-3xl p-4 flex flex-col gap-3 shadow-2xl">
                        <div className="flex items-center justify-between border-b border-[#2A323B] pb-2">
                          <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase">
                            FILTER RACES
                          </span>
                          {hasActiveFilter && (
                            <button
                              type="button"
                              onClick={() => {
                                setRacesYearFilter('ALL')
                                setRacesTrackFilter('ALL')
                              }}
                              className="text-[10px] font-extrabold uppercase tracking-wider text-[#38BDF8] hover:underline cursor-pointer"
                            >
                              Reset Filters
                            </button>
                          )}
                        </div>

                        {/* 1. Filter by Year */}
                        <div className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                            BY YEAR
                          </span>
                          <div className="flex items-center flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => setRacesYearFilter('ALL')}
                              className={`px-3.5 py-1.5 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                                racesYearFilter === 'ALL'
                                  ? 'bg-[#FF6B00] text-black border border-white'
                                  : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
                              }`}
                            >
                              ALL YEARS
                            </button>
                            {availableYears.map((yr) => (
                              <button
                                key={yr}
                                type="button"
                                onClick={() => setRacesYearFilter(yr)}
                                className={`px-3.5 py-1.5 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                                  racesYearFilter === yr
                                    ? 'bg-[#FF6B00] text-black border border-white'
                                    : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
                                }`}
                              >
                                {yr}
                              </button>
                            ))}
                          </div>
                        </div>

                        {/* 2. Filter by Tracks in this League */}
                        <div className="flex flex-col gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                            BY TRACK IN THIS LEAGUE
                          </span>
                          {availableTracks.length > 0 ? (
                            <div className="flex items-center flex-wrap gap-2">
                              <button
                                type="button"
                                onClick={() => setRacesTrackFilter('ALL')}
                                className={`px-3.5 py-1.5 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                                  racesTrackFilter === 'ALL'
                                    ? 'bg-[#FF6B00] text-black border border-white'
                                    : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
                                }`}
                              >
                                ALL TRACKS
                              </button>
                              {availableTracks.map((trk) => (
                                <button
                                  key={trk}
                                  type="button"
                                  onClick={() => setRacesTrackFilter(trk)}
                                  className={`px-3.5 py-1.5 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                                    racesTrackFilter === trk
                                      ? 'bg-[#FF6B00] text-black border border-white'
                                      : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
                                  }`}
                                >
                                  {trk}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <span className="text-xs text-[#8A99AD]">
                              No tracks scheduled in this league yet.
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Active filter summary strip when filter panel is closed */}
                    {!isRacesFilterOpen && hasActiveFilter && (
                      <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full px-4 py-1.5 flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider">
                        <span className="text-[#8A99AD] truncate">
                          Active Filter:{' '}
                          <strong className="text-[#FF6B00]">
                            {racesYearFilter !== 'ALL' ? racesYearFilter : 'All Years'}
                            {' · '}
                            {racesTrackFilter !== 'ALL'
                              ? racesTrackFilter
                              : 'All Tracks'}
                          </strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setRacesYearFilter('ALL')
                            setRacesTrackFilter('ALL')
                          }}
                          className="text-[#38BDF8] hover:underline shrink-0 ml-2 cursor-pointer"
                        >
                          Clear
                        </button>
                      </div>
                    )}
                  </header>

                  <div className="px-5 flex-1 flex flex-col gap-3.5 overflow-y-auto pb-2">
                    {loadingRaces ? (
                      <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-8 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
                        Loading scheduled races...
                      </div>
                    ) : leagueRaceEvents.length === 0 ? (
                      <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
                        <Flag className="w-10 h-10 text-[#FF6B00] mb-3" />
                        <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
                          NO RACES SCHEDULED YET
                        </h2>
                        <p className="text-xs text-[#8A99AD] max-w-xs mb-5">
                          Once an Admin schedules the next race in League Settings, it will appear right here for everyone to see and confirm participation.
                        </p>
                        {isEffectiveAdmin && (
                          <button
                            type="button"
                            onClick={handleOpenScheduleRace}
                            className="px-6 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-sm tracking-wider uppercase shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
                          >
                            SCHEDULE RACE NOW
                          </button>
                        )}
                      </div>
                    ) : filteredRaces.length === 0 ? (
                      <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
                        <Flag className="w-9 h-9 text-[#8A99AD] mb-2.5" />
                        <h2 className="font-display font-extrabold text-lg tracking-wider text-white uppercase mb-1">
                          NO RACES MATCH FILTER
                        </h2>
                        <p className="text-xs text-[#8A99AD] max-w-xs mb-4">
                          No races found for{' '}
                          <strong className="text-white">
                            {racesYearFilter === 'ALL'
                              ? 'All Years'
                              : racesYearFilter}
                          </strong>{' '}
                          at{' '}
                          <strong className="text-white">
                            {racesTrackFilter === 'ALL'
                              ? 'All Tracks'
                              : racesTrackFilter}
                          </strong>
                          .
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setRacesYearFilter('ALL')
                            setRacesTrackFilter('ALL')
                          }}
                          className="px-5 py-2 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer"
                        >
                          RESET FILTERS
                        </button>
                      </div>
                    ) : (
                      filteredRaces.map((race) => {
                        const formattedDate = race.eventDate
                          ? race.eventDate.split('-').reverse().join('.')
                          : 'TBA'
                        const top1 = race.top3Names?.[0] || 'To be known'
                        const top2 = race.top3Names?.[1] || 'To be known'
                        const top3 = race.top3Names?.[2] || 'To be known'
                        const raceTrack =
                          findKartingTrack(race.trackSlug) ||
                          findKartingTrack(race.location) ||
                          findKartingTrack(race.name)
                        const raceConfig = (
                          race.trackConfig || 'A'
                        ).toUpperCase()
                        const trackLabel = raceTrack
                          ? raceTrack.name
                          : race.location || race.name
                        const showSeparateTrackSubtitle =
                          trackLabel.trim().toLowerCase() !==
                          race.name.trim().toLowerCase()

                        const openRaceDetail = () => {
                          setSelectedRaceForDetail(race)
                          setIsChangingRaceRsvp(false)
                          setConfirmDeleteRaceId(null)
                          setFinalGridExportFeedback(null)
                          setIsDirectionsOpen(false)
                          setActiveView('league-race-detail')
                        }

                        return (
                          <div
                            key={race.id}
                            className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl p-4 flex flex-col gap-3 shadow-lg"
                          >
                            {/* 1. Top Inner Pill: Race Title, Track Name & Date */}
                            <div className="w-full bg-[#2A323B]/80 border border-[#36414D] rounded-2xl py-2.5 px-4 flex flex-col items-center justify-center text-center">
                              <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase leading-tight">
                                {race.name}
                              </span>
                              {showSeparateTrackSubtitle && (
                                <span className="text-[11px] font-bold uppercase tracking-wider text-white/90 leading-tight mt-0.5">
                                  {trackLabel}
                                </span>
                              )}
                              <span className="font-display font-extrabold text-xs tracking-wider text-[#FF6B00] leading-tight mt-0.5">
                                {formattedDate}
                                {race.eventTime ? ` · ${race.eventTime}` : ''}
                                {` · CONFIG ${raceConfig}`}
                              </span>
                            </div>

                            {/* 2. Center Track Map Display Box */}
                            <button
                              type="button"
                              onClick={openRaceDetail}
                              title={`Inspect ${race.name} (${trackLabel} — Config ${raceConfig})`}
                              className="w-full h-36 sm:h-40 bg-[#111519] hover:bg-[#14191E] border border-[#2A323B] hover:border-[#FF6B00]/50 rounded-2xl p-2.5 flex items-center justify-center overflow-hidden shadow-inner transition cursor-pointer"
                            >
                              <img
                                key={`${race.id}-${raceTrack?.slug || 'default'}-${raceConfig}`}
                                src={getTrackSvgUrl(raceTrack, raceConfig)}
                                alt={`${trackLabel} Configuration ${raceConfig}`}
                                className="w-full h-full object-contain"
                              />
                            </button>

                            {/* 3. Bottom Row: Top 3 Racers on Left + SEE MORE Button on Right */}
                            <div className="flex items-end justify-between px-2 pb-0.5 gap-3">
                              <div className="flex flex-col gap-0.5 text-sm font-bold text-white min-w-0">
                                <span className="truncate">1. {top1}</span>
                                <span className="truncate">2. {top2}</span>
                                <span className="truncate">3. {top3}</span>
                              </div>

                              <div className="flex flex-col items-end gap-1.5 shrink-0">
                                {race.myRsvp && (
                                  <span
                                    className={`text-[9px] font-extrabold uppercase px-2.5 py-0.5 rounded-full border ${
                                      race.myRsvp === 'PARTICIPATE'
                                        ? 'bg-[#FF6B00]/15 text-[#FF6B00] border-[#FF6B00]/40'
                                        : 'bg-red-500/15 text-red-400 border-red-500/40'
                                    }`}
                                  >
                                    {race.myRsvp === 'PARTICIPATE'
                                      ? 'GOING'
                                      : 'PASS'}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={openRaceDetail}
                                  className="px-5 py-1.5 rounded-full bg-[#2A323B] hover:bg-[#36414D] border border-[#FF6B00]/50 active:scale-95 transition cursor-pointer"
                                >
                                  <span className="font-display font-extrabold text-xs tracking-wider text-[#FF6B00] uppercase">
                                    SEE MORE
                                  </span>
                                </button>
                              </div>
                            </div>
                          </div>
                        )
                      })
                    )}
                  </div>
                </>
              )
            })()}
          </div>
        )}

        {/* ================= 10D. RACE DETAIL & RSVP SCREEN (SEE MORE) ================= */}
        {activeView === 'league-race-detail' &&
          selectedLeague &&
          selectedRaceForDetail && (
            <div className="flex flex-col flex-1 w-full">
              <TrackDayHeader
                sectionTitle={selectedRaceForDetail.name}
                sectionSubtitle={selectedLeague.name}
                onBack={() => {
                  setConfirmDeleteRaceId(null)
                  setIsDirectionsOpen(false)
                  setActiveView('league-races')
                }}
                onBellClick={handleOpenNotifications}
                unreadNotificationsCount={unreadNotificationsCount}
              />

              <div className="px-5 flex-1 flex flex-col justify-between gap-3.5">
                {/* 1. LOCATION & CIRCUIT MAP CARD */}
                {(() => {
                  const resolvedTrack =
                    findKartingTrack(selectedRaceForDetail.trackSlug) ||
                    findKartingTrack(selectedRaceForDetail.location) ||
                    findKartingTrack(selectedRaceForDetail.name)
                  const raceConfig = (
                    selectedRaceForDetail.trackConfig || 'A'
                  ).toUpperCase()
                  const displayLocationName = resolvedTrack
                    ? resolvedTrack.name
                    : selectedRaceForDetail.location ||
                      selectedRaceForDetail.name
                  const displayAddress =
                    selectedRaceForDetail.trackAddress ||
                    resolvedTrack?.address ||
                    displayLocationName
                  const navLinks = getTrackNavigationLinks(
                    displayLocationName,
                    displayAddress
                  )

                  return (
                    <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl p-4 flex flex-col items-center text-center shadow-lg relative">
                      <div className="flex items-center justify-center gap-2">
                        <span className="font-display font-extrabold text-sm tracking-widest text-[#FF6B00] uppercase leading-tight">
                          LOCATION
                        </span>
                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#14191E] border border-[#FF6B00]/50 text-[#FF6B00]">
                          CONFIG {raceConfig}
                        </span>
                      </div>

                      {/* Clickable Track Location / Address — Opens Directions in Google Maps / Waze */}
                      <button
                        type="button"
                        onClick={() => setIsDirectionsOpen((o) => !o)}
                        title="Tap to open directions in Google Maps or Waze"
                        className="group mt-1 w-full bg-[#14191E]/80 hover:bg-[#14191E] border border-[#2A323B] hover:border-[#38BDF8]/70 rounded-2xl px-3.5 py-2 flex flex-col items-center justify-center gap-0.5 transition cursor-pointer"
                      >
                        <div className="flex items-center justify-center gap-1.5">
                          <MapPin className="w-4 h-4 text-[#FF6B00] shrink-0" />
                          <h2 className="font-display font-extrabold text-lg sm:text-xl tracking-wider text-[#FF6B00] group-hover:text-white uppercase leading-tight">
                            {displayLocationName}
                          </h2>
                          <Navigation className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                        </div>
                        <span className="text-[11px] text-[#8A99AD] group-hover:text-white leading-snug">
                          {displayAddress}
                        </span>
                        <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#38BDF8] mt-0.5 flex items-center gap-1">
                          <ExternalLink className="w-2.5 h-2.5" />
                          {isDirectionsOpen
                            ? 'Hide Navigation Apps'
                            : 'Tap for Directions (Google Maps / Waze)'}
                        </span>
                      </button>

                      {/* Expandable Navigation Apps Bar (Google Maps, Waze, Apple Maps) */}
                      {isDirectionsOpen && (
                        <div className="w-full mt-2 bg-[#14191E] border border-[#38BDF8]/50 rounded-2xl p-2.5 flex flex-col gap-2">
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#38BDF8]">
                            Open Track Directions In:
                          </span>
                          <div className="grid grid-cols-3 gap-2">
                            <a
                              href={navLinks.googleMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 rounded-xl bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] hover:border-[#FF6B00] text-[11px] font-display font-extrabold uppercase tracking-wider text-white flex items-center justify-center gap-1 transition"
                            >
                              <span>Google Maps</span>
                            </a>
                            <a
                              href={navLinks.wazeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 rounded-xl bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] hover:border-[#38BDF8] text-[11px] font-display font-extrabold uppercase tracking-wider text-[#38BDF8] flex items-center justify-center gap-1 transition"
                            >
                              <span>Waze</span>
                            </a>
                            <a
                              href={navLinks.appleMapsUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-9 rounded-xl bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] hover:border-white/60 text-[11px] font-display font-extrabold uppercase tracking-wider text-white flex items-center justify-center gap-1 transition"
                            >
                              <span>Apple Maps</span>
                            </a>
                          </div>
                        </div>
                      )}

                      {/* Official Karting Track Configuration SVG */}
                      <div className="w-full h-40 bg-[#14191E]/60 border border-[#2A323B] rounded-2xl p-2 flex items-center justify-center my-2 overflow-hidden">
                        <img
                          key={`${resolvedTrack?.slug || 'default'}-${raceConfig}`}
                          src={getTrackSvgUrl(resolvedTrack, raceConfig)}
                          alt={`${displayLocationName} Configuration ${raceConfig}`}
                          className="w-full h-full object-contain"
                        />
                      </div>

                      {/* Date & Time Pill Bar */}
                      <div className="w-full bg-[#2A323B] border border-[#36414D] rounded-full py-1.5 px-4 mt-0.5 flex items-center justify-center gap-2">
                        <span className="font-display font-extrabold text-xs tracking-wider text-white">
                          {selectedRaceForDetail.eventDate
                            ? selectedRaceForDetail.eventDate
                                .split('-')
                                .reverse()
                                .join('.')
                            : 'TBA'}
                          {selectedRaceForDetail.eventTime
                            ? ` · ${selectedRaceForDetail.eventTime}`
                            : ''}
                          {` · CONFIG ${raceConfig}`}
                        </span>
                      </div>

                      {/* ADMIN CONTROLS: EDIT RACE & DELETE RACE */}
                      {isEffectiveAdmin && (
                        <div className="w-full mt-3 pt-3 border-t border-[#2A323B] flex flex-col gap-2">
                          {confirmDeleteRaceId === selectedRaceForDetail.id ? (
                            <div className="w-full bg-[#14191E] border border-red-500/60 rounded-2xl p-3 flex flex-col gap-2">
                              <p className="text-xs font-bold text-red-400 uppercase tracking-wider">
                                Delete / Cancel "{selectedRaceForDetail.name}"?
                              </p>
                              <div className="grid grid-cols-2 gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteRaceId(null)}
                                  className="h-9 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] text-xs font-extrabold uppercase tracking-wider text-white cursor-pointer"
                                >
                                  Keep Race
                                </button>
                                <button
                                  type="button"
                                  disabled={isDeletingRace}
                                  onClick={() =>
                                    handleDeleteRace(selectedRaceForDetail.id)
                                  }
                                  className="h-9 rounded-full bg-[#dc2626] hover:bg-[#b91c1c] text-xs font-extrabold uppercase tracking-wider text-white flex items-center justify-center gap-1.5 shadow-md cursor-pointer disabled:opacity-50"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  {isDeletingRace
                                    ? 'Deleting...'
                                    : 'Confirm Delete'}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex flex-col gap-2 w-full">
                              <button
                                type="button"
                                disabled={isExportingFinalGrid}
                                onClick={() =>
                                  handleExportRaceFinalGrid(
                                    selectedRaceForDetail
                                  )
                                }
                                className="w-full h-9 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.99] text-black font-display font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 shadow-md shadow-[#FF6B00]/20 transition cursor-pointer disabled:opacity-50"
                              >
                                <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                                {isExportingFinalGrid
                                  ? 'EXPORTING FINAL GRID...'
                                  : 'EXPORT FINAL GRID (CSV)'}
                              </button>

                              {finalGridExportFeedback && (
                                <p
                                  className={`text-[11px] font-bold text-center ${
                                    finalGridExportFeedback.type === 'success'
                                      ? 'text-[#22C55E]'
                                      : 'text-[#FF6B00]'
                                  }`}
                                >
                                  {finalGridExportFeedback.text}
                                </p>
                              )}

                              <div className="grid grid-cols-2 gap-2.5 w-full">
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleOpenEditRace(selectedRaceForDetail)
                                  }
                                  className="h-9 rounded-full bg-[#14191E] hover:bg-[#242C35] border border-[#FF6B00]/60 text-[#FF6B00] font-display font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                  EDIT RACE
                                </button>

                                <button
                                  type="button"
                                  onClick={() =>
                                    setConfirmDeleteRaceId(
                                      selectedRaceForDetail.id
                                    )
                                  }
                                  className="h-9 rounded-full bg-[#dc2626]/20 hover:bg-[#dc2626] text-red-400 hover:text-white border border-red-500/50 font-display font-extrabold text-xs uppercase tracking-wider flex items-center justify-center gap-1.5 transition cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  DELETE RACE
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )
                })()}

                {/* 2. CONDITIONAL BOTTOM SECTION:
                    - Before choosing participation status (or when changing it): PASS & PARTICIPATE cards
                    - Once status is chosen (or race is published): TOP 3 card + STANDING card button */}
                {!selectedRaceForDetail.myRsvp || isChangingRaceRsvp ? (
                  <div className="flex-1 flex flex-col justify-end gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#8A99AD] text-center">
                      Will you participate in this race?
                    </p>
                    <div className="grid grid-cols-2 gap-3.5 w-full">
                      <button
                        type="button"
                        disabled={savingRaceRsvp}
                        onClick={() => handleSetRaceRsvp('PASS')}
                        className="bg-[#1C2228] hover:bg-[#242C35] border border-[#2A323B] hover:border-red-500/60 active:scale-[0.98] transition-all rounded-3xl h-52 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer disabled:opacity-50"
                      >
                        <span className="font-display font-extrabold text-2xl tracking-wider text-[#EF4444] uppercase">
                          PASS
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={savingRaceRsvp}
                        onClick={() => handleSetRaceRsvp('PARTICIPATE')}
                        className="bg-[#1C2228] hover:bg-[#242C35] border border-[#FF6B00]/60 hover:border-[#FF6B00] active:scale-[0.98] transition-all rounded-3xl h-52 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer disabled:opacity-50"
                      >
                        <span className="font-display font-extrabold text-2xl tracking-wider text-[#FF6B00] uppercase">
                          PARTICIPATE
                        </span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex-1 flex flex-col justify-between gap-3">
                    {/* Selected Participation Status Strip with option to change */}
                    <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full px-4 py-1.5 flex items-center justify-between">
                      <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
                        Your Status:{' '}
                        <strong
                          className={
                            selectedRaceForDetail.myRsvp === 'PARTICIPATE'
                              ? 'text-[#FF6B00]'
                              : 'text-red-400'
                          }
                        >
                          {selectedRaceForDetail.myRsvp === 'PARTICIPATE'
                            ? 'PARTICIPATING'
                            : 'PASS'}
                        </strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => setIsChangingRaceRsvp(true)}
                        className="text-[10px] font-extrabold uppercase tracking-wider text-[#38BDF8] hover:underline cursor-pointer"
                      >
                        Change
                      </button>
                    </div>

                    {/* TOP 3 CARD */}
                    <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl p-3.5 flex flex-col items-center gap-2 shadow-lg">
                      <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase">
                        TOP 3
                      </span>

                      {[0, 1, 2].map((posIdx) => {
                        const driverName =
                          selectedRaceForDetail.top3Names?.[posIdx] ||
                          'TO BE KNOWN'
                        return (
                          <div
                            key={posIdx}
                            className="w-full bg-[#2A323B] border border-[#36414D] rounded-full h-8 px-4 flex items-center justify-center"
                          >
                            <span className="font-display font-extrabold text-xs tracking-wider text-white uppercase truncate">
                              {driverName}
                            </span>
                          </div>
                        )
                      })}
                    </div>

                    {/* STANDING CARD BUTTON → full race classification + quali (RaceStandingsScreen) */}
                    <button
                      type="button"
                      onClick={() => setActiveView('league-race-standing')}
                      className="w-full bg-[#1C2228] hover:bg-[#242C35] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.99] transition-all rounded-3xl h-28 p-4 flex items-center justify-center shadow-lg cursor-pointer"
                    >
                      <span className="font-display font-extrabold text-xl tracking-wider text-[#FF6B00] uppercase">
                        STANDING
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

        {/* ================= 10E. UPLOAD RACE RESULTS SCREEN (Admin Only) ================= */}
        {activeView === 'upload-race-results' && selectedLeague && (
          <UploadRaceResultsScreen
            league={selectedLeague}
            members={leagueMembers}
            teams={leagueTeams}
            events={leagueRaceEvents}
            unreadNotificationsCount={unreadNotificationsCount}
            onBack={() => setActiveView('league-options')}
            onBellClick={handleOpenNotifications}
            onScheduleNewRace={handleOpenScheduleRace}
            onResultsPublished={async () => {
              const [refreshedMembers, refreshedEvents] = await Promise.all([
                fetchLeagueMembers(selectedLeague.id),
                fetchLeagueEventsInSupabase(selectedLeague.id),
              ])
              setLeagueMembers(refreshedMembers)
              setLeagueRaceEvents(refreshedEvents)
            }}
          />
        )}

        {/* ================= 10E-2. RACE STANDING SCREEN (one race: finals + quali) ================= */}
        {activeView === 'league-race-standing' &&
          selectedLeague &&
          selectedRaceForDetail && (
            <RaceStandingsScreen
              league={selectedLeague}
              race={selectedRaceForDetail}
              onBack={() => setActiveView('league-race-detail')}
            />
          )}

        {/* ================= 10F. LEAGUE STANDINGS SCREEN ================= */}
        {activeView === 'league-standing' && selectedLeague && (
          <LeagueStandingsScreen
            league={selectedLeague}
            members={leagueMembers}
            teams={leagueTeams}
            events={leagueRaceEvents}
            onBack={() => setActiveView('league-detail')}
          />
        )}

        {/* ================= 10G. LEAGUE HALL OF FAME SCREEN ================= */}
        {activeView === 'league-hall-of-fame' && selectedLeague && (
          <LeagueHallOfFameScreen
            league={selectedLeague}
            members={leagueMembers}
            teams={leagueTeams}
            events={leagueRaceEvents}
            onBack={() => setActiveView('league-detail')}
          />
        )}

        {/* ================= 11. NOTIFICATIONS SCREEN (Bell on Homescreen) ================= */}
        {activeView === 'notifications' && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle="NOTIFICATIONS"
              sectionSubtitle="ROLE & TEAM UPDATES"
              onBack={() => setActiveView('home')}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={0}
            />

            <div className="px-5 flex-1 flex flex-col gap-3">
              {notifications.length > 0 ? (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className="bg-[#1C2228] border border-[#2A323B] rounded-2xl p-4 flex items-start gap-3.5 shadow-lg"
                  >
                    <div className="w-10 h-10 rounded-xl bg-[#FF6B00]/15 border border-[#FF6B00]/40 flex items-center justify-center text-[#FF6B00] shrink-0 mt-0.5">
                      <BellRing className="w-5 h-5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-display font-extrabold text-base tracking-wide text-white uppercase truncate">
                          {n.title}
                        </span>
                        <span className="text-[10px] text-[#8A99AD] shrink-0">
                          {new Date(n.createdAt).toLocaleDateString()}
                        </span>
                      </div>
                      <p className="text-xs text-[#8A99AD] mt-1 leading-relaxed">
                        {n.body}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-6 flex flex-col items-center justify-center text-center">
                  <BellRing className="w-10 h-10 text-[#8A99AD]/50 mb-3" />
                  <p className="font-display font-extrabold text-lg text-white uppercase tracking-wider mb-1">
                    NO NOTIFICATIONS YET
                  </p>
                  <p className="text-xs text-[#8A99AD] max-w-xs">
                    When an Admin or Team Captain updates your role or adds you to a team, you will see the alert right here.
                  </p>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= PLACEHOLDER SUB-VIEWS ================= */}
        {(activeView === 'league-setting-action' ||
          activeView === 'history') && (
          <div className="flex flex-col flex-1 w-full">
            <TrackDayHeader
              sectionTitle={
                activeView === 'league-setting-action'
                  ? selectedSettingActionTitle
                  : 'RACE HISTORY'
              }
              sectionSubtitle={selectedLeague?.name}
              onBack={() => {
                if (activeView === 'league-setting-action') {
                  setActiveView('league-options')
                } else {
                  setActiveView('home')
                }
              }}
              onBellClick={handleOpenNotifications}
              unreadNotificationsCount={unreadNotificationsCount}
            />

            <div className="flex-1 mx-5 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
              <p className="font-display font-extrabold text-2xl text-white uppercase tracking-wide mb-1">
                {activeView === 'league-setting-action' && selectedSettingActionTitle}
                {activeView === 'history' && 'Race History View'}
              </p>
              <p className="text-xs text-[#8A99AD] max-w-xs mb-6">
                Ready for your next skeleton mockup — I will build it in this Track Day Pro design!
              </p>
              <button
                type="button"
                onClick={() => {
                  if (activeView === 'league-setting-action') {
                    setActiveView('league-options')
                  } else {
                    setActiveView('home')
                  }
                }}
                className="px-6 py-2.5 rounded-full bg-[#FF6B00] text-black font-display font-extrabold text-sm tracking-wider uppercase hover:bg-[#ff7b1a] transition cursor-pointer"
              >
                Go Back
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Driver Profile Edit Modal */}
      <ProfileModal
        profile={profile}
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        onSave={handleSaveProfile}
      />

      {/* Team Logo Circular Crop & Adjust Modal */}
      <LogoCropModal
        imageSrc={rawLogoForCrop}
        isOpen={isLogoCropModalOpen}
        onClose={() => setIsLogoCropModalOpen(false)}
        onConfirm={(croppedUrl) => {
          setTeamLogoDataUrl(croppedUrl)
          setIsLogoCropModalOpen(false)
        }}
      />

      {/* Invite Racers QR Code & Share Link Popup Modal */}
      <InviteRacersModal
        league={selectedLeague}
        isOpen={isInviteRacersModalOpen}
        loadingPassword={loadingInvitePassword}
        invitePassword={inviteLeaguePassword}
        onClose={() => setIsInviteRacersModalOpen(false)}
      />
    </div>
  )
}

export default App
