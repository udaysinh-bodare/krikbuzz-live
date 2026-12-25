import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  Cpu,
  Database,
  ExternalLink,
  MessageSquare,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Square,
  StepForward,
  Target,
  Trash2,
  Users,
  Wifi,
} from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDuration, formatTimeShort, getBallBadgeClasses, getBallDisplayLabel } from '../utils/format';

const CUSTOM_DELIVERIES = [
  { label: '0', payload: { runs: 0, extras: 0, extraType: 'none', wickets: 0 } },
  { label: '1', payload: { runs: 1, extras: 0, extraType: 'none', wickets: 0 } },
  { label: '2', payload: { runs: 2, extras: 0, extraType: 'none', wickets: 0 } },
  { label: '4', payload: { runs: 4, extras: 0, extraType: 'none', wickets: 0 } },
  { label: '6', payload: { runs: 6, extras: 0, extraType: 'none', wickets: 0 } },
  { label: 'W', payload: { runs: 0, extras: 0, extraType: 'none', wickets: 1, dismissalType: 'bowled' } },
  { label: 'WD', payload: { runs: 0, extras: 1, extraType: 'wide', wickets: 0 } },
  { label: 'NB+4', payload: { runs: 4, extras: 1, extraType: 'noball', wickets: 0 } },
  { label: 'LB', payload: { runs: 0, extras: 1, extraType: 'legbye', wickets: 0 } },
];

const ADMIN_TABS = [
  { id: 'simulator', label: 'Matches & Simulator', icon: Activity },
  { id: 'users', label: 'Users & Roles', icon: Users },
  { id: 'moderation', label: 'Chat Moderation', icon: MessageSquare },
  { id: 'predictions', label: 'Predictions & Board', icon: Target },
];

