export function getBallBadgeClasses(ball) {
  const wickets = Number(ball.wickets) || 0;
  const runs = Number(ball.runs) || 0;
  const extraType = ball.extraType || ball.extra_type || 'none';

  if (wickets > 0) {
    return 'bg-red-500 text-white border-red-400 shadow-red-500/25';
  }
  if (extraType === 'wide' || extraType === 'noball' || extraType === 'bye' || extraType === 'legbye') {
    return 'bg-amber-500/20 text-amber-300 border-amber-500/50';
  }
  if (runs === 6) {
    return 'bg-emerald-500 text-navy-950 border-emerald-400 shadow-emerald-500/30 font-extrabold';
  }
  if (runs === 4) {
    return 'bg-blue-500 text-white border-blue-400 shadow-blue-500/30 font-extrabold';
  }
  if (runs === 0) {
    return 'bg-navy-800 text-slate-400 border-navy-600';
  }
  return 'bg-navy-700 text-slate-100 border-navy-600';
}

export function getBallDisplayLabel(ball) {
  if (ball.badge) return ball.badge;
  if (Number(ball.wickets) > 0) return 'W';
  const extraType = ball.extraType || ball.extra_type || 'none';
  const extras = Number(ball.extras) || 0;
  const runs = Number(ball.runs) || 0;
  if (extraType === 'wide') return extras > 1 ? `${extras}WD` : 'WD';
  if (extraType === 'noball') return runs > 0 ? `${runs}+NB` : 'NB';
  if (extraType === 'bye') return `${extras}B`;
  if (extraType === 'legbye') return `${extras}LB`;
  return String(runs);
}

export function formatTimeShort(isoString) {
  if (!isoString) return '';
  try {
    return new Date(isoString).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export function formatDuration(seconds = 0) {
  const s = Math.max(0, Math.floor(seconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

export function getTeamColor(short = '') {
  const code = short.toUpperCase();
  if (code.startsWith('MUM')) return { bg: 'from-blue-600 to-sky-500', text: 'text-sky-300', ring: 'ring-sky-500/40' };
  if (code.startsWith('BLR')) return { bg: 'from-red-600 to-rose-500', text: 'text-rose-300', ring: 'ring-rose-500/40' };
  return { bg: 'from-emerald-600 to-teal-500', text: 'text-emerald-300', ring: 'ring-emerald-500/40' };
}
