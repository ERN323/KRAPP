import { LeagueMemberItem } from './leaguesRepo'

export type SessionResultStatus = 'FIN' | 'DNF' | 'DNS' | 'DSQ'

export interface ParsedSessionRow {
  rowId: string
  posInSession: number | null
  startNumber: string
  rawCompetitorName: string
  matchedDriverId: string | null // UUID of league member, or null for "+ Auto-Create / Guest"
  className: string
  status: SessionResultStatus
  laps: number | null
  totalTimeText: string
  totalTimeMs: number | null
  diffText: string
  gapMs: number | null
  gapLaps: number | null
  bestLapText: string
  bestLapMs: number | null
  secondBestLapText: string
  secondBestLapMs: number | null
  bestLapNo: number | null
  bestSpeedKmh: number | null
  raw: Record<string, string>
}

export interface ParsedSpeedhiveResult {
  detectedKind: 'QUALI' | 'FINAL'
  headers: string[]
  rows: ParsedSessionRow[]
  warnings: string[]
}

const HEADER_MAP: Record<string, string> = {
  pos: 'pos',
  position: 'pos',
  'start number': 'start_number',
  'kart': 'start_number',
  'no.': 'start_number',
  'number': 'start_number',
  competitor: 'competitor',
  'driver id': 'competitor',
  name: 'competitor',
  driver: 'competitor',
  class: 'class_',
  'total time': 'total_time',
  time: 'total_time',
  diff: 'diff',
  gap: 'diff',
  laps: 'laps',
  'best lap': 'best_lap',
  'best time': 'best_lap',
  '2nd best lap': 'second_best_lap',
  'second best lap': 'second_best_lap',
  'best lap no.': 'best_lap_no',
  'best lap no': 'best_lap_no',
  'best speed': 'best_speed',
}

const NULL_TOKENS = new Set(['', '-', '--', 'n/a'])
const STATUS_WORDS: Record<string, SessionResultStatus> = {
  DNF: 'DNF',
  NC: 'DNF',
  DNS: 'DNS',
  DSQ: 'DSQ',
  DQ: 'DSQ',
  DISQ: 'DSQ',
}
const MPH_TO_KMH = 1.609344

export function normalizeTextForMatch(str: string): string {
  return (str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

export function parseTimeMs(text?: string | null): {
  ms: number | null
  decimals: number | null
} {
  const t = (text || '').trim().replace(/^\+/, '').replace(',', '.')
  if (NULL_TOKENS.has(t.toLowerCase())) {
    return { ms: null, decimals: null }
  }
  const parts = t.split(':')
  if (parts.length > 3) {
    return { ms: null, decimals: null }
  }
  const secPart = parts[parts.length - 1]
  const secNum = parseFloat(secPart)
  if (Number.isNaN(secNum)) {
    return { ms: null, decimals: null }
  }
  const decimals = secPart.includes('.')
    ? secPart.split('.')[1]?.length ?? 0
    : 0
  const minutes =
    parts.length >= 2 ? parseInt(parts[parts.length - 2], 10) || 0 : 0
  const hours = parts.length === 3 ? parseInt(parts[0], 10) || 0 : 0
  const ms = Math.round((hours * 3600 + minutes * 60 + secNum) * 1000)
  if (ms <= 0) {
    return { ms: null, decimals: null }
  }
  return { ms, decimals }
}

export function formatMsToLapText(ms?: number | null): string {
  if (!ms || ms <= 0) return ''
  const minutes = Math.floor(ms / 60000)
  const remSec = (ms % 60000) / 1000
  if (minutes > 0) {
    const secStr = remSec < 10 ? `0${remSec.toFixed(3)}` : remSec.toFixed(3)
    return `${minutes}:${secStr}`
  }
  return remSec.toFixed(3)
}

export function formatMsToTotalText(ms?: number | null): string {
  if (!ms || ms <= 0) return ''
  const minutes = Math.floor(ms / 60000)
  const remSec = (ms % 60000) / 1000
  const minStr = String(minutes).padStart(2, '0')
  const secStr = remSec < 10 ? `0${remSec.toFixed(3)}` : remSec.toFixed(3)
  return `${minStr}:${secStr}`
}

export function parseDiffValue(text?: string | null): {
  gapMs: number | null
  gapLaps: number | null
  statusWord: SessionResultStatus | null
} {
  const t = (text || '').trim()
  const upper = t.toUpperCase()
  if (STATUS_WORDS[upper]) {
    return { gapMs: null, gapLaps: null, statusWord: STATUS_WORDS[upper] }
  }
  const lapMatch = t.match(/^\+?(\d+)\s*laps?$/i)
  if (lapMatch) {
    return {
      gapMs: null,
      gapLaps: parseInt(lapMatch[1], 10),
      statusWord: null,
    }
  }
  if (NULL_TOKENS.has(t.toLowerCase())) {
    return { gapMs: null, gapLaps: null, statusWord: null }
  }
  const t2 = t.replace(/^\+/, '').replace(',', '.')
  if (/^0+(\.0+)?$/.test(t2)) {
    return { gapMs: 0, gapLaps: null, statusWord: null }
  }
  const { ms } = parseTimeMs(t2)
  return { gapMs: ms, gapLaps: null, statusWord: null }
}

export function parseSpeedKmh(text?: string | null): number | null {
  const t = (text || '').trim()
  if (NULL_TOKENS.has(t.toLowerCase())) return null
  const m = t.match(/^([\d.,]+)\s*(km\/h|kph|mph)?$/i)
  if (!m) return null
  let val = parseFloat(m[1].replace(',', '.'))
  if (Number.isNaN(val) || val <= 0) return null
  if ((m[2] || '').toLowerCase() === 'mph') {
    val *= MPH_TO_KMH
  }
  return Math.round(val * 1000) / 1000
}

function parseCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur.trim())
      cur = ''
    } else {
      cur += ch
    }
  }
  out.push(cur.trim())
  return out
}

