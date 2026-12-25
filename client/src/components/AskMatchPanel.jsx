import React, { useState } from 'react';
import { Bot, Database, Send, Sparkles } from 'lucide-react';
import { api, extractErrorMessage } from '../services/api';

const QUICK_PROMPTS = [
  'Who is the top scorer?',
  'Who is the best bowler?',
  'Summarize the last over',
  'Top scorer in last completed over?',
  'Wickets in last completed over?',
  'Last few deliveries?',
  'Innings summary highlights',
  'What is the current run rate?',
  'How many boundaries so far?',
  'Extras breakdown?',
];

export function AskMatchPanel({ matchId }) {
  const [question, setQuestion] = useState('');
  const [selectedInnings, setSelectedInnings] = useState('auto'); // 'auto' | '1' | '2'
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState([
    {
      role: 'assistant',
      text: 'Ask me anything grounded in this match’s live database — top scorer, bowling figures, run rate, extras, boundaries, or recent overs. Every answer is computed from a fresh MySQL snapshot.',
      source: 'system',
    },
  ]);

  const ask = async (rawQ) => {
    const q = (rawQ ?? question).trim();
    if (!q || loading) return;
    setQuestion('');
    setHistory((prev) => [...prev, { role: 'user', text: q }]);
    setLoading(true);
    try {
      const payload = { question: q };
      if (selectedInnings === '1' || selectedInnings === '2') {
        payload.innings = Number(selectedInnings);
      }
      const res = await api.post(`/matches/${matchId}/ask`, payload, {
        headers: { 'Cache-Control': 'no-cache' },
      });
      setHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.data.answer,
          source: res.data.source,
          facts: res.data.groundedFacts,
        },
      ]);
    } catch (err) {
      setHistory((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: extractErrorMessage(err, 'Could not answer that question right now.'),
          source: 'error',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="glass-card flex h-[430px] flex-col rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between gap-2 border-b border-navy-700/70 px-4 py-3">
        <h2 className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-white">
          <Sparkles className="h-4 w-4 text-purple-400" />
          Ask the Match AI
        </h2>
        <div className="flex items-center gap-1.5">
          <select
            value={selectedInnings}
            onChange={(e) => setSelectedInnings(e.target.value)}
            aria-label="Select innings for AI stats"
            className="rounded-lg border border-navy-700 bg-navy-900 px-2 py-0.5 text-[10px] font-semibold text-slate-200 focus:border-purple-400 focus:outline-none"
          >
            <option value="auto">Current Inn</option>
            <option value="1">Innings 1</option>
            <option value="2">Innings 2</option>
          </select>
          <span className="inline-flex items-center gap-1 rounded-full border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[10px] font-semibold text-purple-300">
            <Database className="h-2.5 w-2.5" />
            SQL Snapshot
          </span>
        </div>
      </div>

      {/* Quick prompt chips */}
      <div className="flex gap-1.5 overflow-x-auto border-b border-navy-800/80 px-3 py-2">
        {QUICK_PROMPTS.map((p) => (
          <button
            key={p}
            type="button"
            disabled={loading}
            onClick={() => ask(p)}
            className="shrink-0 rounded-full border border-navy-700 bg-navy-900/90 px-2.5 py-1 text-[11px] font-medium text-slate-300 transition hover:border-purple-400/50 hover:text-purple-200 disabled:opacity-50"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Conversation */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {history.map((item, idx) => (
          <div
            key={idx}
            className={`rounded-xl px-3.5 py-2.5 text-xs leading-relaxed ${
              item.role === 'user'
                ? 'ml-8 border border-sky-500/30 bg-sky-500/15 text-sky-100'
                : item.source === 'error'
                ? 'mr-6 border border-red-500/30 bg-red-500/10 text-red-200'
                : 'mr-6 border border-navy-700 bg-navy-900/85 text-slate-200'
            }`}
          >
            {item.role === 'assistant' && (
              <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
                <span className="inline-flex items-center gap-1 font-bold uppercase text-purple-300">
                  <Bot className="h-3 w-3" />
                  Krikbuzz Analyst
                </span>
                {item.facts && (
                  <span className="font-mono text-slate-400 tabular-nums">
                    Inn {item.facts.innings} · {item.facts.score} ({item.facts.overs} ov) · #{item.facts.selectedInningsLastSeq ?? item.facts.lastSeq} ·{' '}
                    {item.source === 'ai' ? 'LLM' : 'SQL'}
                  </span>
                )}
              </div>
            )}
            <p>{item.text}</p>
          </div>
        ))}
        {loading && (
          <div className="mr-12 rounded-xl border border-navy-700 bg-navy-900/70 px-3.5 py-2.5 text-xs text-slate-400 animate-pulse">
            Querying match stats &amp; verifying answer…
          </div>
        )}
      </div>

      {/* Ask input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask();
        }}
        className="flex gap-2 border-t border-navy-700/70 bg-navy-950/60 p-3"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask about score, top scorer, extras…"
          aria-label="Ask a question about the match"
          className="flex-1 rounded-xl border border-navy-700 bg-navy-900 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-purple-400 focus:outline-none focus:ring-1 focus:ring-purple-400"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 2}
          aria-label="Ask AI analyst"
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-purple-500 text-white transition hover:bg-purple-400 disabled:opacity-40"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
