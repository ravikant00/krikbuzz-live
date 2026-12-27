import { Loader2, Radio, Sparkles } from 'lucide-react';
import { EmptyState } from '../common/UI.jsx';
import { formatBallLabel, getBallBadgeClasses } from '../../utils/constants.js';

export function BallFeed({ balls = [] }) {
  return (
    <section
      className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4"
      aria-label="Live ball-by-ball commentary feed"
    >
      <div className="mb-3 flex items-center justify-between border-b border-[#1a2d4d] pb-2.5">
        <div className="flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">
            Ball-by-Ball Commentary
          </h2>
        </div>
        <span className="text-[11px] text-slate-400 tabular-nums">
          Showing latest {balls.length} deliveries
        </span>
      </div>

      {balls.length === 0 ? (
        <EmptyState
          icon={Sparkles}
          title="No deliveries yet"
          description="Live balls and commentary will stream in here automatically."
        />
      ) : (
        <ul className="space-y-2.5">
          {balls.map((ball) => {
            const label = formatBallLabel(ball);
            const isPending = ball.commentaryStatus === 'pending' && !ball.commentary;

            return (
              <li
                key={ball.seq}
                className="flex gap-3 rounded-xl border border-[#162742] bg-[#091426] p-3 transition hover:border-[#243c63]"
              >
                <div className="flex flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border text-xs font-extrabold tabular-nums ${getBallBadgeClasses(ball)}`}
                  >
                    {label}
                  </span>
                  <span className="font-mono text-[11px] font-semibold text-slate-400 tabular-nums">
                    {ball.over - 1}.{ball.ballInOver}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <p className="truncate text-xs font-semibold text-slate-200">
                      {ball.bowler} <span className="font-normal text-slate-500">to</span>{' '}
                      {ball.batter}
                    </p>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {ball.extraType && (
                        <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-semibold uppercase text-amber-300">
                          {ball.extraType}
                        </span>
                      )}
                      {ball.isWicket && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 font-semibold uppercase text-rose-300">
                          {ball.dismissalType || 'wicket'}
                        </span>
                      )}
                      <span className="font-mono text-slate-400 tabular-nums">
                        {ball.score?.runs}/{ball.score?.wickets}
                      </span>
                    </div>
                  </div>

                  {isPending ? (
                    <p className="mt-1.5 inline-flex items-center gap-1.5 text-xs text-slate-400">
                      <Loader2 className="h-3 w-3 animate-spin text-emerald-400" aria-hidden="true" />
                      Generating commentary...
                    </p>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap items-start gap-2">
                      <p className="text-sm leading-snug text-slate-200">{ball.commentary}</p>
                      {ball.commentarySource === 'ai' && (
                        <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          AI
                        </span>
                      )}
                      {ball.commentarySource === 'fallback' && (
                        <span className="rounded-full border border-slate-600/60 bg-slate-700/40 px-2 py-0.5 text-[10px] font-medium text-slate-300">
                          Fact line
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