export function buildMemberTrackDriverId(
  member: LeagueMemberItem,
  idx = 0
): string {
  let first = (member.firstName || '').trim()
  let last = (member.surname || '').trim()
  const num = (member.driverNumber || '').trim() || String(idx + 1)

  if (!first && !last) {
    const rawDisplay = (
      member.displayName || member.handle.replace(/^@/, '')
    ).trim()

    // If displayName is already in Track Driver ID format (e.g. "G.Racer36 - 40" or "E.Adlers - 33"), keep it intact!
    if (/^[^\s.]+\.[^\s-]+\s*-\s*\d+$/i.test(rawDisplay)) {
      return rawDisplay.replace(/\s*-\s*/, ' - ')
    }

    // Strip any trailing " - <number>" before splitting into first/last name
    const withoutNum = rawDisplay.replace(/\s*-\s*\d+\s*$/, '').trim()
    if (/^[^\s.]+\.[^\s]+$/i.test(withoutNum)) {
      return `${withoutNum} - ${num}`
    }

    const parts = withoutNum.split(/\s+/).filter(Boolean)
    first = parts[0] || 'Driver'
    last = parts.slice(1).join(' ')
  }

  if (first && last) {
    const capLast = last.charAt(0).toUpperCase() + last.slice(1)
    return `${first.charAt(0).toUpperCase()}.${capLast} - ${num}`
  }
  return `${first || last || 'Driver'} - ${num}`
}

export function matchCompetitorToLeagueMember(
  rawCompetitor: string,
  startNumber: string | null,
  members: LeagueMemberItem[],
  aliases: { aliasNorm: string; driverId: string }[] = []
): string | null {
  const cleanRaw = (rawCompetitor || '').trim()
  if (!cleanRaw) return null

  const normComp = normalizeTextForMatch(cleanRaw)
  const lowerCollapsed = cleanRaw.toLowerCase().replace(/\s+/g, ' ').trim()

  // 1. Check saved `driver_aliases` first
  const aliasHit = aliases.find(
    (a) =>
      a.aliasNorm === lowerCollapsed ||
      normalizeTextForMatch(a.aliasNorm) === normComp
  )
  if (aliasHit && members.some((m) => m.driverId === aliasHit.driverId)) {
    return aliasHit.driverId
  }

  // 2. Exact match on Track `Driver ID` ("E.Adlers - 33") or full name + number
  for (let i = 0; i < members.length; i++) {
    const m = members[i]
    const trackId = buildMemberTrackDriverId(m, i)
    if (normalizeTextForMatch(trackId) === normComp) {
      return m.driverId
    }
    const fullName = `${m.firstName} ${m.surname}`.trim() || m.displayName
    const fullWithNum = `${fullName} ${m.driverNumber}`.trim()
    if (
      normalizeTextForMatch(fullName) === normComp ||
      normalizeTextForMatch(fullWithNum) === normComp ||
      normalizeTextForMatch(m.displayName) === normComp ||
      normalizeTextForMatch(m.handle.replace(/^@/, '')) === normComp
    ) {
      return m.driverId
    }
  }

  // 3. Parse pattern like "E.Adlers - 33" or "E. Adlers 33" (Initial + Surname + Number)
  for (let i = 0; i < members.length; i++) {
    const m = members[i]
    const mFirst = normalizeTextForMatch(m.firstName)
    const mLast = normalizeTextForMatch(m.surname)
    const mNum = (m.driverNumber || '').trim()

    if (mLast && normComp.includes(mLast)) {
      if (!mNum || normComp.includes(mNum) || startNumber === mNum) {
        return m.driverId
      }
      if (mFirst && normComp.startsWith(mFirst.charAt(0))) {
        return m.driverId
      }
    }
  }

  // 4. Match by driver number if unique in the league and mentioned in the competitor string
  for (const m of members) {
    const mNum = (m.driverNumber || '').trim()
    if (mNum && mNum.length >= 1) {
      const trailingNumMatch = cleanRaw.match(/-\s*(\d+)\s*$/)
      if (trailingNumMatch && trailingNumMatch[1] === mNum) {
        return m.driverId
      }
    }
  }

  return null
}

