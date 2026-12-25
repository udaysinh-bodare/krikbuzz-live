/**
 * Krikbuzz Live — 50-Client WebSocket Load & Latency Test
 *
 * Usage:
 *   node scripts/loadTest.js
 *
 * Optional env vars:
 *   LOADTEST_API_URL=http://localhost:5000/api
 *   LOADTEST_WS_URL=ws://localhost:5000/ws
 *   LOADTEST_MATCH_ID=demo
 *   LOADTEST_CLIENTS=50
 *   LOADTEST_BALLS=10
 *   ADMIN_EMAIL=admin@krikbuzz.live
 *   ADMIN_PASSWORD=ChangeMeAdmin!2026
 */
import WebSocket from 'ws';

const API_URL = (process.env.LOADTEST_API_URL || 'http://localhost:5000/api').replace(/\/$/, '');
const WS_URL = (process.env.LOADTEST_WS_URL || 'ws://localhost:5000/ws').replace(/\/$/, '');
const MATCH_ID = process.env.LOADTEST_MATCH_ID || 'demo';
const NUM_CLIENTS = Number(process.env.LOADTEST_CLIENTS || 50);
const NUM_BALLS = Number(process.env.LOADTEST_BALLS || 10);
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'admin@krikbuzz.live';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || 'ChangeMeAdmin!2026';

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
  return sorted[Math.max(0, idx)];
}

async function loginAdmin() {
  const res = await fetch(`${API_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD }),
  });
  if (!res.ok) {
    throw new Error(`Admin login failed (${res.status}). Check ADMIN_EMAIL / ADMIN_PASSWORD.`);
  }
  const data = await res.json();
  return data.token;
}

async function getCurrentLastSeq() {
  const res = await fetch(`${API_URL}/matches/${MATCH_ID}`);
  if (!res.ok) throw new Error(`Failed to fetch match '${MATCH_ID}' (${res.status})`);
  const data = await res.json();
  return Number(data.match.lastSeq || 0);
}

async function stepBall(token) {
  const sentAt = Date.now();
  const res = await fetch(`${API_URL}/matches/${MATCH_ID}/simulate`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action: 'step' }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Simulate failed (${res.status}): ${errText}`);
  }
  const data = await res.json();
  return { seq: Number(data.ball.seq), sentAt };
}

async function run() {
  console.log(`\n🚀 Krikbuzz Live WebSocket Load Test`);
  console.log(`   Clients : ${NUM_CLIENTS}`);
  console.log(`   Balls   : ${NUM_BALLS}`);
  console.log(`   Target  : ${WS_URL}?matchId=${MATCH_ID}\n`);

  const adminToken = await loginAdmin();
  const startSeq = await getCurrentLastSeq();

  const clients = [];
  const receivedByClient = new Array(NUM_CLIENTS).fill(null).map(() => new Map()); // seq -> ts
  const orderViolations = [];
  const duplicateCount = [];

  await Promise.all(
    Array.from({ length: NUM_CLIENTS }, (_, i) => {
      return new Promise((resolve, reject) => {
        const ws = new WebSocket(`${WS_URL}?matchId=${MATCH_ID}&since=${startSeq}`);
        let lastSeenSeq = startSeq;
        clients.push(ws);

        ws.on('message', (raw) => {
          const recvAt = Date.now();
          let msg;
          try {
            msg = JSON.parse(String(raw));
          } catch {
            return;
          }
          if (msg.type === 'replay_complete') {
            resolve();
            return;
          }
          if (msg.type === 'ball') {
            const seq = Number(msg.seq);
            if (seq > startSeq) {
              if (receivedByClient[i].has(seq)) {
                duplicateCount.push({ client: i, seq });
              } else {
                if (seq < lastSeenSeq) {
                  orderViolations.push({ client: i, prev: lastSeenSeq, curr: seq });
                }
                lastSeenSeq = seq;
                receivedByClient[i].set(seq, recvAt);
              }
            }
          }
        });

        ws.on('error', reject);
        setTimeout(() => reject(new Error(`Client ${i} failed to connect/replay`)), 8000);
      });
    })
  );

  console.log(`✅ All ${NUM_CLIENTS} WebSocket clients connected & synced at seq #${startSeq}`);

  const sentMap = new Map(); // seq -> sentAt
  for (let b = 0; b < NUM_BALLS; b++) {
    const { seq, sentAt } = await stepBall(adminToken);
    sentMap.set(seq, sentAt);
    process.stdout.write(`   • Broadcasted seq #${seq} (${b + 1}/${NUM_BALLS})\r`);
    await new Promise((r) => setTimeout(r, 150));
  }
  console.log('');

  // Wait up to 3s for trailing deliveries
  const expectedSeqs = Array.from(sentMap.keys()).sort((a, b) => a - b);
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    const allDone = receivedByClient.every((m) => expectedSeqs.every((seq) => m.has(seq)));
    if (allDone) break;
    await new Promise((r) => setTimeout(r, 50));
  }

  let totalExpected = NUM_CLIENTS * expectedSeqs.length;
  let totalReceived = 0;
  const latencies = [];

  for (let i = 0; i < NUM_CLIENTS; i++) {
    for (const seq of expectedSeqs) {
      const recvAt = receivedByClient[i].get(seq);
      if (recvAt !== undefined) {
        totalReceived += 1;
        latencies.push(Math.max(0, recvAt - sentMap.get(seq)));
      }
    }
  }

  for (const ws of clients) ws.close();

  latencies.sort((a, b) => a - b);
  const deliveryPct = totalExpected > 0 ? ((totalReceived / totalExpected) * 100).toFixed(2) : '0.00';

  console.log(`\n📊 Results Summary`);
  console.log(`   Delivered     : ${totalReceived}/${totalExpected} (${deliveryPct}%)`);
  console.log(`   Duplicates    : ${duplicateCount.length}`);
  console.log(`   Out-of-order  : ${orderViolations.length}`);
  console.log(`   Latency p50   : ${percentile(latencies, 50)} ms`);
  console.log(`   Latency p95   : ${percentile(latencies, 95)} ms`);
  console.log(`   Latency p99   : ${percentile(latencies, 99)} ms`);
  console.log(`   Latency max   : ${latencies[latencies.length - 1] ?? 0} ms\n`);

  const passed = totalReceived === totalExpected && duplicateCount.length === 0 && orderViolations.length === 0;
  if (!passed) {
    process.exit(1);
  }
  console.log(`🎉 LOAD TEST PASSED — 100% delivery, strict ordering, zero duplicates.`);
}

run().catch((err) => {
  console.error('\n❌ Load test failed:', err.message);
  process.exit(1);
});
