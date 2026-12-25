import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { MessageSquare, Send, ShieldAlert } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatTimeShort } from '../utils/format';

export function ChatPanel({ matchId, messages }) {
  const { isAuthenticated, user } = useAuth();
  const toast = useToast();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const handleSend = async (e) => {
    e.preventDefault();
    setError('');
    const trimmed = text.trim();
    if (!trimmed) {
      setError('Type a message before sending.');
      return;
    }
    setSending(true);
    try {
      await api.post(`/matches/${matchId}/chat`, { text: trimmed });
      setText('');
    } catch (err) {
      const status = err?.response?.status;
      const msg = extractErrorMessage(err, 'Unable to send message.');
      if (status === 422) {
        setError(`Moderation blocked: ${msg}`);
        toast.error('Message blocked by AI moderation.');
      } else if (status === 429) {
        setError(msg);
        toast.error('Rate limit reached (5 messages / 10s).');
      } else {
        setError(msg);
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="glass-card flex h-[430px] flex-col rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between border-b border-navy-700/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <MessageSquare className="h-4 w-4 text-sky-400" />
          Fan Chat
        </h2>
        <span className="rounded-full bg-navy-800 px-2 py-0.5 text-[10px] font-semibold text-slate-400">
          AI Moderated · 5/10s
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-2.5">
        {messages.length === 0 ? (
          <div className="flex h-full items-center justify-center text-center text-xs text-slate-500">
            No messages yet. Kick off the match banter!
          </div>
        ) : (
          messages.map((m) => {
            const isMine = user && Number(m.userId) === Number(user.id);
            return (
              <div
                key={m.id}
                className={`rounded-xl px-3 py-2 text-xs ${
                  isMine
                    ? 'ml-6 border border-emerald-500/30 bg-emerald-500/10'
                    : 'mr-4 border border-navy-700/70 bg-navy-900/75'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-200">
                    {m.userName}
                    {m.userRole === 'admin' && (
                      <span className="ml-1.5 rounded bg-amber-500/20 px-1 py-0.5 text-[9px] uppercase text-amber-300">
                        Admin
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">
                    {formatTimeShort(m.createdAt)}
                  </span>
                </div>
                <p className="mt-1 text-slate-200 leading-relaxed break-words">{m.text}</p>
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <div className="border-t border-navy-700/70 bg-navy-950/60 p-3">
        {!isAuthenticated ? (
          <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
            <span>Sign in to chat with fans live.</span>
            <Link
              to="/login"
              className="rounded-lg bg-emerald-500 px-3 py-1 font-bold text-navy-950 hover:bg-emerald-400"
            >
              Sign In
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSend} className="space-y-2">
            {error && (
              <div
                className="flex items-start gap-1.5 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-300"
                role="alert"
              >
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
            <div className="flex gap-2">
              <input
                type="text"
                value={text}
                onChange={(e) => setText(e.target.value)}
                maxLength={400}
                placeholder="React to the latest ball…"
                aria-label="Fan chat message"
                className="flex-1 rounded-xl border border-navy-700 bg-navy-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-1 focus:ring-emerald-500"
              />
              <button
                type="submit"
                disabled={sending || !text.trim()}
                aria-label="Send chat message"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500 text-navy-950 transition hover:bg-emerald-400 disabled:opacity-40"
              >
                <Send className="h-4 w-4" />
              </button>
            </div>
            <div className="text-right font-mono text-[10px] text-slate-500">{text.length}/400</div>
          </form>
        )}
      </div>
    </div>
  );
}
