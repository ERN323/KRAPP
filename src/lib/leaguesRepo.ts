import { createClient } from '@supabase/supabase-js'
import { DriverProfile } from '../components/ProfileModal'

export type LeagueRole =
  | 'ADMIN'
  | 'CO-ADMIN'
  | 'TEAM CAPTAIN'
  | 'RACER'
  | 'RESERVIST'

export const ALL_LEAGUE_ROLES: LeagueRole[] = [
  'ADMIN',
  'CO-ADMIN',
  'TEAM CAPTAIN',
  'RACER',
  'RESERVIST',
]

export interface League {
  id: string
  name: string
  slug?: string
  country: string
  isPrivate: boolean
  isMember?: boolean
  myRole?: LeagueRole
  createdAt: string
}

export interface LeagueMemberItem {
  driverId: string
  displayName: string
  firstName: string
  surname: string
  handle: string
  driverNumber: string
  appRole: LeagueRole
  teamId?: string | null
  teamName?: string | null
  teamColorHex?: string | null
  tags?: string[]
  joinedAt: string
}

export interface LeagueRaceEvent {
  id: string
  name: string
  location: string
  trackConfig: string
  trackAddress: string
  trackSlug: string
  eventDate: string
  eventTime: string
  roundNo: number
  myRsvp: 'PARTICIPATE' | 'PASS' | null
  participatingCount: number
  top3Names: string[]
}

export interface AppNotification {
  id: string
  leagueId: string | null
  leagueName: string | null
  kind: string
  title: string
  body: string
  isRead: boolean
  createdAt: string
}

// Connected directly to your KRAPP Supabase project
const SUPABASE_URL =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined) ||
  'https://skxossiiffqrfejvicyl.supabase.co'

const SUPABASE_ANON_KEY =
  (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined) ||
  'sb_publishable_T_lYXrPhPUy6I8OEAddLwg_yKQ_8l0j'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export function normalizeAppRole(raw?: string | null): LeagueRole {
  const upper = (raw || '').trim().toUpperCase()
  if (upper === 'ADMIN' || upper === 'OWNER') return 'ADMIN'
  if (upper === 'CO-ADMIN' || upper === 'ORGANISER') return 'CO-ADMIN'
  if (upper === 'TEAM CAPTAIN' || upper === 'TEAM_CAPTAIN') return 'TEAM CAPTAIN'
  if (upper === 'RESERVIST') return 'RESERVIST'
  return 'RACER'
}

export const PENDING_INVITE_STORAGE_KEY = 'krapp_pending_league_invite_v1'

export async function signInWithGoogle() {
  // Save any URL invite params into localStorage before OAuth redirect so they survive Google login
  const params = new URLSearchParams(window.location.search)
  const inviteLeague = params.get('inviteLeague')
  const pwd = params.get('pwd')
  if (inviteLeague) {
    try {
      localStorage.setItem(
        PENDING_INVITE_STORAGE_KEY,
        JSON.stringify({ inviteLeague, pwd: pwd || '' })
      )
    } catch {
      // ignore storage errors
    }
  }

  const redirectTo = window.location.origin + window.location.pathname
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo,
    },
  })
  if (error) throw error
  return data
}

export async function signInWithEmail(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  })
  if (error) throw error
  return data
}

export async function signUpWithEmail(
  email: string,
  password: string,
  displayName: string
) {
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: displayName,
      },
    },
  })
  if (error) throw error
  return data
}

export async function signOutUser() {
  await supabase.auth.signOut()
}

function mapDriverRowToProfile(
  data: Record<string, unknown>,
  fallbackAvatarUrl?: string
): DriverProfile {
  const cleanUsername = String(data.handle || '@USERNAME')
    .replace(/^@+/, '')
    .toUpperCase()

  return {
    username: cleanUsername,
    name: String(data.first_name || ''),
    surname: String(data.surname || ''),
    driverNumber: String(data.driver_number || ''),
    weightKg: data.weight_kg != null ? String(data.weight_kg) : '',
    bio: String(data.bio || ''),
    avatarType:
      data.avatar_type === 'custom' || data.avatar_type === 'helmet'
        ? (data.avatar_type as 'custom' | 'helmet')
        : fallbackAvatarUrl
          ? 'custom'
          : 'helmet',
    helmetId: String(data.helmet_id || 'track-orange'),
    customAvatarDataUrl:
      (data.avatar_url as string | null) || fallbackAvatarUrl || null,
  }
}

