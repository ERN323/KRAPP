import React, { useEffect, useMemo, useState } from 'react'
import {
  ChevronDown,
  Crown,
  Flag,
  Gauge,
  Medal,
  Search,
  Timer,
  Zap,
  AlertTriangle,
} from 'lucide-react'
import {
  League,
  LeagueRaceEvent,
  EventResultRow,
  EventResultsHeader,
  fetchEventResultsInSupabase,
} from '../lib/leaguesRepo'
import { formatMsToLapText, formatMsToTotalText } from '../lib/speedhiveParser'

type RaceTab = 'race' | 'quali'
type TagFilter = 'ALL' | 'heavyweight' | 'debitant'

interface RaceStandingsScreenProps {
  league: League
  race: LeagueRaceEvent
  onBack: () => void
}

// Same tag matching as the championship standings (LeagueStandingsScreen)
const isHeavyweightTag = (t: string) => {
  const clean = t.toLowerCase().trim()
  return clean === '#heavyweight' || clean === 'heavyweight' || clean.includes('95')
}
const isDebitantTag = (t: string) => t.toLowerCase().includes('debitant')

const lap = (ms: number | null | undefined) => formatMsToLapText(ms) || '—'
const total = (ms: number | null | undefined) => formatMsToTotalText(ms) || '—'
const plusSeconds = (ms: number) => `+${(ms / 1000).toFixed(3)}`
const lapsDownText = (n: number) => `+${n} LAP${n === 1 ? '' : 'S'}`

const getRankBadgeStyle = (rank: number | null) => {
  if (rank === 1)
    return 'bg-[#FACC15] text-black border-[#FEF08A] shadow-md shadow-[#FACC15]/25'
  if (rank === 2) return 'bg-[#E2E8F0] text-black border-white shadow-md'
  if (rank === 3) return 'bg-[#D97706] text-black border-[#F59E0B] shadow-md'
  return 'bg-[#14191E] text-[#8A99AD] border-[#2A323B]'
}

// Small label/value cell used inside the expanded driver panel
const StatCell: React.FC<{
  label: string
  value: React.ReactNode
  accent?: 'orange' | 'cyan' | 'purple' | 'red' | 'white'
}> = ({ label, value, accent = 'white' }) => {
  const color =
    accent === 'orange'
      ? 'text-[#FF6B00]'
      : accent === 'cyan'
        ? 'text-[#38BDF8]'
        : accent === 'purple'
          ? 'text-[#A855F7]'
          : accent === 'red'
            ? 'text-red-400'
            : 'text-white'
  return (
    <div className="bg-[#1C2228] border border-[#2A323B] rounded-xl px-2.5 py-1.5 flex flex-col min-w-0">
      <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#8A99AD] truncate">
        {label}
      </span>
      <span className={`font-mono font-bold text-xs truncate ${color}`}>{value}</span>
    </div>
  )
}

