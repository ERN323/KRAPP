import React, { useEffect, useState } from 'react'
import { ChevronRight, Crown, Flag, Zap } from 'lucide-react'
import {
  LeagueRaceEvent,
  EventResultRow,
  fetchEventResultsInSupabase,
} from '../lib/leaguesRepo'
import { formatMsToTotalText } from '../lib/speedhiveParser'

interface RaceTop3PodiumProps {
  race: LeagueRaceEvent
  onOpenStandings: () => void
}

interface PodiumEntry {
  name: string
  teamName: string | null
  teamColorHex: string | null
  points: number | null
  detail: string | null // winner time or gap to winner
  hasFastestLap: boolean
}

// Top 3 card on the race detail page: podium look (P2 · P1 · P3) like the standings screens.
// Loads full results via fn_get_event_results; falls back to the plain top-3 names from the race list.
export const RaceTop3Podium: React.FC<RaceTop3PodiumProps> = ({ race, onOpenStandings }) => {
  const [rows, setRows] = useState<EventResultRow[] | null>(null)
  const top3Key = (race.top3Names || []).join('|') // stable dependency (array identity can change)

  useEffect(() => {
    let active = true
    setRows(null)
    if (!top3Key) return // no results uploaded yet: nothing to load
    fetchEventResultsInSupabase(race.id)
      .then((res) => {
        if (active) setRows(res.rows)
      })
      .catch(() => {
        // keep the name-only fallback
      })
    return () => {
      active = false
    }
  }, [race.id, top3Key])

  const top: (PodiumEntry | null)[] = [0, 1, 2].map((idx) => {
    const full = rows?.find((r) => r.overallPos === idx + 1)
    if (full) {
      const winner = rows?.find((r) => r.overallPos === 1)
      let detail: string | null = null
      if (idx === 0) {
        detail = formatMsToTotalText(full.adjustedTimeMs ?? full.totalTimeMs) || null
      } else if (
        winner &&
        winner.laps != null &&
        full.laps != null &&
        full.laps < winner.laps
      ) {
        const down = winner.laps - full.laps
        detail = `+${down} LAP${down === 1 ? '' : 'S'}`
      } else {
        const mine = full.adjustedTimeMs ?? full.totalTimeMs
        const best = winner ? winner.adjustedTimeMs ?? winner.totalTimeMs : null
        detail = mine != null && best != null ? `+${((mine - best) / 1000).toFixed(3)}` : null
      }
      return {
        name: full.displayName,
        teamName: full.teamName,
        teamColorHex: full.teamColorHex,
        points: full.totalPoints,
        detail,
        hasFastestLap: full.hasFastestLap,
      }
    }
    const name = race.top3Names?.[idx]
    return name
      ? { name, teamName: null, teamColorHex: null, points: null, detail: null, hasFastestLap: false }
      : null
  })

  const hasResults = top.some(Boolean)

  const renderStep = (entry: PodiumEntry | null, pos: 1 | 2 | 3) => {
    const isFirst = pos === 1
    const stepHeight = isFirst ? 'h-9' : pos === 2 ? 'h-6' : 'h-4'
    const stepColor = isFirst ? 'bg-[#FACC15]' : pos === 2 ? 'bg-[#E2E8F0]' : 'bg-[#D97706]'
    return (
      <div key={pos} className="flex flex-col items-stretch min-w-0">
        <div
          className={`bg-[#14191E] border-2 rounded-2xl rounded-b-none p-2 flex flex-col items-center text-center justify-between ${
            isFirst ? 'border-[#FACC15] min-h-[118px]' : 'border-[#2A323B] min-h-[100px]'
          }`}
        >
          {isFirst ? (
            <Crown className="w-4 h-4 text-[#FACC15]" />
          ) : (
            <span className="font-display font-extrabold text-xs text-[#8A99AD]">P{pos}</span>
          )}

          <div className="flex flex-col items-center w-full my-1 min-w-0">
            <span
              className={`font-display font-extrabold text-xs sm:text-sm tracking-wide uppercase line-clamp-2 leading-tight ${
                entry ? 'text-white' : 'text-[#8A99AD]'
              }`}
            >
              {entry ? entry.name : 'TO BE KNOWN'}
            </span>
            {entry?.teamName && (
              <span
                className="text-[9px] font-extrabold uppercase mt-0.5 truncate max-w-full"
                style={{ color: entry.teamColorHex || '#FF6B00' }}
              >
                {entry.teamName}
              </span>
            )}
            {entry?.detail && (
              <span className="text-[9px] font-mono font-bold text-[#8A99AD] mt-0.5 flex items-center gap-0.5">
                {entry.hasFastestLap && <Zap className="w-2.5 h-2.5 text-[#A855F7]" />}
                {entry.detail}
              </span>
            )}
          </div>

          <span className="font-display font-extrabold text-sm text-[#FF6B00] leading-none">
            {entry?.points != null ? `${entry.points} PTS` : entry ? '' : '—'}
          </span>
        </div>
        {/* podium step */}
        <div className={`${stepHeight} ${stepColor} rounded-b-xl flex items-center justify-center`}>
          <span className="font-display font-extrabold text-xs text-black">{pos}</span>
        </div>
      </div>
    )
  }

  return (
    <button
      type="button"
      onClick={onOpenStandings}
      className="w-full bg-[#1C2228] hover:bg-[#222930] border border-[#2A323B] hover:border-[#FF6B00]/60 active:scale-[0.99] transition-all rounded-3xl p-3.5 flex flex-col gap-3 shadow-lg cursor-pointer text-left"
    >
      <div className="w-full flex items-center justify-between">
        <span className="font-display font-extrabold text-base tracking-wider text-[#FF6B00] uppercase flex items-center gap-1.5">
          <Flag className="w-4 h-4" />
          TOP 3
        </span>
        <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#38BDF8] flex items-center gap-0.5">
          {hasResults ? 'FULL RESULTS' : 'NO RESULTS YET'}
          {hasResults && <ChevronRight className="w-3.5 h-3.5" />}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-2 items-end w-full">
        {renderStep(top[1], 2)}
        {renderStep(top[0], 1)}
        {renderStep(top[2], 3)}
      </div>
    </button>
  )
}
