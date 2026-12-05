import React, { useState, useEffect, useRef } from 'react'
import {
  Upload,
  Camera,
  Check,
  CheckCircle2,
  AlertTriangle,
  Shuffle,
  Download,
  Plus,
  Trash2,
  Flag,
  Users,
  UserPlus,
  FileSpreadsheet,
  Sparkles,
  Lock,
  Unlock,
  ChevronRight,
  ChevronDown,
  Car,
} from 'lucide-react'
import { TrackDayHeader } from './TrackDayTheme'
import { findKartingTrack, getTrackSvgUrl } from './KartingTracks'
import {
  League,
  LeagueMemberItem,
  LeagueRaceEvent,
  LeagueTeam,
  EventUploadState,
  fetchEventUploadStateInSupabase,
  fetchEventRsvpsInSupabase,
  uploadSessionResultsInSupabase,
} from '../lib/leaguesRepo'
import {
  ParsedSessionRow,
  SessionResultStatus,
  RandomizedQualySlot,
  ManualGuestRacer,
  decodeCsvFileBuffer,
  parseSpeedhiveCsvText,
  parseTimeMs,
  buildMemberTrackDriverId,
  buildGuestTrackDriverId,
  generateQualyOrderSlots,
  computeAlphabeticalFinalsSplit,
  exportFinalGridCsv,
  formatMsToLapText,
} from '../lib/speedhiveParser'

export type UploadWorkflowStep =
  | 'select-race'
  | 'select-session'
  | 'qualy-randomizer'
  | 'upload-data'

interface StoredLockedQualy {
  locked: boolean
  lockedAt: string | null
  participantCount: number
  availableKartCount: number
  slots: RandomizedQualySlot[]
  selectedMemberIds?: string[]
  guestRacers?: ManualGuestRacer[]
}

const getQualyStorageKey = (leagueId: string, eventId: string) =>
  `krapp_qualy_randomizer_v1_${leagueId}_${eventId}`

const readStoredQualy = (
  leagueId: string,
  eventId: string
): StoredLockedQualy | null => {
  try {
    const raw = localStorage.getItem(getQualyStorageKey(leagueId, eventId))
    if (!raw) return null
    const parsed = JSON.parse(raw) as StoredLockedQualy
    if (!Array.isArray(parsed.slots)) return null
    return parsed
  } catch {
    return null
  }
}

const writeStoredQualy = (
  leagueId: string,
  eventId: string,
  data: StoredLockedQualy
) => {
  try {
    localStorage.setItem(
      getQualyStorageKey(leagueId, eventId),
      JSON.stringify(data)
    )
  } catch {
    // ignore storage quota errors
  }
}

interface UploadRaceResultsScreenProps {
  league: League
  members: LeagueMemberItem[]
  teams: LeagueTeam[]
  events: LeagueRaceEvent[]
  unreadNotificationsCount: number
  onBack: () => void
  onBellClick: () => void
  onScheduleNewRace: () => void
  onResultsPublished: () => Promise<void>
}

