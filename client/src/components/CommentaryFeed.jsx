import React, { useMemo } from 'react';
import { Sparkles, Radio } from 'lucide-react';
import { getBallBadgeClasses, getBallDisplayLabel } from '../utils/format';

export function CommentaryFeed({ balls }) {
  const ordered = useMemo(() => [...balls].sort((a, b) => Number(b.seq) - Number(a.seq)), [balls]);

  if (ordered.length === 0) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center">
        <Radio className="mx-auto mb-3 h-8 w-8 animate-pulse text-emerald-400/70" />
        <h3 className="text-base font-semibold text-white">Awaiting First Delivery</h3>
        <p className="mt-1 text-sm text-slate-400">
          Ball-by-ball commentary will stream live right here as deliveries are bowled.
        </p>
      </div>
    );
  }

  return (
    <div className="glass-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-navy-700/70 px-4 py-3 sm:px-5">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          Ball-by-Ball Commentary
        </h2>
        <span className="font-mono text-xs text-slate-400 tabular-nums">{ordered.length} balls</span>
      </div>

      <div className="max-h-[560px] overflow-y-auto divide-y divide-navy-800/90">
        {ordered.map((ball, idx) => {
          const prevBall = ordered[idx - 1];
          const isNewOverStart =
            idx === 0 ||
            prevBall?.over !== ball.over ||
            prevBall?.innings !== ball.innings;

          const overBalls = isNewOverStart
            ? ordered.filter((b) => b.innings === ball.innings && b.over === ball.over)
            : [];
          const overRuns = overBalls.reduce(
            (sum, b) => sum + (Number(b.runs) || 0) + (Number(b.extras) || 0),
            0
          );
          const overWkts = overBalls.reduce((sum, b) => sum + (Number(b.wickets) || 0), 0);

          return (
            <React.Fragment key={ball.seq}>
              {isNewOverStart && (
                <div className="flex items-center justify-between bg-navy-900/95 px-4 py-2 text-xs sm:px-5">
                  <span className="font-semibold text-emerald-300">
                    Innings {ball.innings} · Over {ball.over} ({ball.over}.1–{ball.over}.6)
                  </span>
                  <span className="font-mono text-slate-300 tabular-nums">
                    {overRuns} runs · {overWkts} wkt{overWkts === 1 ? '' : 's'}
                  </span>
                </div>
              )}

              <article
                className={`flex gap-3.5 px-4 py-3.5 transition hover:bg-navy-800/40 sm:px-5 ${
                  idx === 0 ? 'bg-emerald-500/[0.04] animate-slide-in' : ''
                }`}
              >
                <div className="flex flex-col items-center gap-1 shrink-0 w-12">
                  <span
                    className={`inline-flex h-8 min-w-[2.25rem] items-center justify-center rounded-lg border px-1.5 font-mono text-xs font-bold shadow ${getBallBadgeClasses(
                      ball
                    )}`}
                  >
                    {getBallDisplayLabel(ball)}
                  </span>
                  <span className="font-mono text-[10px] font-medium text-slate-400 tabular-nums">
                    {ball.over}.{ball.ball}
                  </span>
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs font-semibold text-slate-200">
                      {ball.bowler} <span className="text-slate-500">to</span> {ball.batsman}
                    </p>
                    <div className="flex items-center gap-2">
                      {ball.commentarySource === 'ai' && (
                        <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
                          <Sparkles className="h-2.5 w-2.5" />
                          AI
                        </span>
                      )}
                      <span className="font-mono text-[11px] text-slate-400 tabular-nums">
                        {ball.score?.runs}/{ball.score?.wickets}
                      </span>
                      <span className="font-mono text-[10px] text-slate-500 tabular-nums">
                        #{ball.seq}
                      </span>
                    </div>
                  </div>
                  <p className="text-sm leading-relaxed text-slate-300">{ball.commentary}</p>
                </div>
              </article>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}
