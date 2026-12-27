import { MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { sendChatMessage } from '../../api/matchApi.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { formatTime } from '../../utils/constants.js';
import { EmptyState } from '../common/UI.jsx';

export function FanChatPanel({ matchId, messages = [], onMessageSent }) {
  const { isAuthenticated } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState(null); // { kind: 'moderation' | 'ratelimit' | 'error', text }
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  async function handleSend(e) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending || !isAuthenticated) return;

    setSending(true);
    setFeedback(null);
    try {
      const msg = await sendChatMessage(matchId, trimmed);
      setText('');
      onMessageSent?.(msg);
    } catch (err) {
      if (err.status === 422) {
        setFeedback({
          kind: 'moderation',
          text: err.data?.reason || 'Message blocked by AI moderation.',
        });
      } else if (err.status === 429) {
        setFeedback({
          kind: 'ratelimit',
          text: err.message || 'Rate limit: maximum 5 messages per 10 seconds.',
        });
      } else {
        setFeedback({
          kind: 'error',
          text: err.message || 'Failed to send message.',
        });
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <section
      className="flex h-[420px] flex-col rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4"
      aria-label="Live fan chat"
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-[#1a2d4d] pb-2">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Fan Chat</h2>
        </div>
        <span className="text-[11px] text-slate-400">AI moderated • 5/10s limit</span>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="Chat is quiet"
            description="Start the conversation — keep it respectful and cricket-focused!"
          />
        ) : (
          messages.map((m) => (
            <div key={m.id} className="rounded-xl border border-[#162742] bg-[#091426] px-3 py-2">
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-xs font-semibold text-emerald-300">{m.userName}</span>
                <span className="shrink-0 text-[10px] text-slate-500">{formatTime(m.createdAt)}</span>
              </div>
              <p className="mt-0.5 break-words text-xs leading-relaxed text-slate-200">{m.text}</p>
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      {feedback && (
        <div
          className={`mt-2 flex items-start gap-2 rounded-lg border px-2.5 py-2 text-xs ${
            feedback.kind === 'ratelimit'
              ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
              : 'border-rose-500/35 bg-rose-500/10 text-rose-200'
          }`}
          role="alert"
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{feedback.text}</span>
        </div>
      )}

      {!isAuthenticated ? (
        <div className="mt-3 rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2.5 text-center text-xs text-slate-300">
          <Link to="/login" className="font-semibold text-emerald-400 hover:underline">
            Log in
          </Link>{' '}
          to join the live fan chat.
        </div>
      ) : (
        <form onSubmit={handleSend} className="mt-3 flex gap-2">
          <label htmlFor="fan-chat-input" className="sr-only">
            Chat message
          </label>
          <input
            id="fan-chat-input"
            type="text"
            maxLength={500}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Share your reaction..."
            className="min-w-0 flex-1 rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400"
          />
          <button
            type="submit"
            disabled={sending || !text.trim()}
            aria-label="Send message"
            className="inline-flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
}
