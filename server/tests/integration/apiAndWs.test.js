import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import http from 'http';
import WebSocket from 'ws';
import { createApp } from '../../src/app.js';
import { checkDbHealth, closePool, query } from '../../src/config/db.js';
import { env } from '../../src/config/env.js';
import { initDatabase } from '../../src/database/initDb.js';
import { seedDatabase } from '../../src/database/seed.js';
import { eventBroker } from '../../src/config/redis.js';
import { createWsHub } from '../../src/websocket/wsHub.js';
import { resetMatch } from '../../src/services/matchService.js';

let server;
let wsHub;
let baseUrl;
let wsBaseUrl;
let dbAvailable = false;
let adminToken;
let fanToken;
let fanUser;

async function reqJson(path, options = {}) {
  const res = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

before(async () => {
  const health = await checkDbHealth();
  if (health.status !== 'connected') {
    console.warn(`[SKIP] MySQL unavailable (${health.message}). Set MYSQL_PASSWORD or DATABASE_URL to run integration tests.`);
    return;
  }

  dbAvailable = true;
  await eventBroker.init();
  await initDatabase({ close: false });
  await seedDatabase({ close: false });
  await resetMatch('demo');

  const app = createApp();
  server = http.createServer(app);
  wsHub = createWsHub({ server });
  app.locals.wsHub = wsHub;

  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  baseUrl = `http://127.0.0.1:${addr.port}/api`;
  wsBaseUrl = `ws://127.0.0.1:${addr.port}/ws`;
});

after(async () => {
  if (wsHub) await wsHub.close();
  if (server) await new Promise((resolve) => server.close(resolve));
  await eventBroker.close();
  await closePool();
});

describe('Full-stack API & WebSocket Integration Tests', () => {
  it('GET /api/health returns ok', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');
    const { status, data } = await reqJson('/health');
    assert.equal(status, 200);
    assert.equal(data.status, 'ok');
    assert.equal(data.db, 'connected');
  });

  it('Auth & RBAC: signup forces fan, login works, wrong password 401, fan blocked from admin 403', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');

    const fanEmail = `testfan_${Date.now()}@example.com`;
    const signup = await reqJson('/auth/signup', {
      method: 'POST',
      body: JSON.stringify({
        name: 'Integration Fan',
        email: fanEmail,
        password: 'password123',
        role: 'admin', // MUST be ignored by server
      }),
    });
    assert.equal(signup.status, 201);
    assert.ok(signup.data.token);
    assert.equal(signup.data.user.role, 'fan');
    fanToken = signup.data.token;
    fanUser = signup.data.user;

    const badPass = await reqJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: fanEmail, password: 'wrongpassword' }),
    });
    assert.equal(badPass.status, 401);

    const unauthSim = await reqJson('/matches/demo/simulate', { method: 'POST', body: '{}' });
    assert.equal(unauthSim.status, 401);

    const fanSim = await reqJson('/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: '{}',
    });
    assert.equal(fanSim.status, 403);

    const adminLogin = await reqJson('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: env.adminEmail, password: env.adminPassword }),
    });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.data.user.role, 'admin');
    adminToken = adminLogin.data.token;
  });

  it('Predictions, Over Lock, Transactional Scoring & Leaderboard', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');

    // Valid prediction for innings 1, over 0 BEFORE any ball is bowled
    const predRes = await reqJson('/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 0, bucket: '6-10' }),
    });
    assert.equal(predRes.status, 201);

    // Duplicate prediction rejected
    const dupRes = await reqJson('/matches/demo/predictions', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ innings: 1, over: 0, bucket: '11+' }),
    });
    assert.equal(dupRes.status, 409);

    // Bowl 1 wide (illegal) -> over 0 is now started (0.0 overs still!) -> prediction MUST lock!
    const wRes = await reqJson('/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'step', delivery: { runs: 0, extras: 1, extraType: 'wide', wickets: 0 } }),
    });
    assert.equal(wRes.status, 201);
    assert.equal(wRes.data.ball.score.overs, '0.0');

    // Finish over 0 with 6 legal balls totaling 7 more runs -> over total = 8 ('6-10' exact = 10 pts!)
    const ballsToBowl = [1, 1, 2, 0, 1, 2];
    for (const r of ballsToBowl) {
      const step = await reqJson('/matches/demo/simulate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: 'step', delivery: { runs: r, extras: 0, extraType: 'none', wickets: 0 } }),
      });
      assert.equal(step.status, 201);
    }

    const lbRes = await reqJson('/matches/demo/leaderboard');
    assert.equal(lbRes.status, 200);
    const entry = lbRes.data.leaderboard.find((e) => e.userId === fanUser.id);
    assert.ok(entry);
    assert.equal(entry.totalPoints, 10);
    assert.equal(entry.correctPredictions, 1);

    // Verify balls endpoint returns ascending seq > 2
    const sinceRes = await reqJson('/matches/demo/balls?since=2');
    assert.equal(sinceRes.status, 200);
    assert.deepEqual(
      sinceRes.data.balls.map((b) => b.seq),
      [3, 4, 5, 6, 7]
    );
  });

  it('WebSocket live broadcast and missed-ball replay handoff', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');

    const received = [];
    const ws = new WebSocket(`${wsBaseUrl}?matchId=demo&since=4`);

    await new Promise((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(String(raw));
        received.push(msg);
        if (msg.type === 'replay_complete') resolve();
      });
      ws.on('error', reject);
      setTimeout(() => reject(new Error('Replay timed out')), 4000);
    });

    const replayedSeqs = received.filter((m) => m.type === 'ball').map((m) => m.seq);
    assert.deepEqual(replayedSeqs, [5, 6, 7]);

    // Trigger a live ball and ensure WS receives seq 8
    const livePromise = new Promise((resolve, reject) => {
      ws.on('message', (raw) => {
        const msg = JSON.parse(String(raw));
        if (msg.type === 'ball' && msg.seq === 8) resolve(msg);
      });
      setTimeout(() => reject(new Error('Live ball 8 timed out')), 4000);
    });

    await reqJson('/matches/demo/simulate', {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: 'step', delivery: { runs: 4, extras: 0, extraType: 'none', wickets: 0 } }),
    });

    const ball8 = await livePromise;
    assert.equal(ball8.runs, 4);
    ws.close();
  });

  it('Chat moderation (422) and rate limit (429)', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');

    // Abusive message -> 422
    const badChat = await reqJson('/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'You fucking idiot!' }),
    });
    assert.equal(badChat.status, 422);

    // 5 valid messages pass, 6th returns 429
    for (let i = 1; i <= 5; i++) {
      const ok = await reqJson('/matches/demo/chat', {
        method: 'POST',
        headers: { Authorization: `Bearer ${fanToken}` },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      assert.equal(ok.status, 201);
    }
    const sixth = await reqJson('/matches/demo/chat', {
      method: 'POST',
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: 'One too many!' }),
    });
    assert.equal(sixth.status, 429);
  });

  it('Ask the Match returns grounded facts from database', async (t) => {
    if (!dbAvailable) return t.skip('MySQL not connected');

    const askRes = await reqJson('/matches/demo/ask', {
      method: 'POST',
      body: JSON.stringify({ question: 'Who is the top scorer?' }),
    });
    assert.equal(askRes.status, 200);
    assert.ok(askRes.data.answer.length > 5);
    assert.equal(askRes.data.groundedFacts.score, '12/0');
    assert.equal(askRes.data.groundedFacts.overs, '1.1');

    // Clean up test user
    await query('DELETE FROM users WHERE id = ?', [fanUser.id]);
  });
});