export const RaceStandingsScreen: React.FC<RaceStandingsScreenProps> = ({
  league,
  race,
  onBack,
}) => {
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState('')
  const [header, setHeader] = useState<EventResultsHeader | null>(null)
  const [rows, setRows] = useState<EventResultRow[]>([])
  const [tab, setTab] = useState<RaceTab>('race')
  const [tagFilter, setTagFilter] = useState<TagFilter>('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setErrorMsg('')
    fetchEventResultsInSupabase(race.id)
      .then((res) => {
        if (!active) return
        setHeader(res.event)
        setRows(res.rows)
      })
      .catch((err: unknown) => {
        if (!active) return
        setErrorMsg(
          err instanceof Error ? err.message : 'Could not load race results'
        )
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [race.id])

  // Reference times per final (winner's adjusted time & laps) for the gap column
  const finalLeaders = useMemo(() => {
    const map = new Map<string, { timeMs: number | null; laps: number | null }>()
    rows.forEach((r) => {
      if (r.finalLetter && r.posInFinal === 1) {
        map.set(r.finalLetter, {
          timeMs: r.adjustedTimeMs ?? r.totalTimeMs,
          laps: r.laps,
        })
      }
    })
    return map
  }, [rows])

  const gapToFinalWinner = (r: EventResultRow): string => {
    if (r.isDsq) return 'DSQ'
    if (r.status === 'DNS') return 'DNS'
    if (r.status === 'DNF') return 'DNF'
    if (r.posInFinal === 1) return 'WINNER'
    const leader = r.finalLetter ? finalLeaders.get(r.finalLetter) : undefined
    if (leader && leader.laps != null && r.laps != null && r.laps < leader.laps) {
      return lapsDownText(leader.laps - r.laps)
    }
    const mine = r.adjustedTimeMs ?? r.totalTimeMs
    if (leader?.timeMs != null && mine != null) return plusSeconds(mine - leader.timeMs)
    return r.diffText || '—'
  }

  const fastestLapRow = rows.find((r) => r.hasFastestLap) || null
  const poleRow = rows.find((r) => r.hasPole) || null
  const finalsCount = new Set(rows.map((r) => r.finalLetter).filter(Boolean)).size

  const hasHeavy = rows.some((r) => r.tags.some(isHeavyweightTag))
  const hasDebitant = rows.some((r) => r.tags.some(isDebitantTag))

  // 1. Tag filter, 2. sort for the active tab, 3. category rank, 4. search
  const visibleRows = useMemo(() => {
    const tagged = rows.filter((r) =>
      tagFilter === 'heavyweight'
        ? r.tags.some(isHeavyweightTag)
        : tagFilter === 'debitant'
          ? r.tags.some(isDebitantTag)
          : true
    )

    const sorted = [...tagged].sort((a, b) =>
      tab === 'race'
        ? (a.overallPos ?? 9999) - (b.overallPos ?? 9999) ||
          (a.qualiPos ?? 9999) - (b.qualiPos ?? 9999)
        : (a.qualiPos ?? 9999) - (b.qualiPos ?? 9999) ||
          a.displayName.localeCompare(b.displayName)
    )

    // Rank among the shown (tagged) drivers; unclassified drivers get no rank
    let counter = 0
    const ranked = sorted.map((r) => {
      const classified = tab === 'race' ? r.overallPos != null : r.qualiPos != null
      return { row: r, categoryRank: classified ? ++counter : null }
    })

    const q = searchQuery.trim().toLowerCase()
    return q
      ? ranked.filter(
          ({ row }) =>
            row.displayName.toLowerCase().includes(q) ||
            row.driverNumber.toLowerCase().includes(q) ||
            (row.teamName || '').toLowerCase().includes(q)
        )
      : ranked
  }, [rows, tab, tagFilter, searchQuery])

  const isFiltered = tagFilter !== 'ALL'
  const podium = visibleRows.filter((v) => v.categoryRank != null).slice(0, 3)

  // Group race tab into FINAL A, FINAL B ... + NOT CLASSIFIED
  const raceGroups = useMemo(() => {
    const groups: { key: string; title: string; items: typeof visibleRows }[] = []
    visibleRows.forEach((v) => {
      const key = v.row.overallPos != null && v.row.finalLetter ? v.row.finalLetter : 'NC'
      let g = groups.find((x) => x.key === key)
      if (!g) {
        g = {
          key,
          title: key === 'NC' ? 'NOT CLASSIFIED' : `FINAL ${key}`,
          items: [],
        }
        groups.push(g)
      }
      g.items.push(v)
    })
    return groups.sort((a, b) =>
      a.key === 'NC' ? 1 : b.key === 'NC' ? -1 : a.key.localeCompare(b.key)
    )
  }, [visibleRows])

  const fmtDate = (header?.eventDate || race.eventDate || '')
    .split('-')
    .reverse()
    .join('.')

  // -------------------------------------------------------------------------
  // Header (same look as the championship standings header)
  // -------------------------------------------------------------------------
  const renderHeader = () => (
    <header className="px-5 pt-4 pb-3 flex flex-col gap-2">
      <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-lg">
        <button
          type="button"
          onClick={onBack}
          className="px-3.5 py-1.5 rounded-full bg-[#252D35] hover:bg-[#2E3842] border border-[#36414D] active:scale-95 transition cursor-pointer shrink-0"
        >
          <span className="font-display font-extrabold text-xs tracking-wider text-[#EF4444] uppercase">
            BACK
          </span>
        </button>

        <div className="text-center min-w-0 flex-1">
          <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-wider text-[#FF6B00] uppercase leading-none truncate">
            {header?.name || race.name}
          </h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#8A99AD] block mt-0.5 truncate">
            {league.name} · {fmtDate}
          </span>
        </div>

        <span className="min-w-[54px] h-9 px-3 rounded-full border bg-[#252D35] border-[#36414D] text-[#FF6B00] flex items-center justify-center shrink-0">
          <span className="font-display font-extrabold text-sm tracking-wider uppercase">
            R{header?.roundNo || race.roundNo}
          </span>
        </span>
      </div>

      {/* RACE / QUALI tabs */}
      <div className="grid grid-cols-2 gap-1 bg-[#1C2228] border border-[#2A323B] rounded-full p-1">
        {(['race', 'quali'] as RaceTab[]).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => {
              setTab(t)
              setExpandedDriverId(null)
            }}
            className={`h-8 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
              tab === t
                ? 'bg-[#FF6B00] text-black'
                : 'text-[#8A99AD] hover:text-white'
            }`}
          >
            {t === 'race' ? 'RACE RESULT' : 'QUALIFYING'}
          </button>
        ))}
      </div>

      {/* Tag filter chips */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {(
          [
            { id: 'ALL', label: 'ALL', enabled: true },
            { id: 'heavyweight', label: '95 KG+', enabled: hasHeavy },
            { id: 'debitant', label: 'DEBITANTI', enabled: hasDebitant },
          ] as { id: TagFilter; label: string; enabled: boolean }[]
        ).map((chip) => (
          <button
            key={chip.id}
            type="button"
            disabled={!chip.enabled}
            onClick={() => {
              setTagFilter(chip.id)
              setExpandedDriverId(null)
            }}
            className={`px-3 py-1 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition border ${
              tagFilter === chip.id
                ? 'bg-[#FF6B00] text-black border-white'
                : 'bg-[#14191E] text-white border-[#2A323B] hover:bg-[#252D35]'
            } disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer`}
          >
            {chip.label}
          </button>
        ))}
      </div>
    </header>
  )

  // -------------------------------------------------------------------------
  // Expanded driver panel: race + quali + points
  // -------------------------------------------------------------------------
  const renderDetails = (r: EventResultRow) => {
    const gained =
      r.gridPos != null && r.posInFinal != null ? r.gridPos - r.posInFinal : null
    return (
      <div className="bg-[#14191E] border-t border-[#2A323B] px-3.5 py-3 flex flex-col gap-3">
        {/* RACE */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FF6B00] flex items-center gap-1">
            <Flag className="w-3 h-3" />
            {r.finalLetter ? `RACE · FINAL ${r.finalLetter}` : 'RACE'}
          </span>
          {r.finalLetter ? (
            <div className="grid grid-cols-3 gap-1.5">
              <StatCell
                label="Overall"
                value={r.isDsq ? 'DSQ' : r.overallPos != null ? `P${r.overallPos}` : '—'}
                accent={r.isDsq ? 'red' : 'orange'}
              />
              <StatCell
                label={`In final ${r.finalLetter}`}
                value={r.posInFinal != null ? `P${r.posInFinal}` : '—'}
              />
              <StatCell
                label="Grid → finish"
                value={
                  r.gridPos != null && r.posInFinal != null ? (
                    <>
                      P{r.gridPos} → P{r.posInFinal}
                      {gained != null && gained !== 0 && (
                        <span className={gained > 0 ? 'text-[#22C55E]' : 'text-red-400'}>
                          {' '}
                          ({gained > 0 ? `+${gained}` : gained})
                        </span>
                      )}
                    </>
                  ) : (
                    '—'
                  )
                }
              />
              <StatCell label="Laps" value={r.laps ?? '—'} />
              <StatCell label="Total time" value={total(r.totalTimeMs)} />
              <StatCell label="Gap" value={gapToFinalWinner(r)} />
              <StatCell
                label={`Best lap${r.bestLapNo ? ` (L${r.bestLapNo})` : ''}`}
                value={lap(r.bestLapMs)}
                accent={r.hasFastestLap ? 'purple' : 'cyan'}
              />
              <StatCell
                label="Top speed"
                value={r.bestSpeedKmh != null ? `${r.bestSpeedKmh.toFixed(1)} km/h` : '—'}
              />
              <StatCell label="Kart" value={r.kart ? `#${r.kart}` : '—'} />
              {r.penaltyMs > 0 && (
                <>
                  <StatCell label="Penalty" value={plusSeconds(r.penaltyMs) + 's'} accent="red" />
                  <StatCell label="Adjusted time" value={total(r.adjustedTimeMs)} accent="red" />
                </>
              )}
            </div>
          ) : (
            <p className="text-[11px] text-[#8A99AD]">
              {r.isDsq
                ? 'Disqualified from this race day.'
                : 'No final result for this driver.'}
            </p>
          )}
        </div>

        {/* QUALIFYING */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8] flex items-center gap-1">
            <Timer className="w-3 h-3" />
            QUALIFYING (ALL GROUPS COMBINED)
          </span>
          {r.qualiPos != null || r.qualiBestLapMs != null ? (
            <div className="grid grid-cols-3 gap-1.5">
              <StatCell
                label="Quali pos"
                value={r.qualiPos != null ? `Q${r.qualiPos}` : '—'}
                accent="cyan"
              />
              <StatCell
                label={`Best lap${r.qualiBestLapNo ? ` (L${r.qualiBestLapNo})` : ''}`}
                value={lap(r.qualiBestLapMs)}
                accent={r.hasPole ? 'orange' : 'cyan'}
              />
              <StatCell label="2nd best lap" value={lap(r.qualiSecondBestLapMs)} />
              <StatCell
                label="Gap to pole"
                value={
                  r.hasPole
                    ? 'POLE'
                    : r.qualiGapToPoleMs != null
                      ? plusSeconds(r.qualiGapToPoleMs)
                      : '—'
                }
              />
              <StatCell label="Laps" value={r.qualiLaps ?? '—'} />
              <StatCell label="Kart" value={r.qualiKart ? `#${r.qualiKart}` : '—'} />
              <StatCell
                label="Top speed"
                value={
                  r.qualiBestSpeedKmh != null
                    ? `${r.qualiBestSpeedKmh.toFixed(1)} km/h`
                    : '—'
                }
              />
              <StatCell label="Session time" value={total(r.qualiTotalTimeMs)} />
              <StatCell label="Status" value={r.qualiStatus || '—'} />
            </div>
          ) : (
            <p className="text-[11px] text-[#8A99AD]">No qualifying result.</p>
          )}
        </div>

        {/* POINTS */}
        <div className="flex items-center justify-between gap-2 bg-[#1C2228] border border-[#2A323B] rounded-xl px-3 py-2">
          <span className="text-[10px] text-[#8A99AD] font-semibold flex flex-wrap gap-x-1.5">
            <span className="text-white/80">Race +{r.racePoints}</span>
            <span className="text-[#38BDF8]">· Quali +{r.qualiPoints}</span>
            {r.polePoints > 0 && (
              <span className="text-[#FACC15] font-extrabold">· Pole +{r.polePoints}</span>
            )}
            {r.fastestLapPoints > 0 && (
              <span className="text-[#A855F7] font-extrabold">· FL +{r.fastestLapPoints}</span>
            )}
          </span>
          <span className="font-display font-extrabold text-base text-[#FF6B00] shrink-0">
            {r.totalPoints} PTS
          </span>
        </div>
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // One collapsible driver row (used by both tabs)
  // -------------------------------------------------------------------------
  const renderDriverRow = (r: EventResultRow, categoryRank: number | null) => {
    const isExpanded = expandedDriverId === r.driverId
    const officialRank = tab === 'race' ? r.overallPos : r.qualiPos
    const displayRank = isFiltered ? categoryRank : officialRank
    const subLine =
      tab === 'race'
        ? r.finalLetter
          ? `${r.finalLetter}${r.posInFinal ?? ''} · ${gapToFinalWinner(r)}`
          : r.isDsq
            ? 'DSQ'
            : 'NO FINAL'
        : `${lap(r.qualiBestLapMs)}${
            r.hasPole ? ' · POLE' : r.qualiGapToPoleMs != null ? ` · ${plusSeconds(r.qualiGapToPoleMs)}` : ''
          }`

    return (
      <div
        key={r.driverId}
        className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl overflow-hidden shadow-md"
      >
        <button
          type="button"
          onClick={() => setExpandedDriverId(isExpanded ? null : r.driverId)}
          className="w-full p-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#222930] transition cursor-pointer"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className={`w-8 h-8 rounded-full border font-display font-extrabold text-sm flex items-center justify-center shrink-0 ${
                r.isDsq
                  ? 'bg-red-500/15 border-red-500/50 text-red-400'
                  : getRankBadgeStyle(displayRank)
              }`}
            >
              {r.isDsq ? 'DQ' : displayRank ?? '–'}
            </span>

            <div className="flex flex-col min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="font-display font-extrabold text-base tracking-wide text-white uppercase truncate leading-tight">
                  {r.displayName}
                </span>
                {r.driverNumber && (
                  <span className="text-[11px] font-mono font-bold text-[#FF6B00] shrink-0">
                    #{r.driverNumber}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                {r.teamName && (
                  <span
                    className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-[#14191E] border text-white flex items-center gap-1"
                    style={{ borderColor: r.teamColorHex || '#FF6B00' }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: r.teamColorHex || '#FF6B00' }}
                    />
                    {r.teamName}
                  </span>
                )}
                {isFiltered && officialRank != null && (
                  <span className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-[#14191E] border border-[#2A323B] text-[#8A99AD]">
                    OVERALL {tab === 'race' ? 'P' : 'Q'}
                    {officialRank}
                  </span>
                )}
                {tab === 'race' && r.hasFastestLap && (
                  <span className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-[#A855F7]/15 border border-[#A855F7]/60 text-[#A855F7] flex items-center gap-0.5">
                    <Zap className="w-2.5 h-2.5" />
                    FL
                  </span>
                )}
                {tab === 'race' && r.penaltyMs > 0 && (
                  <span className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-red-500/15 border border-red-500/50 text-red-400">
                    {plusSeconds(r.penaltyMs)}s PEN
                  </span>
                )}
                <span className="text-[10px] text-[#8A99AD] font-semibold font-mono">
                  {subLine}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div className="text-right">
              <span className="font-display font-extrabold text-xl text-[#FF6B00] leading-none block">
                {tab === 'race' ? r.totalPoints : r.qualiPoints}
              </span>
              <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                {tab === 'race' ? 'PTS' : 'Q PTS'}
              </span>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-[#8A99AD] transition-transform ${
                isExpanded ? 'rotate-180 text-[#FF6B00]' : ''
              }`}
            />
          </div>
        </button>

        {isExpanded && renderDetails(r)}
      </div>
    )
  }

  // -------------------------------------------------------------------------
  // Body
  // -------------------------------------------------------------------------
  const renderEmpty = (title: string, text: string, isError = false) => (
    <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
      {isError ? (
        <AlertTriangle className="w-10 h-10 text-red-400 mb-3" />
      ) : (
        <Medal className="w-10 h-10 text-[#FF6B00] mb-3" />
      )}
      <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
        {title}
      </h2>
      <p className="text-xs text-[#8A99AD] max-w-xs">{text}</p>
    </div>
  )

  let body: React.ReactNode
  if (loading) {
    body = (
      <div className="flex-1 flex items-center justify-center">
        <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase animate-pulse">
          LOADING RACE RESULTS...
        </span>
      </div>
    )
  } else if (errorMsg) {
    body = renderEmpty('COULD NOT LOAD RESULTS', errorMsg, true)
  } else if (rows.length === 0) {
    body = renderEmpty(
      'NO RESULTS YET',
      'Once an Admin uploads the qualifying and race results for this race, the full classification appears here.'
    )
  } else if (visibleRows.length === 0) {
    body = renderEmpty(
      'NO DRIVERS FOUND',
      searchQuery
        ? 'No driver matches your search.'
        : 'No driver with this tag took part in this race.'
    )
  } else {
    body = (
      <>
        {/* Top 3 podium (race: points-scoring classification, quali: fastest laps) */}
        {!searchQuery && podium.length > 0 && (
          <div className="grid grid-cols-3 gap-2 items-end pt-1">
            {[podium[1], podium[0], podium[2]].map((p, slotIdx) => {
              const podiumPos = slotIdx === 1 ? 1 : slotIdx === 0 ? 2 : 3
              if (!p) {
                return (
                  <div
                    key={`empty-${slotIdx}`}
                    className="h-24 rounded-2xl bg-[#1C2228]/40 border border-[#2A323B]/50"
                  />
                )
              }
              const isFirst = podiumPos === 1
              return (
                <div
                  key={p.row.driverId}
                  className={`bg-[#1C2228] border-2 rounded-2xl p-2.5 flex flex-col items-center text-center shadow-lg justify-between ${
                    isFirst ? 'border-[#FACC15] min-h-[128px]' : 'border-[#2A323B] min-h-[108px]'
                  }`}
                >
                  {isFirst ? (
                    <Crown className="w-4 h-4 text-[#FACC15]" />
                  ) : (
                    <span className="font-display font-extrabold text-xs text-[#8A99AD]">
                      {tab === 'race' ? 'P' : 'Q'}
                      {podiumPos}
                    </span>
                  )}
                  <div className="flex flex-col items-center w-full my-1">
                    <span className="font-display font-extrabold text-xs sm:text-sm tracking-wide text-white uppercase line-clamp-2 leading-tight">
                      {p.row.displayName}
                    </span>
                    {p.row.teamName && (
                      <span
                        className="text-[9px] font-extrabold uppercase mt-0.5 truncate max-w-full"
                        style={{ color: p.row.teamColorHex || '#FF6B00' }}
                      >
                        {p.row.teamName}
                      </span>
                    )}
                  </div>
                  <span className="font-display font-extrabold text-base text-[#FF6B00] leading-none">
                    {tab === 'race' ? `${p.row.totalPoints} PTS` : lap(p.row.qualiBestLapMs)}
                  </span>
                </div>
              )
            })}
          </div>
        )}

        {/* Race summary rows: pole, fastest lap, field (stacked full-width so nothing truncates) */}
        {!searchQuery && (
          <div className="flex flex-col gap-1.5">
            <div className="bg-[#1C2228] border border-[#2A323B] rounded-xl px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] shrink-0">
                POLE
              </span>
              <span className="font-mono font-bold text-xs text-[#FF6B00] text-right">
                {poleRow
                  ? `${poleRow.displayName} · ${lap(poleRow.qualiBestLapMs)}`
                  : '—'}
              </span>
            </div>

            <div className="bg-[#1C2228] border border-[#2A323B] rounded-xl px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] shrink-0">
                FASTEST LAP
              </span>
              <span className="font-mono font-bold text-xs text-[#A855F7] text-right">
                {fastestLapRow
                  ? `${fastestLapRow.displayName} · ${lap(fastestLapRow.bestLapMs)}`
                  : '—'}
              </span>
            </div>

            <div className="bg-[#1C2228] border border-[#2A323B] rounded-xl px-3.5 py-2 flex items-center justify-between gap-3">
              <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD] shrink-0">
                FIELD
              </span>
              <span className="font-mono font-bold text-xs text-white text-right">
                {`${rows.length} drivers · ${finalsCount} final${finalsCount === 1 ? '' : 's'}`}
              </span>
            </div>
          </div>
        )}

        {/* Search bar when there are 6+ drivers */}
        {rows.length >= 6 && (
          <div className="w-full bg-[#1C2228] border border-[#2A323B] focus-within:border-[#FF6B00] rounded-full h-10 px-4 flex items-center gap-2 shadow-inner">
            <Search className="w-4 h-4 text-[#FF6B00] shrink-0" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="SEARCH RACER, NUMBER OR TEAM..."
              className="w-full bg-transparent text-xs font-display font-extrabold tracking-wider text-white placeholder-[#8A99AD] uppercase focus:outline-none"
            />
          </div>
        )}

        {tab === 'race' ? (
          raceGroups.map((g) => (
            <div key={g.key} className="flex flex-col gap-2">
              <div className="flex items-center justify-between px-1 pt-1">
                <span className="font-display font-extrabold text-sm tracking-wider text-[#FF6B00] uppercase flex items-center gap-1.5">
                  {g.key === 'NC' ? (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  ) : (
                    <Flag className="w-3.5 h-3.5" />
                  )}
                  {g.title}
                </span>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                  {g.items.length} DRIVER{g.items.length === 1 ? '' : 'S'}
                </span>
              </div>
              {g.items.map((v) => renderDriverRow(v.row, v.categoryRank))}
            </div>
          ))
        ) : (
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between px-1 pt-1">
              <span className="font-display font-extrabold text-sm tracking-wider text-[#38BDF8] uppercase flex items-center gap-1.5">
                <Gauge className="w-3.5 h-3.5" />
                COMBINED QUALIFYING
              </span>
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                BEST LAP ORDER
              </span>
            </div>
            {visibleRows.map((v) => renderDriverRow(v.row, v.categoryRank))}
          </div>
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col flex-1 w-full">
      {renderHeader()}
      <div className="px-5 flex-1 flex flex-col gap-3 overflow-y-auto pb-4">{body}</div>
    </div>
  )
}
