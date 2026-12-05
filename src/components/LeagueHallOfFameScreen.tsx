import React, { useState, useEffect, useMemo } from 'react'
import {
  Trophy,
  Shield,
  Crown,
  ChevronRight,
  Calendar,
  Table2,
  LayoutGrid,
  Medal,
} from 'lucide-react'
import {
  League,
  LeagueMemberItem,
  LeagueRaceEvent,
  LeagueTeam,
  EventPointsRow,
  EventEntryRow,
  fetchLeagueStandingsDataInSupabase,
} from '../lib/leaguesRepo'

export type HallOfFameSubView =
  | 'menu'
  | 'individual-records'
  | 'team-records'
  | 'year-by-year'

interface SeasonPodiumDriver {
  driverId: string
  displayName: string
  totalPoints: number
  wins: number
  countback: number[]
  latestPos: number | null
}

interface SeasonSummaryRow {
  year: string
  racesCount: number
  first: SeasonPodiumDriver | null
  second: SeasonPodiumDriver | null
  third: SeasonPodiumDriver | null
  championTeam: {
    teamId: string
    teamName: string
    colorHex: string
    logoUrl: string | null
    totalPoints: number
  } | null
}

interface LeagueHallOfFameScreenProps {
  league: League
  members: LeagueMemberItem[]
  teams: LeagueTeam[]
  events: LeagueRaceEvent[]
  onBack: () => void
}

function compareCountback(a: number[], b: number[]): number {
  const len = Math.max(a.length, b.length)
  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 9999
    const bv = b[i] ?? 9999
    if (av !== bv) return av - bv
  }
  return 0
}

