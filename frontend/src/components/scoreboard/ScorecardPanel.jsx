import { ClipboardList, Sparkles, WifiOff } from 'lucide-react';
import { useState } from 'react';
import { formatTime } from '../../utils/constants.js';
import { EmptyState } from '../common/UI.jsx';

export function ScorecardPanel({ scorecard, offlineMeta = null }) {
  const [selectedIdx, setSelectedIdx] = useState(-1); // -1 = current innings

  if (!scorecard?.currentInnings) {
    return (
      <EmptyState
        icon={ClipboardList}
        title="Scorecard unavailable"
        description="Batting and bowling tables appear once the match starts."
      />
    );
  }

  const previous = scorecard.previousInnings || [];
  const active =
    selectedIdx === -1 || !previous[selectedIdx]
      ? scorecard.currentInnings
      : previous[selectedIdx];

  return (
    <div className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4">
      {offlineMeta && (
        <div
          className="mb-3 flex items-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200"
          role="status"
        >
          <WifiOff className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-hidden="true" />
          <span>
            Offline — showing <strong>last-known scorecard</strong> saved at{' '}
            {formatTime(offlineMeta.cachedAt)} (not live).
          </span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#1a2d4d] pb-3">
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Scorecard</h2>
          <p className="text-xs text-slate-400">
            {active.battingTeam} —{' '}
            <span className="font-semibold text-emerald-300 tabular-nums">
              {active.runs}/{active.wickets} ({active.overs} ov, RR {Number(active.runRate || 0).toFixed(2)})
            </span>
          </p>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedIdx(-1)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
              selectedIdx === -1
                ? 'bg-emerald-600 text-white'
                : 'border border-[#1e3454] bg-[#111f36] text-slate-300 hover:text-white'
            }`}
          >
            Live (Inn {scorecard.currentInnings.innings})
          </button>
          {previous.slice(0, 2).map((inn, idx) => (
            <button
              key={`${inn.globalInnings}-${idx}`}
              type="button"
              onClick={() => setSelectedIdx(idx)}
              className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition ${
                selectedIdx === idx
                  ? 'bg-emerald-600 text-white'
                  : 'border border-[#1e3454] bg-[#111f36] text-slate-300 hover:text-white'
              }`}
            >
              C{inn.matchCycle} Inn {inn.innings}
            </button>
          ))}
        </div>
      </div>

      {/* G2 — Innings highlights when viewing a completed innings */}
      {Array.isArray(active.summary) && active.summary.length > 0 && (
        <div className="mt-3 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3">
          <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            Innings Highlights
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs text-slate-200">
            {active.summary.slice(0, 3).map((line, i) => (
              <li key={i}>{line}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Batting Table */}
      <div className="mt-4">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          Batting — {active.battingTeam}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="border-b border-[#1a2d4d] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Batter</th>
                <th className="px-2 py-2 text-right">R</th>
                <th className="px-2 py-2 text-right">B</th>
                <th className="px-2 py-2 text-right">4s</th>
                <th className="px-2 py-2 text-right">6s</th>
                <th className="py-2 pl-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13233b] tabular-nums">
              {(active.battingStats || []).map((b) => {
                const sr = b.balls > 0 ? ((b.runs / b.balls) * 100).toFixed(1) : '0.0';
                return (
                  <tr key={b.name} className="hover:bg-[#111f36]/60">
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-white">{b.name}</span>
                      <span className="block text-[11px] text-slate-400">
                        {b.isOut ? b.dismissal || 'out' : 'not out'}
                      </span>
                    </td>
                    <td className="px-2 py-2 text-right font-bold text-white">{b.runs}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{b.balls}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{b.fours}</td>
                    <td className="px-2 py-2 text-right text-slate-300">{b.sixes}</td>
                    <td className="py-2 pl-2 text-right text-slate-300">{sr}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="mt-5">
        <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
          Bowling — {active.bowlingTeam}
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-xs">
            <thead className="border-b border-[#1a2d4d] text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2 pr-3">Bowler</th>
                <th className="px-2 py-2 text-right">O</th>
                <th className="px-2 py-2 text-right">R</th>
                <th className="px-2 py-2 text-right">W</th>
                <th className="px-2 py-2 text-right">Wd/Nb</th>
                <th className="py-2 pl-2 text-right">Eco</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#13233b] tabular-nums">
              {(active.bowlingStats || []).map((bw) => (
                <tr key={bw.name} className="hover:bg-[#111f36]/60">
                  <td className="py-2 pr-3 font-semibold text-white">{bw.name}</td>
                  <td className="px-2 py-2 text-right text-slate-300">{bw.overs}</td>
                  <td className="px-2 py-2 text-right text-slate-300">{bw.runsConceded}</td>
                  <td className="px-2 py-2 text-right font-bold text-emerald-300">{bw.wickets}</td>
                  <td className="px-2 py-2 text-right text-slate-400">
                    {bw.wides || 0}/{bw.noBalls || 0}
                  </td>
                  <td className="py-2 pl-2 text-right text-slate-300">
                    {Number(bw.economy || 0).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
