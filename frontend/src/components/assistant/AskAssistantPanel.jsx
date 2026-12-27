import { Bot, Loader2, Mic, MicOff, Send, Sparkles } from 'lucide-react';
import { useRef, useState } from 'react';
import { askMatchQuestion } from '../../api/matchApi.js';
import { SUGGESTED_QUESTIONS } from '../../utils/constants.js';
import { ErrorAlert } from '../common/UI.jsx';

export function AskAssistantPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [listening, setListening] = useState(false);
  const recognitionRef = useRef(null);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);

  async function toggleVoiceInput() {
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    if (!speechSupported) {
      setError('Voice input is not supported in this browser. Please type your question.');
      return;
    }

    setError('');
    try {
      // Request explicit microphone permission before starting recognition
      if (navigator.mediaDevices?.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        stream.getTracks().forEach((track) => track.stop());
      }
    } catch {
      setError('Microphone permission was denied. You can still type your question.');
      return;
    }

    const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = 'en-US';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => setListening(true);
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      setError('Could not recognize speech. Please try again or type your question.');
    };
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim();
      if (transcript) {
        setQuestion(transcript);
        submitQuestion(transcript);
      }
    };

    recognitionRef.current = recognition;
    recognition.start();
  }

  async function submitQuestion(qText) {
    const trimmed = qText.trim();
    if (!trimmed || loading) return;

    setLoading(true);
    setError('');
    setQuestion('');

    try {
      const answer = await askMatchQuestion(matchId, trimmed);
      setHistory((prev) => [
        ...prev,
        { id: `${Date.now()}-${prev.length}`, question: trimmed, answer },
      ]);
    } catch (err) {
      setError(err.message || 'Unable to get an answer right now.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <section
      className="flex h-[420px] flex-col rounded-2xl border border-[#1a2d4d] bg-[#0d182b] p-4"
      aria-label="Ask the match AI assistant"
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-[#1a2d4d] pb-2">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-emerald-400" aria-hidden="true" />
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Ask the Match</h2>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
          <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
          Grounded AI
        </span>
      </div>

      {/* Suggested quick prompts */}
      <div className="mb-2.5 flex gap-1.5 overflow-x-auto pb-1">
        {SUGGESTED_QUESTIONS.slice(0, 5).map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => submitQuestion(q)}
            className="shrink-0 rounded-full border border-[#1e3454] bg-[#091426] px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-emerald-500/40 hover:text-emerald-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
        {history.length === 0 && !loading && (
          <div className="rounded-xl border border-dashed border-[#1e3454] bg-[#091426]/60 px-3 py-6 text-center text-xs text-slate-400">
            Ask anything about the stored match stats — top scorer, run rate, wickets, boundaries,
            or last over.
          </div>
        )}

        {history.map((item) => (
          <div key={item.id} className="space-y-1.5">
            <div className="ml-6 rounded-xl bg-emerald-600/20 px-3 py-2 text-xs text-emerald-100 border border-emerald-500/25">
              {item.question}
            </div>
            <div className="mr-4 rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2 text-xs leading-relaxed text-slate-200">
              {item.answer}
            </div>
          </div>
        ))}

        {loading && (
          <div className="inline-flex items-center gap-2 rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2 text-xs text-slate-300">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" aria-hidden="true" />
            Checking verified match data...
          </div>
        )}
      </div>

      {error && (
        <div className="mt-2">
          <ErrorAlert message={error} />
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion(question);
        }}
        className="mt-3 flex gap-2"
      >
        <label htmlFor="ask-match-input" className="sr-only">
          Ask a match question
        </label>
        <input
          id="ask-match-input"
          type="text"
          maxLength={300}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={listening ? 'Listening...' : 'Ask e.g. Who is the top scorer?'}
          className="min-w-0 flex-1 rounded-xl border border-[#1e3454] bg-[#091426] px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-400"
        />
        <button
          type="button"
          onClick={toggleVoiceInput}
          disabled={loading}
          title={speechSupported ? 'Ask using voice' : 'Voice not supported in this browser'}
          aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          aria-pressed={listening}
          className={`inline-flex shrink-0 items-center justify-center rounded-xl border px-3 py-2 text-xs font-semibold transition ${
            listening
              ? 'border-rose-400 bg-rose-500/20 text-rose-300'
              : 'border-[#1e3454] bg-[#091426] text-slate-300 hover:border-emerald-500/40 hover:text-emerald-300'
          } disabled:opacity-50`}
        >
          {listening ? (
            <MicOff className="h-3.5 w-3.5" aria-hidden="true" />
          ) : (
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
          )}
        </button>
        <button
          type="submit"
          disabled={loading || !question.trim()}
          aria-label="Ask question"
          className="inline-flex shrink-0 items-center justify-center rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400"
        >
          <Send className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}