export function AdminDashboardPage() {
  const { user: currentUser } = useAuth();
  const toast = useToast();

  const [tab, setTab] = useState('simulator');
  const [stats, setStats] = useState(null);
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState('demo');
  const [selectedMatch, setSelectedMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [users, setUsers] = useState([]);
  const [chats, setChats] = useState([]);
  const [predictions, setPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [busy, setBusy] = useState(false);

  // Create match form state
  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState({
    id: '',
    title: '',
    venue: 'Krikbuzz Arena (Simulated)',
    team1: '',
    team1Short: '',
    team2: '',
    team2Short: '',
    maxOvers: 20,
  });

  // Edit match inline state
  const [editingMatchId, setEditingMatchId] = useState(null);
  const [editForm, setEditForm] = useState({ title: '', venue: '', status: 'live', maxOvers: 20 });

  const loadOverview = useCallback(async () => {
    try {
      const [sRes, mRes] = await Promise.all([
        api.get('/admin/stats'),
        api.get('/admin/matches'),
      ]);
      setStats(sRes.data);
      const list = mRes.data.matches || [];
      setMatches(list);
      const targetId = list.some((m) => m.id === selectedMatchId) ? selectedMatchId : (list[0]?.id || 'demo');
      const [detailRes, ballsRes] = await Promise.all([
        api.get(`/matches/${targetId}`),
        api.get(`/matches/${targetId}/balls?since=0&limit=500`),
      ]);
      setSelectedMatch(detailRes.data.match);
      setBalls((ballsRes.data.balls || []).slice(-12).reverse());
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load admin diagnostics.'));
    }
  }, [selectedMatchId, toast]);

  const loadUsers = useCallback(async () => {
    try {
      const res = await api.get('/admin/users');
      setUsers(res.data.users || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load users.'));
    }
  }, [toast]);

  const loadChats = useCallback(async () => {
    try {
      const res = await api.get('/admin/chats?limit=100');
      setChats(res.data.messages || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load chat logs.'));
    }
  }, [toast]);

  const loadPredictions = useCallback(async () => {
    try {
      const [pRes, lRes] = await Promise.all([
        api.get(`/admin/predictions?limit=100`),
        api.get(`/matches/${selectedMatchId}/leaderboard`),
      ]);
      setPredictions(pRes.data.predictions || []);
      setLeaderboard(lRes.data.leaderboard || []);
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to load predictions.'));
    }
  }, [selectedMatchId, toast]);

  useEffect(() => {
    loadOverview();
    const timer = setInterval(loadOverview, 3000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  useEffect(() => {
    if (tab === 'users') loadUsers();
    if (tab === 'moderation') loadChats();
    if (tab === 'predictions') loadPredictions();
  }, [tab, loadUsers, loadChats, loadPredictions]);

  const sendSimAction = async (body, successMsg) => {
    setBusy(true);
    try {
      await api.post(`/matches/${selectedMatchId}/simulate`, body);
      toast.success(successMsg);
      await loadOverview();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Simulator action failed.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateMatch = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/admin/matches', createForm);
      const createdId = res.data.match.id;
      toast.success(`Created match '${createdId}'.`);
      setShowCreate(false);
      setCreateForm({ id: '', title: '', venue: 'Krikbuzz Arena (Simulated)', team1: '', team1Short: '', team2: '', team2Short: '', maxOvers: 20 });
      setSelectedMatchId(createdId);
      await loadOverview();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not create match.'));
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateMatch = async (matchId) => {
    setBusy(true);
    try {
      await api.patch(`/admin/matches/${matchId}`, editForm);
      toast.success(`Updated match '${matchId}'.`);
      setEditingMatchId(null);
      await loadOverview();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not update match.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMatch = async (matchId) => {
    if (!window.confirm(`Delete match '${matchId}' and all its deliveries?`)) return;
    setBusy(true);
    try {
      await api.delete(`/admin/matches/${matchId}`);
      toast.success(`Deleted match '${matchId}'.`);
      if (selectedMatchId === matchId) setSelectedMatchId('demo');
      await loadOverview();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Could not delete match.'));
    } finally {
      setBusy(false);
    }
  };

  const handleChangeRole = async (u, nextRole) => {
    setBusy(true);
    try {
      await api.patch(`/admin/users/${u.id}/role`, { role: nextRole });
      toast.success(`Updated ${u.name}'s role to ${nextRole}.`);
      await loadUsers();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to update role.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteUser = async (u) => {
    if (!window.confirm(`Delete account '${u.email}' and associated data?`)) return;
    setBusy(true);
    try {
      await api.delete(`/admin/users/${u.id}`);
      toast.success(`Removed account ${u.email}.`);
      await loadUsers();
      await loadOverview();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete user.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteChat = async (msg) => {
    setBusy(true);
    try {
      await api.delete(`/admin/chats/${msg.id}`);
      toast.success('Message deleted and removed live for fans.');
      setChats((prev) => prev.filter((c) => c.id !== msg.id));
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Failed to delete message.'));
    } finally {
      setBusy(false);
    }
  };

  const running = Boolean(selectedMatch?.simulator?.running);

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/35 bg-amber-500/15 px-3 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
              <ShieldCheck className="h-3.5 w-3.5" />
              Admin Only · RBAC Enforced
            </span>
            <span className="rounded-full border border-sky-500/35 bg-sky-500/10 px-2.5 py-0.5 text-[10px] font-bold uppercase text-sky-300">
              Demo · Simulated
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-black text-white">Krikbuzz Live Admin Console</h1>
          <p className="text-xs text-slate-400">
            Manage matches, simulator loops, user roles, chat moderation, predictions, and system telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            loadOverview();
            if (tab === 'users') loadUsers();
            if (tab === 'moderation') loadChats();
            if (tab === 'predictions') loadPredictions();
          }}
          className="inline-flex items-center gap-2 rounded-xl border border-navy-700 bg-navy-900 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-navy-800"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </button>
      </div>

      {/* System Telemetry Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <AdminStatCard
          icon={Wifi}
          label="Active WS Clients"
          value={String(stats?.websocket?.totalClients ?? 0)}
          sub={`${stats?.websocket?.totalMessagesSent ?? 0} messages broadcast`}
          accent="text-emerald-400"
        />
        <AdminStatCard
          icon={Database}
          label="Persisted Balls"
          value={String(stats?.database?.balls ?? 0)}
          sub={`${stats?.database?.matches ?? 0} matches · ${stats?.database?.predictions ?? 0} picks`}
          accent="text-sky-400"
        />
        <AdminStatCard
          icon={Users}
          label="Registered Users"
          value={String(stats?.database?.users ?? 0)}
          sub={`${stats?.database?.chats ?? 0} chats · Broker: ${stats?.system?.broker?.mode || 'memory'}`}
          accent="text-amber-300"
        />
        <AdminStatCard
          icon={Cpu}
          label="Server Health"
          value={stats?.system ? `${stats.system.memoryMb} MB` : '—'}
          sub={`Up ${formatDuration(stats?.system?.uptimeSeconds)} · AI: ${stats?.system?.aiProvider || 'none'}`}
          accent="text-purple-300"
        />
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto rounded-xl border border-navy-700/80 bg-navy-900/90 p-1.5">
        {ADMIN_TABS.map(({ id, label, icon: Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex shrink-0 items-center gap-2 rounded-lg px-4 py-2 text-xs font-bold transition ${
                active ? 'bg-emerald-500 text-navy-950' : 'text-slate-300 hover:bg-navy-800 hover:text-white'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Matches & Simulator */}
      {tab === 'simulator' && (
        <div className="space-y-5">
          {/* Matches Directory + Create */}
          <section className="glass-card rounded-2xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-navy-700/70 px-5 py-3.5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">Managed Matches ({matches.length})</h2>
              <button
                type="button"
                onClick={() => setShowCreate((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3.5 py-1.5 text-xs font-bold text-navy-950 hover:bg-emerald-400"
              >
                <Plus className="h-3.5 w-3.5" />
                {showCreate ? 'Close Form' : 'Create Match'}
              </button>
            </div>

            {showCreate && (
              <form onSubmit={handleCreateMatch} className="grid gap-3 border-b border-navy-800 bg-navy-900/60 p-5 sm:grid-cols-2 lg:grid-cols-4">
                <input
                  type="text"
                  placeholder="Match ID (e.g. finals-2026)"
                  value={createForm.id}
                  onChange={(e) => setCreateForm((f) => ({ ...f, id: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  required
                  placeholder="Match Title *"
                  value={createForm.title}
                  onChange={(e) => setCreateForm((f) => ({ ...f, title: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 lg:col-span-2"
                />
                <input
                  type="number"
                  min={2}
                  max={50}
                  value={createForm.maxOvers}
                  onChange={(e) => setCreateForm((f) => ({ ...f, maxOvers: Number(e.target.value) }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white"
                  placeholder="Overs"
                />
                <input
                  type="text"
                  required
                  placeholder="Team 1 Name *"
                  value={createForm.team1}
                  onChange={(e) => setCreateForm((f) => ({ ...f, team1: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  placeholder="Team 1 Short (e.g. CHN)"
                  value={createForm.team1Short}
                  onChange={(e) => setCreateForm((f) => ({ ...f, team1Short: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  required
                  placeholder="Team 2 Name *"
                  value={createForm.team2}
                  onChange={(e) => setCreateForm((f) => ({ ...f, team2: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  placeholder="Team 2 Short (e.g. KOL)"
                  value={createForm.team2Short}
                  onChange={(e) => setCreateForm((f) => ({ ...f, team2Short: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500"
                />
                <input
                  type="text"
                  placeholder="Venue"
                  value={createForm.venue}
                  onChange={(e) => setCreateForm((f) => ({ ...f, venue: e.target.value }))}
                  className="rounded-lg border border-navy-700 bg-navy-950 px-3 py-2 text-xs text-white placeholder-slate-500 sm:col-span-2"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-navy-950 hover:bg-emerald-400 disabled:opacity-50 sm:col-span-2"
                >
                  Save New Match
                </button>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-5 pr-2">ID</th>
                    <th className="px-2 py-2.5">Title &amp; Venue</th>
                    <th className="px-2 py-2.5">Score</th>
                    <th className="px-2 py-2.5">Status</th>
                    <th className="pl-2 pr-5 py-2.5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800/80">
                  {matches.map((m) => (
                    <tr
                      key={m.id}
                      className={`hover:bg-navy-800/40 ${m.id === selectedMatchId ? 'bg-emerald-500/[0.06]' : ''}`}
                    >
                      <td className="py-3 pl-5 pr-2 font-mono font-bold text-emerald-400">
                        <button type="button" onClick={() => setSelectedMatchId(m.id)} className="hover:underline">
                          {m.id}
                        </button>
                      </td>
                      <td className="px-2 py-3">
                        {editingMatchId === m.id ? (
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={editForm.title}
                              onChange={(e) => setEditForm((f) => ({ ...f, title: e.target.value }))}
                              className="rounded border border-navy-600 bg-navy-950 px-2 py-1 text-xs text-white"
                            />
                            <input
                              type="text"
                              value={editForm.venue}
                              onChange={(e) => setEditForm((f) => ({ ...f, venue: e.target.value }))}
                              className="rounded border border-navy-600 bg-navy-950 px-2 py-1 text-xs text-white"
                            />
                            <select
                              value={editForm.status}
                              onChange={(e) => setEditForm((f) => ({ ...f, status: e.target.value }))}
                              className="rounded border border-navy-600 bg-navy-950 px-2 py-1 text-xs text-white"
                            >
                              <option value="upcoming">upcoming</option>
                              <option value="live">live</option>
                              <option value="innings_break">innings_break</option>
                              <option value="completed">completed</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => handleUpdateMatch(m.id)}
                              className="rounded bg-emerald-500 px-2.5 py-1 text-[11px] font-bold text-navy-950"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingMatchId(null)}
                              className="rounded border border-navy-600 px-2 py-1 text-[11px] text-slate-300"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="font-semibold text-white">{m.title}</div>
                            <div className="text-[11px] text-slate-400">{m.venue} · {m.maxOvers} ov</div>
                          </>
                        )}
                      </td>
                      <td className="px-2 py-3 font-mono text-slate-200 tabular-nums">
                        {m.totalRuns}/{m.totalWickets} ({m.overs}) · #{m.lastSeq}
                      </td>
                      <td className="px-2 py-3">
                        <span className="rounded-full border border-navy-600 bg-navy-900 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-200">
                          {m.status}
                        </span>
                      </td>
                      <td className="pl-2 pr-5 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1.5">
                          <Link
                            to={`/match/${m.id}`}
                            className="rounded-lg border border-navy-700 p-1.5 text-slate-300 hover:border-emerald-400 hover:text-emerald-300"
                            title="Open live view"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMatchId(m.id);
                              setEditForm({ title: m.title, venue: m.venue, status: m.status, maxOvers: m.maxOvers });
                            }}
                            className="rounded-lg border border-navy-700 p-1.5 text-slate-300 hover:border-sky-400 hover:text-sky-300"
                            title="Edit match"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                          {m.id !== 'demo' && (
                            <button
                              type="button"
                              onClick={() => handleDeleteMatch(m.id)}
                              className="rounded-lg border border-navy-700 p-1.5 text-slate-300 hover:border-red-400 hover:text-red-300"
                              title="Delete match"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <div className="grid gap-5 lg:grid-cols-12">
            {/* Simulator Controls */}
            <section className="glass-card rounded-2xl p-5 lg:col-span-5 space-y-5">
              <div className="flex items-center justify-between border-b border-navy-700/70 pb-3">
                <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  Simulator: <code className="text-emerald-400">{selectedMatchId}</code>
                </h2>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold uppercase ${
                    running
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-700/40 text-slate-300 border border-slate-600'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${running ? 'bg-emerald-400 animate-pulse' : 'bg-slate-400'}`} />
                  {running ? 'Running' : 'Paused'}
                </span>
              </div>

              {selectedMatch && (
                <div className="rounded-xl border border-navy-700/70 bg-navy-900/80 p-4 space-y-1">
                  <div className="text-xs text-slate-400">{selectedMatch.title}</div>
                  <div className="flex items-baseline justify-between">
                    <span className="font-mono text-2xl font-extrabold text-white tabular-nums">
                      {selectedMatch.totalRuns}/{selectedMatch.totalWickets}{' '}
                      <span className="text-sm text-emerald-400">({selectedMatch.overs} ov)</span>
                    </span>
                    <span className="font-mono text-xs text-slate-400">seq #{selectedMatch.lastSeq}</span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Inn {selectedMatch.currentInnings} · Status: <strong className="text-slate-200">{selectedMatch.status}</strong> · Interval:{' '}
                    {selectedMatch.simulator?.intervalMs || 3000}ms
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  disabled={busy || running}
                  onClick={() => sendSimAction({ action: 'start' }, `Simulator started for '${selectedMatchId}'.`)}
                  className="flex items-center justify-center gap-2 rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-navy-950 transition hover:bg-emerald-400 disabled:opacity-40"
                >
                  <Play className="h-4 w-4" />
                  Start / Resume
                </button>
                <button
                  type="button"
                  disabled={busy || !running}
                  onClick={() => sendSimAction({ action: 'stop' }, `Simulator paused for '${selectedMatchId}'.`)}
                  className="flex items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/15 py-2.5 text-xs font-bold text-amber-200 transition hover:bg-amber-500/25 disabled:opacity-40"
                >
                  <Square className="h-4 w-4" />
                  Pause / Stop
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => sendSimAction({ action: 'step' }, 'Generated next delivery.')}
                  className="flex items-center justify-center gap-2 rounded-xl border border-sky-500/40 bg-sky-500/15 py-2.5 text-xs font-bold text-sky-200 transition hover:bg-sky-500/25 disabled:opacity-40"
                >
                  <StepForward className="h-4 w-4" />
                  Step 1 Ball
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm(`Reset match '${selectedMatchId}' back to 0.0 overs?`)) {
                      sendSimAction({ action: 'reset' }, `Match '${selectedMatchId}' reset to 0.0 overs.`);
                    }
                  }}
                  className="flex items-center justify-center gap-2 rounded-xl border border-red-500/40 bg-red-500/15 py-2.5 text-xs font-bold text-red-200 transition hover:bg-red-500/25 disabled:opacity-40"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Match
                </button>
              </div>

              <div className="space-y-2 border-t border-navy-800 pt-4">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Manual Edge-Case Injector
                </div>
                <div className="flex flex-wrap gap-2">
                  {CUSTOM_DELIVERIES.map((d) => (
                    <button
                      key={d.label}
                      type="button"
                      disabled={busy}
                      onClick={() => sendSimAction({ action: 'step', delivery: d.payload }, `Injected ${d.label}.`)}
                      className="rounded-lg border border-navy-600 bg-navy-900 px-3 py-1.5 font-mono text-xs font-bold text-slate-200 transition hover:border-emerald-400 hover:text-emerald-300 disabled:opacity-40"
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>
            </section>

            {/* Recent ball activity log */}
            <section className="glass-card rounded-2xl overflow-hidden lg:col-span-7">
              <div className="flex items-center justify-between border-b border-navy-700/70 px-5 py-3.5">
                <h2 className="text-sm font-bold uppercase tracking-wider text-white">
                  Ball-by-Ball Audit ({selectedMatchId})
                </h2>
                <span className="font-mono text-xs text-slate-400">Last {balls.length}</span>
              </div>
              {balls.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-400">No deliveries recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      <tr>
                        <th className="py-2.5 pl-5 pr-2">Seq</th>
                        <th className="px-2 py-2.5">Over</th>
                        <th className="px-2 py-2.5">Outcome</th>
                        <th className="px-2 py-2.5">Matchup</th>
                        <th className="px-2 py-2.5 text-right">Score</th>
                        <th className="pl-2 pr-5 py-2.5 text-right">Source</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-navy-800/80">
                      {balls.map((b) => (
                        <tr key={b.seq} className="hover:bg-navy-800/40">
                          <td className="py-2.5 pl-5 pr-2 font-mono text-slate-300 tabular-nums">#{b.seq}</td>
                          <td className="px-2 py-2.5 font-mono text-slate-400 tabular-nums">
                            {b.innings}:{b.over}.{b.ball}
                          </td>
                          <td className="px-2 py-2.5">
                            <span className={`inline-flex h-6 min-w-[1.75rem] items-center justify-center rounded border px-1.5 font-mono text-[10px] font-bold ${getBallBadgeClasses(b)}`}>
                              {getBallDisplayLabel(b)}
                            </span>
                          </td>
                          <td className="px-2 py-2.5 text-slate-300">
                            {b.bowler} → {b.batsman}
                          </td>
                          <td className="px-2 py-2.5 text-right font-mono font-bold text-white tabular-nums">
                            {b.score?.runs}/{b.score?.wickets}
                          </td>
                          <td className="pl-2 pr-5 py-2.5 text-right">
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${b.commentarySource === 'ai' ? 'bg-purple-500/20 text-purple-300' : 'bg-navy-800 text-slate-400'}`}>
                              {b.commentarySource || 'fallback'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Users & Roles */}
      {tab === 'users' && (
        <section className="glass-card rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-navy-700/70 px-5 py-3.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">User Management ({users.length})</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                <tr>
                  <th className="py-2.5 pl-5 pr-2">User</th>
                  <th className="px-2 py-2.5">Role</th>
                  <th className="px-2 py-2.5 text-right">Picks</th>
                  <th className="px-2 py-2.5 text-right">Points</th>
                  <th className="px-2 py-2.5 text-right">Chats</th>
                  <th className="pl-2 pr-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-navy-800/80">
                {users.map((u) => {
                  const isSelf = currentUser && Number(u.id) === Number(currentUser.id);
                  return (
                    <tr key={u.id} className="hover:bg-navy-800/40">
                      <td className="py-3 pl-5 pr-2">
                        <div className="font-semibold text-white">
                          {u.name} {isSelf && <span className="ml-1 text-[10px] text-emerald-400">(you)</span>}
                        </div>
                        <div className="text-[11px] text-slate-400">{u.email}</div>
                      </td>
                      <td className="px-2 py-3">
                        <select
                          disabled={busy || isSelf}
                          value={u.role}
                          onChange={(e) => handleChangeRole(u, e.target.value)}
                          className="rounded-lg border border-navy-600 bg-navy-900 px-2.5 py-1 text-xs font-semibold text-slate-100 disabled:opacity-50"
                        >
                          <option value="fan">fan</option>
                          <option value="admin">admin</option>
                        </select>
                      </td>
                      <td className="px-2 py-3 text-right font-mono text-slate-300 tabular-nums">{u.totalPredictions}</td>
                      <td className="px-2 py-3 text-right font-mono font-bold text-emerald-400 tabular-nums">{u.totalPoints}</td>
                      <td className="px-2 py-3 text-right font-mono text-slate-300 tabular-nums">{u.totalChats}</td>
                      <td className="pl-2 pr-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={busy || isSelf}
                          onClick={() => handleDeleteUser(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-navy-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-red-400 hover:text-red-300 disabled:opacity-30"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* TAB 3: Chat Moderation */}
      {tab === 'moderation' && (
        <section className="glass-card rounded-2xl overflow-hidden">
          <div className="flex items-center justify-between border-b border-navy-700/70 px-5 py-3.5">
            <h2 className="text-sm font-bold uppercase tracking-wider text-white">Chat Moderation Log ({chats.length})</h2>
            <span className="text-[11px] text-slate-400">Deleting broadcasts removal live over WebSocket</span>
          </div>
          {chats.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-400">No chat messages stored yet.</div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-5 pr-2">User</th>
                    <th className="px-2 py-2.5">Match</th>
                    <th className="px-2 py-2.5">Message</th>
                    <th className="px-2 py-2.5">Time</th>
                    <th className="pl-2 pr-5 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800/80">
                  {chats.map((c) => (
                    <tr key={c.id} className="hover:bg-navy-800/40">
                      <td className="py-3 pl-5 pr-2">
                        <div className="font-semibold text-white">{c.userName}</div>
                        <div className="text-[10px] text-slate-500">{c.userEmail}</div>
                      </td>
                      <td className="px-2 py-3 font-mono text-emerald-400">{c.matchId}</td>
                      <td className="px-2 py-3 text-slate-200 max-w-md break-words">{c.text}</td>
                      <td className="px-2 py-3 font-mono text-slate-400">{formatTimeShort(c.createdAt)}</td>
                      <td className="pl-2 pr-5 py-3 text-right">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDeleteChat(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/35 bg-red-500/10 px-2.5 py-1 text-[11px] font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-40"
                        >
                          <Trash2 className="h-3 w-3" />
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 4: Predictions & Leaderboard */}
      {tab === 'predictions' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <section className="glass-card rounded-2xl overflow-hidden lg:col-span-7">
            <div className="border-b border-navy-700/70 px-5 py-3.5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">All Predictions ({predictions.length})</h2>
            </div>
            {predictions.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No predictions recorded yet.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    <tr>
                      <th className="py-2.5 pl-5 pr-2">Fan</th>
                      <th className="px-2 py-2.5">Match / Over</th>
                      <th className="px-2 py-2.5">Pick</th>
                      <th className="px-2 py-2.5">Actual</th>
                      <th className="pl-2 pr-5 py-2.5 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-navy-800/80">
                    {predictions.map((p) => (
                      <tr key={p.id} className="hover:bg-navy-800/40">
                        <td className="py-2.5 pl-5 pr-2 font-semibold text-white">{p.userName}</td>
                        <td className="px-2 py-2.5 font-mono text-slate-300">
                          {p.matchId} · I{p.innings}:O{p.over}
                        </td>
                        <td className="px-2 py-2.5 font-mono font-bold text-white">{p.bucket}</td>
                        <td className="px-2 py-2.5 font-mono text-slate-400">
                          {p.scoredAt ? `${p.actualRuns} runs` : 'Pending'}
                        </td>
                        <td className="pl-2 pr-5 py-2.5 text-right font-mono font-bold text-emerald-400">
                          {p.points !== null ? `+${p.points}` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="glass-card rounded-2xl overflow-hidden lg:col-span-5">
            <div className="border-b border-navy-700/70 px-5 py-3.5">
              <h2 className="text-sm font-bold uppercase tracking-wider text-white">Leaderboard ({selectedMatchId})</h2>
            </div>
            {leaderboard.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-400">No leaderboard entries yet.</div>
            ) : (
              <table className="w-full text-left text-xs">
                <thead className="bg-navy-900/90 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  <tr>
                    <th className="py-2.5 pl-5 pr-2">Rank</th>
                    <th className="px-2 py-2.5">Fan</th>
                    <th className="px-2 py-2.5 text-right">Hits</th>
                    <th className="pl-2 pr-5 py-2.5 text-right">Pts</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-navy-800/80">
                  {leaderboard.map((e) => (
                    <tr key={e.userId} className="hover:bg-navy-800/40">
                      <td className="py-2.5 pl-5 pr-2 font-mono font-bold text-amber-300">#{e.rank}</td>
                      <td className="px-2 py-2.5 font-semibold text-white">{e.name}</td>
                      <td className="px-2 py-2.5 text-right font-mono text-slate-400">{e.correctPredictions}/{e.totalPredictions}</td>
                      <td className="pl-2 pr-5 py-2.5 text-right font-mono font-extrabold text-emerald-400">{e.totalPoints}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function AdminStatCard({ icon: Icon, label, value, sub, accent }) {
  return (
    <div className="glass-card rounded-2xl p-5 space-y-1.5">
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span className="font-semibold">{label}</span>
        <Icon className={`h-4 w-4 ${accent}`} />
      </div>
      <div className={`font-mono text-2xl font-extrabold tabular-nums ${accent}`}>{value}</div>
      <div className="text-[11px] text-slate-500">{sub}</div>
    </div>
  );
}