export const LeagueHallOfFameScreen: React.FC<LeagueHallOfFameScreenProps> = ({
  league,
  members,
  teams,
  events,
  onBack,
}) => {
  const [subView, setSubView] = useState<HallOfFameSubView>('menu')
  const [yearDisplayMode, setYearDisplayMode] = useState<'cards' | 'table'>(
    'cards'
  )
  const [loading, setLoading] = useState(true)
  const [eventPoints, setEventPoints] = useState<EventPointsRow[]>([])
  const [eventEntries, setEventEntries] = useState<EventEntryRow[]>([])

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchLeagueStandingsDataInSupabase(league.id).then((res) => {
      if (!active) return
      setEventPoints(res.eventPoints)
      setEventEntries(res.eventEntries)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [league.id])

  const eventsMap = useMemo(
    () => new Map(events.map((ev) => [ev.id, ev])),
    [events]
  )

  const membersMap = useMemo(
    () => new Map(members.map((m) => [m.driverId, m])),
    [members]
  )

  const teamsMap = useMemo(
    () => new Map(teams.map((t) => [t.id, t])),
    [teams]
  )

  // Compute Year-by-Year season summaries (Top 3 drivers + #1 Champion Team per year)
  const seasonSummaries: SeasonSummaryRow[] = useMemo(() => {
    const pointsByYear = new Map<string, EventPointsRow[]>()

    for (const row of eventPoints) {
      const dateStr =
        row.eventDate || eventsMap.get(row.eventId)?.eventDate || ''
      const year = dateStr.length >= 4 ? dateStr.slice(0, 4) : ''
      if (!year) continue
      const bucket = pointsByYear.get(year) || []
      bucket.push(row)
      pointsByYear.set(year, bucket)
    }

    const entryTeamLookup = new Map<string, string | null>()
    eventEntries.forEach((ee) => {
      entryTeamLookup.set(`${ee.eventId}:${ee.driverId}`, ee.teamId)
    })

    const sortedYears = Array.from(pointsByYear.keys()).sort((a, b) =>
      b.localeCompare(a)
    )

    return sortedYears.map((year) => {
      const yrRows = pointsByYear.get(year) || []
      const uniqueEvents = new Set(yrRows.map((r) => r.eventId))

      // 1. Aggregate Individual Driver Points for this Year
      const byDriver = new Map<string, EventPointsRow[]>()
      for (const r of yrRows) {
        const arr = byDriver.get(r.driverId) || []
        arr.push(r)
        byDriver.set(r.driverId, arr)
      }

      const driverRows: SeasonPodiumDriver[] = []
      byDriver.forEach((dPts, driverId) => {
        const member = membersMap.get(driverId)
        const displayName = member
          ? `${member.firstName} ${member.surname}`.trim() ||
            member.displayName ||
            member.handle.replace(/^@/, '')
          : 'Driver'

        let totalPoints = 0
        let wins = 0
        const countback: number[] = []

        const sortedByDate = [...dPts].sort((a, b) => {
          const da = a.eventDate || eventsMap.get(a.eventId)?.eventDate || ''
          const db = b.eventDate || eventsMap.get(b.eventId)?.eventDate || ''
          return db.localeCompare(da)
        })

        for (const p of sortedByDate) {
          totalPoints += p.totalPoints
          if (p.overallPos === 1) wins++
          countback.push(p.overallPos ?? 9999)
        }
        countback.sort((a, b) => a - b)

        const latestPos =
          sortedByDate.find((p) => p.overallPos != null)?.overallPos ?? null

        driverRows.push({
          driverId,
          displayName,
          totalPoints,
          wins,
          countback,
          latestPos,
        })
      })

      driverRows.sort((a, b) => {
        if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
        const cb = compareCountback(a.countback, b.countback)
        if (cb !== 0) return cb
        return (a.latestPos ?? 9999) - (b.latestPos ?? 9999)
      })

      // 2. Aggregate Team Points for this Year (find #1 Champion Team)
      const teamTotals = new Map<
        string,
        { points: number; wins: number; podiums: number }
      >()
      for (const p of yrRows) {
        const entryTeamId = entryTeamLookup.get(`${p.eventId}:${p.driverId}`)
        const member = membersMap.get(p.driverId)
        const rosterTeam = teams.find((t) =>
          t.members.some((tm) => tm.driverId === p.driverId)
        )
        const resolvedTeamId = entryTeamId || member?.teamId || rosterTeam?.id
        if (!resolvedTeamId || !teamsMap.has(resolvedTeamId)) continue

        const curr = teamTotals.get(resolvedTeamId) || {
          points: 0,
          wins: 0,
          podiums: 0,
        }
        curr.points += p.totalPoints
        if (p.overallPos === 1) curr.wins++
        if (p.overallPos != null && p.overallPos <= 3) curr.podiums++
        teamTotals.set(resolvedTeamId, curr)
      }

      const rankedTeams = Array.from(teamTotals.entries())
        .filter(([, stats]) => stats.points > 0)
        .map(([teamId, stats]) => {
          const teamObj = teamsMap.get(teamId)!
          return {
            teamId,
            teamName: teamObj.name,
            colorHex: teamObj.colorHex || '#FF6B00',
            logoUrl: teamObj.logoUrl,
            totalPoints: stats.points,
            wins: stats.wins,
            podiums: stats.podiums,
          }
        })
        .sort((a, b) => {
          if (b.totalPoints !== a.totalPoints)
            return b.totalPoints - a.totalPoints
          if (b.wins !== a.wins) return b.wins - a.wins
          if (b.podiums !== a.podiums) return b.podiums - a.podiums
          return a.teamName.localeCompare(b.teamName)
        })

      const topTeam = rankedTeams[0]
        ? {
            teamId: rankedTeams[0].teamId,
            teamName: rankedTeams[0].teamName,
            colorHex: rankedTeams[0].colorHex,
            logoUrl: rankedTeams[0].logoUrl,
            totalPoints: rankedTeams[0].totalPoints,
          }
        : null

      return {
        year,
        racesCount: uniqueEvents.size,
        first: driverRows[0] || null,
        second: driverRows[1] || null,
        third: driverRows[2] || null,
        championTeam: topTeam,
      }
    })
  }, [eventPoints, eventEntries, eventsMap, membersMap, teams, teamsMap])

  // Reusable Header Bar (`BACK` | `TITLE` | optional right slot)
  const renderHeader = (
    title: string,
    handleBack: () => void,
    rightSlot?: React.ReactNode
  ) => (
    <header className="px-5 pt-4 pb-3 flex flex-col gap-2">
      <div className="w-full bg-[#1C2228] border border-[#2A323B] rounded-3xl px-4 py-3.5 flex items-center justify-between gap-2 shadow-lg">
        <button
          type="button"
          onClick={handleBack}
          className="px-3.5 py-1.5 rounded-full bg-[#252D35] hover:bg-[#2E3842] border border-[#36414D] active:scale-95 transition cursor-pointer shrink-0"
        >
          <span className="font-display font-extrabold text-xs tracking-wider text-[#EF4444] uppercase">
            BACK
          </span>
        </button>

        <div className="text-center min-w-0 flex-1">
          <h1 className="font-display font-extrabold text-xl sm:text-2xl tracking-wider text-[#FF6B00] uppercase leading-none truncate">
            {title}
          </h1>
          <span className="text-[10px] font-bold uppercase tracking-widest text-[#8A99AD] block mt-0.5 truncate">
            {league.name}
          </span>
        </div>

        <div className="shrink-0 min-w-[54px] flex justify-end">
          {rightSlot || null}
        </div>
      </div>
    </header>
  )

  // =========================================================================
  // 1. HALL OF FAME HUB MENU (3 Stacked Cards Matching Wireframe)
  // =========================================================================
  if (subView === 'menu') {
    const latestSeason = seasonSummaries[0] || null

    return (
      <div className="flex flex-col flex-1 w-full">
        {renderHeader('HALL OF FAME', onBack)}

        <div className="px-5 flex-1 flex flex-col gap-4 pb-4">
          {/* 1. INDIVIDUAL RECORDS */}
          <button
            type="button"
            onClick={() => setSubView('individual-records')}
            className="group w-full flex-1 min-h-[145px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] hover:border-[#FF6B00]/80 active:scale-[0.99] transition-all rounded-3xl p-5 flex items-center justify-between text-left shadow-xl cursor-pointer"
          >
            <div className="flex flex-col min-w-0 pr-3">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FF6B00] mb-1">
                ALL-TIME DRIVER MILESTONES
              </span>
              <span className="font-display font-extrabold text-2xl sm:text-3xl tracking-wider text-white uppercase leading-none">
                INDIVIDUAL RECORDS
              </span>
              <span className="text-xs text-[#8A99AD] mt-2">
                Most wins, poles, fastest laps & career stats
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-13 h-13 rounded-2xl bg-[#14191E] border border-[#2A323B] group-hover:border-[#FF6B00]/60 flex items-center justify-center text-[#FF6B00]">
                <Trophy className="w-6 h-6" />
              </div>
              <ChevronRight className="w-5 h-5 text-[#8A99AD] group-hover:text-[#FF6B00] group-hover:translate-x-0.5 transition-all" />
            </div>
          </button>

          {/* 2. TEAM RECORDS */}
          <button
            type="button"
            onClick={() => setSubView('team-records')}
            className="group w-full flex-1 min-h-[145px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] hover:border-[#38BDF8]/80 active:scale-[0.99] transition-all rounded-3xl p-5 flex items-center justify-between text-left shadow-xl cursor-pointer"
          >
            <div className="flex flex-col min-w-0 pr-3">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8] mb-1">
                CONSTRUCTORS ARCHIVE
              </span>
              <span className="font-display font-extrabold text-2xl sm:text-3xl tracking-wider text-white uppercase leading-none">
                TEAM RECORDS
              </span>
              <span className="text-xs text-[#8A99AD] mt-2">
                Team championships, highest scoring seasons & streaks
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-13 h-13 rounded-2xl bg-[#14191E] border border-[#2A323B] group-hover:border-[#38BDF8]/60 flex items-center justify-center text-[#38BDF8]">
                <Shield className="w-6 h-6" />
              </div>
              <ChevronRight className="w-5 h-5 text-[#8A99AD] group-hover:text-[#38BDF8] group-hover:translate-x-0.5 transition-all" />
            </div>
          </button>

          {/* 3. YEAR BY YEAR */}
          <button
            type="button"
            onClick={() => setSubView('year-by-year')}
            className="group w-full flex-1 min-h-[145px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] hover:border-[#FACC15]/80 active:scale-[0.99] transition-all rounded-3xl p-5 flex items-center justify-between text-left shadow-xl cursor-pointer"
          >
            <div className="flex flex-col min-w-0 pr-3">
              <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FACC15] mb-1">
                SEASON CHAMPIONS
              </span>
              <span className="font-display font-extrabold text-2xl sm:text-3xl tracking-wider text-white uppercase leading-none">
                YEAR BY YEAR
              </span>
              <span className="text-xs text-[#8A99AD] mt-2 truncate">
                {loading
                  ? 'Loading season archive...'
                  : latestSeason && latestSeason.first
                    ? `${seasonSummaries.length} ${
                        seasonSummaries.length === 1 ? 'Season' : 'Seasons'
                      } · ${latestSeason.year} #1: ${latestSeason.first.displayName}`
                    : 'Top 3 drivers & winning team per season'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <div className="w-13 h-13 rounded-2xl bg-[#14191E] border border-[#2A323B] group-hover:border-[#FACC15]/60 flex items-center justify-center text-[#FACC15]">
                <Crown className="w-6 h-6" />
              </div>
              <ChevronRight className="w-5 h-5 text-[#8A99AD] group-hover:text-[#FACC15] group-hover:translate-x-0.5 transition-all" />
            </div>
          </button>
        </div>
      </div>
    )
  }

  // =========================================================================
  // 2. YEAR BY YEAR (Season Results: Top 3 Racers + #1 Champion Team)
  // =========================================================================
  if (subView === 'year-by-year') {
    return (
      <div className="flex flex-col flex-1 w-full">
        {renderHeader(
          'YEAR BY YEAR',
          () => setSubView('menu'),
          <button
            type="button"
            onClick={() =>
              setYearDisplayMode((m) => (m === 'cards' ? 'table' : 'cards'))
            }
            title={
              yearDisplayMode === 'cards'
                ? 'Switch to Table View'
                : 'Switch to Cards View'
            }
            className="h-9 px-3 rounded-full bg-[#252D35] hover:bg-[#2E3842] border border-[#36414D] text-[#38BDF8] active:scale-95 transition flex items-center gap-1 cursor-pointer"
          >
            {yearDisplayMode === 'cards' ? (
              <>
                <Table2 className="w-3.5 h-3.5" />
                <span className="font-display font-extrabold text-[11px] tracking-wider uppercase">
                  TABLE
                </span>
              </>
            ) : (
              <>
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="font-display font-extrabold text-[11px] tracking-wider uppercase">
                  CARDS
                </span>
              </>
            )}
          </button>
        )}

        <div className="px-5 flex-1 flex flex-col gap-3.5 pb-5">
          {loading ? (
            <div className="flex-1 flex items-center justify-center">
              <span className="font-display font-extrabold text-lg tracking-wider text-[#FF6B00] uppercase animate-pulse">
                LOADING SEASON ARCHIVE...
              </span>
            </div>
          ) : seasonSummaries.length === 0 ? (
            <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
              <Calendar className="w-10 h-10 text-[#FACC15] mb-3" />
              <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
                NO SEASON CHAMPIONS YET
              </h2>
              <p className="text-xs text-[#8A99AD] max-w-xs">
                Once race results are uploaded for a season, the Top 3 drivers and #1 winning team for each year will automatically appear here.
              </p>
            </div>
          ) : yearDisplayMode === 'table' ? (
            /* COMPACT TABLE VIEW (Directly mirroring "Sezonu rezultāti": Year | 1st | 2nd | 3rd | Team) */
            <div className="w-full bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl overflow-hidden shadow-xl">
              <div className="bg-[#14191E] border-b border-[#2A323B] px-4 py-3 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Crown className="w-4 h-4 text-[#FACC15]" />
                  <span className="font-display font-extrabold text-base tracking-wider text-white uppercase">
                    SEASON RESULTS
                  </span>
                </div>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8]">
                  {seasonSummaries.length}{' '}
                  {seasonSummaries.length === 1 ? 'YEAR' : 'YEARS'}
                </span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[460px]">
                  <thead>
                    <tr className="bg-[#14191E]/70 border-b border-[#2A323B] text-[10px] font-extrabold uppercase tracking-wider text-[#8A99AD]">
                      <th className="py-2.5 px-3">Year</th>
                      <th className="py-2.5 px-3 text-[#FACC15]">1st Place</th>
                      <th className="py-2.5 px-3 text-[#CBD5E1]">2nd Place</th>
                      <th className="py-2.5 px-3 text-[#D97706]">3rd Place</th>
                      <th className="py-2.5 px-3 text-[#38BDF8]">Team</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#2A323B]/70 text-xs">
                    {seasonSummaries.map((season) => (
                      <tr
                        key={season.year}
                        className="hover:bg-[#222930]/70 transition"
                      >
                        <td className="py-3 px-3 font-display font-extrabold text-base text-[#FF6B00] whitespace-nowrap">
                          {season.year}
                        </td>
                        <td className="py-3 px-3 font-display font-extrabold text-sm text-white uppercase">
                          <div>{season.first?.displayName || '—'}</div>
                          {season.first && (
                            <span className="text-[10px] font-mono font-bold text-[#FACC15]">
                              {season.first.totalPoints} PTS
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-display font-bold text-sm text-white/90 uppercase">
                          <div>{season.second?.displayName || '—'}</div>
                          {season.second && (
                            <span className="text-[10px] font-mono text-[#8A99AD]">
                              {season.second.totalPoints} PTS
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-display font-bold text-sm text-white/90 uppercase">
                          <div>{season.third?.displayName || '—'}</div>
                          {season.third && (
                            <span className="text-[10px] font-mono text-[#8A99AD]">
                              {season.third.totalPoints} PTS
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 font-display font-extrabold text-xs uppercase">
                          {season.championTeam ? (
                            <div className="flex items-center gap-1.5">
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor: season.championTeam.colorHex,
                                }}
                              />
                              <span className="text-white">
                                {season.championTeam.teamName}
                              </span>
                            </div>
                          ) : (
                            <span className="text-[#8A99AD] font-bold">
                              N/A
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* TRACK DAY PRO SEASON CHAMPION CARDS (Mobile-first Year-by-Year Podium + Winning Team) */
            seasonSummaries.map((season) => (
              <div
                key={season.year}
                className="w-full bg-[#1C2228] border-2 border-[#2A323B] rounded-3xl overflow-hidden shadow-xl flex flex-col"
              >
                {/* Year Banner Header */}
                <div className="bg-[#14191E] border-b border-[#2A323B] px-4 py-3 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5">
                    <div className="w-9 h-9 rounded-xl bg-[#FACC15]/15 border border-[#FACC15]/60 flex items-center justify-center text-[#FACC15]">
                      <Crown className="w-5 h-5" />
                    </div>
                    <div className="flex flex-col">
                      <span className="font-display font-extrabold text-2xl tracking-wider text-white leading-none">
                        {season.year}
                      </span>
                      <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#FF6B00]">
                        SEASON CHAMPIONS
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] font-extrabold uppercase tracking-wider px-3 py-1 rounded-full bg-[#1C2228] border border-[#2A323B] text-[#8A99AD]">
                    {season.racesCount}{' '}
                    {season.racesCount === 1 ? 'RACE' : 'RACES'}
                  </span>
                </div>

                {/* Top 3 Individual Podium Rows */}
                <div className="p-3.5 flex flex-col gap-2">
                  {[
                    {
                      place: '1ST',
                      driver: season.first,
                      badgeClass:
                        'bg-[#FACC15]/20 border-[#FACC15] text-[#FACC15]',
                      rowBorder: 'border-[#FACC15]/50 bg-[#14191E]',
                    },
                    {
                      place: '2ND',
                      driver: season.second,
                      badgeClass:
                        'bg-[#CBD5E1]/20 border-[#CBD5E1] text-[#CBD5E1]',
                      rowBorder: 'border-[#2A323B] bg-[#14191E]/75',
                    },
                    {
                      place: '3RD',
                      driver: season.third,
                      badgeClass:
                        'bg-[#D97706]/20 border-[#D97706] text-[#F59E0B]',
                      rowBorder: 'border-[#2A323B] bg-[#14191E]/75',
                    },
                  ].map((slot) => (
                    <div
                      key={slot.place}
                      className={`w-full rounded-2xl border px-3 py-2 flex items-center justify-between gap-2 ${slot.rowBorder}`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`min-w-[40px] h-7 rounded-full border font-display font-extrabold text-xs flex items-center justify-center shrink-0 ${slot.badgeClass}`}
                        >
                          {slot.place}
                        </span>
                        <span className="font-display font-extrabold text-base tracking-wide text-white uppercase truncate">
                          {slot.driver ? slot.driver.displayName : '—'}
                        </span>
                      </div>
                      {slot.driver && (
                        <span className="font-display font-extrabold text-sm text-[#FF6B00] shrink-0">
                          {slot.driver.totalPoints} PTS
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* #1 Winning Team Footer Banner */}
                <div className="mx-3.5 mb-3.5 bg-[#14191E] border border-[#38BDF8]/40 rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div
                      className="w-8 h-8 rounded-full bg-[#1C2228] flex items-center justify-center overflow-hidden shrink-0"
                      style={{
                        borderWidth: '2px',
                        borderStyle: 'solid',
                        borderColor: season.championTeam?.colorHex || '#2A323B',
                      }}
                    >
                      {season.championTeam?.logoUrl ? (
                        <img
                          src={season.championTeam.logoUrl}
                          alt={season.championTeam.teamName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Shield
                          className="w-4 h-4"
                          style={{
                            color: season.championTeam?.colorHex || '#8A99AD',
                          }}
                        />
                      )}
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#38BDF8]">
                        CHAMPION TEAM
                      </span>
                      <span className="font-display font-extrabold text-sm sm:text-base tracking-wider text-white uppercase truncate">
                        {season.championTeam
                          ? season.championTeam.teamName
                          : 'N/A'}
                      </span>
                    </div>
                  </div>
                  {season.championTeam ? (
                    <span className="font-display font-extrabold text-sm text-[#38BDF8] shrink-0">
                      {season.championTeam.totalPoints} PTS
                    </span>
                  ) : (
                    <span className="text-[10px] font-extrabold uppercase text-[#8A99AD] shrink-0">
                      NO TEAM
                    </span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // 3. INDIVIDUAL RECORDS & TEAM RECORDS (Ready for Next Materials)
  // =========================================================================
  const isIndividual = subView === 'individual-records'
  return (
    <div className="flex flex-col flex-1 w-full">
      {renderHeader(
        isIndividual ? 'INDIVIDUAL RECORDS' : 'TEAM RECORDS',
        () => setSubView('menu')
      )}

      <div className="px-5 flex-1 flex flex-col pb-5">
        <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
          <div
            className={`w-16 h-16 rounded-2xl bg-[#14191E] border border-[#2A323B] flex items-center justify-center mb-3 ${
              isIndividual ? 'text-[#FF6B00]' : 'text-[#38BDF8]'
            }`}
          >
            {isIndividual ? (
              <Medal className="w-8 h-8" />
            ) : (
              <Shield className="w-8 h-8" />
            )}
          </div>
          <h2 className="font-display font-extrabold text-2xl tracking-wider text-white uppercase mb-1">
            {isIndividual ? 'INDIVIDUAL RECORDS' : 'TEAM RECORDS'}
          </h2>
          <p className="text-xs text-[#8A99AD] max-w-xs mb-6">
            Ready for your {isIndividual ? 'individual' : 'team'} records table and criteria — share the materials and we will wire it straight into this Hall of Fame screen!
          </p>
          <button
            type="button"
            onClick={() => setSubView('menu')}
            className="px-6 py-2.5 rounded-full bg-[#FF6B00] hover:bg-[#ff7b1a] text-black font-display font-extrabold text-sm tracking-wider uppercase shadow-lg shadow-[#FF6B00]/20 transition cursor-pointer"
          >
            Back to Hall of Fame
          </button>
        </div>
      </div>
    </div>
  )
}