export function decodeCsvFileBuffer(buf: ArrayBuffer): string {
  try {
    const utf8 = new TextDecoder('utf-8', { fatal: true }).decode(buf)
    return utf8
  } catch {
    try {
      return new TextDecoder('windows-1257').decode(buf)
    } catch {
      return new TextDecoder('utf-8').decode(buf)
    }
  }
}

export function parseSpeedhiveCsvText(
  csvText: string,
  members: LeagueMemberItem[],
  aliases: { aliasNorm: string; driverId: string }[] = [],
  expectedKind?: 'QUALI' | 'FINAL'
): ParsedSpeedhiveResult {
  const warnings: string[] = []
  const cleanText = csvText.replace(/^\uFEFF/, '')
  const lines = cleanText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

  if (lines.length === 0) {
    throw new Error('The CSV file is empty.')
  }

  // Detect delimiter (',' vs ';' vs '\t')
  const firstLine = lines[0]
  const commaCount = (firstLine.match(/,/g) || []).length
  const semiCount = (firstLine.match(/;/g) || []).length
  const tabCount = (firstLine.match(/\t/g) || []).length
  const delimiter =
    semiCount > commaCount && semiCount >= tabCount
      ? ';'
      : tabCount > commaCount
        ? '\t'
        : ','

  const headers = parseCsvLine(lines[0], delimiter)
  const colIndex: Record<string, number> = {}
  headers.forEach((h, idx) => {
    const canon = HEADER_MAP[h.toLowerCase().trim()]
    if (canon && colIndex[canon] === undefined) {
      colIndex[canon] = idx
    }
  })

  if (colIndex.competitor === undefined) {
    throw new Error(
      `Missing "Competitor" (or "Driver ID") column. Found headers: ${headers.join(', ')}`
    )
  }

  const detectedKind: 'QUALI' | 'FINAL' =
    colIndex.total_time !== undefined ? 'FINAL' : 'QUALI'

  if (expectedKind && expectedKind !== detectedKind) {
    warnings.push(
      `Selected ${expectedKind === 'QUALI' ? 'QUALY' : 'RACE'} mode, but CSV headers look like ${
        detectedKind === 'QUALI' ? 'Qualifying (no Total Time column)' : 'Race Final (has Total Time column)'
      }.`
    )
  }

  const rows: ParsedSessionRow[] = []
  let minTotalDec: number | null = null

  for (let i = 1; i < lines.length; i++) {
    const cells = parseCsvLine(lines[i], delimiter)
    if (cells.every((c) => !c.trim())) continue

    const getCell = (canon: string): string => {
      const idx = colIndex[canon]
      return idx !== undefined && idx < cells.length ? cells[idx].trim() : ''
    }

    const posRaw = getCell('pos')
    const statusFromPos = STATUS_WORDS[posRaw.toUpperCase()] || null
    const parsedPos = statusFromPos
      ? null
      : parseInt(posRaw, 10) || rows.length + 1

    const startNumber = getCell('start_number')
    const rawCompetitorName = getCell('competitor') || `Driver ${rows.length + 1}`
    const className = getCell('class_')
    const lapsRaw = getCell('laps')
    const laps = NULL_TOKENS.has(lapsRaw.toLowerCase())
      ? null
      : parseInt(lapsRaw, 10)

    const { ms: totalTimeMs, decimals: totalDec } = parseTimeMs(
      getCell('total_time')
    )
    if (totalDec !== null) {
      minTotalDec =
        minTotalDec === null ? totalDec : Math.min(minTotalDec, totalDec)
    }

    const diffRaw = getCell('diff')
    const { gapMs, gapLaps, statusWord: diffStatus } = parseDiffValue(diffRaw)

    const { ms: bestLapMs } = parseTimeMs(getCell('best_lap'))
    const { ms: secondBestLapMs } = parseTimeMs(getCell('second_best_lap'))
    const bestLapNoRaw = getCell('best_lap_no')
    const bestLapNo = NULL_TOKENS.has(bestLapNoRaw.toLowerCase())
      ? null
      : parseInt(bestLapNoRaw, 10) || null
    const bestSpeedKmh = parseSpeedKmh(getCell('best_speed'))

    const status: SessionResultStatus =
      statusFromPos ||
      diffStatus ||
      (!laps || laps <= 0 ? 'DNS' : 'FIN')

    const matchedDriverId = matchCompetitorToLeagueMember(
      rawCompetitorName,
      startNumber || null,
      members,
      aliases
    )

    const matchedMemberIdx = matchedDriverId
      ? members.findIndex((m) => m.driverId === matchedDriverId)
      : -1
    const cleanCompetitorName =
      matchedMemberIdx >= 0 && /[?\uFFFD]/.test(rawCompetitorName)
        ? buildMemberTrackDriverId(members[matchedMemberIdx], matchedMemberIdx)
        : rawCompetitorName

    const rawMap: Record<string, string> = {}
    headers.forEach((h, hIdx) => {
      rawMap[h] = cells[hIdx] ?? ''
    })

    rows.push({
      rowId: `row-${i}-${Math.random().toString(36).slice(2, 7)}`,
      posInSession: parsedPos,
      startNumber,
      rawCompetitorName: cleanCompetitorName,
      matchedDriverId,
      className,
      status,
      laps: Number.isNaN(laps as number) ? null : laps,
      totalTimeText: formatMsToTotalText(totalTimeMs) || getCell('total_time'),
      totalTimeMs,
      diffText: diffRaw,
      gapMs: status === 'DNS' ? null : gapMs,
      gapLaps: status === 'DNS' ? null : gapLaps,
      bestLapText: formatMsToLapText(bestLapMs) || getCell('best_lap'),
      bestLapMs,
      secondBestLapText:
        formatMsToLapText(secondBestLapMs) || getCell('second_best_lap'),
      secondBestLapMs,
      bestLapNo,
      bestSpeedKmh,
      raw: rawMap,
    })
  }

  if (minTotalDec !== null && minTotalDec < 3) {
    warnings.push(
      `Total Time has only ${minTotalDec} decimal place(s) — file may have been re-saved in Excel.`
    )
  }

  const unmatchedCount = rows.filter((r) => !r.matchedDriverId).length
  if (unmatchedCount > 0) {
    warnings.push(
      `${unmatchedCount} row(s) did not match an existing league member automatically. Pick a member in the dropdown or leave as Guest Driver.`
    )
  }

  return {
    detectedKind,
    headers,
    rows,
    warnings,
  }
}

