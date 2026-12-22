// Comprehensive Automated Test Suite for #06 LABİRENT (Maze Survival)
const assert = require('assert');
const WebSocket = require('ws');
const { createGameServer } = require('../server/index');
const {
  MazeSurvivalSim,
  GRID_SIZE,
  CELL_SIZE,
  CENTER_CELL,
  ROUND_DURATION,
  MAX_ZOMBIES,
  ZOMBIE_SPEED_NORMAL,
  BUTTON_INTERACT_RADIUS,
  START_CELLS,
  buildMazeGrid,
  countDeadEnds,
  cellToWorld,
  worldToCell,
  findPathAStar,
} = require('../server/MazeSurvivalSim');
const { MOVE_SPEED } = require('../server/PlayerPhysics');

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
    name: `MAZE-${i + 1}`,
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
  // ---- M2-M4: 10x+ area (65x65), abundant dead ends, fast A*, 8 start points balanced ----
  await test('M2-M4: 65x65 maze >=60,000 m², >=80 dead ends, A* <5ms, all 8 starts reachable (12-60s opt)', () => {
    const grid = buildMazeGrid();
    const totalSide = GRID_SIZE * CELL_SIZE;
    const area = totalSide * totalSide;
    const deadEnds = countDeadEnds(grid);
    console.log(`       Size: ${GRID_SIZE}x${GRID_SIZE} (${totalSide}x${totalSide}m = ${area} m²) | Dead ends: ${deadEnds}`);
    assert.ok(area >= 60000, `Expected area >= 60,000 m², got ${area}`);
    assert.ok(deadEnds >= 80, `Expected >= 80 dead ends, got ${deadEnds}`);
    assert.strictEqual(START_CELLS.length, 8, 'Must have exactly 8 start points');
    assert.strictEqual(ZOMBIE_SPEED_NORMAL, 5.50, 'Zombie normal speed should be 5.50 (just below player 5.65)');
    assert.ok(ZOMBIE_SPEED_NORMAL > 5.3 && ZOMBIE_SPEED_NORMAL < MOVE_SPEED);

    for (const sc of START_CELLS) {
      const t0 = performance.now();
      const path = findPathAStar(grid, sc.c, sc.r, CENTER_CELL, CENTER_CELL);
      const ms = performance.now() - t0;
      assert.ok(path.length > 0, `Start #${sc.id} must have valid path to center`);
      assert.ok(ms < 5.0, `A* took ${ms.toFixed(2)}ms (expected < 5ms)`);
      const cells = path.length - 1;
      const worldDist = cells * CELL_SIZE;
      const optimalSec = worldDist / MOVE_SPEED;
      console.log(`       Start #${sc.id} (${sc.c},${sc.r}): ${cells} cells | ${worldDist.toFixed(1)}m | opt=${optimalSec.toFixed(1)}s | A*=${ms.toFixed(2)}ms`);
      assert.ok(optimalSec >= 12.0 && optimalSec <= 60.0, `Start #${sc.id} optimal time ${optimalSec.toFixed(1)}s out of [12, 60]s`);
    }
  });

  // ---- M5-M7: Button proximity, spectator, firework, double-press reject, race, exact start zombie spawn, max 4 cap ----
  await test('M5-M7: Button proximity, race, firework, zombie spawn at exact start & MAX_ZOMBIES=4 cap', () => {
    const events = [];
    const sim = new MazeSurvivalSim(makeParticipants(5), {}, (ev) => events.push(ev));
    const list = [...sim.players.values()];
    const usedStarts = new Set(list.map((p) => p.startCellIndex));
    assert.strictEqual(usedStarts.size, 5, '5 players must spawn on 5 DISTINCT start points');

    // Remote press must fail
    const p1 = list[0];
    p1.x = 12; p1.z = 12;
    sim.setInput(p1.id, { interact: true });
    sim.step(DT);
    assert.strictEqual(p1.pressedButton, false, 'Remote button press must be rejected');
    assert.strictEqual(sim.zombies.length, 0);

    // Simultaneous press race: place P1 and P2 inside radius -> ONLY ONE accepted per tick!
    const p2 = list[1];
    p1.x = 0.6; p1.z = 0;
    p2.x = 1.2; p2.z = 0;
    sim.setInput(p1.id, { interact: true });
    sim.setInput(p2.id, { interact: true });
    sim.step(DT);
    assert.strictEqual(sim.buttonPressCount, 1, 'Simultaneous press must accept only 1 player');
    assert.strictEqual(p1.pressedButton, true, 'Closest player P1 should win press');
    assert.strictEqual(p1.spectating, true, 'Button presser must become spectator');
    assert.strictEqual(p1.inMaze, false, 'Button presser must leave maze');
    assert.strictEqual(sim.zombies.length, 1, '1st press must spawn 1 zombie');
    assert.strictEqual(sim.zombies[0].x, p1.spawnX, 'Zombie must spawn at presser exact spawnX');
    assert.strictEqual(sim.zombies[0].z, p1.spawnZ, 'Zombie must spawn at presser exact spawnZ');
    assert.ok(events.some((e) => e.type === 'button_pressed' && e.fireworkX === 0 && e.fireworkZ === 0));

    // Double press by same player rejected
    sim.buttonLockTimer = 0;
    sim.setInput(p1.id, { interact: true });
    sim.step(DT);
    assert.strictEqual(sim.buttonPressCount, 1, 'Player cannot press button twice');

    // Press remaining 4 players -> ALL 5 press, zombies capped strictly at MAX_ZOMBIES = 4!
    for (let i = 1; i < 5; i++) {
      const pl = list[i];
      sim.buttonLockTimer = 0;
      pl.x = 0.8; pl.z = 0;
      sim.setInput(pl.id, { interact: true });
      sim.step(DT);
    }
    assert.strictEqual(sim.buttonPressCount, 5, 'All 5 players pressed button');
    assert.strictEqual(sim.zombies.length, MAX_ZOMBIES, 'Total zombies must NEVER exceed 4');
    assert.strictEqual(MAX_ZOMBIES, 4);
  });

  // ---- M8-M10: Zombie target selection, dynamic switch, slower speed, ignores spectators, A* dead-end & catch ----
  await test('M8-M10: Zombie slower than player, ignores spectators, dynamically switches target & catches via A*', () => {
    assert.ok(ZOMBIE_SPEED_NORMAL < MOVE_SPEED, 'Zombie must be slower than player');

    const events = [];
    const sim = new MazeSurvivalSim(makeParticipants(3), {}, (ev) => events.push(ev));
    const [p1, p2, p3] = [...sim.players.values()];

    // P1 presses button (becomes spectator) even closer to zombie -> zombie must IGNORE P1!
    p1.x = 0.5; p1.z = 0;
    sim.setInput(p1.id, { interact: true });
    sim.step(DT);
    const z = sim.zombies[0];
    z.spawnAnimTimer = 0;
    z.x = cellToWorld(CENTER_CELL, CENTER_CELL - 1).x;
    z.z = cellToWorld(CENTER_CELL, CENTER_CELL - 1).z;

    // P2 is closer (in central hall), P3 is farther
    p2.x = cellToWorld(CENTER_CELL, CENTER_CELL).x; p2.z = cellToWorld(CENTER_CELL, CENTER_CELL).z;
    p3.x = cellToWorld(CENTER_CELL, CENTER_CELL + 1).x; p3.z = cellToWorld(CENTER_CELL, CENTER_CELL + 1).z;
    sim.updateZombies(DT);
    assert.strictEqual(z.targetId, p2.id, 'Zombie must target nearest active player P2 (not spectator P1)');

    // Move P3 closer than P2 -> zombie must dynamically switch target to P3!
    p2.x = cellToWorld(1, 5).x; p2.z = cellToWorld(1, 5).z;
    p3.x = cellToWorld(CENTER_CELL, CENTER_CELL).x; p3.z = cellToWorld(CENTER_CELL, CENTER_CELL).z;
    sim.updateZombies(DT);
    assert.strictEqual(z.targetId, p3.id, 'Zombie must switch to closer player P3');

    // Navigate around a wall corner (no clipping) & verify catch
    p3.x = cellToWorld(CENTER_CELL, CENTER_CELL).x; p3.z = cellToWorld(CENTER_CELL, CENTER_CELL).z;
    z.x = cellToWorld(CENTER_CELL, CENTER_CELL - 1).x; z.z = cellToWorld(CENTER_CELL, CENTER_CELL - 1).z;
    tickSim(sim, 1.5);
    assert.strictEqual(p3.caught, true, 'Zombie must catch stationary P3');
    assert.strictEqual(p3.alive, false);
    assert.strictEqual(p3.spectating, true);
    assert.ok(events.some((e) => e.type === 'player_caught' && e.victimId === p3.id));

    // Wall collision test: zombie never enters a wall cell
    const wCell = worldToCell(z.x, z.z);
    assert.notStrictEqual(sim.grid[wCell.r][wCell.c], 1, 'Zombie must never occupy a wall cell');
  });

  // ---- M11: All win conditions & 90s timer ----
  await test('M11: 90s timer & all win conditions (NO_BUTTON_PRESSED, TIME_SURVIVED, ZOMBIES_WIN, ALL_ESCAPED)', () => {
    // 1. NO_BUTTON_PRESSED
    const s1 = new MazeSurvivalSim(makeParticipants(2), {}, () => {});
    s1.elapsed = ROUND_DURATION;
    tickSim(s1, 1.6);
    assert.strictEqual(s1.roundResult.reason, 'NO_BUTTON_PRESSED');

    // 2. TIME_SURVIVED (at least 1 pressed, at least 1 active alive at 90s)
    const s2 = new MazeSurvivalSim(makeParticipants(2), {}, () => {});
    const [a2, b2] = [...s2.players.values()];
    a2.x = 0.5; a2.z = 0; s2.setInput(a2.id, { interact: true }); s2.step(DT);
    s2.elapsed = ROUND_DURATION;
    tickSim(s2, 1.6);
    assert.strictEqual(s2.roundResult.reason, 'TIME_SURVIVED');
    assert.deepStrictEqual(s2.roundResult.winners, [b2.id]);

    // 3. ZOMBIES_WIN (all remaining active players caught)
    const s3 = new MazeSurvivalSim(makeParticipants(2), {}, () => {});
    const [a3, b3] = [...s3.players.values()];
    a3.x = 0.5; a3.z = 0; s3.setInput(a3.id, { interact: true }); s3.step(DT);
    s3.catchPlayer(b3, s3.zombies[0]);
    tickSim(s3, 1.6);
    assert.strictEqual(s3.roundResult.reason, 'ZOMBIES_WIN');
    assert.strictEqual(s3.roundResult.zombiesWon, true);

    // 4. ALL_ESCAPED
    const s4 = new MazeSurvivalSim(makeParticipants(2), {}, () => {});
    for (const p of s4.players.values()) {
      s4.buttonLockTimer = 0; p.x = 0.5; p.z = 0; s4.setInput(p.id, { interact: true }); s4.step(DT);
    }
    tickSim(s4, 1.6);
    assert.strictEqual(s4.roundResult.reason, 'ALL_ESCAPED');
    assert.strictEqual(s4.roundResult.winners.length, 2);
  });

  // ---- M1 & M12: 5 simultaneous WebSocket clients + spoof rejection + all 6 modes regression ----
  const srv = createGameServer({ host: '127.0.0.1', port: 0, silent: true });
  const handle = await srv.listen();
  try {
    await test('M1 & M12: 5 concurrent WS clients in Maze Survival + spoofed packets ignored', async () => {
      const clients = await Promise.all([1, 2, 3, 4, 5].map(() => connectWs(handle.port)));
      try {
        const welcomes = await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'welcome')));
        clients[0].sendJson({ type: 'create_room', name: 'P1', mode: 'arcade', gameSelection: 'maze_survival' });
        const joined = await clients[0].waitFor((m) => m.type === 'room_joined');

        for (let i = 1; i < 5; i++) {
          clients[i].sendJson({ type: 'join_room', code: joined.code, name: `P${i + 1}` });
          await clients[i].waitFor((m) => m.type === 'room_joined');
          clients[i].sendJson({ type: 'toggle_ready', ready: true });
        }
        await clients[0].waitFor(
          (m) => m.type === 'room_state' && m.room.members.length === 5 && m.room.members.every((x) => x.ready),
          5000
        );

        clients[0].sendJson({ type: 'start_match' });
        const inits = await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'sim_init')));
        for (const init of inits) {
          assert.strictEqual(init.gameType, 'maze_survival');
          assert.strictEqual(init.snapshot.players.length, 5);
          assert.ok(Array.isArray(init.snapshot.mazeGrid) && init.snapshot.mazeGrid.length === GRID_SIZE);
        }
        await Promise.all(clients.map((c) => c.waitFor((m) => m.type === 'sim_start', 5000)));

        // Spoof attempts must be ignored
        clients[0].sendJson({ type: 'spawn_zombie', x: 0, z: 0 });
        clients[0].sendJson({ type: 'force_catch', targetId: welcomes[1].clientId });
        const room = handle.roomManager.rooms.get(joined.code);
        assert.strictEqual(room.sim.zombies.length, 0, 'Spoofed zombie spawn ignored');
        assert.strictEqual(room.sim.players.get(welcomes[1].clientId).caught, false, 'Spoofed catch ignored');
      } finally {
        clients.forEach((c) => c.close());
      }
    });

    for (const modeKey of ['stable_footing', 'moving_platforms', 'hot_bomb', 'weapon_rain', 'deadly_ricochet', 'maze_survival']) {
      await test(`M12 Regression: ${modeKey} WebSocket lifecycle`, async () => {
        const ws = await connectWs(handle.port);
        try {
          await ws.waitFor((m) => m.type === 'welcome');
          ws.sendJson({ type: 'create_room', name: 'REG', mode: 'arcade', gameSelection: modeKey, initialBots: 2 });
          await ws.waitFor((m) => m.type === 'room_joined');
          ws.sendJson({ type: 'start_match' });
          const init = await ws.waitFor((m) => m.type === 'sim_init');
          assert.strictEqual(init.gameType, modeKey);
          await ws.waitFor((m) => m.type === 'sim_start', 5000);
          const st = await ws.waitFor((m) => m.type === 'sim_state', 3000);
          assert.strictEqual(st.snapshot.gameType, modeKey);
        } finally {
          ws.close();
        }
      });
    }
  } finally {
    await handle.close();
  }

  console.log(`\n=== SUMMARY: ${passed} PASSED, ${failed} FAILED ===`);
  if (failed > 0) process.exit(1);
})();
