import { env } from '../config/env.js';
import { logger } from '../utils/logger.js';

/**
 * Resolves which AI provider is active based on env config.
 */
export function getActiveAiProvider() {
  if (env.aiProvider === 'none') return 'none';
  if (env.aiProvider === 'gemini' && env.geminiApiKey) return 'gemini';
  if (env.aiProvider === 'groq' && env.groqApiKey) return 'groq';
  if (env.aiProvider === 'auto') {
    if (env.geminiApiKey) return 'gemini';
    if (env.groqApiKey) return 'groq';
  }
  return 'none';
}

async function callLLM({ systemPrompt, userPrompt, temperature = 0.3, maxTokens = 160 }) {
  const provider = getActiveAiProvider();
  if (provider === 'none') return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.aiTimeoutMs);

  try {
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.geminiModel)}:generateContent?key=${encodeURIComponent(env.geminiApiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: { temperature, maxOutputTokens: maxTokens },
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Gemini HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      const data = await res.json();
      const output = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      return output || null;
    }

    if (provider === 'groq') {
      const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${env.groqApiKey}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model: env.groqModel,
          temperature,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        const text = await res.text().catch(() => '');
        throw new Error(`Groq HTTP ${res.status}: ${text.slice(0, 120)}`);
      }
      const data = await res.json();
      return data?.choices?.[0]?.message?.content?.trim() || null;
    }
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

// =========================================================================
// A. Deterministic Fallback & AI Ball Commentary (Strictly Grounded)
// =========================================================================

export function buildFallbackCommentary(ball) {
  const runs = Number(ball.runs) || 0;
  const extras = Number(ball.extras) || 0;
  const extraType = ball.extraType || ball.extra_type || 'none';
  const wickets = Number(ball.wickets) || 0;
  const dismissalType = ball.dismissalType || ball.dismissal_type || 'out';
  const batsman = ball.batsman || 'The batter';
  const bowler = ball.bowler || 'The bowler';

  if (wickets > 0) {
    return `WICKET! ${bowler} strikes — ${batsman} is dismissed (${dismissalType})!`;
  }
  if (extraType === 'wide') {
    return `Wide ball from ${bowler}. ${extras} extra run${extras === 1 ? '' : 's'} added to the total.`;
  }
  if (extraType === 'noball') {
    if (runs > 0) {
      return `No-ball by ${bowler}! ${batsman} collects ${runs} run${runs === 1 ? '' : 's'} plus 1 extra.`;
    }
    return `No-ball called against ${bowler}. ${extras} extra run added.`;
  }
  if (extraType === 'bye') {
    return `Byes! The batters sneak ${extras} run${extras === 1 ? '' : 's'} off ${bowler}'s delivery.`;
  }
  if (extraType === 'legbye') {
    return `Leg-bye off the pads — ${extras} run${extras === 1 ? '' : 's'} added to the score.`;
  }
  if (runs === 6) {
    return `That's a massive hit! ${batsman} sends ${bowler} for SIX runs added to the total.`;
  }
  if (runs === 4) {
    return `Cracking boundary! ${batsman} drives ${bowler} for FOUR runs.`;
  }
  if (runs === 3) {
    return `Good running between the wickets — ${batsman} takes 3 runs off ${bowler}.`;
  }
  if (runs === 2) {
    return `Placed nicely into the gap by ${batsman} for a couple of runs.`;
  }
  if (runs === 1) {
    return `${batsman} rotates the strike with a single off ${bowler}.`;
  }
  return `Dot ball! Tight delivery from ${bowler}, no run for ${batsman}.`;
}