// Divide racers randomly into equal-sized Qualy heats where no heat exceeds maxKartsPerHeat
export interface QualyHeatGroup {
  batchNo: number
  racers: LeagueMemberItem[]
}

export interface ManualGuestRacer {
  id: string
  firstName: string
  surname: string
  driverNumber: string
  teamName: string
}

export function buildGuestTrackDriverId(
  guest: ManualGuestRacer,
  fallbackNum: number
): string {
  const first = (guest.firstName || '').trim()
  const last = (guest.surname || '').trim()
  const num = (guest.driverNumber || '').trim() || String(fallbackNum)
  if (first && last) {
    const capLast = last.charAt(0).toUpperCase() + last.slice(1)
    return `${first.charAt(0).toUpperCase()}.${capLast} - ${num}`
  }
  return `${first || last || 'Guest'} - ${num}`
}

export interface RandomizedQualySlot {
  slotId: string
  driverId: string | null
  displayName: string
  firstName: string
  surname: string
  driverNumber: string
  teamName: string
  trackDriverId: string
  qualyLetter: string // 'A', 'B', 'C', ...
  gridPos: number
  isGuestSlot: boolean
}

export function getQualyGroupLabel(index: number): string {
  // 0 -> 'A', 1 -> 'B', ..., 25 -> 'Z', 26 -> 'AA'
  if (index < 26) {
    return String.fromCharCode(65 + index)
  }
  const first = String.fromCharCode(65 + Math.floor(index / 26) - 1)
  const second = String.fromCharCode(65 + (index % 26))
  return `${first}${second}`
}

