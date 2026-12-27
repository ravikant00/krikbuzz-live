import { Bell, Bot, ClipboardList, MessageSquare, Radio, Target, X } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { AskAssistantPanel } from '../components/assistant/AskAssistantPanel.jsx';
import { FanChatPanel } from '../components/chat/FanChatPanel.jsx';
import { BallFeed } from '../components/commentary/BallFeed.jsx';
import { ErrorAlert, LoadingSpinner } from '../components/common/UI.jsx';
import { Header } from '../components/layout/Header.jsx';
import { LeaderboardPanel } from '../components/leaderboard/LeaderboardPanel.jsx';
import { PredictionPanel } from '../components/predictions/PredictionPanel.jsx';
import { LiveScoreboard } from '../components/scoreboard/LiveScoreboard.jsx';
import { ScorecardPanel } from '../components/scoreboard/ScorecardPanel.jsx';
import { MatchProvider, useMatchContext } from '../context/MatchContext.jsx';

const MOBILE_TABS = [
  { id: 'live', label: 'Live', icon: Radio },
  { id: 'scorecard', label: 'Scorecard', icon: ClipboardList },
  { id: 'predictions', label: 'Predict', icon: Target },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ai', label: 'AI', icon: Bot },
];

function MatchCenterInner() {
  const {
    matchId,
    match,
    scorecard,
    balls,
    leaderboard,
    myPredictions,
    chatMessages,
    loading,
    error,
    notice,
    dismissNotice,
    offlineScorecardMeta,
    wsStatus,
    lastSeq,
    reconnectAttempt,
    refreshAll,
    refreshScorecard,
    addLocalPrediction,
    addLocalChatMessage,
  } = useMatchContext();

  const [mobileTab, setMobileTab] = useState('live');
  const [centerTab, setCenterTab] = useState('feed'); // desktop center toggle: 'feed' | 'scorecard'
  const [sideTab, setSideTab] = useState('chat'); // desktop lower side toggle: 'chat' | 'ai'

  const handleOpenScorecard = (tabSetter, value) => {
    tabSetter(value);
    refreshScorecard();
  };

  return (
    <div className="min-h-screen bg-[#081120] text-slate-100">
      <Header wsStatus={wsStatus} reconnectAttempt={reconnectAttempt} />

      <main className="mx-auto max-w-[1440px] px-3 py-4 sm:px-6 sm:py-6">
        {loading ? (
          <LoadingSpinner label="Connecting to match centre..." />
        ) : error ? (
          <div className="space-y-4">
            <ErrorAlert message={error} onRetry={refreshAll} />
            {offlineScorecardMeta && scorecard && (
              <ScorecardPanel scorecard={scorecard} offlineMeta={offlineScorecardMeta} />
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* Subtle real-time event toast banner */}
            {notice && (
              <div
                className="flex items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-medium text-emerald-200"
                role="status"
                aria-live="polite"
              >
                <div className="flex items-center gap-2">
                  <Bell className="h-4 w-4 shrink-0 text-emerald-400" aria-hidden="true" />
                  <span>{notice.text}</span>
                </div>
                <button
                  type="button"
                  onClick={dismissNotice}
                  aria-label="Dismiss notification"
                  className="rounded p-1 text-emerald-300 hover:bg-emerald-500/20"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            )}

            {/* Always visible compact/full scoreboard */}
            <LiveScoreboard
              match={match}
              wsStatus={wsStatus}
              reconnectAttempt={reconnectAttempt}
              lastSeq={lastSeq}
            />

            {/* Mobile sticky tab switcher */}
            <nav
              className="sticky top-16 z-30 flex gap-1 overflow-x-auto rounded-xl border border-[#1a2d4d] bg-[#0b1628]/95 p-1 backdrop-blur lg:hidden"
              aria-label="Match center sections"
            >
              {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
                const active = mobileTab === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() =>
                      id === 'scorecard'
                        ? handleOpenScorecard(setMobileTab, id)
                        : setMobileTab(id)
                    }
                    aria-current={active ? 'page' : undefined}
                    className={`inline-flex flex-1 shrink-0 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                      active
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-300 hover:bg-[#13233b] hover:text-white'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>

            {/* Mobile single-tab content */}
            <div className="space-y-4 lg:hidden">
              {mobileTab === 'live' && <BallFeed balls={balls} />}
              {mobileTab === 'scorecard' && (
                <ScorecardPanel scorecard={scorecard} offlineMeta={offlineScorecardMeta} />
              )}
              {mobileTab === 'predictions' && (
                <>
                  <PredictionPanel
                    matchId={matchId}
                    match={match}
                    myPredictions={myPredictions}
                    onPredictionCreated={addLocalPrediction}
                  />
                  <LeaderboardPanel leaderboard={leaderboard} />
                </>
              )}
              {mobileTab === 'chat' && (
                <FanChatPanel
                  matchId={matchId}
                  messages={chatMessages}
                  onMessageSent={addLocalChatMessage}
                />
              )}
              {mobileTab === 'ai' && <AskAssistantPanel matchId={matchId} />}
            </div>

            {/* Desktop 3-zone dashboard */}
            <div className="hidden lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,0.9fr)] lg:gap-5">
              {/* Central feed + scorecard */}
              <div className="space-y-4">
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setCenterTab('feed')}
                    className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                      centerTab === 'feed'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-[#1a2d4d] bg-[#0d182b] text-slate-300 hover:text-white'
                    }`}
                  >
                    Ball-by-Ball
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOpenScorecard(setCenterTab, 'scorecard')}
                    className={`rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                      centerTab === 'scorecard'
                        ? 'bg-emerald-600 text-white'
                        : 'border border-[#1a2d4d] bg-[#0d182b] text-slate-300 hover:text-white'
                    }`}
                  >
                    Full Scorecard
                  </button>
                </div>

                {centerTab === 'feed' ? (
                  <BallFeed balls={balls} />
                ) : (
                  <ScorecardPanel scorecard={scorecard} offlineMeta={offlineScorecardMeta} />
                )}
              </div>

              {/* Right side panels: Predictions, Leaderboard, Chat / Ask AI */}
              <div className="space-y-4">
                <PredictionPanel
                  matchId={matchId}
                  match={match}
                  myPredictions={myPredictions}
                  onPredictionCreated={addLocalPrediction}
                />
                <LeaderboardPanel leaderboard={leaderboard} />

                <div className="space-y-2">
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setSideTab('chat')}
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-wider transition ${
                        sideTab === 'chat'
                          ? 'bg-emerald-600 text-white'
                          : 'border border-[#1a2d4d] bg-[#0d182b] text-slate-300 hover:text-white'
                      }`}
                    >
                      Fan Chat
                    </button>
                    <button
                      type="button"
                      onClick={() => setSideTab('ai')}
                      className={`flex-1 rounded-xl px-3 py-2 text-xs font-bold uppercase tracking-wider transition ${
                        sideTab === 'ai'
                          ? 'bg-emerald-600 text-white'
                          : 'border border-[#1a2d4d] bg-[#0d182b] text-slate-300 hover:text-white'
                      }`}
                    >
                      Ask AI
                    </button>
                  </div>

                  {sideTab === 'chat' ? (
                    <FanChatPanel
                      matchId={matchId}
                      messages={chatMessages}
                      onMessageSent={addLocalChatMessage}
                    />
                  ) : (
                    <AskAssistantPanel matchId={matchId} />
                  )}
                </div>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

export function MatchCenter() {
  const { id = 'demo' } = useParams();
  return (
    <MatchProvider matchId={id}>
      <MatchCenterInner />
    </MatchProvider>
  );
}
