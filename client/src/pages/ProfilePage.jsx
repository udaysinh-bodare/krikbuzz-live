import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Award, Calendar, LogOut, Mail, MessageSquare, Radio, ShieldCheck, Target, Trophy, User } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { SkeletonBlock } from '../components/Skeletons';

export function ProfilePage() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get('/auth/profile')
      .then((res) => {
        if (active) setData(res.data);
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Could not load profile.'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = () => {
    logout();
    toast.info('Signed out securely.');
    navigate('/');
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-5 px-4 py-8 sm:px-6">
        <SkeletonBlock className="h-32 w-full rounded-2xl" />
        <div className="grid gap-4 sm:grid-cols-4">
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
          <SkeletonBlock className="h-24 rounded-2xl" />
        </div>
        <SkeletonBlock className="h-64 w-full rounded-2xl" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <div className="glass-card rounded-2xl p-8 space-y-3">
          <p className="text-sm text-red-300">{error || 'Profile unavailable.'}</p>
          <Link to="/match/demo" className="inline-block rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-navy-950">
            Back to Match Centre
          </Link>
        </div>
      </div>
    );
  }

  const { user, stats, recentPredictions } = data;
  const accuracy =
    stats.scoredPredictions > 0
      ? Math.round((stats.exactHits / stats.scoredPredictions) * 100)
      : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header card */}
      <div className="glass-card rounded-2xl p-6 flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-2xl font-black text-navy-950 shadow-lg shadow-emerald-500/20">
            {user.name?.charAt(0).toUpperCase() || <User className="h-7 w-7" />}
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-black text-white">{user.name}</h1>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                  user.role === 'admin'
                    ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                }`}
              >
                {user.role === 'admin' && <ShieldCheck className="h-3 w-3" />}
                {user.role}
              </span>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-4 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" />
                {user.email}
              </span>
              <span className="inline-flex items-center gap-1">
                <Calendar className="h-3.5 w-3.5" />
                Joined {new Date(user.createdAt).toLocaleDateString()}
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/match/demo"
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-4 py-2 text-xs font-bold text-navy-950 hover:bg-emerald-400"
          >
            <Radio className="h-3.5 w-3.5" />
            Live Match
          </Link>
          {user.role === 'admin' && (
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-500/25"
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Console
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20"
          >
            <LogOut className="h-3.5 w-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Stat tiles */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={Trophy} label="Total Points" value={stats.totalPoints} accent="text-emerald-400" />
        <StatCard
          icon={Target}
          label="Exact Hits"
          value={`${stats.exactHits} / ${stats.scoredPredictions}`}
          sub={`${accuracy}% exact accuracy`}
          accent="text-amber-300"
        />
        <StatCard
          icon={Award}
          label="Total Predictions"
          value={stats.totalPredictions}
          sub={`${stats.adjacentHits} adjacent (+3)`}
          accent="text-sky-400"
        />
        <StatCard icon={MessageSquare} label="Chat Messages" value={stats.totalChats} accent="text-purple-300" />
      </div>

      {/* Prediction History */}
      <section className="glass-card rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-navy-700/70 px-5 py-3.5">
          <h2 className="text-sm font-bold uppercase tracking-wider text-white">Recent Predictions</h2>
          <span className="font-mono text-xs text-slate-400">{recentPredictions.length} shown</span>
        </div>

        {recentPredictions.length === 0 ? (
          <div className="p-8 text-center text-sm text-slate-400">
            No predictions placed yet. Head to the{' '}
            <Link to="/match/demo" className="font-semibold text-emerald-400 hover:underline">
              Live Match Centre
            </Link>{' '}
            to predict the next over!
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 pl-5 pr-2">Match</th>
                  <th className="px-2 py-2.5">Inn / Over</th>
                  <th className="px-2 py-2.5">Pick</th>
                  <th className="px-2 py-2.5">Actual</th>
                  <th className="pl-2 pr-5 py-2.5 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/80">
                {recentPredictions.map((p) => {
                  const scored = p.scoredAt !== null && p.points !== null;
                  return (
                    <tr key={p.id} className="hover:bg-navy-800/40">
                      <td className="py-2.5 pl-5 pr-2">
                        <Link to={`/match/${p.matchId}`} className="font-semibold text-slate-200 hover:text-emerald-400">
                          {p.matchId}
                        </Link>
                      </td>
                      <td className="px-2 py-2.5 font-mono text-slate-300 tabular-nums">
                        Inn {p.innings} · Ov {p.over}
                      </td>
                      <td className="px-2 py-2.5 font-mono font-bold text-white">{p.bucket}</td>
                      <td className="px-2 py-2.5 font-mono text-slate-400 tabular-nums">
                        {scored ? `${p.actualRuns} runs` : '—'}
                      </td>
                      <td className="pl-2 pr-5 py-2.5 text-right">
                        <span
                          className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                            !scored
                              ? 'bg-sky-500/15 text-sky-300'
                              : p.points === 10
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : p.points === 3
                              ? 'bg-amber-500/20 text-amber-300'
                              : 'bg-navy-800 text-slate-400'
                          }`}
                        >
                          {scored ? `+${p.points}` : 'Pending'}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="glass-card rounded-2xl p-5 space-y-1">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold">{label}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className={`font-mono text-2xl font-extrabold tabular-nums ${accent}`}>{value}</div>
      {sub && <div className="text-[11px] text-slate-500">{sub}</div>}
    </div>
  );
}
