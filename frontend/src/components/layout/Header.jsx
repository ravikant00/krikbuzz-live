import { LogIn, LogOut, ShieldCheck, Trophy, UserPlus, Zap } from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { StatusBadge } from '../common/UI.jsx';

export function Header({ wsStatus, reconnectAttempt }) {
  const { isAuthenticated, isAdmin, user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    if (location.pathname === '/admin') {
      navigate('/');
    }
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[#1a2d4d] bg-[#081120]/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4">
          <Link
            to="/"
            className="flex items-center gap-2 text-base font-bold tracking-tight text-white transition hover:text-emerald-300 sm:text-lg"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-emerald-500 to-emerald-700 text-white shadow-lg shadow-emerald-900/40">
              <Zap className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="truncate">
              Krikbuzz <span className="text-emerald-400">Live</span>
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
            <Link
              to="/"
              className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                location.pathname === '/'
                  ? 'bg-[#13233b] text-emerald-300'
                  : 'text-slate-300 hover:bg-[#111f36] hover:text-white'
              }`}
            >
              Matches
            </Link>
            <Link
              to="/matches/demo"
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                location.pathname === '/matches/demo'
                  ? 'bg-[#13233b] text-emerald-300'
                  : 'text-slate-300 hover:bg-[#111f36] hover:text-white'
              }`}
            >
              <Trophy className="h-3.5 w-3.5" aria-hidden="true" />
              Live Demo
            </Link>
            {isAdmin && (
              <Link
                to="/admin"
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                  location.pathname === '/admin'
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'text-amber-300/90 hover:bg-[#111f36]'
                }`}
              >
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Admin
              </Link>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {wsStatus && <StatusBadge status={wsStatus} attempt={reconnectAttempt} />}

          {isAuthenticated ? (
            <div className="flex items-center gap-2">
              {isAdmin && (
                <Link
                  to="/admin"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-300 md:hidden"
                  aria-label="Admin dashboard"
                >
                  <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <div className="hidden text-right sm:block">
                <p className="max-w-[120px] truncate text-xs font-semibold text-white">{user?.name}</p>
                <p className="text-[11px] uppercase tracking-wider text-emerald-400">{user?.role}</p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1e3454] bg-[#111f36] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:border-slate-500 hover:bg-[#1a2d4d] sm:px-3"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                to="/login"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#1e3454] bg-[#111f36] px-2.5 py-1.5 text-xs font-semibold text-slate-200 transition hover:bg-[#1a2d4d] sm:px-3"
              >
                <LogIn className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Login</span>
              </Link>
              <Link
                to="/signup"
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500 sm:px-3"
              >
                <UserPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign up</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
