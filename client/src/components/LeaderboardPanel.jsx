import React from 'react';
import { Award, Medal, Trophy } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function LeaderboardPanel({ leaderboard }) {
  const { user } = useAuth();

  return (
    <div className="glass-card rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-navy-700/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <Trophy className="h-4 w-4 text-amber-400" />
          Leaderboard
        </h2>
        <span className="font-mono text-[11px] text-slate-400">{leaderboard.length} fans</span>
      </div>

      {leaderboard.length === 0 ? (
        <div className="p-6 text-center text-sm text-slate-400">
          <Award className="mx-auto mb-2 h-7 w-7 text-slate-600" />
          No predictions scored yet. Place a pick to claim #1!
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              <tr>
                <th className="py-2.5 pl-4 pr-2">#</th>
                <th className="px-2 py-2.5">Fan</th>
                <th className="px-2 py-2.5 text-right">Hits</th>
                <th className="pl-2 pr-4 py-2.5 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-navy-800/80">
              {leaderboard.slice(0, 15).map((entry) => {
                const isMe = user && Number(entry.userId) === Number(user.id);
                const rankBadge =
                  entry.rank === 1 ? (
                    <Medal className="h-4 w-4 text-amber-400" />
                  ) : entry.rank === 2 ? (
                    <Medal className="h-4 w-4 text-slate-300" />
                  ) : entry.rank === 3 ? (
                    <Medal className="h-4 w-4 text-amber-700" />
                  ) : (
                    <span className="font-mono text-slate-400">{entry.rank}</span>
                  );

                return (
                  <tr
                    key={entry.userId}
                    className={`transition ${
                      isMe ? 'bg-emerald-500/10' : 'hover:bg-navy-800/40'
                    }`}
                  >
                    <td className="py-2.5 pl-4 pr-2 font-bold">{rankBadge}</td>
                    <td className="px-2 py-2.5 font-semibold text-slate-100">
                      <span className="truncate">{entry.name}</span>
                      {isMe && (
                        <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase text-emerald-300">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right font-mono text-slate-400 tabular-nums">
                      {entry.correctPredictions}/{entry.totalPredictions}
                    </td>
                    <td className="pl-2 pr-4 py-2.5 text-right font-mono text-sm font-extrabold text-emerald-400 tabular-nums">
                      {entry.totalPoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
