import { AlertCircle, Loader2, Radio, WifiOff } from 'lucide-react';

export function StatusBadge({ status = 'offline', attempt = 0 }) {
  if (status === 'live') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300"
        aria-label="Live WebSocket connection active"
      >
        <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
        LIVE
      </span>
    );
  }

  if (status === 'connecting' || status === 'reconnecting') {
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-300"
        aria-label={`Reconnecting to live stream${attempt > 0 ? ` attempt ${attempt}` : ''}`}
      >
        <Radio className="h-3.5 w-3.5 animate-pulse" aria-hidden="true" />
        {status === 'connecting' ? 'Connecting' : `Reconnecting${attempt > 1 ? ` #${attempt}` : ''}`}
      </span>
    );
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-slate-600/60 bg-slate-800/80 px-2.5 py-1 text-xs font-medium text-slate-300"
      aria-label="Disconnected from live stream"
    >
      <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
      Offline
    </span>
  );
}

export function LoadingSpinner({ label = 'Loading...' }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-10 text-slate-400" role="status">
      <Loader2 className="h-7 w-7 animate-spin text-emerald-400" aria-hidden="true" />
      <span className="text-sm font-medium">{label}</span>
    </div>
  );
}

export function ErrorAlert({ message, onRetry }) {
  if (!message) return null;
  return (
    <div
      className="flex flex-col gap-2 rounded-xl border border-rose-500/35 bg-rose-500/10 px-4 py-3 text-sm text-rose-200 sm:flex-row sm:items-center sm:justify-between"
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" aria-hidden="true" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="self-start rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-xs font-semibold text-rose-100 transition hover:bg-rose-500/25 sm:self-auto"
        >
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, description }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[#1e3454] bg-[#0b1526]/60 px-4 py-8 text-center">
      {Icon && <Icon className="h-7 w-7 text-slate-500" aria-hidden="true" />}
      <p className="text-sm font-semibold text-slate-300">{title}</p>
      {description && <p className="max-w-xs text-xs text-slate-400">{description}</p>}
    </div>
  );
}
