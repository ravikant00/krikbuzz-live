import { Trophy } from 'lucide-react';
import { EmptyState } from '../common/UI.jsx';

export function LeaderboardPanel({ leaderboard = [] }) {
  return (
    <section
      className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4"
      aria-label="Live prediction leaderboard"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#1a2d4d] pb-2.5">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Leaderboard</h2>
        </div>
        <span className="text-[11px] text-slate-400">Live rankings</span>
      </div>

      {leaderboard.length === 0 ? (
        <EmptyState
          icon={Trophy}
          title="No scored predictions yet"
          description="Predict an upcoming over and earn points when it finishes."
        />
      ) : (
        <ol className="space-y-1.5">
          {leaderboard.slice(0, 15).map((entry) => (
            <li
              key={entry.userId}
              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs ${
                entry.rank === 1
                  ? 'border-amber-500/35 bg-amber-500/10'
                  : 'border-[#162742] bg-[#091426]'
              }`}
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                    entry.rank === 1
                      ? 'bg-amber-400 text-[#081120]'
                      : entry.rank === 2
                      ? 'bg-slate-300 text-[#081120]'
                      : entry.rank === 3
                      ? 'bg-amber-700 text-white'
                      : 'bg-[#162742] text-slate-300'
                  }`}
                >
                  {entry.rank}
                </span>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{entry.userName}</p>
                  <p className="text-[10px] text-slate-400 tabular-nums">
                    {entry.correctPredictions}/{entry.totalScoredPredictions} exact
                  </p>
                </div>
              </div>
              <span className="font-bold text-emerald-400 tabular-nums">
                {entry.totalPoints} pts
              </span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
