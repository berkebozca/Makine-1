// Comprehensive Automated Test Suite for #07 LAZER ARENASI (Laser Arena)
const assert = require('assert');
const WebSocket = require('ws');
const { createGameServer } = require('../server/index');
const {
  LaserArenaSim,
  ARENA_RADIUS,
  HUB_RADIUS,
  MAX_ROUND_DURATION,
  TIER_INTERVAL,
  JUMP_CLEAR_HEIGHT,
  LASER_PATTERNS,
  getUnlockedPatterns,
  computeTierParams,
} = require('../server/LaserArenaSim');
const { PLAYER_RADIUS } = require('../server/PlayerPhysics');

const DT = 1 / 30;
let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`[PASS] ${name}`);
  } catch (err) {
    failed++;
    console.error(`[FAIL] ${name}`);
    console.error(`       ${err.stack || err.message}`);
  }
}

function makeParticipants(n, allBots = false) {
  return Array.from({ length: n }, (_, i) => ({
    id: `P${i + 1}`,
    slot: i,
    name: `LAZER-${i + 1}`,
    isBot: allBots,
    avatar: { head: 0, suitColor: i % 5, outfit: 0, expression: 0, visorColor: 0 },
  }));
}

function tickSim(sim, seconds) {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) sim.step(DT);
}

function connectWs(port) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const queue = [];
    const waiters = [];
    ws.on('message', (raw) => {
      const msg = JSON.parse(raw.toString());
      const idx = waiters.findIndex((w) => w.pred(msg));
      if (idx >= 0) {
        const w = waiters.splice(idx, 1)[0];
        clearTimeout(w.timer);
        w.resolve(msg);
      } else {
        queue.push(msg);
      }
    });
    ws.waitFor = (pred, timeoutMs = 8000, label = 'message') => {
      const qIdx = queue.findIndex(pred);
      if (qIdx >= 0) return Promise.resolve(queue.splice(qIdx, 1)[0]);
      return new Promise((res, rej) => {
        const timer = setTimeout(() => {
          const i = waiters.findIndex((w) => w.resolve === res);
          if (i >= 0) waiters.splice(i, 1);
          rej(new Error(`Timeout waiting for ${label}`));
        }, timeoutMs);
        waiters.push({ pred, resolve: res, timer });
      });
    };
    ws.sendJson = (obj) => ws.send(JSON.stringify(obj));
    ws.on('open', () => resolve(ws));
    ws.on('error', reject);
  });
}