export async function generateBallCommentary(ballData) {
  const fallback = buildFallbackCommentary(ballData);
  const provider = getActiveAiProvider();
  if (provider === 'none') {
    return { commentary: fallback, source: 'fallback' };
  }

  try {
    const systemPrompt =
      'You are a concise cricket commentator. Write EXACTLY ONE vivid, factual sentence (max 22 words) describing ONLY the provided ball data. NEVER invent fielding positions, player names, shot types not implied by runs, milestones, or statistics.';
    const userPrompt = JSON.stringify({
      batsman: ballData.batsman,
      bowler: ballData.bowler,
      runsOffBat: ballData.runs,
      extras: ballData.extras,
      extraType: ballData.extraType,
      isLegal: ballData.isLegal,
      wickets: ballData.wickets,
      dismissalType: ballData.dismissalType || undefined,
      scoreAfterBall: ballData.score,
    });

    const aiText = await callLLM({ systemPrompt, userPrompt, temperature: 0.4, maxTokens: 60 });
    if (!aiText) return { commentary: fallback, source: 'fallback' };
    const clean = aiText.replace(/^["']|["']$/g, '').replace(/\s+/g, ' ').trim();
    return { commentary: clean.slice(0, 260), source: 'ai' };
  } catch (err) {
    logger.debug('AI commentary failed, using fallback', { err: err.message });
    return { commentary: fallback, source: 'fallback' };
  }
}

// =========================================================================
// B. AI Chat Moderation (Strict Pre-Check + LLM + Safe Fallback)
// =========================================================================

const ABUSIVE_PATTERNS = [
  /\b(fuck|fucker|fucking|f\*ck|shit|bullshit|bitch|asshole|bastard|dickhead|cunt|slut|whore|motherfucker)\b/i,
  /\b(idiot|moron|stupid|dumbass|loser|scum|trash)\b.*\b(die|kill|kys|shut up)\b/i,
  /\b(kill yourself|kys|go die|i will kill|i'll kill|bomb threat|shoot you)\b/i,
  /\b(nigger|faggot|retard|spic|chink|kike)\b/i,
  /\b(cheat|scam|fix(ed)?\s+match.*idiot)\b/i,
  /(https?:\/\/\S+){3,}/i, // spam link flooding
];

const MILD_ABUSE_WORDS = [
  /\b(idiot|moron|dumbass|ass|damn you|hate you|shut up you)\b/i,
];

export function checkLocalModeration(text) {
  const normalized = String(text || '').trim();
  if (!normalized) {
    return { allowed: false, reason: 'Message cannot be empty.', source: 'local' };
  }
  for (const rx of ABUSIVE_PATTERNS) {
    if (rx.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message rejected by moderation: abusive, hateful, or harmful language is not allowed.',
        source: 'local',
      };
    }
  }
  // Excessive repeated characters spam (e.g. aaaaaaaaaaaaaaaa)
  if (/(.)\1{14,}/.test(normalized)) {
    return {
      allowed: false,
      reason: 'Message rejected by moderation: detected spam pattern.',
      source: 'local',
    };
  }
  for (const rx of MILD_ABUSE_WORDS) {
    if (rx.test(normalized)) {
      return {
        allowed: false,
        reason: 'Message rejected by moderation: please keep fan chat respectful.',
        source: 'local',
      };
    }
  }
  return { allowed: true, reason: null, source: 'local' };
}

export async function moderateChatMessage(text) {
  // Always run deterministic safety filter first (fast, zero-latency protection)
  const localResult = checkLocalModeration(text);
  if (!localResult.allowed) return localResult;

  const provider = getActiveAiProvider();
  if (provider === 'none') {
    return { allowed: true, reason: null, source: 'fallback' };
  }

  try {
    const systemPrompt =
      'You are a strict live sports fan chat moderator. Classify whether the user message contains abuse, profanity, hate speech, harassment, threats, explicit content, or spam. Reply ONLY with compact JSON: {"allowed": true} or {"allowed": false, "reason": "short reason"}.';
    const raw = await callLLM({
      systemPrompt,
      userPrompt: `Message: ${JSON.stringify(text)}`,
      temperature: 0,
      maxTokens: 60,
    });
    if (!raw) return { allowed: true, reason: null, source: 'fallback' };
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (!jsonMatch) return { allowed: true, reason: null, source: 'fallback' };
    const parsed = JSON.parse(jsonMatch[0]);
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: String(parsed.reason || 'Message flagged as inappropriate by AI moderation.'),
        source: 'ai',
      };
    }
    return { allowed: true, reason: null, source: 'ai' };
  } catch (err) {
    logger.debug('AI moderation unavailable, using local fallback', { err: err.message });
    return { allowed: true, reason: null, source: 'fallback' };
  }
}