export function generateQualyOrderSlots(
  selectedMembers: LeagueMemberItem[],
  manualGuests: ManualGuestRacer[],
  availableKartCount: number,
  teamLookup: (driverId: string) => string
): RandomizedQualySlot[] {
  const safeKarts = Math.max(1, Math.floor(availableKartCount || 12))

  // Build exact pool from selected participating league members + manually added Guest Racers
  const pool: Omit<RandomizedQualySlot, 'qualyLetter' | 'gridPos'>[] = []

  selectedMembers.forEach((m, idx) => {
    const fullName =
      `${m.firstName} ${m.surname}`.trim() ||
      m.displayName ||
      m.handle.replace(/^@/, '')
    pool.push({
      slotId: `member-${m.driverId}`,
      driverId: m.driverId,
      displayName: fullName,
      firstName: m.firstName || fullName.split(/\s+/)[0] || 'Driver',
      surname: m.surname || fullName.split(/\s+/).slice(1).join(' '),
      driverNumber: (m.driverNumber || '').trim() || String(idx + 1),
      teamName: m.teamName || teamLookup(m.driverId) || '',
      trackDriverId: buildMemberTrackDriverId(m, idx),
      isGuestSlot: false,
    })
  })

  manualGuests.forEach((guest, gIdx) => {
    const fallbackNum = pool.length + 1
    const first = (guest.firstName || '').trim() || 'Guest'
    const last = (guest.surname || '').trim() || `Racer ${gIdx + 1}`
    const fullName = `${first} ${last}`.trim()
    const num = (guest.driverNumber || '').trim() || String(fallbackNum)
    pool.push({
      slotId: `guest-${guest.id}`,
      driverId: null,
      displayName: fullName,
      firstName: first,
      surname: last,
      driverNumber: num,
      teamName: (guest.teamName || '').trim(),
      trackDriverId: buildGuestTrackDriverId(
        { ...guest, firstName: first, surname: last, driverNumber: num },
        fallbackNum
      ),
      isGuestSlot: true,
    })
  })

  if (pool.length === 0) return []

  // Fisher-Yates shuffle
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = pool[i]
    pool[i] = pool[j]
    pool[j] = tmp
  }

  // Split into equal-sized heats (A, B, C...) so no heat exceeds availableKartCount
  const numHeats = Math.ceil(pool.length / safeKarts)
  const baseSize = Math.floor(pool.length / numHeats)
  const remainder = pool.length % numHeats

  const slots: RandomizedQualySlot[] = []
  let cursor = 0
  for (let h = 0; h < numHeats; h++) {
    const letter = getQualyGroupLabel(h)
    const count = baseSize + (h < remainder ? 1 : 0)
    for (let pos = 0; pos < count; pos++) {
      const entry = pool[cursor++]
      if (entry) {
        slots.push({
          ...entry,
          qualyLetter: letter,
          gridPos: pos + 1,
        })
      }
    }
  }

  return slots
}

export function generateRandomQualyHeats(
  racers: LeagueMemberItem[],
  maxKartsPerHeat: number
): QualyHeatGroup[] {
  const safeMax = Math.max(1, maxKartsPerHeat || 12)
  if (racers.length === 0) return []

  // Fisher-Yates shuffle
  const shuffled = [...racers]
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    const tmp = shuffled[i]
    shuffled[i] = shuffled[j]
    shuffled[j] = tmp
  }

  const numHeats = Math.ceil(shuffled.length / safeMax)
  const baseSize = Math.floor(shuffled.length / numHeats)
  const remainder = shuffled.length % numHeats

  const heats: QualyHeatGroup[] = []
  let cursor = 0
  for (let h = 0; h < numHeats; h++) {
    const count = baseSize + (h < remainder ? 1 : 0)
    heats.push({
      batchNo: h + 1,
      racers: shuffled.slice(cursor, cursor + count),
    })
    cursor += count
  }

  return heats
}

// Compute Alphabetical Finals Split (Final A, Final B, Final C...) from Combined Quali Leaderboard
export interface CombinedQualiEntry {
  driverId: string
  displayName: string
  firstName: string
  surname: string
  driverNumber: string
  bestLapMs: number | null
  secondBestLapMs: number | null
  splitPos: number
  isDsq: boolean
}