(async () => {
  // ---- L1: Circular arena bounds & central hub clamping ----
  await test('L1: Circular outer wall & central hub clamping keep players inside arena', () => {
    const sim = new LaserArenaSim(makeParticipants(2));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');

    // Push p1 far outside radius
    p1.x = 50;
    p1.z = 0;
    p1.vx = 10;
    // Push p2 directly inside hub center
    p2.x = 0.05;
    p2.z = 0.05;
    p2.vx = -5;

    sim.resolveObstacles(p1);
    sim.resolveObstacles(p2);

    const r1 = Math.hypot(p1.x, p1.z);
    const r2 = Math.hypot(p2.x, p2.z);
    assert.ok(r1 <= ARENA_RADIUS - PLAYER_RADIUS + 0.01, `p1 escaped outer wall: r=${r1}`);
    assert.ok(r2 >= HUB_RADIUS + PLAYER_RADIUS - 0.01, `p2 entered central hub: r=${r2}`);
    assert.strictEqual(MAX_ROUND_DURATION, 90.0);
    assert.strictEqual(TIER_INTERVAL, 10.0);
  });

  // ---- L2: All 5 laser patterns telegraph -> active -> expire lifecycle ----
  await test('L2: All 5 laser patterns complete telegraph -> active -> expire lifecycle', () => {
    for (const pattern of LASER_PATTERNS) {
      const events = [];
      const sim = new LaserArenaSim(makeParticipants(2), {}, (ev) => events.push(ev));
      // Park random waves and disable elimination so the pure hazard lifecycle finishes cleanly
      sim.waveTimer = 999;
      sim.eliminatePlayer = () => {};
      sim.spawnPattern(pattern);
      const warns = events.filter((e) => e.type === 'laser_warn' && e.pattern === pattern);
      assert.ok(warns.length >= 1, `${pattern} must emit laser_warn`);

      const initialCount = pattern === 'ring' ? sim.rings.length : sim.lasers.length;
      assert.ok(initialCount >= 1, `${pattern} must spawn active hazard object`);
      if (pattern === 'ring') {
        assert.strictEqual(sim.rings[0].state, 'telegraph');
      } else {
        assert.strictEqual(sim.lasers[0].state, 'telegraph');
      }

      // Advance past telegraph
      tickSim(sim, sim.telegraphDur + 0.15);
      const fires = events.filter((e) => e.type === 'laser_fire' && e.pattern === pattern);
      assert.ok(fires.length >= 1, `${pattern} must emit laser_fire after telegraph`);

      // Advance until hazard expires (max 4.5s for sweeper/ring)
      tickSim(sim, 4.5);
      const leftCount = pattern === 'ring' ? sim.rings.length : sim.lasers.length;
      assert.strictEqual(leftCount, 0, `${pattern} must expire cleanly, remaining=${leftCount}`);
    }
  });

  // ---- L3: 10-second tier escalation & monotonic speed/variety ----
  await test('L3: 10s tier escalation increases speedMult monotonically and unlocks all 5 patterns by T4', () => {
    assert.deepStrictEqual(getUnlockedPatterns(1), ['sweeper', 'chord']);
    assert.deepStrictEqual(getUnlockedPatterns(2), ['sweeper', 'chord', 'ring']);
    assert.deepStrictEqual(getUnlockedPatterns(3), ['sweeper', 'chord', 'ring', 'cross']);
    assert.deepStrictEqual(getUnlockedPatterns(4), ['sweeper', 'chord', 'ring', 'cross', 'sniper']);

    let prevSpeed = 0;
    for (let t = 1; t <= 6; t++) {
      const params = computeTierParams(t, false);
      assert.ok(params.speedMult > prevSpeed || t === 6, `Tier ${t} speedMult must increase`);
      prevSpeed = params.speedMult;
    }

    const events = [];
    const sim = new LaserArenaSim(makeParticipants(3), {}, (ev) => events.push(ev));
    // Keep players invincible by placing them far from hub and avoiding elimination for tier test
    sim.waveTimer = 999;
    tickSim(sim, 41.0);
    assert.strictEqual(sim.tier, 5, `Expected tier 5 at 41s, got ${sim.tier}`);
    const tierUps = events.filter((e) => e.type === 'laser_tier_up');
    assert.strictEqual(tierUps.length, 4, `Expected 4 tier_up events (T2..T5), got ${tierUps.length}`);
    assert.deepStrictEqual(tierUps.map((e) => e.tier), [2, 3, 4, 5]);
    assert.ok(sim.speedMult > 1.5, `Expected speedMult > 1.5 at T5, got ${sim.speedMult}`);
  });

  // ---- L4: Jumpable low lasers/rings vs tall lethal beams ----
  await test('L4: Jumpable sweeper/ring spare airborne players (y >= 0.78); tall chord hits even airborne', () => {
    // Low sweeper test
    const sim1 = new LaserArenaSim(makeParticipants(2));
    sim1.waveTimer = 999;
    const pLowGround = sim1.players.get('P1');
    const pLowJump = sim1.players.get('P2');
    pLowGround.x = 4.0; pLowGround.z = 0; pLowGround.y = 0;
    pLowJump.x = 6.0; pLowJump.z = 0; pLowJump.y = JUMP_CLEAR_HEIGHT + 0.35; pLowJump.grounded = false; pLowJump.vy = 2;
    sim1.lasers.push({
      id: 1, groupId: 1, pattern: 'sweeper', state: 'active',
      timer: 1.0, duration: 1.0, activeDur: 1.0, angle: 0, rotSpeed: 0,
      ax: HUB_RADIUS, az: 0, bx: ARENA_RADIUS, bz: 0,
      y: 0.45, radius: 0.24, jumpable: true, isSniper: false,
    });
    sim1.step(DT);
    assert.strictEqual(pLowGround.alive, false, 'Grounded player must be hit by low sweeper');
    assert.strictEqual(pLowJump.alive, true, 'Airborne player above 0.78 must clear low sweeper');

    // Low ring test
    const sim2 = new LaserArenaSim(makeParticipants(2));
    sim2.waveTimer = 999;
    const rGround = sim2.players.get('P1');
    const rJump = sim2.players.get('P2');
    rGround.x = 5.0; rGround.z = 0; rGround.y = 0;
    rJump.x = -5.0; rJump.z = 0; rJump.y = JUMP_CLEAR_HEIGHT + 0.35; rJump.grounded = false; rJump.vy = 2;
    sim2.rings.push({
      id: 2, groupId: 2, pattern: 'ring', state: 'active',
      direction: 'expand', radius: 5.0, speed: 0.01, y: 0.42, halfWidth: 0.48, jumpable: true,
    });
    sim2.step(DT);
    assert.strictEqual(rGround.alive, false, 'Grounded player must be hit by ring');
    assert.strictEqual(rJump.alive, true, 'Airborne player must clear jumpable ring');

    // Tall chord test
    const sim3 = new LaserArenaSim(makeParticipants(2));
    sim3.waveTimer = 999;
    const cJump = sim3.players.get('P1');
    cJump.x = 0; cJump.z = 4.0; cJump.y = 1.4; cJump.grounded = false; cJump.vy = 1.0;
    sim3.players.get('P2').x = 0; sim3.players.get('P2').z = -6.0;
    sim3.lasers.push({
      id: 3, groupId: 3, pattern: 'chord', state: 'active',
      timer: 1.0, duration: 1.0, activeDur: 1.0,
      ax: -ARENA_RADIUS, az: 4.0, bx: ARENA_RADIUS, bz: 4.0,
      y: 1.0, radius: 0.24, jumpable: false, isSniper: false,
    });
    sim3.step(DT);
    assert.strictEqual(cJump.alive, false, 'Tall chord laser must hit even airborne players');
  });

  // ---- L5: Shove kill credit within 3.5s ----
  await test('L5: Shove kill credit awards elimination when victim hits laser within 3.5s', () => {
    const events = [];
    const sim = new LaserArenaSim(makeParticipants(2), {}, (ev) => events.push(ev));
    sim.waveTimer = 999;
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');
    sim.elapsed = 12.0;
    p2.lastShovedBy = p1.id;
    p2.lastShovedAt = 10.0;
    sim.eliminatePlayer(p2, 'laser');

    assert.strictEqual(p1.eliminations, 1, 'Shover must receive elimination credit');
    const lk = events.find((e) => e.type === 'laser_kill');
    assert.ok(lk && lk.killerId === p1.id && lk.victimId === p2.id);
  });

  // ---- L6: Win conditions (TIME_SURVIVED with 2+, LAST_SURVIVOR, DRAW) ----
  await test('L6: Win conditions: 2 survivors at 90s -> TIME_SURVIVED, 1 -> LAST_SURVIVOR, 0 -> DRAW', () => {
    // TIME_SURVIVED with 2 remaining players at 90s
    const simTime = new LaserArenaSim(makeParticipants(3));
    simTime.waveTimer = 999;
    simTime.players.get('P3').alive = false;
    simTime.elapsed = 89.95;
    tickSim(simTime, 0.2);
    assert.strictEqual(simTime.finished, true);
    assert.strictEqual(simTime.roundResult.reason, 'TIME_SURVIVED');
    assert.strictEqual(simTime.roundResult.standings.filter((s) => s.alive).length, 2);

    // LAST_SURVIVOR
    const simLast = new LaserArenaSim(makeParticipants(2));
    simLast.waveTimer = 999;
    simLast.players.get('P2').alive = false;
    tickSim(simLast, 1.5);
    assert.strictEqual(simLast.finished, true);
    assert.strictEqual(simLast.roundResult.reason, 'LAST_SURVIVOR');

    // DRAW (both eliminated simultaneously)
    const simDraw = new LaserArenaSim(makeParticipants(2));
    simDraw.waveTimer = 999;
    simDraw.players.get('P1').alive = false;
    simDraw.players.get('P2').alive = false;
    tickSim(simDraw, 1.5);
    assert.strictEqual(simDraw.finished, true);
    assert.strictEqual(simDraw.roundResult.reason, 'DRAW');
    assert.strictEqual(simDraw.roundResult.isDraw, true);
  });

  // ---- L7 & L8: Real WebSocket 2-client sync + 7-mode regression ----
  const srv = createGameServer({ host: '127.0.0.1', port: 0, silent: true });
  const handle = await srv.listen();
  const port = handle.port;

  try {
    await test('L7: 2-client WebSocket MP sync for #07 LAZER ARENASI', async () => {
      const c1 = await connectWs(port);
      const c2 = await connectWs(port);
      try {
        await c1.waitFor((m) => m.type === 'welcome');
        await c2.waitFor((m) => m.type === 'welcome');

        c1.sendJson({ type: 'create_room', name: 'HOST', mode: 'arcade', gameSelection: 'laser_arena' });
        const joined1 = await c1.waitFor((m) => m.type === 'room_joined');
        const code = joined1.code;

        c2.sendJson({ type: 'join_room', code, name: 'GUEST' });
        await c2.waitFor((m) => m.type === 'room_joined');
        c2.sendJson({ type: 'toggle_ready', ready: true });
        await c1.waitFor((m) => m.type === 'room_state' && m.room.members.length === 2 && m.room.members.every((x) => x.ready));

        c1.sendJson({ type: 'start_match' });
        const init1 = await c1.waitFor((m) => m.type === 'sim_init');
        const init2 = await c2.waitFor((m) => m.type === 'sim_init');
        assert.strictEqual(init1.gameType, 'laser_arena');
        assert.strictEqual(init2.gameType, 'laser_arena');
        assert.strictEqual(init1.snapshot.timeLeft, 90.0);

        await c1.waitFor((m) => m.type === 'sim_start', 6000);
        await c2.waitFor((m) => m.type === 'sim_start', 6000);

        // Wait until at least 1 laser/ring hazard appears on both clients
        const st1 = await c1.waitFor((m) => m.type === 'sim_state' && ((m.snapshot.lasers?.length || 0) > 0 || (m.snapshot.rings?.length || 0) > 0), 6000);
        const st2 = await c2.waitFor((m) => m.type === 'sim_state' && ((m.snapshot.lasers?.length || 0) > 0 || (m.snapshot.rings?.length || 0) > 0), 6000);
        assert.strictEqual(st1.snapshot.tier, 1);
        assert.strictEqual(st2.snapshot.tier, 1);
      } finally {
        c1.close();
        c2.close();
      }
    });

    await test('L8: 7-mode WebSocket regression (all 7 game selections initialize cleanly)', async () => {
      const modes = ['stable_footing', 'moving_platforms', 'hot_bomb', 'weapon_rain', 'deadly_ricochet', 'maze_survival', 'laser_arena'];
      const ws = await connectWs(port);
      try {
        await ws.waitFor((m) => m.type === 'welcome');

        ws.sendJson({ type: 'create_room', name: 'REG', mode: 'arcade', initialBots: 2 });
        await ws.waitFor((m) => m.type === 'room_joined');

        for (const mode of modes) {
          ws.sendJson({ type: 'update_rules', gameSelection: mode });
          const rs = await ws.waitFor((m) => m.type === 'room_state' && m.room.gameSelection === mode);
          assert.strictEqual(rs.room.gameSelection, mode);

          ws.sendJson({ type: 'start_match' });
          const init = await ws.waitFor((m) => m.type === 'sim_init' && m.gameType === mode);
          assert.strictEqual(init.gameType, mode);

          ws.sendJson({ type: 'return_to_lobby' });
          await ws.waitFor((m) => m.type === 'room_state' && m.room.phase === 'lobby');
        }
      } finally {
        ws.close();
      }
    });
  } finally {
    await handle.close();
  }

  console.log(`\nSummary: ${passed} PASSED, ${failed} FAILED`);
  process.exit(failed > 0 ? 1 : 0);
})();
