const normalizeUrl = (raw, fallback) => (raw || fallback).trim().replace(/\/+$/, '');

export const API_URL = normalizeUrl(import.meta.env.VITE_API_URL, 'http://localhost:5000/api');
export const WS_URL = normalizeUrl(import.meta.env.VITE_WS_URL, 'ws://localhost:5000/ws');

export const AUTH_TOKEN_KEY = 'krikbuzz_auth_token';
export const AUTH_USER_KEY = 'krikbuzz_auth_user';
export const MAX_RENDERED_BALLS = 60;

export const PREDICTION_BUCKETS = [
  { value: '0-5', label: '0–5 runs', hint: 'Tight over' },
  { value: '6-10', label: '6–10 runs', hint: 'Steady over' },
  { value: '11+', label: '11+ runs', hint: 'Big over' },
];

export const SUGGESTED_QUESTIONS = [
  'What is the current score?',
  'Who is the top scorer?',
  'What is the current run rate?',
  'Who has taken the most wickets?',
  'How many boundaries have been scored?',
  'What happened in the last six legal deliveries?',
  'How many runs were scored in the last over?',
  'How many runs are required to win?',
];

export const ADMIN_OUTCOMES = [
  { value: '', label: 'Random Realistic Delivery' },
  { value: 'dot', label: 'Dot Ball (0)' },
  { value: 'single', label: 'Single (1)' },
  { value: 'double', label: 'Double (2)' },
  { value: 'triple', label: 'Triple (3)' },
  { value: 'four', label: 'Four (4)' },
  { value: 'six', label: 'Six (6)' },
  { value: 'wicket', label: 'Wicket (W)' },
  { value: 'wide', label: 'Wide (Wd +1)' },
  { value: 'noball', label: 'No-Ball (Nb +1)' },
];

export function formatBallLabel(ball) {
  if (!ball) return '';
  if (ball.isWicket) return 'W';
  if (ball.extraType === 'wide') return ball.extraRuns > 1 ? `${ball.extraRuns}Wd` : 'Wd';
  if (ball.extraType === 'noball') return ball.batterRuns > 0 ? `${ball.batterRuns}Nb` : 'Nb';
  if (ball.batterRuns === 0 && ball.totalRuns === 0) return '0';
  return String(ball.totalRuns ?? ball.batterRuns ?? 0);
}

export function getBallBadgeClasses(ball) {
  if (ball?.isWicket) {
    return 'bg-rose-500/20 text-rose-300 border-rose-500/40';
  }
  if (ball?.extraType === 'wide' || ball?.extraType === 'noball') {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/40';
  }
  if (ball?.batterRuns === 6) {
    return 'bg-violet-500/20 text-violet-300 border-violet-500/40';
  }
  if (ball?.batterRuns === 4) {
    return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  }
  if (ball?.totalRuns === 0) {
    return 'bg-slate-700/60 text-slate-300 border-slate-600/60';
  }
  return 'bg-sky-500/15 text-sky-200 border-sky-500/30';
}

export function formatTime(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}