// =========================================================================
// C. Ask the Match (Strictly SQL-Grounded, Snapshot-Consistent, Innings-Scoped)
// =========================================================================

function formatBatterLine(b) {
  const fourLabel = `${b.fours} four${b.fours === 1 ? '' : 's'}`;
  const sixLabel = `${b.sixes} six${b.sixes === 1 ? '' : 'es'}`;
  return `${b.name} (${b.runs} run${b.runs === 1 ? '' : 's'} off ${b.balls} ball${b.balls === 1 ? '' : 's'}, ${fourLabel}, ${sixLabel}, SR ${b.strikeRate})`;
}

function formatBowlerLine(b) {
  return `${b.name} (${b.wickets} wicket${b.wickets === 1 ? '' : 's'} for ${b.runsConceded} runs in ${b.overs} overs, economy ${b.economy})`;
}

function formatExtrasDetail(extras = {}) {
  const total = Number(extras.total) || 0;
  if (total === 0) return '0 extras';
  const parts = [];
  if (extras.wide) parts.push(`${extras.wide} wide${extras.wide === 1 ? '' : 's'}`);
  if (extras.noball) parts.push(`${extras.noball} no-ball${extras.noball === 1 ? '' : 's'}`);
  if (extras.bye) parts.push(`${extras.bye} bye${extras.bye === 1 ? '' : 's'}`);
  if (extras.legbye) parts.push(`${extras.legbye} leg-bye${extras.legbye === 1 ? '' : 's'}`);
  return `${total} extra${total === 1 ? '' : 's'} (${parts.join(', ')})`;
}

export function formatOverSummaryText(overObj, innLabel, scoreLabel) {
  const balls = Array.isArray(overObj.balls) ? overObj.balls : [];
  const totalDeliveries = overObj.totalDeliveries ?? balls.length;
  const legalBalls = overObj.legalBalls ?? balls.filter((b) => b.isLegal !== false).length;
  const isCompleted = overObj.isCompleted ?? legalBalls >= 6;
  const bowlers =
    Array.isArray(overObj.bowlers) && overObj.bowlers.length > 0
      ? overObj.bowlers.join(', ')
      : overObj.bowler || 'Unknown';
  const extras = overObj.extras || { total: 0, wide: 0, noball: 0, bye: 0, legbye: 0 };
  const runsOffBat = overObj.runsOffBat ?? balls.reduce((s, b) => s + (Number(b.runs) || 0), 0);
  const wickets = Number(overObj.wickets) || 0;
  const dismissals = Array.isArray(overObj.dismissals) ? overObj.dismissals : [];

  const statusText = isCompleted
    ? `completed (${legalBalls} legal balls, ${totalDeliveries} total deliveries)`
    : `in progress (${legalBalls} legal ball${legalBalls === 1 ? '' : 's'}, ${totalDeliveries} total deliver${totalDeliveries === 1 ? 'y' : 'ies'})`;

  const sequenceText = balls.length ? balls.map((b) => b.label).join(', ') : 'none';

  const dismissalText =
    wickets > 0 && dismissals.length > 0
      ? ` Wicket${wickets === 1 ? '' : 's'}: ${dismissals.map((d) => `${d.batsman} (${d.dismissalType})`).join(', ')}.`
      : '';

  const runWord = overObj.runs === 1 ? 'run' : 'runs';
  const wktWord = wickets === 1 ? 'wicket' : 'wickets';

  return (
    `In ${innLabel} (${scoreLabel}), over ${overObj.over} [${statusText}] bowled by ${bowlers} ` +
    `produced ${overObj.runs} ${runWord} (${runsOffBat} off the bat, ${formatExtrasDetail(extras)}) ` +
    `and ${wickets} ${wktWord}.` +
    dismissalText +
    ` Ball sequence: [${sequenceText}].`
  );
}

