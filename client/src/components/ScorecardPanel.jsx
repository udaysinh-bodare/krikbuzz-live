import React, { useMemo } from 'react';
import { BarChart3 } from 'lucide-react';

export function ScorecardPanel({ stats, battingTeam, bowlingTeam }) {
  const batters = stats?.batters || [];
  const bowlers = stats?.bowlers || [];
  const extras = stats?.extras || { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 };
  const overSummaries = stats?.overSummaries || [];
  const fallOfWickets = stats?.fallOfWickets || [];

  const maxOverRuns = useMemo(
    () => Math.max(12, ...overSummaries.map((o) => Number(o.runs) || 0)),
    [overSummaries]
  );

  if (batters.length === 0 && bowlers.length === 0) {
    return (
      <div className="glass-card rounded-2xl p-8 text-center text-sm text-slate-400">
        Scorecard will populate as soon as the first delivery is recorded.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Over-by-over Manhattan SVG chart */}
      {overSummaries.length > 0 && (
        <div className="glass-card rounded-2xl p-4 sm:p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white">
              <BarChart3 className="h-4 w-4 text-emerald-400" />
              Runs Per Over
            </h3>
            <span className="text-[11px] text-slate-400">Red dot = wicket fell</span>
          </div>
          <div className="flex items-end gap-2 overflow-x-auto pb-2 pt-4 h-36">
            {overSummaries.map((ov) => {
              const heightPct = Math.max(8, (Number(ov.runs) / maxOverRuns) * 100);
              return (
                <div key={ov.over} className="flex flex-col items-center gap-1 min-w-[26px] flex-1 max-w-[44px] h-full justify-end">
                  <span className="font-mono text-[10px] font-bold text-slate-300 tabular-nums">
                    {ov.runs}
                  </span>
                  <div className="relative flex w-full items-end justify-center h-[84px]">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-t-md transition-all duration-300 ${
                        ov.runs >= 11
                          ? 'bg-gradient-to-t from-emerald-600 to-emerald-400'
                          : ov.runs >= 6
                          ? 'bg-gradient-to-t from-sky-600 to-sky-400'
                          : 'bg-gradient-to-t from-navy-700 to-slate-500'
                      }`}
                    />
                    {ov.wickets > 0 && (
                      <span
                        title={`${ov.wickets} wicket(s)`}
                        className="absolute -top-2 h-2.5 w-2.5 rounded-full bg-red-500 ring-2 ring-navy-950"
                      />
                    )}
                  </div>
                  <span className="font-mono text-[10px] text-slate-500">{ov.over}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Batting Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="flex items-center justify-between border-b border-navy-700/70 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            {battingTeam} — Batting
          </h3>
          <span className="font-mono text-[11px] text-slate-400">
            Extras: {extras.total} (wd {extras.wide}, nb {extras.noball}, b {extras.bye}, lb {extras.legbye})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2">Batter</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">B</th>
                <th className="px-2 py-2.5 text-right">4s</th>
                <th className="px-2 py-2.5 text-right">6s</th>
                <th className="pl-2 pr-4 py-2.5 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800/80">
              {batters.map((b) => (
                <tr key={b.name} className="hover:bg-navy-800/40">
                  <td className="py-2.5 pl-4 pr-2">
                    <div className="font-semibold text-white">{b.name}</div>
                    <div className="text-[10px] text-slate-400">
                      {b.out ? b.dismissalType || 'out' : 'not out'}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold text-white tabular-nums">{b.runs}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-400 tabular-nums">{b.balls}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-400 tabular-nums">{b.fours}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-400 tabular-nums">{b.sixes}</td>
                  <td className="pl-2 pr-4 py-2.5 text-right font-mono text-emerald-400 tabular-nums">
                    {Number(b.strikeRate).toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bowling Table */}
      <div className="glass-card rounded-2xl overflow-hidden">
        <div className="border-b border-navy-700/70 px-4 py-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            {bowlingTeam} — Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2">Bowler</th>
                <th className="px-2 py-2.5 text-right">O</th>
                <th className="px-2 py-2.5 text-right">R</th>
                <th className="px-2 py-2.5 text-right">W</th>
                <th className="pl-2 pr-4 py-2.5 text-right">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800/80">
              {bowlers.map((b) => (
                <tr key={b.name} className="hover:bg-navy-800/40">
                  <td className="py-2.5 pl-4 pr-2 font-semibold text-white">{b.name}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-300 tabular-nums">{b.overs}</td>
                  <td className="px-2 py-2.5 text-right font-mono text-slate-300 tabular-nums">{b.runsConceded}</td>
                  <td className="px-2 py-2.5 text-right font-mono font-bold text-emerald-400 tabular-nums">{b.wickets}</td>
                  <td className="pl-2 pr-4 py-2.5 text-right font-mono text-slate-300 tabular-nums">
                    {Number(b.economy).toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets */}
      {fallOfWickets.length > 0 && (
        <div className="glass-card rounded-2xl p-4">
          <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-white">Fall of Wickets</h3>
          <div className="flex flex-wrap gap-2">
            {fallOfWickets.map((f) => (
              <span
                key={`${f.wicketNumber}-${f.overs}`}
                className="rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 py-1 text-[11px] text-red-200"
              >
                <strong className="font-mono">
                  {f.score}/{f.wicketNumber}
                </strong>{' '}
                {f.batsman} ({f.overs})
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
