import { Activity, Play, RefreshCw, ShieldCheck, Users, Zap } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { fetchAdminStatus, triggerAdminSimulation } from '../api/matchApi.js';
import { ErrorAlert, LoadingSpinner } from '../components/common/UI.jsx';
import { Header } from '../components/layout/Header.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ADMIN_OUTCOMES } from '../utils/constants.js';

export function AdminDashboard() {
  const { isAuthenticated, isAdmin, initializing } = useAuth();
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [outcome, setOutcome] = useState('');
  const [simulating, setSimulating] = useState(false);
  const [simResult, setSimResult] = useState(null);

  const loadStatus = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminStatus();
      setStatus(data);
    } catch (err) {
      setError(err.message || 'Unable to load admin status.');
    } finally {
      setLoading(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    let active = true;
    fetchAdminStatus()
      .then((data) => {
        if (active) {
          setStatus(data);
          setError('');
        }
      })
      .catch((err) => {
        if (active) setError(err.message || 'Unable to load admin status.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isAdmin]);

  async function handleSimulate() {
    setSimulating(true);
    setError('');
    setSimResult(null);
    try {
      const res = await triggerAdminSimulation('demo', outcome);
      setSimResult(
        `Generated seq #${res.ball.seq}: Over ${res.ball.over}.${res.ball.ballInOver} (${res.ball.totalRuns} run${res.ball.totalRuns === 1 ? '' : 's'}${res.ball.isWicket ? ', WICKET' : ''}${res.ball.extraType ? `, ${res.ball.extraType}` : ''})`
      );
      await loadStatus();
    } catch (err) {
      setError(err.message || 'Simulation request failed.');
    } finally {
      setSimulating(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#081120] text-slate-100">
      <Header />
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-bold text-white">
              <ShieldCheck className="h-6 w-6 text-amber-400" aria-hidden="true" />
              Admin Operations
            </h1>
            <p className="text-sm text-slate-400">
              Server-protected match simulator controls and real-time health telemetry.
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={loadStatus}
              className="inline-flex items-center gap-2 rounded-xl border border-[#1e3454] bg-[#111f36] px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-[#1a2d4d]"
            >
              <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              Refresh
            </button>
          )}
        </div>

        {initializing || (isAdmin && loading) ? (
          <LoadingSpinner label="Verifying admin access..." />
        ) : !isAuthenticated ? (
          <div className="rounded-2xl border border-[#1e3454] bg-[#0d182b] p-8 text-center">
            <p className="text-sm text-slate-300">Please sign in with an admin account to access this console.</p>
            <Link
              to="/login"
              className="mt-4 inline-flex rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-500"
            >
              Go to Login
            </Link>
          </div>
        ) : !isAdmin ? (
          <ErrorAlert message="Access denied (403): Admin privileges are required. All admin routes are enforced server-side." />
        ) : (
          <div className="space-y-5">
            {error && <ErrorAlert message={error} onRetry={loadStatus} />}

            {status && (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                    <Activity className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    Simulator
                  </p>
                  <p className="mt-2 text-xl font-bold text-white">
                    {status.simulator?.running ? 'Running' : 'Stopped'}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    Every {status.simulator?.intervalMs || 0}ms • {status.simulator?.totalGenerated || 0} balls
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                    <Users className="h-4 w-4 text-emerald-400" aria-hidden="true" />
                    WebSocket Clients
                  </p>
                  <p className="mt-2 text-xl font-bold text-white tabular-nums">
                    {status.websocket?.totalConnections || 0}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    demo: {status.websocket?.matches?.demo || 0}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-400">
                    <Zap className="h-4 w-4 text-amber-400" aria-hidden="true" />
                    Commentary Queue
                  </p>
                  <p className="mt-2 text-xl font-bold text-white tabular-nums">
                    {status.commentaryQueue?.queued || 0} queued
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    AI: {status.commentaryQueue?.processedAI || 0} • Fallback:{' '}
                    {status.commentaryQueue?.fallbackCount || 0}
                  </p>
                </div>

                <div className="rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4">
                  <p className="text-xs font-semibold text-slate-400">Demo Match State</p>
                  <p className="mt-2 text-xl font-bold text-emerald-400 tabular-nums">
                    {status.demoMatch ? `${status.demoMatch.runs}/${status.demoMatch.wickets}` : 'N/A'}
                  </p>
                  <p className="text-xs text-slate-400 tabular-nums">
                    {status.demoMatch
                      ? `${status.demoMatch.overs} ov • seq #${status.demoMatch.lastSeq}`
                      : 'Not initialized'}
                  </p>
                </div>
              </div>
            )}

            <section className="rounded-2xl border border-[#1e3454] bg-[#0d182b] p-5">
              <h2 className="text-base font-bold text-white">Generate Immediate Delivery</h2>
              <p className="mt-1 text-xs text-slate-400">
                Calls <code>POST /api/matches/demo/simulate</code> using the same serialized match
                lock as the automatic simulator.
              </p>

              <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
                <label htmlFor="admin-outcome" className="sr-only">
                  Delivery outcome override
                </label>
                <select
                  id="admin-outcome"
                  value={outcome}
                  onChange={(e) => setOutcome(e.target.value)}
                  className="rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2.5 text-sm text-white focus:border-emerald-400"
                >
                  {ADMIN_OUTCOMES.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={simulating}
                  onClick={handleSimulate}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:opacity-60"
                >
                  <Play className="h-4 w-4" aria-hidden="true" />
                  {simulating ? 'Simulating...' : 'Generate Delivery'}
                </button>
              </div>

              {simResult && (
                <div
                  className="mt-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-200"
                  role="status"
                >
                  {simResult}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
}