export function detectRequestedInningsFromQuestion(question) {
  const q = String(question || '').toLowerCase();
  if (/\b(first innings|1st innings|innings 1|inn 1)\b/.test(q)) return 1;
  if (/\b(second innings|2nd innings|innings 2|inn 2)\b/.test(q)) return 2;
  return null;
}

export function buildDeterministicMatchAnswer(question, facts) {
  const q = String(question || '').toLowerCase().trim();

  if (!facts || !facts.selectedInningsStats || Number(facts.totalBallsDelivered) === 0) {
    const innLabel = facts?.selectedInnings ? ` in innings ${facts.selectedInnings}` : '';
    return `There is not enough match data yet — no deliveries have been bowled${innLabel}.`;
  }

  // Explicitly refuse predictive/external/unavailable questions
  if (
    /\b(who will win|predict|next ball|weather|umpire|ticket|salary|net worth|coach|anthem|referee|tomorrow|future|betting|odds)\b/.test(q)
  ) {
    return 'That information is unavailable from the stored match data. I can only answer questions about recorded scores, players, overs, wickets, boundaries, extras, and run rates.';
  }

  const inn = facts.selectedInningsStats;
  const innLabel = `Innings ${inn.innings} (${inn.battingTeam})`;
  const scoreLabel = `${inn.runs}/${inn.wickets} in ${inn.overs} overs`;
  const batters = inn.batters || [];
  const bowlers = inn.bowlers || [];

  // Helper: compute top scorer(s) strictly from the deliveries inside a single over
  function findOverTopScorers(overObj) {
    const balls = Array.isArray(overObj?.balls) ? overObj.balls : [];
    const byBatter = new Map();
    for (const b of balls) {
      const name = b.batsman || 'Unknown';
      if (!byBatter.has(name)) byBatter.set(name, { name, runs: 0, balls: 0 });
      const entry = byBatter.get(name);
      entry.runs += Number(b.runs) || 0;
      if (b.extraType !== 'wide') entry.balls += 1;
    }
    const list = Array.from(byBatter.values());
    if (list.length === 0) return [];
    const maxRuns = Math.max(...list.map((e) => e.runs));
    if (maxRuns <= 0) return [];
    return list
      .filter((e) => e.runs === maxRuns)
      .sort((a, b) => a.balls - b.balls || a.name.localeCompare(b.name));
  }

  // 1. Recent few deliveries (strictly from persisted snapshot balls)
  if (/\b(last few deliveries|last few balls|recent deliveries|recent balls|last \d+ (balls|deliveries))\b/.test(q)) {
    const matchCount = q.match(/last (\d+) (?:balls|deliveries)/);
    const desired = matchCount ? Math.min(6, Math.max(1, Number(matchCount[1]))) : 5;
    let recent = Array.isArray(inn.recentDeliveries) && inn.recentDeliveries.length > 0
      ? inn.recentDeliveries
      : (inn.overSummaries || []).flatMap((o) =>
          (o.balls || []).map((b) => ({
            seq: b.seq,
            over: o.over,
            ball: b.ball,
            batsman: b.batsman,
            bowler: b.bowler,
            badge: b.label,
            runs: b.runs,
            extras: b.extras,
            extraType: b.extraType,
            wickets: b.wickets,
            dismissalType: b.dismissalType,
          }))
        );
    recent = recent.slice(-desired);
    if (recent.length === 0) {
      return `No deliveries have been recorded yet in ${innLabel}.`;
    }
    const lines = recent.map((d) => {
      const label = d.badge || d.label || String(d.runs ?? 0);
      const outcome =
        Number(d.wickets) > 0
          ? `WICKET (${d.dismissalType || 'out'})`
          : d.extraType && d.extraType !== 'none'
          ? `${label}`
          : `${d.runs} run${Number(d.runs) === 1 ? '' : 's'}`;
      return `${d.over}.${d.ball} ${d.bowler} to ${d.batsman}: ${outcome}`;
    });
    return `In ${innLabel} (${scoreLabel}), last ${recent.length} deliver${recent.length === 1 ? 'y' : 'ies'}: ${lines.join('; ')}.`;
  }

  // 2. OVER-SCOPED QUERIES — MUST run BEFORE innings-wide top-scorer / wickets checks!
  const mentionsSpecificOver =
    /\b(last over|recent over|previous over|current over|this over|latest over|completed over|highest over|best over|summarize.*over|summary.*over)\b/.test(
      q
    );
  if (mentionsSpecificOver) {
    const overs = inn.overSummaries || [];
    if (overs.length === 0) return `No overs recorded yet in ${innLabel}.`;

    const isAskingCompleted = /\b(completed over|previous completed|last completed)\b/.test(q);
    const isAskingCurrent = /\b(current over|this over|active over)\b/.test(q);
    const isAskingHighest = /\b(highest|best|biggest|most runs)\b/.test(q) && !/\b(who scored|top scorer|most runs in the)\b/.test(q);

    let targetOver = null;
    if (isAskingHighest) {
      const maxRuns = Math.max(...overs.map((o) => Number(o.runs) || 0));
      const best = overs.filter((o) => Number(o.runs) === maxRuns);
      if (best.length > 1) {
        return `In ${innLabel} (${scoreLabel}), overs ${best.map((o) => o.over).join(', ')} are tied as highest-scoring with ${maxRuns} runs each.`;
      }
      return formatOverSummaryText(best[0], innLabel, scoreLabel);
    }

    if (isAskingCompleted) {
      targetOver =
        inn.lastCompletedOver || [...overs].reverse().find((o) => o.isCompleted || o.legalBalls >= 6);
      if (!targetOver) {
        return `No completed over exists yet in ${innLabel} (${scoreLabel}).`;
      }
    } else if (isAskingCurrent) {
      targetOver = inn.lastOver || overs[overs.length - 1];
    } else if (/\bprevious over\b/.test(q) && overs.length >= 2) {
      const latest = overs[overs.length - 1];
      targetOver = !latest.isCompleted && latest.legalBalls < 6 ? overs[overs.length - 2] : latest;
    } else {
      targetOver = inn.lastOver || overs[overs.length - 1];
    }

    // 2a. Who scored the most runs in THIS specific over? (Never returns innings top scorer!)
    if (/\b(top scorer|highest scorer|most runs|who scored|leading run|best batter|best batsman)\b/.test(q)) {
      const leaders = findOverTopScorers(targetOver);
      if (leaders.length === 0) {
        return `No batter scored runs off the bat in over ${targetOver.over} of ${innLabel} (${targetOver.runs} total run${targetOver.runs === 1 ? '' : 's'}, ${formatExtrasDetail(targetOver.extras)}).`;
      }
      if (leaders.length > 1) {
        const list = leaders.map((l) => `${l.name} (${l.runs} off ${l.balls} ball${l.balls === 1 ? '' : 's'})`).join(' and ');
        return `In over ${targetOver.over} of ${innLabel} (bowled by ${targetOver.bowler}), there is a tie for most runs off the bat at ${leaders[0].runs}: ${list}. Over total: ${targetOver.runs} runs.`;
      }
      const l = leaders[0];
      return `In over ${targetOver.over} of ${innLabel} (bowled by ${targetOver.bowler}), ${l.name} scored the most runs off the bat with ${l.runs} run${l.runs === 1 ? '' : 's'} off ${l.balls} ball${l.balls === 1 ? '' : 's'}. Over total: ${targetOver.runs} runs.`;
    }

    // 2b. How many wickets fell in THIS specific over? (Never returns total innings wickets!)
    if (/\b(wicket|wickets|out|dismissed|dismissals)\b/.test(q)) {
      const w = Number(targetOver.wickets) || 0;
      const statusTag = targetOver.isCompleted || targetOver.legalBalls >= 6 ? 'completed' : 'in progress';
      const detail =
        w > 0 && Array.isArray(targetOver.dismissals) && targetOver.dismissals.length > 0
          ? ` Dismissed: ${targetOver.dismissals.map((d) => `${d.batsman} (${d.dismissalType})`).join(', ')}.`
          : '';
      return `In over ${targetOver.over} [${statusTag}] of ${innLabel} (bowled by ${targetOver.bowler}), ${w} wicket${w === 1 ? '' : 's'} fell.${detail} Ball sequence: [${(targetOver.balls || []).map((b) => b.label).join(', ')}].`;
    }

    // 2c. Full summary of this specific over
    return formatOverSummaryText(targetOver, innLabel, scoreLabel);
  }

  // 3. Innings summary with 3 grounded highlights
  if (/\b(highlight|highlights|innings summary|summarize innings|summary of innings)\b/.test(q)) {
    const h1 = `Score & Tempo: ${innLabel} is ${scoreLabel} at CRR ${inn.runRate}${facts.targetRuns ? ` (target ${facts.targetRuns}, RRR ${facts.requiredRunRate ?? 'N/A'})` : ''}.`;
    const ts = inn.topScorers || [];
    const h2 = ts.length
      ? `Batting Leader${ts.length > 1 ? 's (tied)' : ''}: ${ts.map(formatBatterLine).join(' & ')}.`
      : `Batting: No runs scored off the bat yet.`;
    const tb = inn.topBowlers || [];
    const h3 = tb.length
      ? `Bowling Leader${tb.length > 1 ? 's (tied)' : ''}: ${tb.map(formatBowlerLine).join(' & ')}.`
      : `Boundaries: ${inn.fours} fours and ${inn.sixes} sixes (${inn.extras?.total || 0} extras).`;
    return `${innLabel} Highlights — 1) ${h1} 2) ${h2} 3) ${h3}`;
  }

  // Top scorer (strictly scoped to selected innings, explicit tie handling!)
  if (/\b(top scorer|highest scorer|most runs|leading run|best batsman|best batter)\b/.test(q)) {
    const topScorers =
      Array.isArray(inn.topScorers) && inn.topScorers.length > 0
        ? inn.topScorers
        : (() => {
            if (batters.length === 0) return [];
            const maxRuns = Math.max(...batters.map((b) => Number(b.runs) || 0));
            if (maxRuns <= 0) return [];
            return batters
              .filter((b) => Number(b.runs) === maxRuns)
              .sort((a, b) => Number(a.balls) - Number(b.balls) || String(a.name).localeCompare(String(b.name)));
          })();

    if (topScorers.length === 0) {
      return `No batter has scored runs yet in ${innLabel} (${scoreLabel}).`;
    }
    if (topScorers.length > 1) {
      const tiedList = topScorers.map(formatBatterLine).join(' and ');
      return `In ${innLabel} (${scoreLabel}), there is a tie for top scorer at ${topScorers[0].runs} runs: ${tiedList}.`;
    }
    return `In ${innLabel} (${scoreLabel}), ${formatBatterLine(topScorers[0])} is the top scorer.`;
  }

  // Top wicket taker / best bowler (strictly scoped to selected innings, explicit tie handling!)
  if (/\b(top bowler|best bowler|most wickets|leading wicket|highest wicket|who took)\b/.test(q)) {
    const topBowlers =
      Array.isArray(inn.topBowlers) && inn.topBowlers.length > 0
        ? inn.topBowlers
        : (() => {
            if (bowlers.length === 0) return [];
            const maxW = Math.max(...bowlers.map((b) => Number(b.wickets) || 0));
            if (maxW <= 0) return [];
            return bowlers
              .filter((b) => Number(b.wickets) === maxW)
              .sort(
                (a, b) =>
                  Number(a.runsConceded) - Number(b.runsConceded) ||
                  String(a.name).localeCompare(String(b.name))
              );
          })();

    if (topBowlers.length === 0) {
      return `No bowler has taken a wicket yet in ${innLabel} (${scoreLabel}).`;
    }
    if (topBowlers.length > 1) {
      const tiedList = topBowlers.map(formatBowlerLine).join(' and ');
      return `In ${innLabel} (${scoreLabel}), there is a tie for leading wicket-taker at ${topBowlers[0].wickets} wicket${topBowlers[0].wickets === 1 ? '' : 's'}: ${tiedList}.`;
    }
    return `In ${innLabel} (${scoreLabel}), ${formatBowlerLine(topBowlers[0])} is the leading wicket-taker.`;
  }

  // Run rate / required run rate
  if (/\b(required run rate|rrr|target|need to win|chase)\b/.test(q)) {
    if (facts.targetRuns) {
      const remaining = Math.max(0, facts.targetRuns - inn.runs);
      const rrr = facts.requiredRunRate !== null ? facts.requiredRunRate : 'N/A';
      return `In ${innLabel} (${scoreLabel}), the target is ${facts.targetRuns}. ${remaining} run${remaining === 1 ? '' : 's'} needed at a required run rate of ${rrr} (current run rate ${inn.runRate}).`;
    }
    return `${innLabel} is at ${scoreLabel} (CRR ${inn.runRate}). No target or required run rate applies to the first innings.`;
  }

  if (/\b(run rate|crr|scoring rate)\b/.test(q)) {
    return `In ${innLabel}, the run rate is ${inn.runRate} runs per over (${scoreLabel}).`;
  }

  // Sixes / fours / boundaries (selected innings only!)
  if (/\b(six|sixes|6s)\b/.test(q)) {
    const sixCount = inn.sixes;
    const maxSixes = batters.length ? Math.max(...batters.map((b) => Number(b.sixes) || 0)) : 0;
    const leaders =
      maxSixes > 0
        ? batters
            .filter((b) => Number(b.sixes) === maxSixes)
            .sort((a, b) => String(a.name).localeCompare(String(b.name)))
        : [];
    const extra =
      leaders.length === 1
        ? ` ${leaders[0].name} leads with ${leaders[0].sixes} six${leaders[0].sixes === 1 ? '' : 'es'}.`
        : leaders.length > 1
        ? ` Tied leaders (${maxSixes} each): ${leaders.map((l) => l.name).join(', ')}.`
        : '';
    return `In ${innLabel} (${scoreLabel}), there ${sixCount === 1 ? 'has been' : 'have been'} ${sixCount} six${sixCount === 1 ? '' : 'es'}.${extra}`;
  }

  if (/\b(four|fours|4s|boundar)\b/.test(q)) {
    return `In ${innLabel} (${scoreLabel}), there have been ${inn.fours + inn.sixes} boundaries (${inn.fours} fours and ${inn.sixes} sixes).`;
  }

  // Extras (selected innings only!)
  if (/\b(extra|extras|wide|wides|no[- ]?ball|bye|leg[- ]?bye)\b/.test(q)) {
    const e = inn.extras;
    return `Extras in ${innLabel} (${scoreLabel}): ${e.total} (wides: ${e.wide}, no-balls: ${e.noball}, byes: ${e.bye}, leg-byes: ${e.legbye}).`;
  }

  // Wickets (selected innings only!)
  if (/\b(wicket|wickets|out|dismissed|fall of wicket)\b/.test(q)) {
    const fowText = inn.fallOfWickets.length
      ? ` Recent dismissals: ${inn.fallOfWickets.slice(-3).map((f) => `${f.batsman} (${f.score}/${f.wicketNumber} at ${f.overs})`).join(', ')}.`
      : '';
    return `In ${innLabel}, ${inn.wickets} wicket${inn.wickets === 1 ? ' has' : 's have'} fallen (${scoreLabel}).${fowText}`;
  }

  // Specific batter/bowler name check strictly within selected innings
  const matchedBatter = batters.find(
    (b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').pop().toLowerCase())
  );
  if (matchedBatter) {
    return `In ${innLabel}, ${formatBatterLine(matchedBatter)}${matchedBatter.out ? `, dismissed (${matchedBatter.dismissalType})` : ', not out'}.`;
  }
  const matchedBowler = bowlers.find(
    (b) => q.includes(b.name.toLowerCase()) || q.includes(b.name.split(' ').pop().toLowerCase())
  );
  if (matchedBowler) {
    return `In ${innLabel}, ${formatBowlerLine(matchedBowler)}.`;
  }

  // General score / status / summary
  if (/\b(score|status|summary|who is winning|batting|bowling|over|runs|match)\b/.test(q)) {
    const targetNote = facts.targetRuns ? ` Target: ${facts.targetRuns}.` : '';
    const creaseNote = facts.isCurrentInnings
      ? ` On strike: ${facts.striker || 'N/A'}, bowler: ${facts.currentBowler || 'N/A'}.`
      : '';
    return `${innLabel} is at ${scoreLabel} (CRR ${inn.runRate}).${targetNote}${creaseNote}`;
  }

  return 'That specific information is unavailable in the stored match database. Try asking about the score, top scorer, top bowler, run rate, target, wickets, boundaries, extras, or a specific player.';
}

export async function answerMatchQuestion(question, facts) {
  const fallback = buildDeterministicMatchAnswer(question, facts);
  if (!facts || !facts.selectedInningsStats || Number(facts.totalBallsDelivered) === 0) {
    return { answer: fallback, source: 'fallback' };
  }

  const provider = getActiveAiProvider();
  if (provider === 'none') {
    return { answer: fallback, source: 'fallback' };
  }

  try {
    const systemPrompt = `You are Krikbuzz Live's strictly grounded cricket analyst.
Answer the user's question in 1-3 concise sentences using ONLY the verified single-snapshot JSON facts for the selected innings provided below.
Rules:
1. Use ONLY selectedInningsStats for player statistics, score, overs, run rate, boundaries, extras, wickets, and over summaries. NEVER mix innings 1 and innings 2.
2. When summarizing an over, cite EVERY exact fact from the over object: bowler(s), whether completed or in progress, total runs, runsOffBat, extras breakdown (including wides/no-balls/byes/leg-byes), wickets with dismissal details, and the exact balls[].label delivery sequence.
3. When topScorers (or topBowlers) contains more than 1 entry, explicitly report the tie and list every tied player with their exact stats.
4. NEVER invent player names, numbers, venues, or events not present in the JSON.
5. If the question cannot be answered strictly from the JSON, say the information is unavailable from the stored match data.`;

    const llmFacts = {
      matchId: facts.matchId,
      selectedInnings: facts.selectedInnings,
      lastSeq: facts.lastSeq,
      targetRuns: facts.targetRuns,
      requiredRunRate: facts.requiredRunRate,
      selectedInningsStats: facts.selectedInningsStats,
    };

    const userPrompt = `Verified Single-Snapshot Match Facts:\n${JSON.stringify(llmFacts)}\n\nUser Question: ${question}`;
    const aiAnswer = await callLLM({ systemPrompt, userPrompt, temperature: 0, maxTokens: 200 });
    if (!aiAnswer) return { answer: fallback, source: 'fallback' };
    return { answer: aiAnswer.trim(), source: 'ai' };
  } catch (err) {
    logger.debug('AI Q&A failed, using deterministic grounded fallback', { err: err.message });
    return { answer: fallback, source: 'fallback' };
  }
}
