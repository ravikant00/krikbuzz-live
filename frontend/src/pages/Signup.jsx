import { UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ErrorAlert } from '../components/common/UI.jsx';
import { Header } from '../components/layout/Header.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function Signup() {
  const { signup } = useAuth();
  const navigate = useNavigate();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    setSubmitting(true);
    try {
      await signup({ name, email, password });
      navigate('/matches/demo', { replace: true });
    } catch (err) {
      setError(err.message || 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#081120] text-slate-100">
      <Header />
      <main className="mx-auto flex max-w-md flex-col px-4 py-12 sm:py-16">
        <div className="rounded-2xl border border-[#1e3454] bg-[#0d182b] p-6 shadow-xl shadow-black/30 sm:p-8">
          <div className="mb-6">
            <h1 className="text-2xl font-bold text-white">Create fan account</h1>
            <p className="mt-1 text-sm text-slate-400">
              Join Krikbuzz Live to compete on the prediction leaderboard and chat live.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="signup-name" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Display name
              </label>
              <input
                id="signup-name"
                type="text"
                required
                minLength={2}
                maxLength={80}
                autoComplete="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cricket Fan"
                className="w-full rounded-xl border border-[#1e3454] bg-[#091426] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400"
              />
            </div>

            <div>
              <label htmlFor="signup-email" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Email address
              </label>
              <input
                id="signup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="fan@example.com"
                className="w-full rounded-xl border border-[#1e3454] bg-[#091426] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400"
              />
            </div>

            <div>
              <label htmlFor="signup-password" className="mb-1.5 block text-xs font-semibold text-slate-300">
                Password (min 8 characters)
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="StrongPassword123"
                className="w-full rounded-xl border border-[#1e3454] bg-[#091426] px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-emerald-400"
              />
            </div>

            {error && <ErrorAlert message={error} />}

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <UserPlus className="h-4 w-4" aria-hidden="true" />
              {submitting ? 'Creating account...' : 'Create account'}
            </button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-400">
            Already have an account?{' '}
            <Link to="/login" className="font-semibold text-emerald-400 hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </main>
    </div>
  );
}