export async function ensureAndLoadDriverProfile(userMeta?: {
  fullName?: string
  email?: string
  avatarUrl?: string
}): Promise<DriverProfile | null> {
  const preferredName =
    userMeta?.fullName ||
    (userMeta?.email ? userMeta.email.split('@')[0] : 'DRIVER')

  // Try the 4-argument RPC first
  let { data, error } = await supabase.rpc('fn_ensure_current_driver', {
    p_display_name: preferredName,
    p_preferred_handle: preferredName,
    p_email: userMeta?.email || null,
    p_avatar_url: userMeta?.avatarUrl || null,
  })

  // Fallback to 2-argument RPC if migration hasn't been executed yet
  if (error) {
    const fallbackRes = await supabase.rpc('fn_ensure_current_driver', {
      p_display_name: preferredName,
      p_preferred_handle: preferredName,
    })
    data = fallbackRes.data
    error = fallbackRes.error
  }

  if (error || !data) {
    console.warn('Could not load driver profile from RPC:', error?.message)
    return null
  }

  return mapDriverRowToProfile(
    data as Record<string, unknown>,
    userMeta?.avatarUrl
  )
}

export async function saveDriverProfileToSupabase(
  profile: DriverProfile
): Promise<DriverProfile | null> {
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return null

  const weightNumeric = profile.weightKg ? parseFloat(profile.weightKg) : null

  // 1. Primary path: server-side RPC `fn_save_driver_profile` (handles @handle uniqueness & guarantees persistence)
  const { data: rpcData, error: rpcError } = await supabase.rpc(
    'fn_save_driver_profile',
    {
      p_username: profile.username.trim(),
      p_first_name: profile.name.trim(),
      p_surname: profile.surname.trim(),
      p_driver_number: (profile.driverNumber || '').trim(),
      p_weight_kg: Number.isNaN(weightNumeric) ? null : weightNumeric,
      p_bio: profile.bio.trim(),
      p_avatar_type: profile.avatarType === 'none' ? 'helmet' : profile.avatarType,
      p_helmet_id: profile.helmetId || 'track-orange',
      p_avatar_url: profile.customAvatarDataUrl,
    }
  )

  if (!rpcError && rpcData) {
    return mapDriverRowToProfile(rpcData as Record<string, unknown>)
  }

  // 2. Fallback direct update if RPC migration has not been run yet
  const cleanHandleBase = profile.username
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-|-$/g, '')

  const validHandle =
    '@' + (cleanHandleBase.length >= 2 ? cleanHandleBase.slice(0, 38) : 'driver')

  const displayName =
    `${profile.name} ${profile.surname}`.trim() || profile.username.toUpperCase()

  const { data: updatedRow, error } = await supabase
    .from('drivers')
    .update({
      handle: validHandle,
      display_name: displayName,
      first_name: profile.name.trim(),
      surname: profile.surname.trim(),
      driver_number: (profile.driverNumber || '').trim(),
      weight_kg: Number.isNaN(weightNumeric) ? null : weightNumeric,
      bio: profile.bio.trim(),
      avatar_type: profile.avatarType === 'none' ? 'helmet' : profile.avatarType,
      helmet_id: profile.helmetId || 'track-orange',
      avatar_url: profile.customAvatarDataUrl,
    })
    .eq('user_id', user.id)
    .select('*')
    .maybeSingle()

  if (error) {
    console.warn('Failed to update driver row in Supabase:', error.message)
    return null
  }

  return updatedRow
    ? mapDriverRowToProfile(updatedRow as Record<string, unknown>)
    : null
}

export async function fetchAllLeagues(): Promise<League[]> {
  const { data, error } = await supabase.rpc('fn_list_leagues')

  if (error) {
    console.warn('Error fetching leagues via fn_list_leagues:', error.message)
    return []
  }

  if (!Array.isArray(data)) return []

  return data.map((row: Record<string, unknown>) => ({
    id: String(row.id),
    name: String(row.name || 'LEAGUE'),
    slug: String(row.slug || ''),
    country: String(row.country || 'LATVIA'),
    isPrivate: Boolean(row.is_private),
    isMember: Boolean(row.is_member),
    myRole: normalizeAppRole(row.my_role as string | null),
    createdAt: String(row.created_at || new Date().toISOString()),
  }))
}

export async function createNewLeague(input: {
  name: string
  country: string
  isPrivate: boolean
  password?: string
}): Promise<League> {
  const { data, error } = await supabase.rpc('fn_create_league', {
    p_name: input.name.trim().toUpperCase(),
    p_country: input.country.trim().toUpperCase(),
    p_is_private: input.isPrivate,
    p_password: input.isPrivate ? input.password || '' : null,
  })

  if (error) {
    throw new Error(error.message)
  }

  const row = Array.isArray(data) ? data[0] : data
  return {
    id: String(row.id),
    name: String(row.name),
    slug: String(row.slug || ''),
    country: String(row.country),
    isPrivate: Boolean(row.is_private),
    isMember: true,
    myRole: 'ADMIN',
    createdAt: String(row.created_at || new Date().toISOString()),
  }
}

