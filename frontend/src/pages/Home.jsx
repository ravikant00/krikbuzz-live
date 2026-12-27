import { ArrowRight, Radio, RefreshCw, Trophy, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchMatches } from '../api/matchApi.js';
import { EmptyState, ErrorAlert, LoadingSpinner } from '../components/common/UI.jsx';
import { Header } from '../components/layout/Header.jsx';

export function Home() {
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchMatches();
      setMatches(data);
    } catch (err) {
      setError(err.message || 'Failed to load matches.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetchMatches()
      .then((data) => {
        if (active) {
          setMatches(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Failed to load matches.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-[#081120] text-slate-100">
      <Header />

      <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
        {/* Hero section */}
        <section className="relative overflow-hidden rounded-3xl border border-[#1e3454] bg-gradient-to-br from-[#0f223d] via-[#0a172b] to-[#081523] p-6 shadow-2xl shadow-black/40 sm:p-10">
          <div
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-emerald-500/15 blur-3xl"
            aria-hidden="true"
          />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300">
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              Real-Time WebSocket + Grounded AI
            </span>
            <h1 className="mt-4 text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
              Every delivery live.
              <br />
              <span className="text-emerald-400">Zero missed balls.</span>
            </h1>
            <p className="mt-3 text-sm leading-relaxed text-slate-300 sm:text-base">
              Stream live ball-by-ball updates over native WebSockets with ordered reconnect replay,
              predict upcoming overs, join AI-moderated fan chat, and ask verified match questions.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link
                to="/matches/demo"
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-5 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-900/40 transition hover:bg-emerald-500"
              >
                <Radio className="h-4 w-4" aria-hidden="true" />
                Open Live Demo Match
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <button
                type="button"
                onClick={load}
                className="inline-flex items-center gap-2 rounded-xl border border-[#1e3454] bg-[#111f36] px-4 py-3 text-sm font-semibold text-slate-200 transition hover:bg-[#1a2d4d]"
              >
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
                Refresh Scores
              </button>
            </div>
          </div>
        </section>

        {/* Live Matches List */}
        <section className="mt-10" aria-labelledby="matches-heading">
          <div className="mb-4 flex items-center justify-between">
            <h2 id="matches-heading" className="text-lg font-bold text-white sm:text-xl">
              Active Matches
            </h2>
            <span className="text-xs text-slate-400">Auto-updating demo stream every 3s</span>
          </div>

          {loading ? (
            <LoadingSpinner label="Fetching live matches..." />
          ) : error ? (
            <ErrorAlert message={error} onRetry={load} />
          ) : matches.length === 0 ? (
            <EmptyState
              icon={Trophy}
              title="No active matches"
              description="Ensure the backend server is connected to MongoDB so the demo match can start."
            />
          ) : (
            <div className="grid gap-4 md:grid-cols-2">
              {matches.map((m) => (
                <article
                  key={m.matchId}
                  className="group flex flex-col justify-between rounded-2xl border border-[#1e3454] bg-[#0d182b] p-5 transition hover:border-emerald-500/45 hover:bg-[#101f37]"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-300">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        {m.status}
                      </span>
                      <span className="font-mono text-xs text-slate-400">
                        ID: {m.matchId} • C{m.matchCycle} Inn {m.currentInnings}
                      </span>
                    </div>

                    <h3 className="mt-3 text-lg font-bold text-white">
                      {m.teamA?.name}{' '}
                      <span className="text-sm font-normal text-slate-400">vs</span>{' '}
                      {m.teamB?.name}
                    </h3>

                    <div className="mt-3 flex flex-wrap items-baseline gap-3">
                      <span className="text-3xl font-extrabold text-white tabular-nums">
                        {m.runs}/{m.wickets}
                      </span>
                      <span className="text-sm font-semibold text-slate-300 tabular-nums">
                        ({m.overs} / {m.oversLimit} ov)
                      </span>
                      <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                        CRR {Number(m.runRate || 0).toFixed(2)}
                      </span>
                    </div>

                    <p className="mt-2 text-xs text-slate-400">
                      Batting: <span className="text-slate-200">{m.battingTeam}</span>
                      {m.target ? (
                        <>
                          {' '}
                          • Target: <span className="text-emerald-300">{m.target}</span>
                        </>
                      ) : null}
                    </p>
                  </div>

                  <div className="mt-5 flex items-center justify-between border-t border-[#1a2d4d] pt-3.5">
                    <span className="text-xs text-slate-400">{m.venue}</span>
                    <Link
                      to={`/matches/${m.matchId}`}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition group-hover:bg-emerald-500"
                    >
                      Open Match
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
