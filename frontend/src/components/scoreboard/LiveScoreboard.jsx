import { Activity, Target } from 'lucide-react';
import { StatusBadge } from '../common/UI.jsx';
import { getBallBadgeClasses } from '../../utils/constants.js';

export function LiveScoreboard({ match, wsStatus, reconnectAttempt, lastSeq }) {
  if (!match) return null;

  const isChasing = match.currentInnings === 2 && match.target;
  const recentBalls = match.recentBalls || [];

  return (
    <section
      className="relative overflow-hidden rounded-2xl border border-[#1e3454] bg-gradient-to-br from-[#0f1f36] via-[#0c1a2e] to-[#081523] p-4 shadow-xl shadow-black/30 sm:p-6"
      aria-label="Live match scoreboard"
    >
      {/* Subtle cricket pitch green ambient glow */}
      <div
        className="pointer-events-none absolute -right-20 -top-20 h-56 w-56 rounded-full bg-emerald-500/10 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative flex flex-wrap items-center justify-between gap-2 border-b border-[#1a2d4d] pb-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
              Cycle #{match.matchCycle} • Innings {match.currentInnings} of 2
            </span>
            <span className="text-xs text-slate-500">•</span>
            <span className="truncate text-xs text-slate-400">{match.venue}</span>
          </div>
          <h1 className="mt-0.5 truncate text-base font-bold text-white sm:text-xl">
            {match.teamA?.name} <span className="text-slate-400 font-normal">vs</span>{' '}
            {match.teamB?.name}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge status={wsStatus} attempt={reconnectAttempt} />
          <span className="hidden rounded-md border border-[#1e3454] bg-[#081120]/80 px-2 py-1 font-mono text-[11px] text-slate-400 tabular-nums sm:inline">
            seq #{lastSeq || match.lastSeq || 0}
          </span>
        </div>
      </div>

      {/* Main score row */}
      <div className="relative mt-4 grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-400">
            Batting: <span className="text-emerald-300">{match.battingTeam}</span>
            <span className="mx-2 text-slate-600">|</span>
            Bowling: <span className="text-slate-200">{match.bowlingTeam}</span>
          </p>

          <div className="mt-1.5 flex flex-wrap items-baseline gap-3">
            <span className="text-4xl font-extrabold tracking-tight text-white tabular-nums sm:text-5xl">
              {match.runs}/{match.wickets}
            </span>
            <span className="text-lg font-semibold text-slate-300 tabular-nums sm:text-xl">
              ({match.overs} <span className="text-sm font-normal text-slate-400">ov / {match.oversLimit}</span>)
            </span>
          </div>

          {isChasing && (
            <div className="mt-2 inline-flex flex-wrap items-center gap-2 rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-200">
              <Target className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
              <span>
                Target <strong className="tabular-nums">{match.target}</strong> • Need{' '}
                <strong className="tabular-nums">{match.runsRequired}</strong> off{' '}
                <strong className="tabular-nums">{match.ballsRemaining}</strong> balls
                {match.requiredRunRate !== null && (
                  <>
                    {' '}
                    • RRR <strong className="tabular-nums">{match.requiredRunRate.toFixed(2)}</strong>
                  </>
                )}
              </span>
            </div>
          )}

          {!isChasing && match.lastResult && (
            <p className="mt-2 text-xs font-medium text-slate-400">
              Previous result: <span className="text-slate-200">{match.lastResult}</span>
            </p>
          )}
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-[#1a2d4d] bg-[#081120]/70 px-4 py-2.5">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">CRR</p>
            <p className="text-xl font-bold text-emerald-400 tabular-nums">
              {Number(match.runRate || 0).toFixed(2)}
            </p>
          </div>
          <div className="h-8 w-px bg-[#1a2d4d]" aria-hidden="true" />
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              This Over
            </p>
            <p className="text-xl font-bold text-white tabular-nums">{match.currentOverRuns || 0}</p>
          </div>
        </div>
      </div>

      {/* Active Batters & Bowler */}
      <div className="relative mt-4 grid gap-2.5 border-t border-[#1a2d4d] pt-3.5 sm:grid-cols-3">
        <div className="rounded-xl border border-emerald-500/20 bg-[#0b1628]/80 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-400">
            Striker *
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-white">{match.striker}</p>
          {match.strikerStat && (
            <p className="text-xs text-slate-300 tabular-nums">
              {match.strikerStat.runs} ({match.strikerStat.balls}) • 4s:{match.strikerStat.fours} 6s:
              {match.strikerStat.sixes}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#1a2d4d] bg-[#0b1628]/80 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Non-Striker
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-slate-100">{match.nonStriker}</p>
          {match.nonStrikerStat && (
            <p className="text-xs text-slate-300 tabular-nums">
              {match.nonStrikerStat.runs} ({match.nonStrikerStat.balls}) • 4s:
              {match.nonStrikerStat.fours} 6s:{match.nonStrikerStat.sixes}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-[#1a2d4d] bg-[#0b1628]/80 px-3 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Bowling
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold text-slate-100">
            {match.currentBowler}
          </p>
          {match.bowlerStat && (
            <p className="text-xs text-slate-300 tabular-nums">
              {match.bowlerStat.wickets}-{match.bowlerStat.runsConceded} (
              {Math.floor((match.bowlerStat.legalBalls || 0) / 6)}.
              {(match.bowlerStat.legalBalls || 0) % 6} ov)
            </p>
          )}
        </div>
      </div>

      {/* Recent delivery strip */}
      <div className="relative mt-3.5 flex items-center gap-2 overflow-x-auto pb-1">
        <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          <Activity className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
          Recent
        </span>
        {recentBalls.length === 0 ? (
          <span className="text-xs text-slate-500">Waiting for first delivery...</span>
        ) : (
          recentBalls.map((rb) => (
            <span
              key={rb.seq}
              className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-full border px-2 text-xs font-bold tabular-nums ${getBallBadgeClasses(rb)}`}
              title={`Over ${rb.over}.${rb.ballInOver} (seq #${rb.seq})`}
            >
              {rb.label}
            </span>
          ))
        )}
      </div>
    </section>
  );
}
