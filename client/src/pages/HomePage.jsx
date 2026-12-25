import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  MessageSquare,
  Radio,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trophy,
  Zap,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { SkeletonBlock } from '../components/Skeletons';
import { getTeamColor } from '../utils/format';

export function HomePage() {
  const { isAuthenticated } = useAuth();
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchMatches = () => {
      api
        .get('/matches')
        .then((res) => {
          if (active) {
            setMatches(res.data.matches || []);
            setError('');
          }
        })
        .catch((err) => {
          if (active) setError(extractErrorMessage(err, 'Unable to reach match server.'));
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };

    fetchMatches();
    const timer = setInterval(fetchMatches, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);

  const primaryMatch = matches.find((m) => m.id === 'demo') || matches[0];

  return (
    <div className="relative overflow-hidden">
      {/* Subtle stadium pitch grid backdrop */}
      <div className="broadcast-grid pointer-events-none absolute inset-x-0 top-0 h-[520px] opacity-60 [mask-image:linear-gradient(to_bottom,white,transparent)]" />

      <div className="relative mx-auto max-w-7xl px-4 pb-12 pt-10 sm:px-6 lg:pt-16">
        {/* Hero */}
        <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-7 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-1 text-xs font-semibold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
              Live WebSocket Feed · Safe Replay Handoff
            </div>

            <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl lg:text-6xl leading-[1.06]">
              Every Ball.{' '}
              <span className="bg-gradient-to-r from-emerald-400 via-teal-300 to-sky-400 bg-clip-text text-transparent">
                Zero Missed.
              </span>
              <br />
              Built for Cricket Fans.
            </h1>

            <p className="max-w-xl text-base leading-relaxed text-slate-300 sm:text-lg">
              Follow ball-by-ball live scores with guaranteed sequence replay on reconnect, predict
              upcoming overs for leaderboard points, chat with AI moderation, and query live SQL-grounded
              match analytics.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                to={primaryMatch ? `/match/${primaryMatch.id}` : '/match/demo'}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-6 py-3 text-sm font-bold text-navy-950 shadow-xl shadow-emerald-500/25 transition hover:bg-emerald-400"
              >
                <Radio className="h-4 w-4" />
                Enter Live Match Centre
                <ArrowRight className="h-4 w-4" />
              </Link>
              {!isAuthenticated && (
                <Link
                  to="/signup"
                  className="inline-flex items-center gap-2 rounded-xl border border-navy-600 bg-navy-900/80 px-6 py-3 text-sm font-semibold text-slate-100 transition hover:border-slate-500 hover:bg-navy-800"
                >
                  Create Free Fan Account
                </Link>
              )}
            </div>

            {/* Key engineering highlights strip */}
            <div className="grid grid-cols-3 gap-3 pt-4 max-w-lg">
              <StatPill value="< 1s" label="WS Latency" />
              <StatPill value="100%" label="Replay Fidelity" />
              <StatPill value="SQL" label="Grounded AI" />
            </div>
          </div>

          {/* Live Match Card Preview */}
          <div className="lg:col-span-5">
            {loading ? (
              <div className="glass-card rounded-2xl p-6 space-y-4">
                <SkeletonBlock className="h-5 w-36" />
                <SkeletonBlock className="h-16 w-full" />
                <SkeletonBlock className="h-10 w-full" />
              </div>
            ) : error ? (
              <div className="glass-card rounded-2xl border-amber-500/30 p-6 text-sm">
                <div className="font-bold text-amber-300">Live Backend Not Reachable</div>
                <p className="mt-1.5 text-slate-400">{error}</p>
                <p className="mt-3 text-xs text-slate-500">
                  Start the backend server and MySQL database to view live match scores.
                </p>
                <Link
                  to="/match/demo"
                  className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-400 hover:underline"
                >
                  Open Match Centre anyway <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : primaryMatch ? (
              <LiveMatchCard match={primaryMatch} />
            ) : (
              <div className="glass-card rounded-2xl p-6 text-center text-sm text-slate-400">
                No matches found in the database yet.
              </div>
            )}
          </div>
        </div>

        {/* All available matches directory */}
        {matches.length > 1 && (
          <section className="mt-14 space-y-4" aria-label="Available matches">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-white">All Simulated Matches</h2>
              <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
                Demo · Simulated
              </span>
            </div>
            <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
              {matches.map((m) => (
                <LiveMatchCard key={m.id} match={m} />
              ))}
            </div>
          </section>
        )}

        {/* Capabilities Grid */}
        <section className="mt-16 grid gap-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Platform capabilities">
          <FeatureCard
            icon={RefreshCw}
            accent="text-emerald-400 bg-emerald-500/15"
            title="Replay-Safe WebSockets"
            description="Reconnect after network drops with ?since=seq. Atomic REPLAYING → LIVE handoff eliminates gaps and duplicates."
          />
          <FeatureCard
            icon={Target}
            accent="text-amber-400 bg-amber-500/15"
            title="Over Predictions"
            description="Pick 0–5, 6–10, or 11+ runs before the over starts. Transactional scoring awards 10 exact / 3 adjacent points."
          />
          <FeatureCard
            icon={MessageSquare}
            accent="text-sky-400 bg-sky-500/15"
            title="Moderated Fan Chat"
            description="Live match-specific banter protected by sliding-window rate limits (5/10s) and pre-save AI moderation."
          />
          <FeatureCard
            icon={Sparkles}
            accent="text-purple-400 bg-purple-500/15"
            title="Grounded Match AI"
            description="Async ball commentary plus Ask the Match Q&A powered strictly by verified SQL aggregates — zero hallucinated stats."
          />
        </section>

        {/* Bottom engineering badges */}
        <section className="mt-12 glass-card rounded-2xl p-5 sm:p-6 flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <div className="rounded-xl bg-emerald-500/15 p-2.5 text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">Production Full-Stack Architecture</h2>
              <p className="mt-0.5 text-xs text-slate-400">
                MySQL InnoDB row-locked sequences, bcrypt + JWT RBAC, Redis Pub/Sub ready, and a 50-client WebSocket load test.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {['React + Vite', 'Express + ws', 'MySQL 8', 'JWT + RBAC', 'Gemini / Groq'].map((tag) => (
              <span
                key={tag}
                className="rounded-lg border border-navy-700 bg-navy-900 px-3 py-1 font-mono text-[11px] font-medium text-slate-300"
              >
                {tag}
              </span>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

function LiveMatchCard({ match }) {
  const t1 = getTeamColor(match.team1Short);
  const t2 = getTeamColor(match.team2Short);
  const batShort = match.currentInnings === 1 ? match.team1Short : match.team2Short;
  const batTheme = match.currentInnings === 1 ? t1 : t2;

  return (
    <Link
      to={`/match/${match.id}`}
      className="group glass-card block rounded-2xl overflow-hidden transition duration-200 hover:-translate-y-0.5 hover:border-emerald-500/50"
    >
      <div className="h-1 bg-gradient-to-r from-emerald-500 to-sky-500" />
      <div className="p-5 sm:p-6 space-y-5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/40 bg-red-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-red-300">
              <span className="h-1.5 w-1.5 rounded-full bg-red-400 animate-pulse" />
              {match.status === 'completed' ? 'Final' : match.status === 'upcoming' ? 'Upcoming' : 'Live Now'}
            </span>
            <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2 py-0.5 text-[9px] font-bold uppercase text-sky-300">
              Demo · Simulated
            </span>
          </div>
          <span className="font-mono text-xs text-slate-400 tabular-nums">seq #{match.lastSeq}</span>
        </div>

        <div>
          <div className="text-xs font-medium text-slate-400">{match.title}</div>
          <div className="mt-1 text-[11px] text-slate-500">{match.venue}</div>
        </div>

        <div className="flex items-center justify-between gap-4 rounded-xl border border-navy-700/70 bg-navy-900/80 p-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br ${batTheme.bg} text-sm font-black text-white shadow`}
            >
              {batShort}
            </div>
            <div>
              <div className="text-xs font-semibold text-slate-300">{match.battingTeam}</div>
              <div className="font-mono text-2xl font-extrabold text-white tabular-nums">
                {match.totalRuns}/{match.totalWickets}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="font-mono text-sm font-bold text-emerald-400 tabular-nums">
              {match.overs} ov
            </div>
            <div className="font-mono text-[11px] text-slate-400 tabular-nums">
              CRR {Number(match.runRate || 0).toFixed(2)}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-300">
          <span className="inline-flex items-center gap-1.5 text-slate-400">
            <Trophy className="h-3.5 w-3.5 text-amber-400" />
            Predictions open
          </span>
          <span className="inline-flex items-center gap-1 font-bold text-emerald-400 group-hover:translate-x-0.5 transition">
            Watch Live <ArrowRight className="h-3.5 w-3.5" />
          </span>
        </div>
      </div>
    </Link>
  );
}

function StatPill({ value, label }) {
  return (
    <div className="rounded-xl border border-navy-700/80 bg-navy-900/70 px-3 py-2.5">
      <div className="font-mono text-lg font-extrabold text-emerald-400">{value}</div>
      <div className="text-[11px] font-medium text-slate-400">{label}</div>
    </div>
  );
}

function FeatureCard({ icon: Icon, accent, title, description }) {
  return (
    <div className="glass-card rounded-2xl p-5 transition hover:border-navy-600">
      <div className={`inline-flex h-10 w-10 items-center justify-center rounded-xl ${accent}`}>
        <Icon className="h-5 w-5" />
      </div>
      <h3 className="mt-4 text-sm font-bold text-white">{title}</h3>
      <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{description}</p>
    </div>
  );
}