export interface FinalGroupSplit {
  letter: string
  entries: (CombinedQualiEntry & { gridPosInFinal: number })[]
}

export function computeAlphabeticalFinalsSplit(
  combinedQuali: CombinedQualiEntry[],
  maxKartsPerFinal: number
): FinalGroupSplit[] {
  const safeMax = Math.max(1, maxKartsPerFinal || 12)
  const eligible = combinedQuali.filter((q) => !q.isDsq)
  if (eligible.length === 0) return []

  const numFinals = Math.ceil(eligible.length / safeMax)
  const finals: FinalGroupSplit[] = []

  for (let f = 0; f < numFinals; f++) {
    const letter = getQualyGroupLabel(f) // 'A', 'B', 'C', 'D'...
    const slice = eligible.slice(f * safeMax, (f + 1) * safeMax)
    finals.push({
      letter,
      entries: slice.map((entry, idx) => ({
        ...entry,
        gridPosInFinal: idx + 1,
      })),
    })
  }

  return finals
}

export function exportFinalGridCsv(params: {
  raceName: string
  finalsGroups: FinalGroupSplit[]
  members: LeagueMemberItem[]
  teamLookup: (driverId: string) => string
}): { fileName: string; driverCount: number; finalCount: number } {
  const { raceName, finalsGroups, members, teamLookup } = params

  const escapeCsv = (val: string) => {
    const s = String(val ?? '')
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`
    }
    return s
  }

  const header =
    'Final Group,Grid Pos,Qualy Pos,Name,Surname,Number,Team,Driver ID,Qualy Best Lap'

  const rows: string[] = []
  let globalIdx = 0

  for (const grp of finalsGroups) {
    for (const entry of grp.entries) {
      const member = members.find((m) => m.driverId === entry.driverId)

      let firstName = (member?.firstName || entry.firstName || '').trim()
      let surname = (member?.surname || entry.surname || '').trim()
      const rawDisplay = (entry.displayName || member?.displayName || '').trim()

      // Fallback parsing if firstName/surname are empty (e.g. guest accounts)
      if (!firstName && !surname && rawDisplay) {
        const withoutNum = rawDisplay.replace(/\s*-\s*\d+\s*$/, '').trim()
        const dotMatch = withoutNum.match(/^([^\s.]+)\.(.+)$/)
        if (dotMatch) {
          firstName = dotMatch[1].trim()
          surname = dotMatch[2].trim()
        } else {
          const parts = withoutNum.split(/\s+/).filter(Boolean)
          firstName = parts[0] || rawDisplay
          surname = parts.slice(1).join(' ')
        }
      }

      const numFromDisplay = rawDisplay.match(/\s*-\s*(\d+)\s*$/)?.[1] || ''
      const driverNumber =
        (member?.driverNumber || entry.driverNumber || numFromDisplay || '').trim() ||
        String(globalIdx + 1)

      const teamName = (member?.teamName || teamLookup(entry.driverId) || '').trim()

      let trackDriverId: string
      if (member) {
        trackDriverId = buildMemberTrackDriverId(member, globalIdx)
      } else if (/^[^\s.]+\.[^\s-]+\s*-\s*\d+$/i.test(rawDisplay)) {
        trackDriverId = rawDisplay.replace(/\s*-\s*/, ' - ')
      } else if (firstName && surname) {
        const capLast = surname.charAt(0).toUpperCase() + surname.slice(1)
        trackDriverId = `${firstName.charAt(0).toUpperCase()}.${capLast} - ${driverNumber}`
      } else {
        trackDriverId = `${rawDisplay || 'Driver'} - ${driverNumber}`
      }

      const bestLapStr = formatMsToLapText(entry.bestLapMs) || 'DNS'

      rows.push(
        [
          escapeCsv(`Final ${grp.letter}`),
          escapeCsv(String(entry.gridPosInFinal)),
          escapeCsv(String(entry.splitPos)),
          escapeCsv(firstName),
          escapeCsv(surname),
          escapeCsv(driverNumber),
          escapeCsv(teamName),
          escapeCsv(trackDriverId),
          escapeCsv(bestLapStr),
        ].join(',')
      )
      globalIdx++
    }
  }

  const safeRaceSlug = raceName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const fileName = `${safeRaceSlug || 'race'}_final_grid.csv`

  const csv = '\uFEFF' + [header, ...rows].join('\r\n')
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)

  return {
    fileName,
    driverCount: rows.length,
    finalCount: finalsGroups.length,
  }
}
