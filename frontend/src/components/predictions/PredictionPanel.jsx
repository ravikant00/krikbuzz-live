import { CheckCircle2, Lock, Target, TrendingUp } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { submitPredictionApi } from '../../api/matchApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { PREDICTION_BUCKETS } from '../../utils/constants.js';
import { ErrorAlert } from '../common/UI.jsx';

export function PredictionPanel({ matchId, match, myPredictions = [], onPredictionCreated }) {
  const { isAuthenticated } = useAuth();
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const target = match?.predictionTarget;
  const alreadyPredictedForTarget =
    target &&
    myPredictions.find(
      (p) =>
        p.globalInnings === target.innings &&
        p.over === target.over
    );

  const canSubmit = isAuthenticated && target?.eligible && !alreadyPredictedForTarget && !submitting;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit || !target) return;
    setSubmitting(true);
    setError('');
    setSuccess('');

    try {
      const prediction = await submitPredictionApi(matchId, {
        innings: target.displayInnings,
        over: target.over,
        bucket: selectedBucket,
      });
      onPredictionCreated?.(prediction);
      setSuccess(`Locked in ${selectedBucket} runs for Innings ${target.displayInnings}, Over ${target.over}!`);
    } catch (err) {
      setError(err.message || 'Could not submit prediction.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4"
      aria-label="Over run predictions"
    >
      <div className="flex items-center justify-between border-b border-[#1a2d4d] pb-2.5">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Predict Over</h2>
        </div>

        {target?.eligible ? (
          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">
            Open • Ov {target.over}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300">
            <Lock className="h-3 w-3" aria-hidden="true" />
            Locked
          </span>
        )}
      </div>

      {target && (
        <p className="mt-2.5 text-xs text-slate-300">
          {target.eligible ? (
            <>
              Innings <strong className="text-white">{target.displayInnings}</strong> •{' '}
              <strong className="text-emerald-300">Over {target.over}</strong> ({target.reason})
            </>
          ) : (
            target.reason
          )}
        </p>
      )}

      <p className="mt-1 text-[11px] text-slate-400">
        Exact = <strong className="text-emerald-300">10 pts</strong> • Adjacent ={' '}
        <strong className="text-amber-300">3 pts</strong> • Miss = 0 pts
      </p>

      {!isAuthenticated ? (
        <div className="mt-3 rounded-xl border border-[#1e3454] bg-[#091426] p-3 text-center">
          <p className="text-xs text-slate-300">Log in to predict upcoming overs and climb the leaderboard.</p>
          <Link
            to="/login"
            className="mt-2 inline-flex rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            Login to Predict
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-3 space-y-3">
          <fieldset>
            <legend className="sr-only">Select predicted run bucket</legend>
            <div className="grid grid-cols-3 gap-2">
              {PREDICTION_BUCKETS.map((b) => {
                const isSelected = selectedBucket === b.value;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={!canSubmit}
                    onClick={() => setSelectedBucket(b.value)}
                    aria-pressed={isSelected}
                    className={`rounded-xl border px-2 py-2.5 text-center transition ${
                      isSelected
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-sm shadow-emerald-500/20'
                        : 'border-[#1e3454] bg-[#091426] text-slate-300 hover:border-[#2e4d7b]'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <span className="block text-xs font-bold tabular-nums">{b.label}</span>
                    <span className="block text-[10px] text-slate-400">{b.hint}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {error && <ErrorAlert message={error} />}
          {success && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          {alreadyPredictedForTarget ? (
            <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-3 py-2 text-center text-xs text-emerald-200">
              Submitted <strong>{alreadyPredictedForTarget.bucket}</strong> for Over{' '}
              {target.over} ({alreadyPredictedForTarget.status})
            </div>
          ) : (
            <button
              type="submit"
              disabled={!canSubmit}
              className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
            >
              {submitting ? 'Submitting...' : target?.eligible ? `Submit for Over ${target.over}` : 'Predictions Locked'}
            </button>
          )}
        </form>
      )}

      {/* Recent user predictions */}
      {isAuthenticated && myPredictions.length > 0 && (
        <div className="mt-4 border-t border-[#1a2d4d] pt-3">
          <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <TrendingUp className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
            Your Predictions
          </p>
          <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
            {myPredictions.slice(0, 8).map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded-lg border border-[#162742] bg-[#091426] px-2.5 py-1.5"
              >
                <span className="text-slate-300 tabular-nums">
                  Inn {p.innings ?? p.displayInnings} Ov {p.over}:{' '}
                  <strong className="text-white">{p.bucket}</strong>
                </span>
                {p.status === 'scored' ? (
                  <span
                    className={`font-bold tabular-nums ${
                      p.points === 10
                        ? 'text-emerald-400'
                        : p.points === 3
                        ? 'text-amber-300'
                        : 'text-slate-400'
                    }`}
                  >
                    +{p.points} pts ({p.actualRuns}r)
                  </span>
                ) : (
                  <span className="text-[11px] uppercase tracking-wider text-slate-400">
                    {p.status}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
