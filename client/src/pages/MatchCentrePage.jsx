import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  AlertTriangle,
  BarChart2,
  MessageSquare,
  Radio,
  Sparkles,
  Target,
  Trophy,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useMatchStream } from '../hooks/useMatchStream';
import { ScoreboardHero } from '../components/ScoreboardHero';
import { CommentaryFeed } from '../components/CommentaryFeed';
import { PredictionPanel } from '../components/PredictionPanel';
import { LeaderboardPanel } from '../components/LeaderboardPanel';
import { ChatPanel } from '../components/ChatPanel';
import { AskMatchPanel } from '../components/AskMatchPanel';
import { ScorecardPanel } from '../components/ScorecardPanel';
import { MatchCentreSkeleton } from '../components/Skeletons';

const MOBILE_TABS = [
  { id: 'commentary', label: 'Live', icon: Radio },
  { id: 'predict', label: 'Predict', icon: Target },
  { id: 'leaderboard', label: 'Ranks', icon: Trophy },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'ask', label: 'Ask AI', icon: Sparkles },
  { id: 'scorecard', label: 'Card', icon: BarChart2 },
];

export function MatchCentrePage() {
  const { id: matchId = 'demo' } = useParams();
  const { isAuthenticated } = useAuth();
  const toast = useToast();

  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [desktopTab, setDesktopTab] = useState('commentary'); // commentary | scorecard
  const [mobileTab, setMobileTab] = useState('commentary');

  const refreshMatchDetails = useCallback(async () => {
    const [mRes, bRes, lRes, cRes] = await Promise.all([
      api.get(`/matches/${matchId}`),
      api.get(`/matches/${matchId}/balls?since=0&limit=500`),
      api.get(`/matches/${matchId}/leaderboard`),
      api.get(`/matches/${matchId}/chat?limit=60`),
    ]);
    const fetchedBalls = (bRes.data.balls || []).sort((a, b) => Number(a.seq) - Number(b.seq));
    const latestFetchedBall = fetchedBalls[fetchedBalls.length - 1];
    let syncedMatch = mRes.data.match;
    if (latestFetchedBall && Number(latestFetchedBall.seq) > Number(syncedMatch?.lastSeq || 0)) {
      const [ovStr, bStr] = String(latestFetchedBall.score?.overs || '0.0').split('.');
      syncedMatch = {
        ...syncedMatch,
        lastSeq: latestFetchedBall.seq,
        totalRuns: latestFetchedBall.score.runs,
        totalWickets: latestFetchedBall.score.wickets,
        overs: latestFetchedBall.score.overs,
        runRate: latestFetchedBall.score.runRate,
        currentOver: Number(ovStr || 0),
        currentBall: Number(bStr || 0),
      };
    }
    setMatch(syncedMatch);
    setBalls(fetchedBalls);
    setLeaderboard(lRes.data.leaderboard || []);
    setMessages(cRes.data.messages || []);
    return syncedMatch;
  }, [matchId]);

  const refreshMyPredictions = useCallback(async () => {
    if (!isAuthenticated) {
      setPredictions([]);
      return;
    }
    try {
      const res = await api.get(`/matches/${matchId}/predictions/me`);
      setPredictions(res.data.predictions || []);
    } catch {
      // non-fatal
    }
  }, [matchId, isAuthenticated]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    refreshMatchDetails()
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to load match centre.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshMatchDetails]);

  useEffect(() => {
    refreshMyPredictions();
  }, [refreshMyPredictions]);

  const initialLastSeq = useMemo(
    () => (balls.length > 0 ? Math.max(...balls.map((b) => Number(b.seq))) : Number(match?.lastSeq || 0)),
    [balls, match?.lastSeq]
  );

  // Realtime WebSocket handlers
  const handleBall = useCallback((ballEvt) => {
    setBalls((prev) => {
      if (prev.some((b) => Number(b.seq) === Number(ballEvt.seq))) return prev;
      return [...prev, ballEvt].sort((a, b) => Number(a.seq) - Number(b.seq));
    });

    setMatch((prev) => {
      if (!prev) return prev;
      const isTransitionToInn2 = ballEvt.inningsCompleted && Number(ballEvt.innings) === 1;
      const nextRuns = isTransitionToInn2 ? 0 : ballEvt.score.runs;
      const nextWkts = isTransitionToInn2 ? 0 : ballEvt.score.wickets;
      const nextOvers = isTransitionToInn2 ? '0.0' : ballEvt.score.overs;
      const nextRR = isTransitionToInn2 ? 0 : ballEvt.score.runRate;
      const [ovStr, bStr] = String(nextOvers).split('.');

      return {
        ...prev,
        status: ballEvt.matchStatus || prev.status,
        currentInnings: isTransitionToInn2 ? 2 : ballEvt.innings,
        currentOver: Number(ovStr || 0),
        currentBall: Number(bStr || 0),
        totalRuns: nextRuns,
        totalWickets: nextWkts,
        overs: nextOvers,
        runRate: nextRR,
        lastSeq: ballEvt.seq,
        targetRuns: ballEvt.targetRuns !== undefined ? ballEvt.targetRuns : prev.targetRuns,
        requiredRunRate:
          ballEvt.requiredRunRate !== undefined ? ballEvt.requiredRunRate : prev.requiredRunRate,
        battingTeam: ballEvt.battingTeam || prev.battingTeam,
        bowlingTeam: ballEvt.bowlingTeam || prev.bowlingTeam,
        striker: ballEvt.nextStriker || prev.striker,
        nonStriker: ballEvt.nextNonStriker || prev.nonStriker,
        currentBowler: ballEvt.nextBowler || prev.currentBowler,
      };
    });

    // Wicket toast notification
    if (Number(ballEvt.wickets) > 0) {
      toast.error(
        `WICKET! ${ballEvt.batsman} (${ballEvt.dismissalType || 'out'}) b ${ballEvt.bowler} — ${ballEvt.score.runs}/${ballEvt.score.wickets} (${ballEvt.score.overs})`,
        4500
      );
    }

    // Keep detailed batting/bowling scorecard tables synced cleanly on wickets/over completion
    // Never allow a slower HTTP response to overwrite a newer WebSocket ball state.
    if (ballEvt.wickets > 0 || ballEvt.overCompleted || ballEvt.inningsCompleted) {
      api
        .get(`/matches/${matchId}`)
        .then((res) => {
          const incoming = res.data.match;
          setMatch((prev) => {
            if (!prev) return incoming;
            if (Number(incoming.lastSeq) < Number(prev.lastSeq)) return prev;
            return incoming;
          });
        })
        .catch(() => {});
    }
  }, [matchId]);

  const handleCommentaryUpdate = useCallback((evt) => {
    setBalls((prev) =>
      prev.map((b) =>
        Number(b.seq) === Number(evt.seq)
          ? { ...b, commentary: evt.commentary, commentarySource: evt.commentarySource || 'ai' }
          : b
      )
    );
  }, []);

  const handleChat = useCallback((evt) => {
    setMessages((prev) => {
      if (prev.some((m) => Number(m.id) === Number(evt.id))) return prev;
      return [...prev, evt];
    });
  }, []);

  const handleChatDeleted = useCallback((evt) => {
    setMessages((prev) => prev.filter((m) => Number(m.id) !== Number(evt.id)));
  }, []);

  const handleLeaderboardUpdate = useCallback(
    (evt) => {
      if (Array.isArray(evt.leaderboard)) {
        setLeaderboard(evt.leaderboard);
      }
      if (evt.scoredCount > 0) {
        toast.info(`Over ${evt.over} finished (${evt.actualRuns} runs) — Leaderboard updated!`);
        refreshMyPredictions();
      }
    },
    [refreshMyPredictions, toast]
  );

  const handleMatchStatus = useCallback(
    (evt) => {
      if (evt.message) {
        toast.info(evt.message, 5000);
      }
      if (evt.status === 'reset') {
        refreshMatchDetails().catch(() => {});
        refreshMyPredictions();
      } else if (evt.status === 'completed' || evt.status === 'innings_transition') {
        api
          .get(`/matches/${matchId}`)
          .then((res) => {
            const incoming = res.data.match;
            setMatch((prev) => {
              if (!prev) return incoming;
              if (Number(incoming.lastSeq) < Number(prev.lastSeq)) return prev;
              return incoming;
            });
          })
          .catch(() => {});
      }
    },
    [matchId, refreshMatchDetails, refreshMyPredictions, toast]
  );

  const wsState = useMatchStream({
    matchId,
    initialLastSeq,
    enabled: !loading && Boolean(match),
    onBall: handleBall,
    onCommentaryUpdate: handleCommentaryUpdate,
    onChat: handleChat,
    onChatDeleted: handleChatDeleted,
    onLeaderboardUpdate: handleLeaderboardUpdate,
    onMatchStatus: handleMatchStatus,
  });

  // Live striker / non-striker / bowler quick figures derived from currentStats
  const currentInningsBalls = useMemo(
    () => balls.filter((b) => Number(b.innings) === Number(match?.currentInnings || 1)),
    [balls, match?.currentInnings]
  );

  const liveStats = useMemo(() => {
    const battersMap = new Map();
    const bowlersMap = new Map();
    for (const b of currentInningsBalls) {
      if (!battersMap.has(b.batsman)) {
        battersMap.set(b.batsman, { name: b.batsman, runs: 0, balls: 0, fours: 0, sixes: 0, strikeRate: 0 });
      }
      const bat = battersMap.get(b.batsman);
      bat.runs += Number(b.runs) || 0;
      if (b.extraType !== 'wide') bat.balls += 1;
      if (Number(b.runs) === 4) bat.fours += 1;
      if (Number(b.runs) === 6) bat.sixes += 1;
      bat.strikeRate = bat.balls > 0 ? Number(((bat.runs * 100) / bat.balls).toFixed(1)) : 0;

      if (!bowlersMap.has(b.bowler)) {
        bowlersMap.set(b.bowler, { name: b.bowler, runsConceded: 0, legalBalls: 0, wickets: 0, overs: '0.0' });
      }
      const bw = bowlersMap.get(b.bowler);
      const conceded = b.extraType === 'bye' || b.extraType === 'legbye' ? 0 : (Number(b.runs) || 0) + (Number(b.extras) || 0);
      bw.runsConceded += conceded;
      if (b.isLegal) bw.legalBalls += 1;
      if (Number(b.wickets) > 0 && b.dismissalType !== 'run out') bw.wickets += Number(b.wickets);
      bw.overs = `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`;
    }
    return {
      strikerStats: match?.striker ? battersMap.get(match.striker) : null,
      nonStrikerStats: match?.nonStriker ? battersMap.get(match.nonStriker) : null,
      bowlerStats: match?.currentBowler ? bowlersMap.get(match.currentBowler) : null,
    };
  }, [currentInningsBalls, match?.striker, match?.nonStriker, match?.currentBowler]);

  if (loading) {
    return <MatchCentreSkeleton />;
  }

  if (error || !match) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="glass-card rounded-2xl p-8 space-y-4">
          <AlertTriangle className="mx-auto h-10 w-10 text-amber-400" />
          <h1 className="text-lg font-bold text-white">Unable to Load Match</h1>
          <p className="text-sm text-slate-400">{error || 'Match not found.'}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              refreshMatchDetails()
                .catch((err) => setError(extractErrorMessage(err)))
                .finally(() => setLoading(false));
            }}
            className="rounded-xl bg-emerald-500 px-5 py-2 text-sm font-bold text-navy-950 hover:bg-emerald-400"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5 sm:px-6">
      <ScoreboardHero
        match={match}
        balls={currentInningsBalls}
        wsState={wsState}
        strikerStats={liveStats.strikerStats}
        nonStrikerStats={liveStats.nonStrikerStats}
        bowlerStats={liveStats.bowlerStats}
        onReconnect={() => {
          toast.info(`Reconnecting WebSocket with since=${wsState.lastSeq}…`);
          wsState.forceReconnect();
        }}
      />

      {/* Mobile Tab Navigation */}
      <div
        className="flex gap-1.5 overflow-x-auto rounded-xl border border-navy-700/80 bg-navy-900/90 p-1.5 lg:hidden"
        role="tablist"
        aria-label="Match centre sections"
      >
        {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
          const active = mobileTab === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setMobileTab(id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
                active ? 'bg-emerald-500 text-navy-950' : 'text-slate-300 hover:bg-navy-800'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* Mobile View */}
      <div className="lg:hidden">
        {mobileTab === 'commentary' && <CommentaryFeed balls={balls} />}
        {mobileTab === 'predict' && (
          <PredictionPanel
            match={match}
            balls={balls}
            predictions={predictions}
            onPredictionCreated={(p) => setPredictions((prev) => [p, ...prev])}
          />
        )}
        {mobileTab === 'leaderboard' && <LeaderboardPanel leaderboard={leaderboard} />}
        {mobileTab === 'chat' && <ChatPanel matchId={match.id} messages={messages} />}
        {mobileTab === 'ask' && <AskMatchPanel matchId={match.id} />}
        {mobileTab === 'scorecard' && (
          <ScorecardPanel
            stats={match.currentStats}
            battingTeam={match.battingTeam}
            bowlingTeam={match.bowlingTeam}
          />
        )}
      </div>

      {/* Desktop Multi-Column Broadcast View */}
      <div className="hidden gap-5 lg:grid lg:grid-cols-12">
        {/* Main Column: Commentary / Scorecard + Ask AI + Fan Chat */}
        <div className="lg:col-span-8 space-y-5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDesktopTab('commentary')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                desktopTab === 'commentary'
                  ? 'bg-emerald-500 text-navy-950 shadow-lg shadow-emerald-500/20'
                  : 'border border-navy-700 bg-navy-900 text-slate-300 hover:text-white'
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              Live Commentary
            </button>
            <button
              type="button"
              onClick={() => setDesktopTab('scorecard')}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-bold uppercase tracking-wider transition ${
                desktopTab === 'scorecard'
                  ? 'bg-emerald-500 text-navy-950 shadow-lg shadow-emerald-500/20'
                  : 'border border-navy-700 bg-navy-900 text-slate-300 hover:text-white'
              }`}
            >
              <BarChart2 className="h-3.5 w-3.5" />
              Scorecard &amp; Chart
            </button>
          </div>

          {desktopTab === 'commentary' ? (
            <CommentaryFeed balls={balls} />
          ) : (
            <ScorecardPanel
              stats={match.currentStats}
              battingTeam={match.battingTeam}
              bowlingTeam={match.bowlingTeam}
            />
          )}

          <div className="grid gap-5 md:grid-cols-2">
            <AskMatchPanel matchId={match.id} />
            <ChatPanel matchId={match.id} messages={messages} />
          </div>
        </div>

        {/* Right Sidebar: Predictions + Leaderboard */}
        <div className="lg:col-span-4 space-y-5">
          <PredictionPanel
            match={match}
            balls={balls}
            predictions={predictions}
            onPredictionCreated={(p) => setPredictions((prev) => [p, ...prev])}
          />
          <LeaderboardPanel leaderboard={leaderboard} />
        </div>
      </div>
    </div>
  );
}