export async function joinLeagueInSupabase(
  leagueId: string,
  password?: string
): Promise<LeagueRole> {
  const { data, error } = await supabase.rpc('fn_join_league', {
    p_league_id: leagueId,
    p_password: password || null,
  })

  if (error) {
    throw new Error(error.message)
  }

  return normalizeAppRole(String(data))
}

export async function fetchLeagueMembers(
  leagueId: string
): Promise<LeagueMemberItem[]> {
  const { data, error } = await supabase.rpc('fn_list_league_members', {
    p_league_id: leagueId,
  })

  if (error) {
    console.warn('Error fetching league members:', error.message)
    return []
  }

  if (!Array.isArray(data)) return []

  return data.map((row: Record<string, unknown>, idx: number) => ({
    driverId: String(row.driver_id),
    displayName: String(row.display_name || 'DRIVER'),
    firstName: String(row.first_name || ''),
    surname: String(row.surname || ''),
    handle: String(row.handle || '@driver'),
    driverNumber: String(row.driver_number || String(idx + 1)),
    appRole: normalizeAppRole(row.app_role as string | null),
    teamId: row.team_id ? String(row.team_id) : null,
    teamName: row.team_name ? String(row.team_name) : null,
    teamColorHex: row.team_color_hex ? String(row.team_color_hex) : null,
    tags: Array.isArray(row.tags)
      ? row.tags.map((t: unknown) => String(t))
      : [],
    joinedAt: String(row.joined_at || new Date().toISOString()),
  }))
}

