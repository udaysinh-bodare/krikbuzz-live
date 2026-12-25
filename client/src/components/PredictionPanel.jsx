import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CheckCircle2, Lock, Target, Trophy } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

const BUCKETS = [
  { id: '0-5', label: '0–5 Runs', desc: 'Quiet over / wickets' },
  { id: '6-10', label: '6–10 Runs', desc: 'Balanced T20 over' },
  { id: '11+', label: '11+ Runs', desc: 'Big hitting over' },
];

export function PredictionPanel({ match, balls, predictions, onPredictionCreated }) {
  const { isAuthenticated } = useAuth();
  const toast = useToast();
  const [selectedBucket, setSelectedBucket] = useState('6-10');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Determine the next unlocked over automatically
  const targetSlot = useMemo(() => {
    const innings = Number(match.currentInnings || 1);
    const currentOver = Number(match.currentOver || 0);
    const startedCurrentOver = balls.some(
      (b) => Number(b.innings) === innings && Number(b.over) === currentOver
    );
    const nextOver = startedCurrentOver ? currentOver + 1 : currentOver;
    const isLocked = startedCurrentOver && nextOver >= match.maxOvers;
    return {
      innings,
      over: nextOver,
      currentOverInProgress: startedCurrentOver,
      isLocked: match.status === 'completed' || isLocked,
    };
  }, [match, balls]);

  const alreadyPredicted = predictions.find(
    (p) => p.innings === targetSlot.innings && p.over === targetSlot.over
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (!isAuthenticated) {
      toast.info('Please sign in to place over predictions.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await api.post(`/matches/${match.id}/predictions`, {
        innings: targetSlot.innings,
        over: targetSlot.over,
        bucket: selectedBucket,
      });
      onPredictionCreated?.(res.data.prediction);
      toast.success(`Prediction locked: ${selectedBucket} runs for Innings ${targetSlot.innings}, Over ${targetSlot.over}.`);
    } catch (err) {
      const msg = extractErrorMessage(err, 'Could not submit prediction.');
      setError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="glass-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-navy-700/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <Target className="h-4 w-4 text-emerald-400" />
          Over Prediction
        </h2>
        {targetSlot.isLocked ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-amber-300">
            <Lock className="h-3 w-3" />
            Closed
          </span>
        ) : (
          <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-emerald-300">
            Inn {targetSlot.innings} · Over {targetSlot.over}
          </span>
        )}
      </div>

      <div className="p-4 space-y-4">
        <div className="flex items-center justify-between rounded-lg border border-navy-700/70 bg-navy-900/70 px-3 py-2 text-xs text-slate-300">
          <span>
            {targetSlot.currentOverInProgress
              ? `Over ${match.currentOver} live — predicting Over ${targetSlot.over}`
              : `Predict runs before Over ${targetSlot.over} starts`}
          </span>
          <span className="font-mono text-[11px] text-emerald-400">10 / 3 / 0 pts</span>
        </div>

        {!isAuthenticated ? (
          <div className="rounded-xl border border-dashed border-navy-600 bg-navy-900/50 p-4 text-center">
            <p className="text-sm text-slate-300">Sign in to predict upcoming overs and climb the leaderboard.</p>
            <div className="mt-3 flex justify-center gap-2">
              <Link
                to="/login"
                className="rounded-lg bg-emerald-500 px-4 py-1.5 text-xs font-bold text-navy-950 hover:bg-emerald-400"
              >
                Sign In
              </Link>
              <Link
                to="/signup"
                className="rounded-lg border border-navy-600 px-4 py-1.5 text-xs font-semibold text-slate-200 hover:bg-navy-800"
              >
                Create Account
              </Link>
            </div>
          </div>
        ) : alreadyPredicted ? (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3.5 text-sm text-emerald-200">
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
            <div>
              <div className="font-semibold">
                Locked in: <span className="font-mono text-white">{alreadyPredicted.bucket}</span> runs
              </div>
              <div className="text-xs text-emerald-300/80">
                For Innings {alreadyPredicted.innings}, Over {alreadyPredicted.over}. Scores automatically when the over finishes.
              </div>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const active = selectedBucket === b.id;
                return (
                  <button
                    key={b.id}
                    type="button"
                    disabled={targetSlot.isLocked || submitting}
                    onClick={() => setSelectedBucket(b.id)}
                    className={`rounded-xl border px-2 py-3 text-center transition ${
                      active
                        ? 'border-emerald-400 bg-emerald-500/20 text-white shadow-lg shadow-emerald-500/15'
                        : 'border-navy-700 bg-navy-900/70 text-slate-300 hover:border-navy-500 hover:text-white'
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <div className="font-mono text-sm font-extrabold">{b.id}</div>
                    <div className="mt-0.5 text-[10px] text-slate-400">{b.desc}</div>
                  </button>
                );
              })}
            </div>

            {error && (
              <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={targetSlot.isLocked || submitting}
              className="w-full rounded-xl bg-emerald-500 py-2.5 text-sm font-bold text-navy-950 shadow-lg shadow-emerald-500/20 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? 'Locking Prediction…' : `Lock Prediction (${selectedBucket} runs)`}
            </button>
          </form>
        )}

        {/* Recent user predictions */}
        {isAuthenticated && predictions.length > 0 && (
          <div className="space-y-2 border-t border-navy-800 pt-3">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              Your Picks
            </div>
            <div className="max-h-40 space-y-1.5 overflow-y-auto pr-1">
              {predictions.slice(0, 6).map((p) => {
                const scored = p.scoredAt !== null && p.points !== null;
                const badgeCls = !scored
                  ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                  : p.points === 10
                  ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                  : p.points === 3
                  ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                  : 'bg-navy-800 text-slate-400 border-navy-700';
                return (
                  <div
                    key={p.id}
                    className="flex items-center justify-between rounded-lg bg-navy-900/70 px-3 py-1.5 text-xs"
                  >
                    <span className="text-slate-300">
                      Inn {p.innings} · Ov {p.over} ·{' '}
                      <strong className="font-mono text-white">{p.bucket}</strong>
                      {scored && <span className="ml-1.5 text-slate-500">({p.actualRuns} runs)</span>}
                    </span>
                    <span className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${badgeCls}`}>
                      {scored ? `+${p.points} pts` : 'Pending'}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