export const UploadRaceResultsScreen: React.FC<UploadRaceResultsScreenProps> = ({
  league,
  members,
  teams,
  events,
  unreadNotificationsCount,
  onBack,
  onBellClick,
  onScheduleNewRace,
  onResultsPublished,
}) => {
  // Multi-step workflow state
  const [step, setStep] = useState<UploadWorkflowStep>('select-race')
  const [uploadMode, setUploadMode] = useState<'QUALY' | 'RACE'>('QUALY')
  const [selectedEventId, setSelectedEventId] = useState<string>('')

  // Step 3: Qualification Randomizer State (RSVP-based + editable Guest Racers, persisted in localStorage)
  const [availableKartCountInput, setAvailableKartCountInput] =
    useState<string>('12')
  const [eventRsvps, setEventRsvps] = useState<
    Record<string, 'PARTICIPATE' | 'PASS'>
  >({})
  const [loadingEventRsvps, setLoadingEventRsvps] = useState(false)
  const [selectedMemberIdsForQualy, setSelectedMemberIdsForQualy] = useState<
    string[]
  >([])
  const [guestRacers, setGuestRacers] = useState<ManualGuestRacer[]>([])
  const [showRacerSelector, setShowRacerSelector] = useState(false)
  const [qualySlots, setQualySlots] = useState<RandomizedQualySlot[]>([])
  const [isQualyLocked, setIsQualyLocked] = useState(false)
  const [qualyLockedAt, setQualyLockedAt] = useState<string | null>(null)
  const [confirmUnlocking, setConfirmUnlocking] = useState(false)
  const [qualyGroupFilter, setQualyGroupFilter] = useState<string>('ALL')
  const [qualyStatusMsg, setQualyStatusMsg] = useState('')

  // Event Upload State from Supabase (Combined Quali & saved driver aliases)
  const [eventUploadState, setEventUploadState] = useState<EventUploadState>({
    uploadedSessions: [],
    combinedQuali: [],
    aliases: [],
  })
  const [loadingEventState, setLoadingEventState] = useState(false)
  const [showFinalsSplit, setShowFinalsSplit] = useState(false)
  const [finalKartsCountInput, setFinalKartsCountInput] = useState<string>('12')
  const [finalExportMsg, setFinalExportMsg] = useState('')

  // Step 4: Data Upload & Validation State
  const [parsedRows, setParsedRows] = useState<ParsedSessionRow[]>([])
  const [parseWarnings, setParseWarnings] = useState<string[]>([])
  const [uploadedFileNames, setUploadedFileNames] = useState<string[]>([])
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null)
  const [isScanningPhoto, setIsScanningPhoto] = useState(false)
  const [isPublishing, setIsPublishing] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [successMsg, setSuccessMsg] = useState('')

  const csvInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)

  const selectedEvent =
    events.find((e) => e.id === selectedEventId) || null

  const lookupTeamName = (driverId: string): string => {
    const member = members.find((m) => m.driverId === driverId)
    if (member?.teamName) return member.teamName
    return (
      teams.find((t) => t.members.some((tm) => tm.driverId === driverId))
        ?.name || ''
    )
  }

  const refreshEventState = async (eventId: string) => {
    if (!eventId) return
    setLoadingEventState(true)
    try {
      const st = await fetchEventUploadStateInSupabase(eventId)
      setEventUploadState(st)
    } finally {
      setLoadingEventState(false)
    }
  }

  // Load saved/locked Qualy state, RSVPs & Supabase event state when a race card is picked
  const handleSelectRaceCard = async (ev: LeagueRaceEvent) => {
    setSelectedEventId(ev.id)
    setErrorMsg('')
    setSuccessMsg('')
    setQualyStatusMsg('')
    setFinalExportMsg('')
    setConfirmUnlocking(false)
    setQualyGroupFilter('ALL')
    setParsedRows([])
    setParseWarnings([])
    setUploadedFileNames([])
    setPhotoPreviewUrl(null)

    const stored = readStoredQualy(league.id, ev.id)
    const savedGuests = Array.isArray(stored?.guestRacers)
      ? stored.guestRacers
      : []

    if (stored && (stored.slots.length > 0 || savedGuests.length > 0)) {
      setQualySlots(stored.slots)
      setIsQualyLocked(stored.locked)
      setQualyLockedAt(stored.lockedAt)
      setAvailableKartCountInput(String(stored.availableKartCount || 12))
      setFinalKartsCountInput(String(stored.availableKartCount || 12))
      setGuestRacers(savedGuests)
    } else {
      setQualySlots([])
      setIsQualyLocked(false)
      setQualyLockedAt(null)
      setAvailableKartCountInput('12')
      setFinalKartsCountInput('12')
      setGuestRacers([])
    }

    setStep('select-session')
    refreshEventState(ev.id)

    // Load per-race PARTICIPATE / PASS RSVPs so randomization only includes participating racers by default
    setLoadingEventRsvps(true)
    try {
      const rsvpMap = await fetchEventRsvpsInSupabase(ev.id)
      setEventRsvps(rsvpMap)

      const participatingIds = members
        .filter((m) => rsvpMap[m.driverId] === 'PARTICIPATE')
        .map((m) => m.driverId)

      if (stored?.locked && Array.isArray(stored.selectedMemberIds)) {
        setSelectedMemberIdsForQualy(stored.selectedMemberIds)
      } else if (stored?.locked && stored.slots.length > 0) {
        const lockedMemberIds = stored.slots
          .map((s) => s.driverId)
          .filter((id): id is string => Boolean(id))
        setSelectedMemberIdsForQualy(lockedMemberIds)
      } else {
        setSelectedMemberIdsForQualy(participatingIds)
      }
    } finally {
      setLoadingEventRsvps(false)
    }
  }

  // Keep RSVP-based participating list synced if `members` finishes loading after RSVPs
  useEffect(() => {
    if (!selectedEventId || isQualyLocked || loadingEventRsvps) return
    if (
      selectedMemberIdsForQualy.length === 0 &&
      Object.keys(eventRsvps).length > 0 &&
      members.length > 0
    ) {
      const participatingIds = members
        .filter((m) => eventRsvps[m.driverId] === 'PARTICIPATE')
        .map((m) => m.driverId)
      if (participatingIds.length > 0) {
        setSelectedMemberIdsForQualy(participatingIds)
      }
    }
  }, [members, eventRsvps, selectedEventId, isQualyLocked, loadingEventRsvps])

  const rsvpParticipatingIds = members
    .filter((m) => eventRsvps[m.driverId] === 'PARTICIPATE')
    .map((m) => m.driverId)
  const rsvpPassCount = members.filter(
    (m) => eventRsvps[m.driverId] === 'PASS'
  ).length

  const parsedParticipantCount =
    selectedMemberIdsForQualy.length + guestRacers.length
  const parsedAvailableKarts = Math.max(
    1,
    parseInt(availableKartCountInput, 10) || 12
  )
  const parsedFinalKarts = Math.max(
    1,
    parseInt(finalKartsCountInput, 10) || parsedAvailableKarts
  )

  const expectedQualyHeatCount = Math.max(
    1,
    Math.ceil(Math.max(1, parsedParticipantCount) / parsedAvailableKarts)
  )

  const persistQualyDraft = (
    nextSlots: RandomizedQualySlot[],
    nextLocked: boolean,
    nextLockedAt: string | null,
    nextMemberIds: string[],
    nextGuests: ManualGuestRacer[]
  ) => {
    if (!selectedEvent) return
    writeStoredQualy(league.id, selectedEvent.id, {
      locked: nextLocked,
      lockedAt: nextLockedAt,
      participantCount: nextMemberIds.length + nextGuests.length,
      availableKartCount: parsedAvailableKarts,
      slots: nextSlots,
      selectedMemberIds: nextMemberIds,
      guestRacers: nextGuests,
    })
  }

  // Single-tap Add Guest Racer (editable name, surname, number, optional team)
  const handleAddGuestRacer = () => {
    if (isQualyLocked) return
    const usedNumbers = new Set<number>()
    members.forEach((m) => {
      const n = parseInt((m.driverNumber || '').trim(), 10)
      if (!Number.isNaN(n) && n > 0) usedNumbers.add(n)
    })
    guestRacers.forEach((g) => {
      const n = parseInt((g.driverNumber || '').trim(), 10)
      if (!Number.isNaN(n) && n > 0) usedNumbers.add(n)
    })
    let candidateNum = 1
    while (usedNumbers.has(candidateNum)) candidateNum++

    const newGuest: ManualGuestRacer = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      firstName: '',
      surname: '',
      driverNumber: String(candidateNum),
      teamName: '',
    }
    const nextGuests = [...guestRacers, newGuest]
    setGuestRacers(nextGuests)
    persistQualyDraft(
      qualySlots,
      false,
      null,
      selectedMemberIdsForQualy,
      nextGuests
    )
  }

  const handleUpdateGuestRacer = (
    guestId: string,
    patch: Partial<ManualGuestRacer>
  ) => {
    if (isQualyLocked) return
    const nextGuests = guestRacers.map((g) =>
      g.id === guestId ? { ...g, ...patch } : g
    )
    setGuestRacers(nextGuests)
    persistQualyDraft(
      qualySlots,
      false,
      null,
      selectedMemberIdsForQualy,
      nextGuests
    )
  }

  const handleRemoveGuestRacer = (guestId: string) => {
    if (isQualyLocked) return
    const nextGuests = guestRacers.filter((g) => g.id !== guestId)
    setGuestRacers(nextGuests)
    persistQualyDraft(
      qualySlots,
      false,
      null,
      selectedMemberIdsForQualy,
      nextGuests
    )
  }

  // Compute Alphabetical Finals Split (A, B, C...) from Combined Qualifying
  const finalsSplitGroups = computeAlphabeticalFinalsSplit(
    eventUploadState.combinedQuali,
    parsedFinalKarts
  )

  // Export Final Starting Grid CSV for the track owner (Final A, Final B, Final C...)
  const handleExportFinalGridCsv = () => {
    if (!selectedEvent || finalsSplitGroups.length === 0) return
    const result = exportFinalGridCsv({
      raceName: selectedEvent.name,
      finalsGroups: finalsSplitGroups,
      members,
      teamLookup: lookupTeamName,
    })
    setFinalExportMsg(
      `Exported ${result.driverCount} drivers across ${result.finalCount} Final${
        result.finalCount === 1 ? '' : 's'
      } to ${result.fileName}!`
    )
  }

  // Generate randomized Qualification order (`Qualy A`, `Qualy B`, `Qualy C`, ...)
  const handleRandomizeQualification = () => {
    if (!selectedEvent || isQualyLocked) return

    const poolMembers = members.filter((m) =>
      selectedMemberIdsForQualy.includes(m.driverId)
    )
    if (poolMembers.length === 0 && guestRacers.length === 0) {
      setQualyStatusMsg(
        'No participants selected yet. Select participating league racers or add a guest racer first.'
      )
      return
    }

    const generated = generateQualyOrderSlots(
      poolMembers,
      guestRacers,
      parsedAvailableKarts,
      lookupTeamName
    )
    setQualySlots(generated)
    setQualyGroupFilter('ALL')
    setConfirmUnlocking(false)
    setQualyStatusMsg(
      `Randomized ${generated.length} participant${
        generated.length === 1 ? '' : 's'
      } (${poolMembers.length} League + ${guestRacers.length} Guest) across ${Math.max(
        1,
        new Set(generated.map((s) => s.qualyLetter)).size
      )} qualification group(s).`
    )

    persistQualyDraft(
      generated,
      false,
      null,
      selectedMemberIdsForQualy,
      guestRacers
    )
  }

  // Lock the randomized qualification order so it cannot be accidentally mixed up
  const handleLockQualification = () => {
    if (!selectedEvent || qualySlots.length === 0) return
    const nowIso = new Date().toISOString()
    setIsQualyLocked(true)
    setQualyLockedAt(nowIso)
    setConfirmUnlocking(false)
    setShowRacerSelector(false)
    setQualyStatusMsg(
      'Qualification order is LOCKED. Randomizing, racer & guest edits are disabled so the heats cannot get mixed up.'
    )

    persistQualyDraft(
      qualySlots,
      true,
      nowIso,
      selectedMemberIdsForQualy,
      guestRacers
    )
  }

  const handleConfirmUnlockQualification = () => {
    if (!selectedEvent) return
    setIsQualyLocked(false)
    setQualyLockedAt(null)
    setConfirmUnlocking(false)
    setQualyStatusMsg('Qualification unlocked. You can now edit or re-shuffle.')

    persistQualyDraft(
      qualySlots,
      false,
      null,
      selectedMemberIdsForQualy,
      guestRacers
    )
  }

  // Export Qualification Order CSV (`Qualy A`, `Qualy B`, `Qualy C` + Track `Driver ID`)
  const handleExportQualificationOrderCsv = () => {
    if (!selectedEvent || qualySlots.length === 0) return

    const escapeCsv = (val: string) => {
      const s = String(val ?? '')
      if (s.includes(',') || s.includes('"') || s.includes('\n')) {
        return `"${s.replace(/"/g, '""')}"`
      }
      return s
    }

    const header =
      'Qualy Group,Grid Pos,Name,Surname,Number,Team,Driver ID'
    const rows = qualySlots.map((slot) =>
      [
        escapeCsv(`Qualy ${slot.qualyLetter}`),
        escapeCsv(String(slot.gridPos)),
        escapeCsv(slot.firstName),
        escapeCsv(slot.surname),
        escapeCsv(slot.driverNumber),
        escapeCsv(slot.teamName),
        escapeCsv(slot.trackDriverId),
      ].join(',')
    )

    const csv = '\uFEFF' + [header, ...rows].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    const safeRaceSlug = selectedEvent.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
    a.href = url
    a.download = `${safeRaceSlug || 'race'}_qualification_order.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)

    setQualyStatusMsg(
      `Exported ${qualySlots.length} drivers to ${safeRaceSlug || 'race'}_qualification_order.csv!`
    )
  }

  // Resolve which Final (A, B, C, D...) a driver belongs to based on Class header or Combined Qualy rank
  const resolveFinalLetterForRow = (row: ParsedSessionRow): string => {
    const classMatch = (row.className || '').match(/\bfinal\s*([A-Z])\b/i)
    if (classMatch) {
      return classMatch[1].toUpperCase()
    }
    if (row.matchedDriverId && eventUploadState.combinedQuali.length > 0) {
      const qEntry = eventUploadState.combinedQuali.find(
        (q) => q.driverId === row.matchedDriverId
      )
      if (qEntry && qEntry.splitPos > 0) {
        const idx = Math.min(
          25,
          Math.floor((qEntry.splitPos - 1) / parsedFinalKarts)
        )
        return String.fromCharCode(65 + idx)
      }
      // Driver was not in Qualy — place in the last Final rather than jumping into Final A
      const lastFinalIdx = Math.min(
        25,
        Math.max(
          0,
          Math.ceil(eventUploadState.combinedQuali.length / parsedFinalKarts) -
            1
        )
      )
      return String.fromCharCode(65 + lastFinalIdx)
    }
    return 'A'
  }

  // Download SpeedHive-compatible CSV template (for Step 4 "DOWNLOAD CSV FOR DATA UPLOAD")
  const handleDownloadUploadTemplateCsv = () => {
    if (!selectedEvent) return
    const isQualy = uploadMode === 'QUALY'
    const headers = isQualy
      ? 'Pos,Start Number,Competitor,Class,Diff,Laps,Best Lap,Best Lap No.,Best Speed'
      : 'Pos,Start Number,Competitor,Class,Total Time,Diff,Laps,Best Lap,Best Lap No.,Best Speed'

    const sourceList =
      isQualy && qualySlots.length > 0
        ? qualySlots.map((s, idx) => ({
            pos: idx + 1,
            num: s.driverNumber,
            comp: s.trackDriverId,
            cls: `Qualy ${s.qualyLetter}`,
          }))
        : !isQualy && finalsSplitGroups.length > 0
          ? finalsSplitGroups.flatMap((grp) =>
              grp.entries.map((e, eIdx) => {
                const mObj = members.find((m) => m.driverId === e.driverId)
                const compId = mObj
                  ? buildMemberTrackDriverId(mObj, eIdx)
                  : e.displayName
                return {
                  pos: e.gridPosInFinal,
                  num: e.driverNumber || String(eIdx + 1),
                  comp: compId,
                  cls: `Final ${grp.letter}`,
                }
              })
            )
          : members.map((m, idx) => ({
              pos: idx + 1,
              num: m.driverNumber || String(idx + 1),
              comp: buildMemberTrackDriverId(m, idx),
              cls: league.name,
            }))

    const rows = sourceList.map((r) =>
      isQualy
        ? `${r.pos},${r.num},"${r.comp}","${r.cls}",0,0,0,0,0`
        : `${r.pos},${r.num},"${r.comp}","${r.cls}",00:00.000,0,0,0,0,0`
    )

    const csv = '\uFEFF' + [headers, ...rows].join('\r\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `${selectedEvent.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_${uploadMode.toLowerCase()}_template.csv`
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    URL.revokeObjectURL(url)
  }

  // Automatically sort and merge rows by mode
  const sortAndMergeRows = (
    rowsToMerge: ParsedSessionRow[],
    mode: 'QUALY' | 'RACE'
  ): ParsedSessionRow[] => {
    const byKey = new Map<string, ParsedSessionRow>()
    for (const r of rowsToMerge) {
      const key =
        r.matchedDriverId ||
        r.rawCompetitorName.trim().toLowerCase() ||
        r.rowId
      const existing = byKey.get(key)
      if (!existing) {
        byKey.set(key, r)
      } else if (mode === 'QUALY') {
        const keepNew =
          r.bestLapMs != null &&
          (existing.bestLapMs == null || r.bestLapMs < existing.bestLapMs)
        byKey.set(key, keepNew ? r : existing)
      } else {
        byKey.set(key, r)
      }
    }

    const merged = Array.from(byKey.values())

    const getDriverFinalLetter = (r: ParsedSessionRow): string =>
      resolveFinalLetterForRow(r)

    const statusOrder: Record<SessionResultStatus, number> = {
      FIN: 0,
      DNF: 1,
      DNS: 2,
      DSQ: 3,
    }

    if (mode === 'QUALY') {
      merged.sort((a, b) => {
        if (a.bestLapMs != null && b.bestLapMs != null) {
          return a.bestLapMs - b.bestLapMs
        }
        if (a.bestLapMs != null) return -1
        if (b.bestLapMs != null) return 1
        return (a.posInSession ?? 999) - (b.posInSession ?? 999)
      })
    } else {
      merged.sort((a, b) => {
        const letA = getDriverFinalLetter(a)
        const letB = getDriverFinalLetter(b)
        if (letA !== letB) return letA.localeCompare(letB)
        const stDiff = statusOrder[a.status] - statusOrder[b.status]
        if (stDiff !== 0) return stDiff
        const lapsA = a.laps ?? 0
        const lapsB = b.laps ?? 0
        if (lapsA !== lapsB) return lapsB - lapsA
        if (a.totalTimeMs != null && b.totalTimeMs != null) {
          return a.totalTimeMs - b.totalTimeMs
        }
        if (a.totalTimeMs != null) return -1
        if (b.totalTimeMs != null) return 1
        return (a.posInSession ?? 999) - (b.posInSession ?? 999)
      })
    }

    return merged.map((r, idx) => ({
      ...r,
      posInSession: idx + 1,
    }))
  }

  const handleCsvFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const fileList = e.target.files
    if (!fileList || fileList.length === 0) return
    setErrorMsg('')
    setSuccessMsg('')
    setPhotoPreviewUrl(null)

    const files = Array.from(fileList)
    const expectedKind = uploadMode === 'QUALY' ? 'QUALI' : 'FINAL'
    const newRows: ParsedSessionRow[] = []
    const allWarnings: string[] = []
    const names: string[] = []

    try {
      for (const file of files) {
        names.push(file.name)
        const buf = await file.arrayBuffer()
        const text = decodeCsvFileBuffer(buf)
        const parsed = parseSpeedhiveCsvText(
          text,
          members,
          eventUploadState.aliases,
          expectedKind
        )
        newRows.push(...parsed.rows)
        allWarnings.push(...parsed.warnings)
      }

      const combinedRows = sortAndMergeRows(
        [...parsedRows, ...newRows],
        uploadMode
      )
      setParsedRows(combinedRows)
      setUploadedFileNames((prev) => Array.from(new Set([...prev, ...names])))
      setParseWarnings(Array.from(new Set(allWarnings)))
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Could not parse CSV file(s)'
      )
    }

    e.target.value = ''
  }

  const handlePhotoFileSelected = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0]
    if (!file) return
    setErrorMsg('')
    setSuccessMsg('')
    setUploadedFileNames((prev) => Array.from(new Set([...prev, file.name])))

    const reader = new FileReader()
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : null
      if (!dataUrl) return
      setPhotoPreviewUrl(dataUrl)

      const geminiKey = (
        import.meta.env.VITE_GEMINI_API_KEY as string | undefined
      )?.trim()

      if (geminiKey) {
        setIsScanningPhoto(true)
        try {
          const base64Data = dataUrl.split(',')[1] || ''
          const mimeType = file.type || 'image/jpeg'
          const resp = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                contents: [
                  {
                    parts: [
                      {
                        text: 'Extract the karting race/qualifying timing sheet table from this photo into strict CSV format with header: Pos,Start Number,Competitor,Laps,Total Time,Diff,Best Lap,Best Speed. Output ONLY raw CSV lines, no markdown fences.',
                      },
                      {
                        inlineData: {
                          mimeType,
                          data: base64Data,
                        },
                      },
                    ],
                  },
                ],
              }),
            }
          )
          const json = await resp.json()
          const extractedCsv: string =
            json?.candidates?.[0]?.content?.parts?.[0]?.text || ''
          const cleanedCsv = extractedCsv
            .replace(/^```[a-z]*\n?/i, '')
            .replace(/```$/i, '')
            .trim()
          if (cleanedCsv) {
            const expectedKind = uploadMode === 'QUALY' ? 'QUALI' : 'FINAL'
            const parsed = parseSpeedhiveCsvText(
              cleanedCsv,
              members,
              eventUploadState.aliases,
              expectedKind
            )
            setParsedRows(
              sortAndMergeRows([...parsedRows, ...parsed.rows], uploadMode)
            )
            setParseWarnings([
              'Scanned from printed sheet photo — review all rows and lap times below before clicking UPLOAD RESULT.',
              ...parsed.warnings,
            ])
            setIsScanningPhoto(false)
            return
          }
        } catch {
          // Fall back to manual photo-assisted verification below
        }
        setIsScanningPhoto(false)
      }

      if (parsedRows.length === 0) {
        setParsedRows(
          members.map((m, idx) => {
            const trackId = buildMemberTrackDriverId(m, idx)
            return {
              rowId: `prefill-${idx}-${Date.now()}`,
              posInSession: idx + 1,
              startNumber: m.driverNumber || String(idx + 1),
              rawCompetitorName: trackId,
              matchedDriverId: m.driverId,
              className: '',
              status: 'FIN',
              laps: 8,
              totalTimeText: '',
              totalTimeMs: null,
              diffText: '',
              gapMs: null,
              gapLaps: null,
              bestLapText: '',
              bestLapMs: null,
              secondBestLapText: '',
              secondBestLapMs: null,
              bestLapNo: null,
              bestSpeedKmh: null,
              raw: {
                Pos: String(idx + 1),
                'Start Number': m.driverNumber || String(idx + 1),
                Competitor: trackId,
              },
            }
          })
        )
      }
      setParseWarnings([
        'Printed timing sheet photo attached! Review or enter the times from the photo in the validation table below before clicking UPLOAD RESULT.',
      ])
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleUpdateRow = (
    rowId: string,
    patch: Partial<ParsedSessionRow>
  ) => {
    setParsedRows((prev) =>
      prev.map((r) => {
        if (r.rowId !== rowId) return r
        const next = { ...r, ...patch }
        if (patch.bestLapText !== undefined) {
          next.bestLapMs = parseTimeMs(patch.bestLapText).ms
        }
        if (patch.totalTimeText !== undefined) {
          next.totalTimeMs = parseTimeMs(patch.totalTimeText).ms
        }
        return next
      })
    )
  }

  const handleAddBlankRow = () => {
    const nextPos = parsedRows.length + 1
    setParsedRows((prev) => [
      ...prev,
      {
        rowId: `manual-${Date.now()}-${nextPos}`,
        posInSession: nextPos,
        startNumber: String(nextPos),
        rawCompetitorName: '',
        matchedDriverId: members[0]?.driverId || null,
        className: '',
        status: 'FIN',
        laps: 8,
        totalTimeText: '',
        totalTimeMs: null,
        diffText: '',
        gapMs: null,
        gapLaps: null,
        bestLapText: '',
        bestLapMs: null,
        secondBestLapText: '',
        secondBestLapMs: null,
        bestLapNo: null,
        bestSpeedKmh: null,
        raw: {},
      },
    ])
  }

  const handleRemoveRow = (rowId: string) => {
    setParsedRows((prev) => prev.filter((r) => r.rowId !== rowId))
  }

  const handleConfirmUploadResult = async () => {
    if (!selectedEvent) {
      setErrorMsg('Please select a scheduled race first.')
      return
    }
    if (parsedRows.length === 0) {
      setErrorMsg(
        'Please add a SpeedHive CSV file or scan a timing sheet first.'
      )
      return
    }

    setIsPublishing(true)
    setErrorMsg('')
    setSuccessMsg('')
    try {
      const kindToUpload = uploadMode === 'QUALY' ? 'QUALI' : 'FINAL'
      const sortedRows = sortAndMergeRows(parsedRows, uploadMode)

      await uploadSessionResultsInSupabase({
        eventId: selectedEvent.id,
        kind: kindToUpload,
        batchNo: kindToUpload === 'QUALI' ? 1 : null,
        finalLetter: null,
        maxKarts:
          kindToUpload === 'FINAL' ? parsedFinalKarts : parsedAvailableKarts,
        rows: sortedRows.map((r, idx) => {
          const matchedMember = members.find(
            (m) => m.driverId === r.matchedDriverId
          )
          const compName =
            r.rawCompetitorName.trim() ||
            (matchedMember
              ? buildMemberTrackDriverId(matchedMember, idx)
              : `Driver ${idx + 1}`)
          return {
            driverId: r.matchedDriverId,
            rawCompetitorName: compName,
            posInSession: idx + 1,
            startNumber: r.startNumber,
            className: r.className,
            status: r.status,
            laps: r.laps,
            totalTimeMs: r.totalTimeMs,
            gapMs: r.gapMs,
            gapLaps: r.gapLaps,
            bestLapMs: r.bestLapMs,
            secondBestLapMs: r.secondBestLapMs,
            bestLapNo: r.bestLapNo,
            bestSpeedKmh: r.bestSpeedKmh,
            finalLetter:
              kindToUpload === 'FINAL' ? resolveFinalLetterForRow(r) : null,
            raw: {
              ...r.raw,
              Pos: String(idx + 1),
              'Start Number': r.startNumber,
              Competitor: compName,
              Laps: r.laps != null ? String(r.laps) : '-',
              'Total Time': r.totalTimeText || '',
              'Best Lap': r.bestLapText || '',
            },
          }
        }),
      })

      await refreshEventState(selectedEvent.id)
      await onResultsPublished()

      setSuccessMsg(
        `${uploadMode === 'QUALY' ? 'Qualification' : 'Race'} results (${sortedRows.length} drivers) uploaded to the database!`
      )
      setParsedRows([])
      setParseWarnings([])
      setUploadedFileNames([])
      setPhotoPreviewUrl(null)
    } catch (err: unknown) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Failed to upload session results to Supabase'
      )
    } finally {
      setIsPublishing(false)
    }
  }

  const selectedEventFormattedDate = selectedEvent?.eventDate
    ? selectedEvent.eventDate.split('-').reverse().join('.')
    : 'TBA'

  // Distinct Qualy letters present in the current randomized order (A, B, C...)
  const qualyGroupLetters = Array.from(
    new Set(qualySlots.map((s) => s.qualyLetter))
  )

  const filteredQualySlots =
    qualyGroupFilter === 'ALL'
      ? qualySlots
      : qualySlots.filter((s) => s.qualyLetter === qualyGroupFilter)

  // Distinct accent pill style per Qualy letter so A, B, C... are visually unmistakable
  const getQualyBadgeClass = (letter: string) => {
    const idx = letter.charCodeAt(0) - 65
    const palette = [
      'bg-[#FF6B00]/15 border-[#FF6B00]/60 text-[#FF6B00]',
      'bg-[#38BDF8]/15 border-[#38BDF8]/60 text-[#38BDF8]',
      'bg-[#22C55E]/15 border-[#22C55E]/60 text-[#22C55E]',
      'bg-[#EAB308]/15 border-[#EAB308]/60 text-[#EAB308]',
      'bg-[#A855F7]/15 border-[#A855F7]/60 text-[#A855F7]',
      'bg-[#EC4899]/15 border-[#EC4899]/60 text-[#EC4899]',
    ]
    return palette[Math.abs(idx) % palette.length]
  }

  // =========================================================================
  // STEP 1: SELECT RACE (Choose the Scheduled Race Card)
  // =========================================================================
  if (step === 'select-race') {
    return (
      <div className="flex flex-col flex-1 w-full">
        <TrackDayHeader
          sectionTitle="UPLOAD RACE RESULTS"
          sectionSubtitle={league.name}
          onBack={onBack}
          onBellClick={onBellClick}
          unreadNotificationsCount={unreadNotificationsCount}
        />

        <div className="px-5 flex-1 flex flex-col gap-3.5 overflow-y-auto pb-2">
          {/* SELECT RACE Pill Banner */}
          <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-11 px-5 flex items-center justify-center shadow-md">
            <span className="font-display font-extrabold text-base tracking-widest text-[#FF6B00] uppercase">
              SELECT RACE
            </span>
          </div>

          {events.length === 0 ? (
            <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
              <Flag className="w-10 h-10 text-[#FF6B00] mb-3" />
              <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
                NO SCHEDULED RACES
              </h2>
              <p className="text-xs text-[#8A99AD] max-w-xs mb-5">
                Schedule a race first so you can randomize qualification and upload race results to it.
              </p>
              <button
                type="button"
                onClick={onScheduleNewRace}
                className="px-6 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-sm tracking-wider uppercase shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
              >
                + SCHEDULE RACE NOW
              </button>
            </div>
          ) : (
            events.map((ev, idx) => {
              const fmtDate = ev.eventDate
                ? ev.eventDate.split('-').reverse().join('.')
                : 'TBA'
              const raceTrack =
                findKartingTrack(ev.trackSlug) ||
                findKartingTrack(ev.location) ||
                findKartingTrack(ev.name)
              const raceConfig = (ev.trackConfig || 'A').toUpperCase()
              const trackLabel = raceTrack
                ? raceTrack.name
                : ev.location || ev.name
              const storedQualy = readStoredQualy(league.id, ev.id)
              const isLockedLocally = Boolean(storedQualy?.locked)

              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => handleSelectRaceCard(ev)}
                  className="group w-full bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/70 active:scale-[0.99] transition-all rounded-3xl p-4 flex flex-col gap-3 text-left shadow-lg cursor-pointer"
                >
                  {/* Race Title & Date Bar */}
                  <div className="w-full bg-[#2A323B]/80 border border-[#36414D] rounded-2xl py-2 px-4 flex flex-col items-center justify-center text-center">
                    <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                      SCHEDULED RACE #{idx + 1}
                    </span>
                    <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase leading-tight">
                      {ev.name}
                    </span>
                    <span className="font-display font-extrabold text-xs tracking-wider text-white/90 leading-tight mt-0.5">
                      {fmtDate}
                      {ev.eventTime ? ` · ${ev.eventTime}` : ''}
                      {` · CONFIG ${raceConfig}`}
                    </span>
                  </div>

                  {/* Animated Track SVG Preview */}
                  <div className="w-full h-28 bg-[#111519] border border-[#2A323B] rounded-2xl p-2 flex items-center justify-center overflow-hidden shadow-inner">
                    <img
                      src={getTrackSvgUrl(raceTrack, raceConfig)}
                      alt={`${trackLabel} Configuration ${raceConfig}`}
                      className="w-full h-full object-contain"
                    />
                  </div>

                  {/* Card Footer: Track Name + Qualy Lock Status + Arrow */}
                  <div className="flex items-center justify-between px-1 gap-2">
                    <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                      <span className="text-[11px] font-bold text-[#8A99AD] truncate">
                        {trackLabel}
                      </span>
                      {isLockedLocally && (
                        <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/50 text-[#22C55E] flex items-center gap-1 shrink-0">
                          <Lock className="w-2.5 h-2.5" />
                          QUALY LOCKED
                        </span>
                      )}
                    </div>
                    <span className="text-xs font-display font-extrabold uppercase tracking-wider text-[#FF6B00] flex items-center gap-0.5 shrink-0">
                      SELECT
                      <ChevronRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
                    </span>
                  </div>
                </button>
              )
            })
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // STEP 2: CHOOSE SESSION TYPE (`RACE` OR `QUALIFICATION`)
  // =========================================================================
  if (step === 'select-session' && selectedEvent) {
    const qualyUploadedCount = eventUploadState.combinedQuali.length

    return (
      <div className="flex flex-col flex-1 w-full">
        <TrackDayHeader
          sectionTitle="UPLOAD RACE RESULTS"
          sectionSubtitle={`${selectedEvent.name} · ${selectedEventFormattedDate}`}
          onBack={() => setStep('select-race')}
          onBellClick={onBellClick}
          unreadNotificationsCount={unreadNotificationsCount}
        />

        <div className="px-5 flex-1 flex flex-col justify-between gap-4 pb-2">
          {/* Context Strip */}
          <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl px-4 py-2.5 flex items-center justify-between">
            <div className="flex flex-col min-w-0">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                SELECTED RACE
              </span>
              <span className="font-display font-extrabold text-base tracking-wider text-white uppercase truncate">
                {selectedEvent.name}
              </span>
            </div>
            <span className="text-[11px] font-display font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-[#14191E] border border-[#FF6B00]/50 text-[#FF6B00] shrink-0">
              {selectedEventFormattedDate}
            </span>
          </div>

          {/* Two Big Stacked Cards Matching Wireframe: RACE & QUALIFICATION */}
          <div className="flex-1 flex flex-col gap-4">
            {/* 1. RACE CARD */}
            <button
              type="button"
              onClick={() => {
                setUploadMode('RACE')
                setErrorMsg('')
                setSuccessMsg('')
                setFinalExportMsg('')
                setParsedRows([])
                setParseWarnings([])
                setUploadedFileNames([])
                setPhotoPreviewUrl(null)
                setStep('upload-data')
              }}
              className="group w-full flex-1 min-h-[180px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] hover:border-[#FF6B00]/80 active:scale-[0.99] transition-all rounded-3xl p-6 flex flex-col items-center justify-center text-center gap-2 shadow-xl cursor-pointer relative"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#14191E] border border-[#2A323B] group-hover:border-[#FF6B00]/60 flex items-center justify-center text-[#FF6B00] mb-1">
                <Flag className="w-7 h-7" />
              </div>
              <span className="font-display font-extrabold text-3xl tracking-wider text-[#FF6B00] uppercase">
                RACE
              </span>
              <span className="text-xs text-[#8A99AD] max-w-[230px]">
                Upload Final A / B / C race results & export alphabetical Finals grid
              </span>
              {finalsSplitGroups.length > 0 && (
                <span className="mt-1 text-[10px] font-extrabold uppercase tracking-wider px-3 py-0.5 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8]">
                  Finals A
                  {finalsSplitGroups.length > 1
                    ? `–${finalsSplitGroups[finalsSplitGroups.length - 1].letter}`
                    : ''}{' '}
                  Ready ({qualyUploadedCount} Qualy Drivers)
                </span>
              )}
            </button>

            {/* 2. QUALIFICATION CARD */}
            <button
              type="button"
              onClick={() => {
                setUploadMode('QUALY')
                setErrorMsg('')
                setSuccessMsg('')
                setQualyStatusMsg('')
                setConfirmUnlocking(false)
                setStep('qualy-randomizer')
              }}
              className="group w-full flex-1 min-h-[180px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] hover:border-[#FF6B00]/80 active:scale-[0.99] transition-all rounded-3xl p-6 flex flex-col items-center justify-center text-center gap-2 shadow-xl cursor-pointer relative"
            >
              <div className="w-14 h-14 rounded-2xl bg-[#14191E] border border-[#2A323B] group-hover:border-[#38BDF8]/60 flex items-center justify-center text-[#38BDF8] mb-1">
                <Shuffle className="w-7 h-7" />
              </div>
              <span className="font-display font-extrabold text-3xl tracking-wider text-[#FF6B00] uppercase">
                QUALIFICATION
              </span>
              <span className="text-xs text-[#8A99AD] max-w-[240px]">
                Create & lock randomized Qualy groups (A, B, C...), export order & upload results
              </span>

              <div className="flex items-center gap-2 mt-1 flex-wrap justify-center">
                {isQualyLocked && qualySlots.length > 0 && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-0.5 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/50 text-[#22C55E] flex items-center gap-1">
                    <Lock className="w-3 h-3" />
                    LOCKED ({qualySlots.length} Drivers · Qualy{' '}
                    {qualyGroupLetters[0]}
                    {qualyGroupLetters.length > 1
                      ? `–${qualyGroupLetters[qualyGroupLetters.length - 1]}`
                      : ''}
                    )
                  </span>
                )}
                {qualyUploadedCount > 0 && (
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-0.5 rounded-full bg-[#FF6B00]/15 border border-[#FF6B00]/40 text-[#FF6B00]">
                    {qualyUploadedCount} Qualy Results Uploaded
                  </span>
                )}
              </div>
            </button>
          </div>
        </div>
      </div>
    )
  }

  // =========================================================================
  // STEP 3: QUALIFICATION RANDOMIZER (RSVP Participants, Guests, Randomize, Lock, Export, Upload)
  // =========================================================================
  if (step === 'qualy-randomizer' && selectedEvent) {
    // Sort members so PARTICIPATE racers appear first, then NO RSVP, then PASS
    const sortedMembersByRsvp = [...members].sort((a, b) => {
      const rank = (id: string) =>
        eventRsvps[id] === 'PARTICIPATE'
          ? 0
          : eventRsvps[id] === 'PASS'
            ? 2
            : 1
      const diff = rank(a.driverId) - rank(b.driverId)
      if (diff !== 0) return diff
      return a.displayName.localeCompare(b.displayName)
    })

    return (
      <div className="flex flex-col flex-1 w-full">
        <TrackDayHeader
          sectionTitle="UPLOAD RACE RESULTS"
          sectionSubtitle={`${selectedEvent.name} · QUALIFICATION`}
          onBack={() => setStep('select-session')}
          onBellClick={onBellClick}
          unreadNotificationsCount={unreadNotificationsCount}
        />

        <div className="px-5 flex-1 flex flex-col justify-between gap-3 pb-2">
          <div className="flex flex-col gap-2.5">
            {/* 1. PARTICIPATING RACERS COUNT PILL (Driven by PARTICIPATE RSVPs + Added Guests) */}
            <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full h-11 px-4 flex items-center justify-between gap-2 shadow-md">
              <div className="flex items-center gap-2 min-w-0">
                <Users className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <div className="flex flex-col min-w-0">
                  <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase leading-none truncate">
                    PARTICIPANTS
                  </span>
                  <span className="text-[9px] font-bold text-[#8A99AD] uppercase tracking-wider leading-tight truncate">
                    {loadingEventRsvps
                      ? 'Loading race RSVPs...'
                      : `${selectedMemberIdsForQualy.length} League · ${guestRacers.length} Guest`}
                  </span>
                </div>
              </div>
              <span className="min-w-[3.2rem] bg-[#14191E] border border-[#FF6B00]/60 rounded-full h-7 px-3 flex items-center justify-center font-display font-extrabold text-sm text-white shrink-0">
                {parsedParticipantCount}
              </span>
            </div>

            {/* 2. INSERT AVAILABLE KART COUNT PILL */}
            <div
              className={`w-full bg-[#1C2228] border rounded-full h-11 px-4 flex items-center justify-between gap-2 shadow-md transition ${
                isQualyLocked
                  ? 'border-[#2A323B]/60 opacity-75'
                  : 'border-[#2A323B] focus-within:border-[#FF6B00]'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <Car className="w-4 h-4 text-[#38BDF8] shrink-0" />
                <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase truncate">
                  AVAILABLE KART COUNT
                </span>
              </div>
              <input
                type="number"
                min={1}
                disabled={isQualyLocked}
                value={availableKartCountInput}
                onChange={(e) => {
                  setAvailableKartCountInput(e.target.value)
                  setFinalKartsCountInput(e.target.value)
                }}
                className="w-20 bg-[#14191E] border border-[#2A323B] rounded-full h-7 text-center font-display font-extrabold text-sm text-white focus:outline-none focus:border-[#FF6B00] disabled:cursor-not-allowed disabled:opacity-60"
              />
            </div>

            {/* 3. RSVP-BASED LEAGUE RACERS PICKER (Only PARTICIPATE selected by default; admin can override) */}
            {!isQualyLocked && members.length > 0 && (
              <div className="w-full">
                <button
                  type="button"
                  onClick={() => setShowRacerSelector((o) => !o)}
                  className="w-full bg-[#1C2228]/80 hover:bg-[#1C2228] border border-[#2A323B] rounded-full h-9 px-4 flex items-center justify-between gap-2 text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] hover:text-white transition cursor-pointer"
                >
                  <span className="truncate">
                    League Racers: {selectedMemberIdsForQualy.length} Selected (
                    <span className="text-[#22C55E]">
                      {rsvpParticipatingIds.length} Going
                    </span>
                    {rsvpPassCount > 0 && (
                      <>
                        {' '}
                        ·{' '}
                        <span className="text-red-400">
                          {rsvpPassCount} Pass
                        </span>
                      </>
                    )}
                    )
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 text-[#38BDF8] shrink-0 transition-transform ${
                      showRacerSelector ? 'rotate-180' : ''
                    }`}
                  />
                </button>

                {showRacerSelector && (
                  <div className="mt-1.5 bg-[#1C2228] border border-[#2A323B] rounded-2xl p-2.5 flex flex-col gap-1.5 max-h-48 overflow-y-auto shadow-lg">
                    <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-[#2A323B] flex-wrap">
                      <span className="text-[10px] font-bold uppercase text-[#8A99AD]">
                        RSVP Attendance (tap to toggle):
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMemberIdsForQualy(rsvpParticipatingIds)
                            persistQualyDraft(
                              qualySlots,
                              false,
                              null,
                              rsvpParticipatingIds,
                              guestRacers
                            )
                          }}
                          className="text-[10px] font-extrabold uppercase text-[#22C55E] hover:underline cursor-pointer"
                        >
                          Only Going ({rsvpParticipatingIds.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const allIds = members.map((m) => m.driverId)
                            setSelectedMemberIdsForQualy(allIds)
                            persistQualyDraft(
                              qualySlots,
                              false,
                              null,
                              allIds,
                              guestRacers
                            )
                          }}
                          className="text-[10px] font-extrabold uppercase text-[#38BDF8] hover:underline cursor-pointer"
                        >
                          Select All
                        </button>
                      </div>
                    </div>

                    {sortedMembersByRsvp.map((m, mIdx) => {
                      const isChecked = selectedMemberIdsForQualy.includes(
                        m.driverId
                      )
                      const rsvpStatus = eventRsvps[m.driverId]
                      return (
                        <button
                          key={m.driverId}
                          type="button"
                          onClick={() => {
                            const nextIds = isChecked
                              ? selectedMemberIdsForQualy.filter(
                                  (id) => id !== m.driverId
                                )
                              : [...selectedMemberIdsForQualy, m.driverId]
                            setSelectedMemberIdsForQualy(nextIds)
                            persistQualyDraft(
                              qualySlots,
                              false,
                              null,
                              nextIds,
                              guestRacers
                            )
                          }}
                          className={`w-full rounded-full px-3 py-1.5 flex items-center justify-between gap-2 text-xs font-display font-bold uppercase tracking-wider transition cursor-pointer ${
                            isChecked
                              ? 'bg-[#FF6B00]/15 border border-[#FF6B00]/60 text-white'
                              : 'bg-[#14191E] border border-[#2A323B] text-[#8A99AD]'
                          }`}
                        >
                          <span className="truncate">
                            {buildMemberTrackDriverId(m, mIdx)}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {rsvpStatus === 'PARTICIPATE' ? (
                              <span className="text-[9px] font-extrabold px-2 py-0.2 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/50 text-[#22C55E]">
                                GOING
                              </span>
                            ) : rsvpStatus === 'PASS' ? (
                              <span className="text-[9px] font-extrabold px-2 py-0.2 rounded-full bg-red-500/15 border border-red-500/40 text-red-400">
                                PASS
                              </span>
                            ) : (
                              <span className="text-[9px] font-bold px-2 py-0.2 rounded-full bg-[#1C2228] border border-[#2A323B] text-[#8A99AD]">
                                NO RSVP
                              </span>
                            )}
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 ${
                                isChecked
                                  ? 'bg-[#FF6B00] text-black'
                                  : 'border border-[#8A99AD]'
                              }`}
                            >
                              {isChecked && (
                                <Check className="w-3 h-3 stroke-[3.5]" />
                              )}
                            </span>
                          </div>
                        </button>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* 4. GUEST RACERS SECTION (Single-tap "+ ADD GUEST RACER" + inline edit Name, Surname, Number, Team) */}
            <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl p-3 flex flex-col gap-2 shadow-md">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="font-display font-extrabold text-xs tracking-wider text-[#38BDF8] uppercase">
                    GUEST RACERS ({guestRacers.length})
                  </span>
                  <span className="text-[10px] text-[#8A99AD]">
                    Add non-app drivers with custom name, surname & number
                  </span>
                </div>

                {!isQualyLocked && (
                  <button
                    type="button"
                    onClick={handleAddGuestRacer}
                    className="h-8 px-3 rounded-full bg-[#38BDF8]/15 hover:bg-[#38BDF8]/25 border border-[#38BDF8]/60 text-[#38BDF8] font-display font-extrabold text-xs uppercase tracking-wider flex items-center gap-1 shrink-0 transition active:scale-95 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>ADD GUEST</span>
                  </button>
                )}
              </div>

              {guestRacers.length > 0 && (
                <div className="flex flex-col gap-2 max-h-44 overflow-y-auto pr-0.5">
                  {guestRacers.map((guest, gIdx) => {
                    const previewTrackId = buildGuestTrackDriverId(
                      guest,
                      selectedMemberIdsForQualy.length + gIdx + 1
                    )
                    return (
                      <div
                        key={guest.id}
                        className="w-full bg-[#14191E] border border-[#2A323B] rounded-xl p-2.5 flex flex-col gap-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[10px] font-mono font-bold text-[#38BDF8] truncate">
                            ID: {previewTrackId}
                          </span>
                          {!isQualyLocked && (
                            <button
                              type="button"
                              onClick={() => handleRemoveGuestRacer(guest.id)}
                              title="Remove guest racer"
                              className="text-[#8A99AD] hover:text-red-400 transition cursor-pointer shrink-0"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>

                        <div className="grid grid-cols-12 gap-1.5">
                          <input
                            type="text"
                            disabled={isQualyLocked}
                            value={guest.firstName}
                            onChange={(e) =>
                              handleUpdateGuestRacer(guest.id, {
                                firstName: e.target.value,
                              })
                            }
                            placeholder="Name"
                            className="col-span-5 bg-[#1C2228] border border-[#2A323B] focus:border-[#FF6B00] rounded-lg px-2.5 py-1 text-xs font-bold text-white placeholder-[#8A99AD]/70 focus:outline-none disabled:opacity-60"
                          />
                          <input
                            type="text"
                            disabled={isQualyLocked}
                            value={guest.surname}
                            onChange={(e) =>
                              handleUpdateGuestRacer(guest.id, {
                                surname: e.target.value,
                              })
                            }
                            placeholder="Surname"
                            className="col-span-5 bg-[#1C2228] border border-[#2A323B] focus:border-[#FF6B00] rounded-lg px-2.5 py-1 text-xs font-bold text-white placeholder-[#8A99AD]/70 focus:outline-none disabled:opacity-60"
                          />
                          <input
                            type="text"
                            disabled={isQualyLocked}
                            value={guest.driverNumber}
                            onChange={(e) =>
                              handleUpdateGuestRacer(guest.id, {
                                driverNumber: e.target.value,
                              })
                            }
                            placeholder="#"
                            className="col-span-2 bg-[#1C2228] border border-[#2A323B] focus:border-[#FF6B00] rounded-lg px-1.5 py-1 text-center font-mono text-xs font-bold text-[#FF6B00] placeholder-[#8A99AD]/70 focus:outline-none disabled:opacity-60"
                          />
                        </div>

                        {teams.length > 0 && (
                          <select
                            disabled={isQualyLocked}
                            value={guest.teamName}
                            onChange={(e) =>
                              handleUpdateGuestRacer(guest.id, {
                                teamName: e.target.value,
                              })
                            }
                            className="w-full bg-[#1C2228] border border-[#2A323B] focus:border-[#38BDF8] rounded-lg px-2.5 py-1 text-[11px] font-bold text-white focus:outline-none cursor-pointer disabled:opacity-60"
                          >
                            <option value="">No Team (Independent Guest)</option>
                            {teams.map((t) => (
                              <option key={t.id} value={t.name}>
                                Team: {t.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </div>

            {/* 5. QUALIFICATION RANDOMIZER BOX */}
            <div
              className={`w-full bg-[#1C2228] border-2 rounded-3xl p-4 flex flex-col gap-3 shadow-xl transition ${
                isQualyLocked
                  ? 'border-[#22C55E]/70'
                  : 'border-[#2A323B]'
              }`}
            >
              {/* Header + Lock Badge */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col">
                  <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase leading-tight">
                    QUALIFICATION RANDOMIZER
                  </span>
                  <span className="text-[10px] font-bold text-[#8A99AD] uppercase tracking-wider">
                    {parsedParticipantCount} Participants ·{' '}
                    {parsedAvailableKarts} Karts →{' '}
                    {parsedParticipantCount > 0 ? expectedQualyHeatCount : 0}{' '}
                    Qualy {expectedQualyHeatCount === 1 ? 'Heat' : 'Heats'}
                  </span>
                </div>

                {isQualyLocked ? (
                  <span className="px-2.5 py-1 rounded-full bg-[#22C55E]/15 border border-[#22C55E]/60 text-[#22C55E] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 shrink-0">
                    <Lock className="w-3 h-3" />
                    LOCKED
                  </span>
                ) : (
                  <span className="px-2.5 py-1 rounded-full bg-[#14191E] border border-[#2A323B] text-[#8A99AD] text-[10px] font-extrabold uppercase tracking-wider flex items-center gap-1 shrink-0">
                    <Unlock className="w-3 h-3" />
                    OPEN
                  </span>
                )}
              </div>

              {/* Randomize & Lock Controls */}
              {!isQualyLocked ? (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={parsedParticipantCount === 0}
                    onClick={handleRandomizeQualification}
                    className="h-10 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.98] text-black font-display font-extrabold text-sm tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-md shadow-[#FF6B00]/20 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Shuffle className="w-4 h-4 stroke-[2.5]" />
                    <span>
                      {qualySlots.length > 0 ? 'RE-SHUFFLE' : 'RANDOMIZE'}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={qualySlots.length === 0}
                    onClick={handleLockQualification}
                    className="h-10 rounded-full bg-[#14191E] hover:bg-[#222930] border-2 border-[#22C55E]/70 hover:border-[#22C55E] active:scale-[0.98] text-[#22C55E] font-display font-extrabold text-sm tracking-wider uppercase flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <Lock className="w-4 h-4" />
                    <span>LOCK QUALY</span>
                  </button>
                </div>
              ) : (
                <div className="w-full bg-[#14191E] border border-[#22C55E]/50 rounded-2xl p-2.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <Lock className="w-4 h-4 text-[#22C55E] shrink-0" />
                    <div className="flex flex-col min-w-0">
                      <span className="text-[11px] font-extrabold uppercase tracking-wider text-[#22C55E]">
                        Order Locked & Protected
                      </span>
                      {qualyLockedAt && (
                        <span className="text-[10px] text-[#8A99AD] truncate">
                          Saved at{' '}
                          {new Date(qualyLockedAt).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      )}
                    </div>
                  </div>

                  {confirmUnlocking ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => setConfirmUnlocking(false)}
                        className="px-2.5 py-1 rounded-full bg-[#1C2228] border border-[#2A323B] text-[10px] font-extrabold uppercase text-[#8A99AD] cursor-pointer"
                      >
                        Keep
                      </button>
                      <button
                        type="button"
                        onClick={handleConfirmUnlockQualification}
                        className="px-2.5 py-1 rounded-full bg-[#EF4444] text-white text-[10px] font-extrabold uppercase cursor-pointer"
                      >
                        Confirm Unlock
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmUnlocking(true)}
                      className="px-3 py-1 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] hover:border-red-400/60 text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] hover:text-red-400 flex items-center gap-1 shrink-0 transition cursor-pointer"
                    >
                      <Unlock className="w-3 h-3" />
                      Unlock
                    </button>
                  )}
                </div>
              )}

              {/* Qualy Group Filter Pills (ALL | QUALY A | QUALY B | ...) */}
              {qualyGroupLetters.length > 1 && (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    onClick={() => setQualyGroupFilter('ALL')}
                    className={`px-3 py-1 rounded-full font-display font-extrabold text-[11px] tracking-wider uppercase shrink-0 transition cursor-pointer ${
                      qualyGroupFilter === 'ALL'
                        ? 'bg-[#FF6B00] text-black'
                        : 'bg-[#14191E] text-[#8A99AD] border border-[#2A323B] hover:text-white'
                    }`}
                  >
                    ALL ({qualySlots.length})
                  </button>
                  {qualyGroupLetters.map((letter) => {
                    const countInGroup = qualySlots.filter(
                      (s) => s.qualyLetter === letter
                    ).length
                    const isActive = qualyGroupFilter === letter
                    return (
                      <button
                        key={letter}
                        type="button"
                        onClick={() => setQualyGroupFilter(letter)}
                        className={`px-3 py-1 rounded-full font-display font-extrabold text-[11px] tracking-wider uppercase shrink-0 transition cursor-pointer ${
                          isActive
                            ? 'bg-[#FF6B00] text-black'
                            : 'bg-[#14191E] text-white border border-[#2A323B] hover:border-[#FF6B00]/50'
                        }`}
                      >
                        QUALY {letter} ({countInGroup})
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Inner Framed Scrollable Driver List */}
              <div className="w-full bg-[#14191E]/85 border-2 border-[#2A323B] rounded-2xl p-3 flex flex-col gap-2 max-h-64 overflow-y-auto">
                {filteredQualySlots.length === 0 ? (
                  <div className="py-8 flex flex-col items-center justify-center text-center gap-1.5">
                    <Shuffle className="w-8 h-8 text-[#8A99AD]/60" />
                    <p className="font-display font-extrabold text-sm tracking-wider text-white uppercase">
                      {parsedParticipantCount === 0
                        ? 'NO PARTICIPATING RACERS YET'
                        : 'TAP RANDOMIZE TO GENERATE QUALY ORDER'}
                    </p>
                    <p className="text-[11px] text-[#8A99AD] max-w-[240px]">
                      {parsedParticipantCount === 0
                        ? 'Racers who press PARTICIPATE appear automatically. You can also check racers in above or tap ADD GUEST.'
                        : 'Participating racers and added guests will be randomly split into Qualy A, B, C... based on available karts.'}
                    </p>
                  </div>
                ) : (
                  filteredQualySlots.map((slot) => (
                    <div
                      key={slot.slotId}
                      className="w-full bg-[#1C2228] border border-[#2A323B] rounded-full min-h-[2.6rem] py-1.5 px-4 flex items-center justify-between gap-2 shadow-sm"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[10px] font-mono font-bold text-[#8A99AD] shrink-0">
                          #{slot.gridPos}
                        </span>
                        <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-white uppercase truncate">
                          {slot.displayName}
                          <span className="text-[#8A99AD] font-normal text-xs ml-1.5">
                            ({slot.trackDriverId})
                          </span>
                        </span>
                        {slot.isGuestSlot && (
                          <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/50 text-[#38BDF8] shrink-0">
                            GUEST
                          </span>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-display font-extrabold uppercase tracking-wider px-2.5 py-0.5 rounded-full border shrink-0 ${getQualyBadgeClass(
                          slot.qualyLetter
                        )}`}
                      >
                        QUALY {slot.qualyLetter}
                      </span>
                    </div>
                  ))
                )}
              </div>

              {qualyStatusMsg && (
                <div className="flex items-center gap-2 bg-[#38BDF8]/10 border border-[#38BDF8]/40 rounded-2xl p-2.5 text-[11px] text-[#38BDF8] font-semibold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{qualyStatusMsg}</span>
                </div>
              )}

              {/* EXPORT QUALIFICATION ORDER Button inside the box (Matching Wireframe) */}
              <button
                type="button"
                disabled={qualySlots.length === 0}
                onClick={handleExportQualificationOrderCsv}
                className="w-full rounded-full h-11 px-5 bg-[#14191E] hover:bg-[#192026] border-2 border-[#FF6B00] active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4 text-[#FF6B00]" />
                <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-[#FF6B00] uppercase">
                  EXPORT QUALIFICATION ORDER
                </span>
              </button>
            </div>
          </div>

          {/* 4. UPLOAD RESULTS Button below the box (Matching Wireframe -> advances to Step 4) */}
          <button
            type="button"
            onClick={() => {
              setUploadMode('QUALY')
              setErrorMsg('')
              setSuccessMsg('')
              setStep('upload-data')
            }}
            className="w-full rounded-full h-12 px-6 bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#FF6B00]/25 cursor-pointer mt-1"
          >
            <Upload className="w-4 h-4 text-black stroke-[2.5]" />
            <span className="font-display font-extrabold text-base tracking-wider text-black uppercase">
              UPLOAD RESULTS
            </span>
          </button>
        </div>
      </div>
    )
  }

  // =========================================================================
  // STEP 4: DATA UPLOAD SCREEN (`ADD CSV`, `DOWNLOAD CSV FOR DATA UPLOAD`, Validation)
  // =========================================================================
  return (
    <div className="flex flex-col flex-1 w-full">
      <TrackDayHeader
        sectionTitle="UPLOAD RACE RESULTS"
        sectionSubtitle={`${selectedEvent?.name || league.name} · ${
          uploadMode === 'QUALY' ? 'QUALIFICATION' : 'RACE'
        }`}
        onBack={() =>
          setStep(uploadMode === 'QUALY' ? 'qualy-randomizer' : 'select-session')
        }
        onBellClick={onBellClick}
        unreadNotificationsCount={unreadNotificationsCount}
      />

      <div className="mx-5 flex-1 bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl p-4 flex flex-col justify-between gap-3.5 shadow-2xl">
        <div className="flex flex-col gap-3">
          {/* Context Badge */}
          <div className="flex items-center justify-between bg-[#14191E] border border-[#2A323B] rounded-full px-4 py-1.5">
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
              {uploadMode === 'QUALY' ? 'QUALIFICATION UPLOAD' : 'RACE FINAL UPLOAD'}
            </span>
            <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#FF6B00]">
              {selectedEventFormattedDate}
            </span>
          </div>

          {/* Finals Starting Grid & Export Box in RACE mode */}
          {uploadMode === 'RACE' && finalsSplitGroups.length > 0 && (
            <div className="w-full bg-[#14191E] border border-[#38BDF8]/50 rounded-2xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex flex-col min-w-0">
                  <span className="font-display font-extrabold text-sm tracking-wider text-[#38BDF8] uppercase leading-tight">
                    FINALS STARTING GRID (FINAL A
                    {finalsSplitGroups.length > 1
                      ? `–${finalsSplitGroups[finalsSplitGroups.length - 1].letter}`
                      : ''}
                    )
                  </span>
                  <span className="text-[10px] text-[#8A99AD] font-semibold">
                    {eventUploadState.combinedQuali.filter((q) => !q.isDsq).length}{' '}
                    Qualy drivers split for track owner
                  </span>
                </div>

                {/* Inline Karts / Final selector */}
                <div className="flex items-center gap-1.5 bg-[#1C2228] border border-[#2A323B] rounded-full px-2.5 py-1 shrink-0">
                  <span className="text-[9px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
                    KARTS:
                  </span>
                  <input
                    type="number"
                    min={1}
                    value={finalKartsCountInput}
                    onChange={(e) => setFinalKartsCountInput(e.target.value)}
                    className="w-10 bg-transparent text-center font-display font-extrabold text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              {/* Action Row: EXPORT FINAL GRID + VIEW/HIDE GRID */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleExportFinalGridCsv}
                  className="h-9 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.98] text-black font-display font-extrabold text-xs tracking-wider uppercase flex items-center justify-center gap-1.5 shadow-md shadow-[#FF6B00]/20 cursor-pointer transition"
                >
                  <Download className="w-3.5 h-3.5 stroke-[2.5]" />
                  <span>EXPORT FINAL GRID</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowFinalsSplit((s) => !s)}
                  className="h-9 rounded-full bg-[#1C2228] hover:bg-[#242C35] border border-[#38BDF8]/50 text-[#38BDF8] font-display font-extrabold text-xs tracking-wider uppercase flex items-center justify-center gap-1 cursor-pointer transition"
                >
                  <span>{showFinalsSplit ? 'HIDE GRID' : 'PREVIEW GRID'}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform ${
                      showFinalsSplit ? 'rotate-180' : ''
                    }`}
                  />
                </button>
              </div>

              {finalExportMsg && (
                <div className="flex items-center gap-1.5 bg-[#22C55E]/15 border border-[#22C55E]/40 rounded-xl px-2.5 py-1.5 text-[10px] text-[#22C55E] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{finalExportMsg}</span>
                </div>
              )}

              {showFinalsSplit && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pt-1">
                  {finalsSplitGroups.map((grp) => (
                    <div
                      key={grp.letter}
                      className="bg-[#1C2228] border border-[#2A323B] rounded-xl p-2.5 flex flex-col gap-1"
                    >
                      <span className="font-display font-extrabold text-xs text-[#FF6B00] uppercase border-b border-[#2A323B] pb-1 mb-0.5">
                        FINAL {grp.letter} ({grp.entries.length} Drivers)
                      </span>
                      {grp.entries.map((e, eIdx) => {
                        const mObj = members.find(
                          (m) => m.driverId === e.driverId
                        )
                        const label = mObj
                          ? buildMemberTrackDriverId(mObj, eIdx)
                          : e.displayName
                        return (
                          <div
                            key={e.driverId}
                            className="flex items-center justify-between text-[10px] font-mono text-white/90 gap-1"
                          >
                            <span className="truncate">
                              P{e.gridPosInFinal}. {label}
                            </span>
                            <span className="text-[#38BDF8] shrink-0">
                              {formatMsToLapText(e.bestLapMs) || 'DNS'}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {uploadMode === 'RACE' &&
            finalsSplitGroups.length === 0 &&
            !loadingEventState && (
              <div className="w-full bg-[#14191E] border border-[#2A323B] rounded-2xl px-3.5 py-2.5 flex items-center gap-2 text-[11px] text-[#8A99AD]">
                <AlertTriangle className="w-4 h-4 text-[#FF6B00] shrink-0" />
                <span>
                  Upload <strong className="text-white">Qualification</strong>{' '}
                  results first to generate and export the Final starting grid
                  for the track owner.
                </span>
              </div>
            )}

          {/* Hidden File Inputs */}
          <input
            ref={csvInputRef}
            type="file"
            accept=".csv,text/csv"
            multiple
            onChange={handleCsvFileSelected}
            className="hidden"
          />
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePhotoFileSelected}
            className="hidden"
          />

          {/* Two Big Action Cards Matching Wireframe 4 (when no rows loaded yet, full-height cards; compact pills once rows are loaded) */}
          {parsedRows.length === 0 && !photoPreviewUrl ? (
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="w-full bg-[#14191E] hover:bg-[#192026] border-2 border-[#FF6B00]/80 hover:border-[#FF6B00] active:scale-[0.99] transition-all rounded-3xl h-36 p-5 flex flex-col items-center justify-center gap-2 shadow-lg cursor-pointer"
              >
                <FileSpreadsheet className="w-8 h-8 text-[#FF6B00]" />
                <span className="font-display font-extrabold text-2xl tracking-wider text-[#FF6B00] uppercase">
                  ADD CSV
                </span>
                <span className="text-[11px] text-[#8A99AD]">
                  Select one or multiple SpeedHive CSV files
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadUploadTemplateCsv}
                className="w-full bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] hover:border-[#38BDF8]/70 active:scale-[0.99] transition-all rounded-3xl h-32 p-5 flex flex-col items-center justify-center text-center gap-1.5 shadow-lg cursor-pointer"
              >
                <Download className="w-6 h-6 text-[#38BDF8]" />
                <span className="font-display font-extrabold text-lg sm:text-xl tracking-wider text-[#FF6B00] uppercase leading-tight">
                  DOWNLOAD CSV FOR DATA UPLOAD
                </span>
                <span className="text-[11px] text-[#8A99AD]">
                  Pre-filled SpeedHive template with Driver IDs
                </span>
              </button>

              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="w-full bg-[#14191E] hover:bg-[#222930] border border-[#38BDF8]/50 hover:border-[#38BDF8] active:scale-[0.99] transition-all rounded-full h-10 px-5 flex items-center justify-center gap-2 cursor-pointer"
              >
                <Camera className="w-4 h-4 text-[#38BDF8]" />
                <span className="font-display font-extrabold text-xs sm:text-sm tracking-wider text-[#38BDF8] uppercase">
                  {isScanningPhoto
                    ? 'SCANNING PRINTED SHEET...'
                    : 'SCAN PRINTED SHEET (PHOTO)'}
                </span>
              </button>
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => csvInputRef.current?.click()}
                className="w-full bg-[#14191E] hover:bg-[#222930] border-2 border-[#FF6B00]/80 hover:border-[#FF6B00] rounded-full h-11 px-5 flex items-center justify-center gap-2 shadow-md cursor-pointer"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#FF6B00]" />
                <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-[#FF6B00] uppercase truncate">
                  ADD MORE CSV ({uploadedFileNames.length} FILE
                  {uploadedFileNames.length === 1 ? '' : 'S'} LOADED)
                </span>
              </button>
            </div>
          )}

          {/* Auto-Sorted Validation & Driver Matching Table */}
          {(parsedRows.length > 0 || photoPreviewUrl) && (
            <div className="w-full bg-[#14191E] border-2 border-[#FF6B00]/60 rounded-3xl p-3 flex flex-col gap-2.5">
              <div className="flex items-center justify-between border-b border-[#2A323B] pb-2">
                <div className="flex flex-col">
                  <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase">
                    AUTO-SORTED {uploadMode} RESULTS ({parsedRows.length}{' '}
                    RACERS)
                  </span>
                  <span className="text-[10px] text-[#8A99AD]">
                    Verify driver matches & times before uploading
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedRows([])
                      setUploadedFileNames([])
                      setParseWarnings([])
                      setPhotoPreviewUrl(null)
                    }}
                    className="px-2 py-1 rounded-full bg-[#1C2228] border border-[#2A323B] text-[10px] font-extrabold uppercase text-[#8A99AD] hover:text-white cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBlankRow}
                    className="px-2.5 py-1 rounded-full bg-[#1C2228] hover:bg-[#252D35] border border-[#2A323B] text-[10px] font-extrabold uppercase tracking-wider text-[#FF6B00] flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Row
                  </button>
                </div>
              </div>

              {photoPreviewUrl && (
                <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl p-2 flex flex-col items-center gap-1">
                  <img
                    src={photoPreviewUrl}
                    alt="Printed Timing Sheet"
                    className="w-full max-h-40 object-contain rounded-xl"
                  />
                </div>
              )}

              {parseWarnings.length > 0 && (
                <div className="flex flex-col gap-1 bg-[#FF6B00]/10 border border-[#FF6B00]/40 rounded-2xl p-2.5">
                  {parseWarnings.map((w, idx) => (
                    <div
                      key={idx}
                      className="flex items-start gap-1.5 text-[11px] text-[#FF6B00] font-semibold"
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col gap-2 max-h-60 overflow-y-auto pr-0.5">
                {parsedRows.map((row, idx) => {
                  const isMatched = Boolean(row.matchedDriverId)
                  const projectedFinalLetter = String.fromCharCode(
                    65 + Math.min(25, Math.floor(idx / parsedAvailableKarts))
                  )

                  return (
                    <div
                      key={row.rowId}
                      className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl p-2.5 flex flex-col gap-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <span className="w-6 h-6 rounded-full bg-[#14191E] border border-[#FF6B00]/60 font-display font-extrabold text-xs text-[#FF6B00] flex items-center justify-center shrink-0">
                            {idx + 1}
                          </span>
                          <input
                            type="text"
                            value={row.rawCompetitorName}
                            onChange={(e) =>
                              handleUpdateRow(row.rowId, {
                                rawCompetitorName: e.target.value,
                              })
                            }
                            placeholder="Track Driver ID (e.g. E.Adlers - 33)"
                            className="bg-transparent font-mono font-bold text-xs text-white focus:outline-none border-b border-transparent focus:border-[#FF6B00] truncate"
                          />
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {uploadMode === 'QUALY' ? (
                            <span className="text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[#38BDF8]">
                              → FINAL {projectedFinalLetter}
                            </span>
                          ) : (
                            <span
                              className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${getQualyBadgeClass(
                                resolveFinalLetterForRow(row)
                              )}`}
                            >
                              FINAL {resolveFinalLetterForRow(row)}
                            </span>
                          )}
                          <select
                            value={row.status}
                            onChange={(e) =>
                              handleUpdateRow(row.rowId, {
                                status: e.target.value as SessionResultStatus,
                              })
                            }
                            className="bg-[#14191E] border border-[#2A323B] rounded-full px-2 py-0.5 text-[10px] font-extrabold uppercase text-[#FF6B00] focus:outline-none cursor-pointer"
                          >
                            <option value="FIN">FIN</option>
                            <option value="DNF">DNF</option>
                            <option value="DNS">DNS</option>
                            <option value="DSQ">DSQ</option>
                          </select>
                          <button
                            type="button"
                            onClick={() => handleRemoveRow(row.rowId)}
                            title="Remove row"
                            className="text-[#8A99AD] hover:text-red-400 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full shrink-0 ${
                            isMatched
                              ? 'bg-[#22C55E]/15 text-[#22C55E] border border-[#22C55E]/40'
                              : 'bg-[#FF6B00]/15 text-[#FF6B00] border border-[#FF6B00]/40'
                          }`}
                        >
                          {isMatched ? 'MATCHED' : 'GUEST / NEW'}
                        </span>
                        <select
                          value={row.matchedDriverId || ''}
                          onChange={(e) =>
                            handleUpdateRow(row.rowId, {
                              matchedDriverId: e.target.value || null,
                            })
                          }
                          className="w-full bg-[#14191E] border border-[#2A323B] rounded-xl px-2.5 py-1 text-xs font-bold text-white focus:outline-none focus:border-[#FF6B00] cursor-pointer"
                        >
                          <option value="">
                            + Auto-Create / Guest (
                            {row.rawCompetitorName || 'Driver'})
                          </option>
                          {members.map((m, mIdx) => (
                            <option key={m.driverId} value={m.driverId}>
                              {buildMemberTrackDriverId(m, mIdx)} (
                              {`${m.firstName} ${m.surname}`.trim() ||
                                m.displayName}
                              )
                            </option>
                          ))}
                        </select>
                      </div>

                      <div
                        className={`grid gap-2 ${
                          uploadMode === 'RACE' ? 'grid-cols-3' : 'grid-cols-2'
                        }`}
                      >
                        <div className="bg-[#14191E] border border-[#2A323B] rounded-xl px-2.5 py-1 flex items-center justify-between">
                          <span className="text-[9px] font-bold uppercase text-[#8A99AD]">
                            Laps:
                          </span>
                          <input
                            type="number"
                            value={row.laps ?? ''}
                            onChange={(e) =>
                              handleUpdateRow(row.rowId, {
                                laps:
                                  e.target.value === ''
                                    ? null
                                    : parseInt(e.target.value, 10),
                              })
                            }
                            placeholder="-"
                            className="w-10 bg-transparent text-right font-mono font-bold text-xs text-white focus:outline-none"
                          />
                        </div>

                        <div className="bg-[#14191E] border border-[#2A323B] rounded-xl px-2.5 py-1 flex items-center justify-between">
                          <span className="text-[9px] font-bold uppercase text-[#8A99AD]">
                            Best Lap:
                          </span>
                          <input
                            type="text"
                            value={row.bestLapText}
                            onChange={(e) =>
                              handleUpdateRow(row.rowId, {
                                bestLapText: e.target.value,
                              })
                            }
                            placeholder="53.378"
                            className="w-16 bg-transparent text-right font-mono font-bold text-xs text-[#38BDF8] focus:outline-none"
                          />
                        </div>

                        {uploadMode === 'RACE' && (
                          <div className="bg-[#14191E] border border-[#2A323B] rounded-xl px-2.5 py-1 flex items-center justify-between">
                            <span className="text-[9px] font-bold uppercase text-[#8A99AD]">
                              Total:
                            </span>
                            <input
                              type="text"
                              value={row.totalTimeText}
                              onChange={(e) =>
                                handleUpdateRow(row.rowId, {
                                  totalTimeText: e.target.value,
                                })
                              }
                              placeholder="08:03.900"
                              className="w-20 bg-transparent text-right font-mono font-bold text-xs text-[#FF6B00] focus:outline-none"
                            />
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {loadingEventState && (
            <span className="text-[11px] text-center text-[#8A99AD]">
              Syncing race session status...
            </span>
          )}

          {successMsg && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-2 bg-[#22C55E]/15 border border-[#22C55E]/50 rounded-2xl p-3 text-xs text-[#22C55E] font-bold">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{successMsg}</span>
              </div>

              {uploadMode === 'QUALY' && finalsSplitGroups.length > 0 && (
                <button
                  type="button"
                  onClick={handleExportFinalGridCsv}
                  className="w-full rounded-full h-11 px-5 bg-[#FF6B00] hover:bg-[#ff7b1a] active:scale-[0.99] transition-all flex items-center justify-center gap-2 shadow-lg shadow-[#FF6B00]/25 cursor-pointer"
                >
                  <Download className="w-4 h-4 text-black stroke-[2.5]" />
                  <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-black uppercase">
                    EXPORT FINAL GRID (FINAL A
                    {finalsSplitGroups.length > 1
                      ? `–${finalsSplitGroups[finalsSplitGroups.length - 1].letter}`
                      : ''}
                    ) FOR TRACK OWNER
                  </span>
                </button>
              )}

              {uploadMode === 'QUALY' && finalExportMsg && (
                <div className="flex items-center gap-1.5 bg-[#38BDF8]/15 border border-[#38BDF8]/40 rounded-xl px-3 py-2 text-[11px] text-[#38BDF8] font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>{finalExportMsg}</span>
                </div>
              )}
            </div>
          )}

          {errorMsg && (
            <p className="text-xs font-bold text-red-400 text-center">
              {errorMsg}
            </p>
          )}
        </div>

        {/* Bottom CANCEL & UPLOAD RESULT Cards */}
        <div className="grid grid-cols-2 gap-3.5 w-full pt-1">
          <button
            type="button"
            onClick={() =>
              setStep(
                uploadMode === 'QUALY' ? 'qualy-randomizer' : 'select-session'
              )
            }
            className="bg-[#14191E] hover:bg-[#192026] border border-[#2A323B] hover:border-red-500/50 active:scale-[0.98] transition-all rounded-3xl h-28 p-4 flex flex-col items-center justify-center shadow-lg cursor-pointer"
          >
            <span className="font-display font-extrabold text-2xl tracking-wider text-[#EF4444] uppercase">
              CANCEL
            </span>
          </button>

          <button
            type="button"
            disabled={isPublishing || parsedRows.length === 0}
            onClick={handleConfirmUploadResult}
            className="bg-[#14191E] hover:bg-[#192026] border border-[#FF6B00]/70 hover:border-[#FF6B00] active:scale-[0.98] transition-all rounded-3xl h-28 p-4 flex flex-col items-center justify-center text-center gap-1 shadow-lg cursor-pointer disabled:opacity-40"
          >
            <Sparkles className="w-5 h-5 text-[#FF6B00]" />
            <span className="font-display font-extrabold text-xl tracking-wider text-[#FF6B00] uppercase leading-tight">
              {isPublishing ? 'UPLOADING...' : 'UPLOAD RESULT'}
            </span>
          </button>
        </div>
      </div>
    </div>
  )
}