export async function assignLeagueMemberRole(
  leagueId: string,
  targetDriverId: string,
  newRole: LeagueRole
): Promise<void> {
  const { error } = await supabase.rpc('fn_assign_league_role', {
    p_league_id: leagueId,
    p_target_driver_id: targetDriverId,
    p_new_app_role: newRole,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function fetchMyNotifications(): Promise<AppNotification[]> {
  const { data, error } = await supabase.rpc('fn_get_my_notifications')

  if (error) {
    console.warn('Error fetching notifications:', error.message)
    return []
  }

  if (!Array.isArray(data)) return []

  return data.map((row: Record<string, unknown>) => ({
    id: String(row.id),
    leagueId: row.league_id ? String(row.league_id) : null,
    leagueName: row.league_name ? String(row.league_name) : null,
    kind: String(row.kind || 'ROLE_CHANGE'),
    title: String(row.title || 'Notification'),
    body: String(row.body || ''),
    isRead: Boolean(row.is_read),
    createdAt: String(row.created_at || new Date().toISOString()),
  }))
}

export async function markAllNotificationsRead(): Promise<void> {
  await supabase.rpc('fn_mark_notifications_read')
}

export async function createLeagueTeamInSupabase(input: {
  leagueId: string
  name: string
  colorHex: string
  logoUrl: string | null
  driverIds: string[]
}): Promise<string> {
  const { data, error } = await supabase.rpc('fn_create_team', {
    p_league_id: input.leagueId,
    p_name: input.name.trim().toUpperCase(),
    p_color_hex: input.colorHex.trim() || '#FF6B00',
    p_logo_url: input.logoUrl,
    p_driver_ids: input.driverIds,
  })

  if (error) {
    throw new Error(error.message)
  }

  return String(data)
}

export interface LeagueTeamMember {
  driverId: string
  displayName: string
  firstName: string
  surname: string
  handle: string
  driverNumber: string
  appRole: LeagueRole
}

export interface LeagueTeam {
  id: string
  name: string
  colorHex: string
  logoUrl: string | null
  createdBy: string | null
  isMyTeam: boolean
  members: LeagueTeamMember[]
  createdAt: string
}

export async function fetchLeagueTeamsWithRosters(
  leagueId: string
): Promise<LeagueTeam[]> {
  const { data, error } = await supabase.rpc('fn_get_league_teams_with_rosters', {
    p_league_id: leagueId,
  })

  if (error) {
    console.warn('Error fetching league teams:', error.message)
    return []
  }

  if (!Array.isArray(data)) return []

  return data.map((row: Record<string, unknown>) => {
    const rawMembers = Array.isArray(row.members) ? row.members : []
    const members: LeagueTeamMember[] = rawMembers.map(
      (m: Record<string, unknown>, idx: number) => ({
        driverId: String(m.driver_id || ''),
        displayName: String(m.display_name || 'DRIVER'),
        firstName: String(m.first_name || ''),
        surname: String(m.surname || ''),
        handle: String(m.handle || '@driver'),
        driverNumber: String(m.driver_number || String(idx + 1)),
        appRole: normalizeAppRole(m.app_role as string | null),
      })
    )

    return {
      id: String(row.id),
      name: String(row.name || 'TEAM'),
      colorHex: String(row.color_hex || '#FF6B00'),
      logoUrl: row.logo_url ? String(row.logo_url) : null,
      createdBy: row.created_by ? String(row.created_by) : null,
      isMyTeam: Boolean(row.is_my_team),
      members,
      createdAt: String(row.created_at || new Date().toISOString()),
    }
  })
}

export async function updateLeagueTeamInSupabase(input: {
  teamId: string
  name: string
  colorHex: string
  logoUrl: string | null
  driverIds: string[]
}): Promise<void> {
  const { error } = await supabase.rpc('fn_update_team', {
    p_team_id: input.teamId,
    p_name: input.name.trim().toUpperCase(),
    p_color_hex: input.colorHex.trim() || '#FF6B00',
    p_logo_url: input.logoUrl,
    p_driver_ids: input.driverIds,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function deleteLeagueTeamInSupabase(
  teamId: string
): Promise<void> {
  const { error } = await supabase.rpc('fn_delete_team', {
    p_team_id: teamId,
  })

  if (error) {
    // Fallback direct delete if RPC migration hasn't been executed yet
    const { error: directErr } = await supabase
      .from('teams')
      .delete()
      .eq('id', teamId)

    if (directErr) {
      throw new Error(error.message)
    }
  }
}

export async function assignRacerToTeamInSupabase(
  leagueId: string,
  driverId: string,
  teamId: string | null
): Promise<void> {
  const { error } = await supabase.rpc('fn_assign_racer_to_team', {
    p_league_id: leagueId,
    p_driver_id: driverId,
    p_team_id: teamId,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function removeRacerFromLeagueInSupabase(
  leagueId: string,
  targetDriverId: string
): Promise<void> {
  const { error } = await supabase.rpc('fn_remove_racer_from_league', {
    p_league_id: leagueId,
    p_target_driver_id: targetDriverId,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function toggleDriverTagInSupabase(
  leagueId: string,
  targetDriverId: string,
  tagName: '#debitant' | '#heavyweight'
): Promise<string[]> {
  const { data, error } = await supabase.rpc('fn_toggle_driver_tag', {
    p_league_id: leagueId,
    p_target_driver_id: targetDriverId,
    p_tag_name: tagName,
  })

  if (error) {
    throw new Error(error.message)
  }

  return Array.isArray(data) ? data.map((t: unknown) => String(t)) : []
}

export async function fetchLeagueEventsInSupabase(
  leagueId: string
): Promise<LeagueRaceEvent[]> {
  const { data, error } = await supabase.rpc('fn_list_league_events', {
    p_league_id: leagueId,
  })

  if (error || !Array.isArray(data)) {
    // Fallback direct query on `events` if RPC migration hasn't been run yet
    const { data: rows } = await supabase
      .from('events')
      .select('id, name, event_date, round_no')
      .eq('league_id', leagueId)
      .order('event_date', { ascending: false })

    if (!Array.isArray(rows)) return []
    return rows.map((r: Record<string, unknown>) => ({
      id: String(r.id),
      name: String(r.name || 'Race'),
      location: String(r.name || ''),
      trackConfig: 'A',
      trackAddress: '',
      trackSlug: '',
      eventDate: String(r.event_date || ''),
      eventTime: '19:00',
      roundNo: Number(r.round_no || 1),
      myRsvp: null,
      participatingCount: 0,
      top3Names: [],
    }))
  }

  return data.map((r: Record<string, unknown>) => ({
    id: String(r.id),
    name: String(r.name || 'Race'),
    location: String(r.location || r.name || ''),
    trackConfig: String(r.track_config || 'A').toUpperCase(),
    trackAddress: String(r.track_address || ''),
    trackSlug: String(r.track_slug || ''),
    eventDate: String(r.event_date || ''),
    eventTime: String(r.event_time || '19:00'),
    roundNo: Number(r.round_no || 1),
    myRsvp:
      r.my_rsvp === 'PARTICIPATE' || r.my_rsvp === 'PASS'
        ? (r.my_rsvp as 'PARTICIPATE' | 'PASS')
        : null,
    participatingCount: Number(r.participating_count || 0),
    top3Names: Array.isArray(r.top3_names)
      ? r.top3_names.map((n: unknown) => String(n))
      : [],
  }))
}

export async function scheduleLeagueRaceInSupabase(input: {
  leagueId: string
  name: string
  eventDate: string
  eventTime: string
  location: string
  trackConfig?: string
  trackAddress?: string
  trackSlug?: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('fn_schedule_race', {
    p_league_id: input.leagueId,
    p_name: input.name.trim(),
    p_event_date: input.eventDate,
    p_event_time: input.eventTime.trim() || '19:00',
    p_location: input.location.trim(),
    p_track_config: (input.trackConfig || 'A').trim().toUpperCase(),
    p_track_address: (input.trackAddress || '').trim(),
    p_track_slug: (input.trackSlug || '').trim().toLowerCase(),
  })

  if (error) {
    // Fallback to 5-argument call if the 8-argument migration has not been run yet
    const fallback = await supabase.rpc('fn_schedule_race', {
      p_league_id: input.leagueId,
      p_name: input.name.trim(),
      p_event_date: input.eventDate,
      p_event_time: input.eventTime.trim() || '19:00',
      p_location: input.location.trim(),
    })
    if (fallback.error) {
      throw new Error(fallback.error.message)
    }
    return String(fallback.data)
  }

  return String(data)
}

export async function updateLeagueRaceInSupabase(input: {
  eventId: string
  name: string
  eventDate: string
  eventTime: string
  location: string
  trackConfig?: string
  trackAddress?: string
  trackSlug?: string
}): Promise<void> {
  const { error } = await supabase.rpc('fn_update_race', {
    p_event_id: input.eventId,
    p_name: input.name.trim(),
    p_event_date: input.eventDate,
    p_event_time: input.eventTime.trim() || '19:00',
    p_location: input.location.trim(),
    p_track_config: (input.trackConfig || 'A').trim().toUpperCase(),
    p_track_address: (input.trackAddress || '').trim(),
    p_track_slug: (input.trackSlug || '').trim().toLowerCase(),
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function deleteLeagueRaceInSupabase(
  eventId: string
): Promise<void> {
  const { error } = await supabase.rpc('fn_delete_race', {
    p_event_id: eventId,
  })

  if (error) {
    throw new Error(error.message)
  }
}

export async function setRaceRsvpInSupabase(
  eventId: string,
  status: 'PARTICIPATE' | 'PASS'
): Promise<'PARTICIPATE' | 'PASS'> {
  const { data, error } = await supabase.rpc('fn_set_race_rsvp', {
    p_event_id: eventId,
    p_status: status,
  })

  if (error) {
    throw new Error(error.message)
  }

  return (String(data) as 'PARTICIPATE' | 'PASS') || status
}

export async function fetchEventRsvpsInSupabase(
  eventId: string
): Promise<Record<string, 'PARTICIPATE' | 'PASS'>> {
  const { data, error } = await supabase
    .from('event_rsvps')
    .select('driver_id, status')
    .eq('event_id', eventId)

  if (error || !Array.isArray(data)) {
    return {}
  }

  const rsvpMap: Record<string, 'PARTICIPATE' | 'PASS'> = {}
  data.forEach((row: Record<string, unknown>) => {
    const driverId = String(row.driver_id || '')
    const st = String(row.status || '').toUpperCase()
    if (driverId && (st === 'PARTICIPATE' || st === 'PASS')) {
      rsvpMap[driverId] = st as 'PARTICIPATE' | 'PASS'
    }
  })
  return rsvpMap
}

export async function assignDriverPenaltyInSupabase(input: {
  leagueId: string
  targetDriverId: string
  eventId: string | null
  kind: 'TIME' | 'DSQ'
  seconds?: number
  reason?: string
  fallbackDate?: string
  fallbackName?: string
}): Promise<string> {
  const { data, error } = await supabase.rpc('fn_assign_driver_penalty', {
    p_league_id: input.leagueId,
    p_target_driver_id: input.targetDriverId,
    p_event_id: input.eventId,
    p_kind: input.kind,
    p_seconds: input.kind === 'TIME' ? input.seconds || 5 : 0,
    p_reason: input.reason || '',
    p_fallback_date:
      input.fallbackDate || new Date().toISOString().slice(0, 10),
    p_fallback_name: input.fallbackName || 'Race Event',
  })

  if (error) {
    throw new Error(error.message)
  }

  return String(data)
}

export async function fetchLeagueInviteInfoInSupabase(
  leagueId: string
): Promise<{
  isPrivate: boolean
  invitePassword: string | null
}> {
  const { data, error } = await supabase.rpc('fn_get_league_invite_info', {
    p_league_id: leagueId,
  })

  if (error || !Array.isArray(data) || data.length === 0) {
    return {
      isPrivate: false,
      invitePassword: null,
    }
  }

  const row = data[0] as Record<string, unknown>
  return {
    isPrivate: Boolean(row.is_private),
    invitePassword: row.invite_password ? String(row.invite_password) : null,
  }
}

export interface UploadedSessionInfo {
  sessionId: string
  kind: 'QUALI' | 'FINAL'
  batchNo: number | null
  finalLetter: string | null
  rowCount: number
}

export interface EventUploadState {
  uploadedSessions: UploadedSessionInfo[]
  combinedQuali: {
    driverId: string
    displayName: string
    firstName: string
    surname: string
    driverNumber: string
    bestLapMs: number | null
    secondBestLapMs: number | null
    splitPos: number
    isDsq: boolean
  }[]
  aliases: { aliasNorm: string; driverId: string }[]
}

export async function fetchEventUploadStateInSupabase(
  eventId: string
): Promise<EventUploadState> {
  const { data, error } = await supabase.rpc('fn_get_event_upload_state', {
    p_event_id: eventId,
  })

  if (error || !data || typeof data !== 'object') {
    return {
      uploadedSessions: [],
      combinedQuali: [],
      aliases: [],
    }
  }

  const obj = data as Record<string, unknown>
  const rawSessions = Array.isArray(obj.uploadedSessions)
    ? obj.uploadedSessions
    : []
  const rawQuali = Array.isArray(obj.combinedQuali) ? obj.combinedQuali : []
  const rawAliases = Array.isArray(obj.aliases) ? obj.aliases : []

  return {
    uploadedSessions: rawSessions.map((s: Record<string, unknown>) => ({
      sessionId: String(s.sessionId || ''),
      kind: s.kind === 'FINAL' ? 'FINAL' : 'QUALI',
      batchNo: s.batchNo != null ? Number(s.batchNo) : null,
      finalLetter: s.finalLetter ? String(s.finalLetter) : null,
      rowCount: Number(s.rowCount || 0),
    })),
    combinedQuali: rawQuali.map((q: Record<string, unknown>) => ({
      driverId: String(q.driverId || ''),
      displayName: String(q.displayName || 'Driver'),
      firstName: String(q.firstName || ''),
      surname: String(q.surname || ''),
      driverNumber: String(q.driverNumber || ''),
      bestLapMs: q.bestLapMs != null ? Number(q.bestLapMs) : null,
      secondBestLapMs:
        q.secondBestLapMs != null ? Number(q.secondBestLapMs) : null,
      splitPos: Number(q.splitPos || 1),
      isDsq: Boolean(q.isDsq),
    })),
    aliases: rawAliases.map((a: Record<string, unknown>) => ({
      aliasNorm: String(a.aliasNorm || ''),
      driverId: String(a.driverId || ''),
    })),
  }
}

export async function uploadSessionResultsInSupabase(input: {
  eventId: string
  kind: 'QUALI' | 'FINAL'
  batchNo: number | null
  finalLetter: string | null
  maxKarts: number
  rows: {
    driverId: string | null
    rawCompetitorName: string
    posInSession: number | null
    startNumber: string
    className: string
    status: 'FIN' | 'DNF' | 'DNS' | 'DSQ'
    laps: number | null
    totalTimeMs: number | null
    gapMs: number | null
    gapLaps: number | null
    bestLapMs: number | null
    secondBestLapMs: number | null
    bestLapNo: number | null
    bestSpeedKmh: number | null
    finalLetter?: string | null
    raw: Record<string, string>
  }[]
}): Promise<string> {
  const { data, error } = await supabase.rpc('fn_upload_session_results', {
    p_event_id: input.eventId,
    p_kind: input.kind,
    p_batch_no: input.kind === 'QUALI' ? input.batchNo || 1 : null,
    p_final_letter: input.kind === 'FINAL' ? input.finalLetter || null : null,
    p_max_karts: input.maxKarts || 12,
    p_rows: input.rows,
  })

  if (error) {
    throw new Error(error.message)
  }

  return String(data)
}

export interface EventPointsRow {
  eventId: string
  eventName?: string
  eventDate?: string
  leagueId: string
  seasonId: string
  roundNo: number
  driverId: string
  overallPos: number | null
  qualiPos: number | null
  isDsq: boolean
  racePoints: number
  qualiPoints: number
  polePoints: number
  fastestLapPoints: number
  totalPoints: number
}

export interface EventEntryRow {
  eventId: string
  driverId: string
  teamId: string | null
  isReserve: boolean
}

export async function fetchLeagueStandingsDataInSupabase(
  leagueId: string
): Promise<{
  eventPoints: EventPointsRow[]
  eventEntries: EventEntryRow[]
}> {
  // Primary path: SECURITY DEFINER RPC (reliable across nested security_invoker views & RLS)
  const { data: rpcData, error: rpcErr } = await supabase.rpc(
    'fn_get_league_standings_data',
    { p_league_id: leagueId }
  )

  if (!rpcErr && rpcData && typeof rpcData === 'object') {
    const obj = rpcData as Record<string, unknown>
    const rawPts = Array.isArray(obj.eventPoints) ? obj.eventPoints : []
    const rawEntries = Array.isArray(obj.eventEntries) ? obj.eventEntries : []

    return {
      eventPoints: rawPts.map((r: Record<string, unknown>) => ({
        eventId: String(r.eventId || ''),
        eventName: r.eventName ? String(r.eventName) : undefined,
        eventDate: r.eventDate ? String(r.eventDate) : undefined,
        leagueId: String(r.leagueId || ''),
        seasonId: String(r.seasonId || ''),
        roundNo: Number(r.roundNo || 0),
        driverId: String(r.driverId || ''),
        overallPos: r.overallPos != null ? Number(r.overallPos) : null,
        qualiPos: r.qualiPos != null ? Number(r.qualiPos) : null,
        isDsq: Boolean(r.isDsq),
        racePoints: Number(r.racePoints || 0),
        qualiPoints: Number(r.qualiPoints || 0),
        polePoints: Number(r.polePoints || 0),
        fastestLapPoints: Number(r.fastestLapPoints || 0),
        totalPoints: Number(r.totalPoints || 0),
      })),
      eventEntries: rawEntries.map((e: Record<string, unknown>) => ({
        eventId: String(e.eventId || ''),
        driverId: String(e.driverId || ''),
        teamId: e.teamId ? String(e.teamId) : null,
        isReserve: Boolean(e.isReserve),
      })),
    }
  }

  // Fallback direct query on `v_event_points` if RPC migration hasn't been run yet
  const { data: ptsRows, error: ptsErr } = await supabase
    .from('v_event_points')
    .select(
      'event_id, league_id, season_id, round_no, driver_id, overall_pos, quali_pos, is_dsq, race_points, quali_points, pole_points, fastest_lap_points, total_points'
    )
    .eq('league_id', leagueId)

  if (ptsErr || !Array.isArray(ptsRows)) {
    return { eventPoints: [], eventEntries: [] }
  }

  const eventPoints: EventPointsRow[] = ptsRows.map(
    (r: Record<string, unknown>) => ({
      eventId: String(r.event_id || ''),
      leagueId: String(r.league_id || ''),
      seasonId: String(r.season_id || ''),
      roundNo: Number(r.round_no || 0),
      driverId: String(r.driver_id || ''),
      overallPos: r.overall_pos != null ? Number(r.overall_pos) : null,
      qualiPos: r.quali_pos != null ? Number(r.quali_pos) : null,
      isDsq: Boolean(r.is_dsq),
      racePoints: Number(r.race_points || 0),
      qualiPoints: Number(r.quali_points || 0),
      polePoints: Number(r.pole_points || 0),
      fastestLapPoints: Number(r.fastest_lap_points || 0),
      totalPoints: Number(r.total_points || 0),
    })
  )

  const uniqueEventIds = Array.from(new Set(eventPoints.map((p) => p.eventId)))
  let eventEntries: EventEntryRow[] = []

  if (uniqueEventIds.length > 0) {
    const { data: entryRows } = await supabase
      .from('event_entries')
      .select('event_id, driver_id, team_id, is_reserve')
      .in('event_id', uniqueEventIds)

    if (Array.isArray(entryRows)) {
      eventEntries = entryRows.map((e: Record<string, unknown>) => ({
        eventId: String(e.event_id || ''),
        driverId: String(e.driver_id || ''),
        teamId: e.team_id ? String(e.team_id) : null,
        isReserve: Boolean(e.is_reserve),
      }))
    }
  }

  return { eventPoints, eventEntries }
}

// ---------------------------------------------------------------------------
// Per-race STANDING screen: full results of one race day (`fn_get_event_results`)
// ---------------------------------------------------------------------------
export type RaceResultStatus = 'FIN' | 'DNF' | 'DNS' | 'DSQ'

export interface EventResultsHeader {
  eventId: string
  name: string
  eventDate: string
  roundNo: number
  location: string
  trackConfig: string
  trackSlug: string
}

export interface EventResultRow {
  driverId: string
  displayName: string
  driverNumber: string
  handle: string
  isGuest: boolean
  teamName: string | null
  teamColorHex: string | null
  tags: string[]
  // Final
  overallPos: number | null
  isDsq: boolean
  finalLetter: string | null
  posInFinal: number | null
  gridPos: number | null
  status: RaceResultStatus | null
  laps: number | null
  totalTimeMs: number | null
  penaltyMs: number
  adjustedTimeMs: number | null
  gapMs: number | null
  gapLaps: number | null
  diffText: string | null
  bestLapMs: number | null
  bestLapNo: number | null
  bestSpeedKmh: number | null
  kart: string | null
  hasFastestLap: boolean
  // Qualifying (combined over all quali groups)
  qualiPos: number | null
  qualiPointsPos: number | null
  qualiBestLapMs: number | null
  qualiSecondBestLapMs: number | null
  qualiGapToPoleMs: number | null
  qualiLaps: number | null
  qualiTotalTimeMs: number | null
  qualiDiffText: string | null
  qualiBestLapNo: number | null
  qualiBestSpeedKmh: number | null
  qualiKart: string | null
  qualiStatus: RaceResultStatus | null
  hasPole: boolean
  // Points
  racePoints: number
  qualiPoints: number
  polePoints: number
  fastestLapPoints: number
  totalPoints: number
}

const numOrNull = (v: unknown): number | null =>
  v === null || v === undefined || v === '' || Number.isNaN(Number(v))
    ? null
    : Number(v)

const strOrNull = (v: unknown): string | null =>
  v === null || v === undefined || String(v).trim() === '' ? null : String(v)

const statusOrNull = (v: unknown): RaceResultStatus | null =>
  v === 'FIN' || v === 'DNF' || v === 'DNS' || v === 'DSQ' ? v : null

export async function fetchEventResultsInSupabase(eventId: string): Promise<{
  event: EventResultsHeader | null
  rows: EventResultRow[]
}> {
  const { data, error } = await supabase.rpc('fn_get_event_results', {
    p_event_id: eventId,
  })

  if (error) {
    throw new Error(error.message)
  }
  if (!data || typeof data !== 'object') {
    return { event: null, rows: [] }
  }

  const obj = data as Record<string, unknown>
  const ev = (obj.event || null) as Record<string, unknown> | null
  const rawRows = Array.isArray(obj.rows) ? obj.rows : []

  return {
    event: ev
      ? {
          eventId: String(ev.eventId || eventId),
          name: String(ev.name || 'Race'),
          eventDate: String(ev.eventDate || ''),
          roundNo: Number(ev.roundNo || 0),
          location: String(ev.location || ''),
          trackConfig: String(ev.trackConfig || ''),
          trackSlug: String(ev.trackSlug || ''),
        }
      : null,
    rows: rawRows.map((r: Record<string, unknown>) => ({
      driverId: String(r.driverId || ''),
      displayName: String(r.displayName || 'Driver'),
      driverNumber: String(r.driverNumber || ''),
      handle: String(r.handle || ''),
      isGuest: Boolean(r.isGuest),
      teamName: strOrNull(r.teamName),
      teamColorHex: strOrNull(r.teamColorHex),
      tags: Array.isArray(r.tags) ? r.tags.map((t: unknown) => String(t)) : [],
      overallPos: numOrNull(r.overallPos),
      isDsq: Boolean(r.isDsq),
      finalLetter: strOrNull(r.finalLetter),
      posInFinal: numOrNull(r.posInFinal),
      gridPos: numOrNull(r.gridPos),
      status: statusOrNull(r.status),
      laps: numOrNull(r.laps),
      totalTimeMs: numOrNull(r.totalTimeMs),
      penaltyMs: Number(r.penaltyMs || 0),
      adjustedTimeMs: numOrNull(r.adjustedTimeMs),
      gapMs: numOrNull(r.gapMs),
      gapLaps: numOrNull(r.gapLaps),
      diffText: strOrNull(r.diffText),
      bestLapMs: numOrNull(r.bestLapMs),
      bestLapNo: numOrNull(r.bestLapNo),
      bestSpeedKmh: numOrNull(r.bestSpeedKmh),
      kart: strOrNull(r.kart),
      hasFastestLap: Boolean(r.hasFastestLap),
      qualiPos: numOrNull(r.qualiPos),
      qualiPointsPos: numOrNull(r.qualiPointsPos),
      qualiBestLapMs: numOrNull(r.qualiBestLapMs),
      qualiSecondBestLapMs: numOrNull(r.qualiSecondBestLapMs),
      qualiGapToPoleMs: numOrNull(r.qualiGapToPoleMs),
      qualiLaps: numOrNull(r.qualiLaps),
      qualiTotalTimeMs: numOrNull(r.qualiTotalTimeMs),
      qualiDiffText: strOrNull(r.qualiDiffText),
      qualiBestLapNo: numOrNull(r.qualiBestLapNo),
      qualiBestSpeedKmh: numOrNull(r.qualiBestSpeedKmh),
      qualiKart: strOrNull(r.qualiKart),
      qualiStatus: statusOrNull(r.qualiStatus),
      hasPole: Boolean(r.hasPole),
      racePoints: Number(r.racePoints || 0),
      qualiPoints: Number(r.qualiPoints || 0),
      polePoints: Number(r.polePoints || 0),
      fastestLapPoints: Number(r.fastestLapPoints || 0),
      totalPoints: Number(r.totalPoints || 0),
    })),
  }
}
