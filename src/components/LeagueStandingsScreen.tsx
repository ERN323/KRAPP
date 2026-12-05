import React, { useState, useEffect, useMemo } from 'react'
import {
  Trophy,
  Shield,
  Award,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Search,
  Medal,
  Crown,
  Flag,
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

export type StandingsSubView =
  | 'menu'
  | 'individual'
  | 'teams'
  | 'heavyweight'
  | 'debitant'

interface DriverStandingRow {
  driverId: string
  displayName: string
  driverNumber: string
  teamId: string | null
  teamName: string | null
  teamColorHex: string
  tags: string[]
  totalPoints: number
  racesCount: number
  wins: number
  podiums: number
  bestPos: number | null
  overallRank: number
  categoryRank: number
  countback: number[]
  latestPos: number | null
  raceBreakdown: {
    eventId: string
    eventName: string
    eventDate: string
    overallPos: number | null
    qualiPos: number | null
    totalPoints: number
    racePoints: number
    qualiPoints: number
    polePoints: number
    fastestLapPoints: number
    isDsq: boolean
  }[]
}

interface TeamStandingRow {
  teamId: string
  teamName: string
  colorHex: string
  logoUrl: string | null
  totalPoints: number
  wins: number
  podiums: number
  rank: number
  contributors: {
    driverId: string
    displayName: string
    driverNumber: string
    points: number
    races: number
  }[]
}

interface LeagueStandingsScreenProps {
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

export const LeagueStandingsScreen: React.FC<LeagueStandingsScreenProps> = ({
  league,
  members,
  teams,
  events,
  onBack,
}) => {
  const [subView, setSubView] = useState<StandingsSubView>('menu')
  const [loading, setLoading] = useState(true)
  const [eventPoints, setEventPoints] = useState<EventPointsRow[]>([])
  const [eventEntries, setEventEntries] = useState<EventEntryRow[]>([])

  // Available years extracted from scheduled/completed league events & loaded results
  const availableYears = useMemo(() => {
    const years = new Set<string>()
    events.forEach((ev) => {
      if (ev.eventDate && ev.eventDate.length >= 4) {
        years.add(ev.eventDate.slice(0, 4))
      }
    })
    eventPoints.forEach((p) => {
      if (p.eventDate && p.eventDate.length >= 4) {
        years.add(p.eventDate.slice(0, 4))
      }
    })
    if (years.size === 0) {
      years.add(String(new Date().getFullYear()))
    }
    return Array.from(years).sort((a, b) => b.localeCompare(a))
  }, [events, eventPoints])

  // Default to the year of the latest event that has points, or the latest available year
  const [selectedYear, setSelectedYear] = useState<string>(
    () => availableYears[0] || String(new Date().getFullYear())
  )
  const [isYearPickerOpen, setIsYearPickerOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedDriverId, setExpandedDriverId] = useState<string | null>(null)
  const [expandedTeamId, setExpandedTeamId] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    fetchLeagueStandingsDataInSupabase(league.id).then((res) => {
      if (!active) return
      setEventPoints(res.eventPoints)
      setEventEntries(res.eventEntries)

      // Auto-select the year that actually has uploaded results if current selection has none
      if (res.eventPoints.length > 0) {
        const eventById = new Map(events.map((e) => [e.id, e]))
        const resultYears = Array.from(
          new Set(
            res.eventPoints
              .map(
                (p) =>
                  (p.eventDate || eventById.get(p.eventId)?.eventDate)?.slice(
                    0,
                    4
                  )
              )
              .filter((y): y is string => Boolean(y))
          )
        ).sort((a, b) => b.localeCompare(a))
        if (resultYears.length > 0) {
          setSelectedYear((curr) =>
            curr === 'ALL' || resultYears.includes(curr)
              ? curr
              : resultYears[0]
          )
        }
      }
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

  // Filter event points by selected year ('ALL' or YYYY)
  const filteredEventPoints = useMemo(() => {
    if (selectedYear === 'ALL') return eventPoints
    return eventPoints.filter((p) => {
      const dateStr = p.eventDate || eventsMap.get(p.eventId)?.eventDate || ''
      return dateStr.startsWith(selectedYear)
    })
  }, [eventPoints, eventsMap, selectedYear])

  // Compute Individual Standings (exact tie-break rules from v_driver_standings)
  const individualStandings: DriverStandingRow[] = useMemo(() => {
    const byDriver = new Map<string, EventPointsRow[]>()
    for (const row of filteredEventPoints) {
      const arr = byDriver.get(row.driverId) || []
      arr.push(row)
      byDriver.set(row.driverId, arr)
    }

    const rows: DriverStandingRow[] = []
    byDriver.forEach((driverPts, driverId) => {
      const member = membersMap.get(driverId)
      const fullName = member
        ? `${member.firstName} ${member.surname}`.trim() ||
          member.displayName ||
          member.handle.replace(/^@/, '')
        : 'Driver'

      const teamFromRoster = teams.find((t) =>
        t.members.some((tm) => tm.driverId === driverId)
      )
      const teamId = member?.teamId || teamFromRoster?.id || null
      const teamName = member?.teamName || teamFromRoster?.name || null
      const teamColorHex =
        member?.teamColorHex || teamFromRoster?.colorHex || '#FF6B00'
      const tags = member?.tags || []

      let totalPoints = 0
      let wins = 0
      let podiums = 0
      let bestPos: number | null = null
      const countback: number[] = []

      const breakdown = driverPts
        .map((p) => {
          const ev = eventsMap.get(p.eventId)
          totalPoints += p.totalPoints
          if (p.overallPos === 1) wins++
          if (p.overallPos != null && p.overallPos <= 3) podiums++
          if (
            p.overallPos != null &&
            (bestPos === null || p.overallPos < bestPos)
          ) {
            bestPos = p.overallPos
          }
          countback.push(p.overallPos ?? 9999)

          return {
            eventId: p.eventId,
            eventName: p.eventName || ev?.name || `Round ${p.roundNo}`,
            eventDate: p.eventDate || ev?.eventDate || '',
            overallPos: p.overallPos,
            qualiPos: p.qualiPos,
            totalPoints: p.totalPoints,
            racePoints: p.racePoints,
            qualiPoints: p.qualiPoints,
            polePoints: p.polePoints,
            fastestLapPoints: p.fastestLapPoints,
            isDsq: p.isDsq,
          }
        })
        .sort((a, b) => b.eventDate.localeCompare(a.eventDate))

      countback.sort((a, b) => a - b)
      const latestPos =
        breakdown.find((b) => b.overallPos != null)?.overallPos ?? null

      rows.push({
        driverId,
        displayName: fullName,
        driverNumber: member?.driverNumber || '',
        teamId,
        teamName,
        teamColorHex,
        tags,
        totalPoints,
        racesCount: breakdown.length,
        wins,
        podiums,
        bestPos,
        overallRank: 1,
        categoryRank: 1,
        countback,
        latestPos,
        raceBreakdown: breakdown,
      })
    })

    rows.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
      const cb = compareCountback(a.countback, b.countback)
      if (cb !== 0) return cb
      return (a.latestPos ?? 9999) - (b.latestPos ?? 9999)
    })

    return rows.map((r, idx) => ({
      ...r,
      overallRank: idx + 1,
      categoryRank: idx + 1,
    }))
  }, [filteredEventPoints, membersMap, teams, eventsMap])

  // Compute Tag-Filtered Standings (95 KG+ / Heavyweight & Debitant)
  const heavyweightStandings: DriverStandingRow[] = useMemo(() => {
    return individualStandings
      .filter((r) =>
        r.tags.some((t) => {
          const clean = t.toLowerCase().trim()
          return (
            clean === '#heavyweight' ||
            clean === 'heavyweight' ||
            clean.includes('95')
          )
        })
      )
      .map((r, idx) => ({ ...r, categoryRank: idx + 1 }))
  }, [individualStandings])

  const debitantStandings: DriverStandingRow[] = useMemo(() => {
    return individualStandings
      .filter((r) =>
        r.tags.some((t) => {
          const clean = t.toLowerCase().trim()
          return clean === '#debitant' || clean.includes('debitant')
        })
      )
      .map((r, idx) => ({ ...r, categoryRank: idx + 1 }))
  }, [individualStandings])

  // Compute Team Standings (sums driver points by event_entries.team_id, fallback to current roster team)
  const teamStandings: TeamStandingRow[] = useMemo(() => {
    const entryTeamLookup = new Map<string, string | null>()
    eventEntries.forEach((ee) => {
      entryTeamLookup.set(`${ee.eventId}:${ee.driverId}`, ee.teamId)
    })

    const acc = new Map<
      string,
      {
        totalPoints: number
        wins: number
        podiums: number
        byDriver: Map<string, { points: number; races: number }>
      }
    >()

    // Initialize every team in the league so teams appear even before their first points
    teams.forEach((t) => {
      acc.set(t.id, {
        totalPoints: 0,
        wins: 0,
        podiums: 0,
        byDriver: new Map(),
      })
    })

    for (const p of filteredEventPoints) {
      const entryTeamId = entryTeamLookup.get(`${p.eventId}:${p.driverId}`)
      const member = membersMap.get(p.driverId)
      const rosterTeam = teams.find((t) =>
        t.members.some((tm) => tm.driverId === p.driverId)
      )
      const resolvedTeamId = entryTeamId || member?.teamId || rosterTeam?.id
      if (!resolvedTeamId || !teamsMap.has(resolvedTeamId)) continue

      const bucket = acc.get(resolvedTeamId)
      if (!bucket) continue
      bucket.totalPoints += p.totalPoints
      if (p.overallPos === 1) bucket.wins++
      if (p.overallPos != null && p.overallPos <= 3) bucket.podiums++

      const prevDriver = bucket.byDriver.get(p.driverId) || {
        points: 0,
        races: 0,
      }
      bucket.byDriver.set(p.driverId, {
        points: prevDriver.points + p.totalPoints,
        races: prevDriver.races + 1,
      })
    }

    const result: TeamStandingRow[] = []
    acc.forEach((bucket, teamId) => {
      const teamObj = teamsMap.get(teamId)
      if (!teamObj) return
      const contributors = Array.from(bucket.byDriver.entries())
        .map(([driverId, stats]) => {
          const m = membersMap.get(driverId)
          const name = m
            ? `${m.firstName} ${m.surname}`.trim() ||
              m.displayName ||
              m.handle.replace(/^@/, '')
            : 'Driver'
          return {
            driverId,
            displayName: name,
            driverNumber: m?.driverNumber || '',
            points: stats.points,
            races: stats.races,
          }
        })
        .sort((a, b) => b.points - a.points)

      result.push({
        teamId,
        teamName: teamObj.name,
        colorHex: teamObj.colorHex || '#FF6B00',
        logoUrl: teamObj.logoUrl,
        totalPoints: bucket.totalPoints,
        wins: bucket.wins,
        podiums: bucket.podiums,
        rank: 1,
        contributors,
      })
    })

    result.sort((a, b) => {
      if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints
      if (b.wins !== a.wins) return b.wins - a.wins
      if (b.podiums !== a.podiums) return b.podiums - a.podiums
      return a.teamName.localeCompare(b.teamName)
    })

    return result.map((t, idx) => ({ ...t, rank: idx + 1 }))
  }, [filteredEventPoints, eventEntries, teams, teamsMap, membersMap])

  // Reusable Header Bar matching the Wireframe (`BACK` | `TITLE` | `YEAR PILL`)
  const renderStandingsHeader = (title: string, handleBack: () => void) => (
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

        {/* Circular / Pill Year Selector (Matching "2027" in Wireframe) */}
        <button
          type="button"
          onClick={() => setIsYearPickerOpen((o) => !o)}
          title="Select Championship Year"
          className={`min-w-[54px] h-9 px-3 rounded-full border active:scale-95 transition flex items-center justify-center gap-1 cursor-pointer shrink-0 ${
            isYearPickerOpen
              ? 'bg-[#FF6B00] border-white text-black shadow-md shadow-[#FF6B00]/20'
              : 'bg-[#252D35] hover:bg-[#2E3842] border-[#36414D] text-[#FF6B00]'
          }`}
        >
          <span className="font-display font-extrabold text-sm tracking-wider uppercase">
            {selectedYear}
          </span>
        </button>
      </div>

      {/* Expandable Year Picker Strip */}
      {isYearPickerOpen && (
        <div className="w-full bg-[#1C2228] border-2 border-[#FF6B00]/70 rounded-2xl p-3 flex items-center justify-between gap-2 shadow-2xl">
          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#8A99AD] shrink-0">
            SEASON YEAR:
          </span>
          <div className="flex items-center flex-wrap justify-end gap-1.5">
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setSelectedYear(yr)
                  setIsYearPickerOpen(false)
                }}
                className={`px-3 py-1 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-[#FF6B00] text-black border border-white'
                    : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
                }`}
              >
                {yr}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSelectedYear('ALL')
                setIsYearPickerOpen(false)
              }}
              className={`px-3 py-1 rounded-full font-display font-extrabold text-xs tracking-wider uppercase transition cursor-pointer ${
                selectedYear === 'ALL'
                  ? 'bg-[#FF6B00] text-black border border-white'
                  : 'bg-[#14191E] hover:bg-[#252D35] text-white border border-[#2A323B]'
              }`}
            >
              ALL
            </button>
          </div>
        </div>
      )}
    </header>
  )

  const getRankBadgeStyle = (rank: number) => {
    if (rank === 1)
      return 'bg-[#FACC15] text-black border-[#FEF08A] shadow-md shadow-[#FACC15]/25'
    if (rank === 2)
      return 'bg-[#E2E8F0] text-black border-white shadow-md'
    if (rank === 3)
      return 'bg-[#D97706] text-black border-[#F59E0B] shadow-md'
    return 'bg-[#14191E] text-[#8A99AD] border-[#2A323B]'
  }

  // =========================================================================
  // VIEW 1: STANDINGS HUB MENU (Matching Wireframe: 4 Stacked Cards)
  // =========================================================================
  if (subView === 'menu') {
    const individualLeader = individualStandings[0] || null
    const teamLeader =
      teamStandings.find((t) => t.totalPoints > 0) || teamStandings[0] || null
    const heavyLeader = heavyweightStandings[0] || null
    const debitantLeader = debitantStandings[0] || null

    const cards: {
      id: StandingsSubView
      title: string
      subtitle: string
      leaderText: string
      countBadge: string
      accent: 'orange' | 'cyan'
      icon: React.ReactNode
    }[] = [
      {
        id: 'individual',
        title: 'INDIVIDUAL STANDINGS',
        subtitle: 'Overall driver championship table',
        leaderText: individualLeader
          ? `1. ${individualLeader.displayName} (${individualLeader.totalPoints} pts)`
          : 'No race results uploaded yet',
        countBadge: `${individualStandings.length} Drivers`,
        accent: 'orange',
        icon: <Trophy className="w-6 h-6 text-[#FF6B00]" />,
      },
      {
        id: 'teams',
        title: 'TEAM STANDINGS',
        subtitle: 'Combined team points across all rounds',
        leaderText: teamLeader
          ? `1. ${teamLeader.teamName} (${teamLeader.totalPoints} pts)`
          : 'No teams created yet',
        countBadge: `${teamStandings.length} Teams`,
        accent: 'cyan',
        icon: <Shield className="w-6 h-6 text-[#38BDF8]" />,
      },
      {
        id: 'heavyweight',
        title: '95 KG+ STANDINGS',
        subtitle: 'Filtered by #heavyweight driver tag',
        leaderText: heavyLeader
          ? `1. ${heavyLeader.displayName} (${heavyLeader.totalPoints} pts)`
          : 'No #heavyweight results yet',
        countBadge: `${heavyweightStandings.length} Heavyweights`,
        accent: 'orange',
        icon: <Award className="w-6 h-6 text-[#FF6B00]" />,
      },
      {
        id: 'debitant',
        title: 'DEBITANTI STANDINGS',
        subtitle: 'Filtered by #debitant rookie tag',
        leaderText: debitantLeader
          ? `1. ${debitantLeader.displayName} (${debitantLeader.totalPoints} pts)`
          : 'No #debitant results yet',
        countBadge: `${debitantStandings.length} Debitants`,
        accent: 'cyan',
        icon: <Sparkles className="w-6 h-6 text-[#38BDF8]" />,
      },
    ]

    return (
      <div className="flex flex-col flex-1 w-full">
        {renderStandingsHeader('STANDINGS', onBack)}

        <div className="px-5 flex-1 flex flex-col gap-3.5 pb-2">
          {loading ? (
            <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-8 flex items-center justify-center text-xs font-bold uppercase tracking-wider text-[#8A99AD]">
              Loading championship standings...
            </div>
          ) : (
            cards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => {
                  setSearchQuery('')
                  setExpandedDriverId(null)
                  setExpandedTeamId(null)
                  setSubView(card.id)
                }}
                className={`group w-full flex-1 min-h-[118px] bg-[#1C2228] hover:bg-[#222930] border-2 border-[#2A323B] ${
                  card.accent === 'orange'
                    ? 'hover:border-[#FF6B00]/80'
                    : 'hover:border-[#38BDF8]/80'
                } active:scale-[0.99] transition-all rounded-3xl p-4 sm:p-5 flex items-center justify-between gap-3 text-left shadow-lg cursor-pointer`}
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <div className="w-12 h-12 rounded-2xl bg-[#14191E] border border-[#2A323B] flex items-center justify-center shrink-0 shadow-inner">
                    {card.icon}
                  </div>
                  <div className="flex flex-col min-w-0">
                    <span className="font-display font-extrabold text-xl sm:text-2xl tracking-wider text-[#FF6B00] uppercase leading-tight truncate">
                      {card.title}
                    </span>
                    <span className="text-[11px] text-[#8A99AD] truncate">
                      {card.subtitle}
                    </span>
                    <div className="flex items-center gap-2 mt-1.5 flex-wrap">
                      <span className="text-[10px] font-bold text-white/90 truncate max-w-[190px]">
                        {card.leaderText}
                      </span>
                      <span
                        className={`text-[9px] font-extrabold uppercase px-2 py-0.5 rounded-full border shrink-0 ${
                          card.accent === 'orange'
                            ? 'bg-[#FF6B00]/15 border-[#FF6B00]/40 text-[#FF6B00]'
                            : 'bg-[#38BDF8]/15 border-[#38BDF8]/40 text-[#38BDF8]'
                        }`}
                      >
                        {card.countBadge}
                      </span>
                    </div>
                  </div>
                </div>

                <ChevronRight className="w-5 h-5 text-[#8A99AD] group-hover:text-[#FF6B00] group-hover:translate-x-0.5 transition-all shrink-0" />
              </button>
            ))
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // VIEW 2: TEAM STANDINGS LEADERBOARD
  // =========================================================================
  if (subView === 'teams') {
    return (
      <div className="flex flex-col flex-1 w-full">
        {renderStandingsHeader('TEAM STANDINGS', () => setSubView('menu'))}

        <div className="px-5 flex-1 flex flex-col gap-3 overflow-y-auto pb-2">
          {teamStandings.length === 0 ? (
            <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
              <Shield className="w-10 h-10 text-[#38BDF8] mb-3" />
              <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
                NO TEAM STANDINGS YET
              </h2>
              <p className="text-xs text-[#8A99AD] max-w-xs">
                Create teams in League Settings, assign drivers to them, and upload race results to populate the team championship.
              </p>
            </div>
          ) : (
            <>
              {/* Top 3 Team Podium Banner */}
              {teamStandings.some((t) => t.totalPoints > 0) && (
                <div className="grid grid-cols-3 gap-2 items-end pt-1">
                  {[teamStandings[1], teamStandings[0], teamStandings[2]].map(
                    (team, slotIdx) => {
                      const podiumPos = slotIdx === 1 ? 1 : slotIdx === 0 ? 2 : 3
                      if (!team) {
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
                          key={team.teamId}
                          className={`bg-[#1C2228] border-2 rounded-2xl p-2.5 flex flex-col items-center text-center shadow-lg ${
                            isFirst
                              ? 'border-[#FACC15] min-h-[132px] justify-between'
                              : 'border-[#2A323B] min-h-[112px] justify-between'
                          }`}
                        >
                          {isFirst ? (
                            <Crown className="w-4 h-4 text-[#FACC15]" />
                          ) : (
                            <span className="font-display font-extrabold text-xs text-[#8A99AD]">
                              #{podiumPos}
                            </span>
                          )}
                          <div
                            className="w-10 h-10 rounded-full bg-[#14191E] flex items-center justify-center overflow-hidden my-1"
                            style={{
                              borderWidth: '2px',
                              borderStyle: 'solid',
                              borderColor: team.colorHex,
                            }}
                          >
                            {team.logoUrl ? (
                              <img
                                src={team.logoUrl}
                                alt={team.teamName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Shield
                                className="w-5 h-5"
                                style={{ color: team.colorHex }}
                              />
                            )}
                          </div>
                          <span className="font-display font-extrabold text-xs tracking-wider text-white uppercase line-clamp-1 w-full">
                            {team.teamName}
                          </span>
                          <span className="font-display font-extrabold text-sm text-[#FF6B00]">
                            {team.totalPoints} PTS
                          </span>
                        </div>
                      )
                    }
                  )}
                </div>
              )}

              {/* Full Ranked Team List */}
              <div className="flex flex-col gap-2.5">
                {teamStandings.map((team) => {
                  const isExpanded = expandedTeamId === team.teamId
                  return (
                    <div
                      key={team.teamId}
                      className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl overflow-hidden shadow-md"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedTeamId(isExpanded ? null : team.teamId)
                        }
                        className="w-full p-3.5 flex items-center justify-between gap-3 text-left hover:bg-[#222930] transition cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-8 h-8 rounded-full border font-display font-extrabold text-sm flex items-center justify-center shrink-0 ${getRankBadgeStyle(
                              team.rank
                            )}`}
                          >
                            {team.rank}
                          </span>

                          <div
                            className="w-9 h-9 rounded-full bg-[#14191E] flex items-center justify-center overflow-hidden shrink-0"
                            style={{
                              borderWidth: '2px',
                              borderStyle: 'solid',
                              borderColor: team.colorHex,
                            }}
                          >
                            {team.logoUrl ? (
                              <img
                                src={team.logoUrl}
                                alt={team.teamName}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <Shield
                                className="w-4 h-4"
                                style={{ color: team.colorHex }}
                              />
                            )}
                          </div>

                          <div className="flex flex-col min-w-0">
                            <span className="font-display font-extrabold text-base tracking-wider text-white uppercase truncate">
                              {team.teamName}
                            </span>
                            <span className="text-[10px] font-bold text-[#8A99AD] uppercase tracking-wider">
                              {team.contributors.length} Scorers · {team.wins}{' '}
                              Wins · {team.podiums} Podiums
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <span className="font-display font-extrabold text-xl text-[#FF6B00] leading-none block">
                              {team.totalPoints}
                            </span>
                            <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                              PTS
                            </span>
                          </div>
                          <ChevronDown
                            className={`w-4 h-4 text-[#8A99AD] transition-transform ${
                              isExpanded ? 'rotate-180 text-[#FF6B00]' : ''
                            }`}
                          />
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="bg-[#14191E] border-t border-[#2A323B] px-3.5 py-2.5 flex flex-col gap-1.5">
                          <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8]">
                            TEAM DRIVER CONTRIBUTIONS ({selectedYear})
                          </span>
                          {team.contributors.length === 0 ? (
                            <span className="text-xs text-[#8A99AD]">
                              No drivers have scored points for this team in{' '}
                              {selectedYear} yet.
                            </span>
                          ) : (
                            team.contributors.map((c) => (
                              <div
                                key={c.driverId}
                                className="flex items-center justify-between text-xs py-1 border-b border-[#2A323B]/60 last:border-b-0"
                              >
                                <span className="font-bold text-white truncate">
                                  {c.displayName}
                                  {c.driverNumber ? ` #${c.driverNumber}` : ''}
                                  <span className="text-[#8A99AD] font-normal ml-1.5">
                                    ({c.races}{' '}
                                    {c.races === 1 ? 'race' : 'races'})
                                  </span>
                                </span>
                                <span className="font-display font-extrabold text-sm text-[#FF6B00] shrink-0">
                                  {c.points} PTS
                                </span>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </>
          )}
        </div>
      </div>
    )
  }

  // =========================================================================
  // VIEW 3: INDIVIDUAL / 95 KG+ / DEBITANTI DRIVER STANDINGS
  // =========================================================================
  const activeDriverList =
    subView === 'heavyweight'
      ? heavyweightStandings
      : subView === 'debitant'
        ? debitantStandings
        : individualStandings

  const activeTitle =
    subView === 'heavyweight'
      ? '95 KG+ STANDINGS'
      : subView === 'debitant'
        ? 'DEBITANTI STANDINGS'
        : 'INDIVIDUAL STANDINGS'

  const filteredDrivers = activeDriverList.filter((d) => {
    if (!searchQuery.trim()) return true
    const q = searchQuery.trim().toLowerCase()
    return (
      d.displayName.toLowerCase().includes(q) ||
      d.driverNumber.toLowerCase().includes(q) ||
      (d.teamName || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="flex flex-col flex-1 w-full">
      {renderStandingsHeader(activeTitle, () => setSubView('menu'))}

      <div className="px-5 flex-1 flex flex-col gap-3 overflow-y-auto pb-2">
        {activeDriverList.length === 0 ? (
          <div className="flex-1 bg-[#1C2228] border border-[#2A323B] rounded-3xl p-6 flex flex-col items-center justify-center text-center shadow-lg">
            <Medal className="w-10 h-10 text-[#FF6B00] mb-3" />
            <h2 className="font-display font-extrabold text-xl tracking-wider text-white uppercase mb-1">
              NO RESULTS FOR {selectedYear}
            </h2>
            <p className="text-xs text-[#8A99AD] max-w-xs">
              {subView === 'heavyweight'
                ? 'No drivers tagged #heavyweight have race results in this period yet. Assign #heavyweight in Manage Racers.'
                : subView === 'debitant'
                  ? 'No drivers tagged #debitant have race results in this period yet. Assign #debitant in Manage Racers.'
                  : 'Once an Admin uploads race results for this year, the championship leaderboard will automatically appear here.'}
            </p>
          </div>
        ) : (
          <>
            {/* Top 3 Podium Showcase */}
            <div className="grid grid-cols-3 gap-2 items-end pt-1">
              {[
                activeDriverList[1],
                activeDriverList[0],
                activeDriverList[2],
              ].map((driver, slotIdx) => {
                const podiumPos = slotIdx === 1 ? 1 : slotIdx === 0 ? 2 : 3
                if (!driver) {
                  return (
                    <div
                      key={`empty-drv-${slotIdx}`}
                      className="h-24 rounded-2xl bg-[#1C2228]/40 border border-[#2A323B]/50"
                    />
                  )
                }
                const isFirst = podiumPos === 1
                return (
                  <div
                    key={driver.driverId}
                    className={`bg-[#1C2228] border-2 rounded-2xl p-2.5 flex flex-col items-center text-center shadow-lg ${
                      isFirst
                        ? 'border-[#FACC15] min-h-[128px] justify-between'
                        : 'border-[#2A323B] min-h-[108px] justify-between'
                    }`}
                  >
                    <div className="flex items-center justify-center gap-1">
                      {isFirst ? (
                        <Crown className="w-4 h-4 text-[#FACC15]" />
                      ) : (
                        <span className="font-display font-extrabold text-xs text-[#8A99AD]">
                          P{podiumPos}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-col items-center w-full my-1">
                      <span className="font-display font-extrabold text-xs sm:text-sm tracking-wide text-white uppercase line-clamp-2 leading-tight">
                        {driver.displayName}
                      </span>
                      {driver.teamName && (
                        <span
                          className="text-[9px] font-extrabold uppercase mt-0.5 truncate max-w-full"
                          style={{ color: driver.teamColorHex }}
                        >
                          {driver.teamName}
                        </span>
                      )}
                    </div>

                    <span className="font-display font-extrabold text-base text-[#FF6B00] leading-none">
                      {driver.totalPoints} PTS
                    </span>
                  </div>
                )
              })}
            </div>

            {/* Search bar when there are 6+ drivers */}
            {activeDriverList.length >= 6 && (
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

            {/* Full Ranked Driver Standings List */}
            <div className="flex flex-col gap-2">
              {filteredDrivers.map((driver) => {
                const isExpanded = expandedDriverId === driver.driverId
                const displayRank =
                  subView === 'individual'
                    ? driver.overallRank
                    : driver.categoryRank

                return (
                  <div
                    key={driver.driverId}
                    className="w-full bg-[#1C2228] border border-[#2A323B] rounded-2xl overflow-hidden shadow-md"
                  >
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedDriverId(isExpanded ? null : driver.driverId)
                      }
                      className="w-full p-3 flex items-center justify-between gap-2.5 text-left hover:bg-[#222930] transition cursor-pointer"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full border font-display font-extrabold text-sm flex items-center justify-center shrink-0 ${getRankBadgeStyle(
                            displayRank
                          )}`}
                        >
                          {displayRank}
                        </span>

                        <div className="flex flex-col min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-display font-extrabold text-base tracking-wide text-white uppercase truncate leading-tight">
                              {driver.displayName}
                            </span>
                            {driver.driverNumber && (
                              <span className="text-[11px] font-mono font-bold text-[#FF6B00] shrink-0">
                                #{driver.driverNumber}
                              </span>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap mt-0.5">
                            {driver.teamName && (
                              <span
                                className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-[#14191E] border text-white flex items-center gap-1"
                                style={{ borderColor: driver.teamColorHex }}
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full"
                                  style={{
                                    backgroundColor: driver.teamColorHex,
                                  }}
                                />
                                {driver.teamName}
                              </span>
                            )}
                            {subView !== 'individual' && (
                              <span className="text-[9px] font-extrabold uppercase px-2 py-0.2 rounded-full bg-[#14191E] border border-[#2A323B] text-[#8A99AD]">
                                OVERALL P{driver.overallRank}
                              </span>
                            )}
                            <span className="text-[10px] text-[#8A99AD] font-semibold">
                              {driver.racesCount}R · {driver.wins}W ·{' '}
                              {driver.podiums}P
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <div className="text-right">
                          <span className="font-display font-extrabold text-xl text-[#FF6B00] leading-none block">
                            {driver.totalPoints}
                          </span>
                          <span className="text-[9px] font-extrabold uppercase tracking-widest text-[#8A99AD]">
                            PTS
                          </span>
                        </div>
                        <ChevronDown
                          className={`w-4 h-4 text-[#8A99AD] transition-transform ${
                            isExpanded ? 'rotate-180 text-[#FF6B00]' : ''
                          }`}
                        />
                      </div>
                    </button>

                    {/* Expandable Per-Race Breakdown */}
                    {isExpanded && (
                      <div className="bg-[#14191E] border-t border-[#2A323B] px-3.5 py-2.5 flex flex-col gap-1.5">
                        <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#38BDF8] flex items-center gap-1">
                          <Flag className="w-3 h-3" />
                          RACE-BY-RACE RESULTS ({selectedYear})
                        </span>
                        {driver.raceBreakdown.map((rb) => {
                          const fmtDate = rb.eventDate
                            ? rb.eventDate.split('-').reverse().join('.')
                            : ''
                          return (
                            <div
                              key={rb.eventId}
                              className="flex items-center justify-between gap-2 text-xs py-1 border-b border-[#2A323B]/60 last:border-b-0"
                            >
                              <div className="flex flex-col min-w-0">
                                <span className="font-display font-extrabold text-sm tracking-wide text-white uppercase truncate">
                                  {rb.eventName}
                                </span>
                                <span className="text-[10px] text-[#8A99AD] flex flex-wrap items-center gap-x-1.5">
                                  <span>{fmtDate}</span>
                                  {rb.racePoints > 0 && (
                                    <span className="text-white/80 font-semibold">
                                      · Race +{rb.racePoints}
                                    </span>
                                  )}
                                  {rb.qualiPos != null && (
                                    <span className="text-[#38BDF8] font-semibold">
                                      · Q{rb.qualiPos}
                                      {rb.qualiPoints > 0
                                        ? ` (+${rb.qualiPoints})`
                                        : ''}
                                    </span>
                                  )}
                                  {rb.fastestLapPoints > 0 && (
                                    <span className="text-[#A855F7] font-extrabold">
                                      · FL +{rb.fastestLapPoints}
                                    </span>
                                  )}
                                  {rb.polePoints > 0 && (
                                    <span className="text-[#FACC15] font-extrabold">
                                      · Pole +{rb.polePoints}
                                    </span>
                                  )}
                                </span>
                              </div>

                              <div className="flex items-center gap-2 shrink-0">
                                <span
                                  className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full border ${
                                    rb.isDsq
                                      ? 'bg-red-500/15 border-red-500/50 text-red-400'
                                      : 'bg-[#1C2228] border-[#2A323B] text-white'
                                  }`}
                                >
                                  {rb.isDsq
                                    ? 'DSQ'
                                    : rb.overallPos != null
                                      ? `P${rb.overallPos}`
                                      : 'DNS'}
                                </span>
                                <span className="font-display font-extrabold text-sm text-[#FF6B00] min-w-[46px] text-right">
                                  {rb.totalPoints} PTS
                                </span>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </>
        )}
      </div>
    </div>
  )
}
