// Automated Verification Suite for "SİLAH YAĞMURU" (Weapon Rain) & Existing Modes Regression
const assert = require('assert');
const WebSocket = require('ws');
const { createGameServer } = require('../server/index');
const {
  WeaponRainSim,
  PLATFORM_HALF,
  MAX_HP,
  MAX_SHIELD_HP,
  MAX_GUN_AMMO,
  MAX_SWORD_USES,
  MAX_LIVES,
  DROP_INTERVAL,
  GUN_FIRE_CD,
  MAX_BULLET_DIST,
} = require('../server/WeaponRainSim');
const {
  DeadlyRicochetSim,
  ARENA_HALF,
  PILLAR_RADIUS,
  BLADE_RADIUS,
  MAX_ROUND_DURATION,
} = require('../server/DeadlyRicochetSim');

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
    name: `TEST-${i + 1}`,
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
  // ---- T3: 5-second drop cadence, safe bounds, non-stacking, all 3 equipment types & swap drop ----
  await test('T3: 5s drop cadence, safe placement, non-stacking, pickup all 3 types & swap drops old item', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));

    tickSim(sim, 4.9);
    assert.strictEqual(sim.items.length, 0, 'No item should spawn before 5s');
    tickSim(sim, 0.25);
    assert.strictEqual(sim.items.length, 1, 'First item must spawn at 5s');
    tickSim(sim, 5.0);
    assert.strictEqual(sim.items.length, 2, 'Second item must spawn at 10s');

    // Verify all spawned positions stay safely inside platform bounds & spaced apart
    for (let i = 0; i < 6; i++) sim.spawnSkyDrop();
    for (let i = 0; i < sim.items.length; i++) {
      const a = sim.items[i];
      assert.ok(Math.abs(a.x) <= 5.45 && Math.abs(a.z) <= 5.45, `Item out of safe bounds: ${a.x},${a.z}`);
      for (let j = i + 1; j < sim.items.length; j++) {
        const b = sim.items[j];
        assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.9, 'Items stacked too closely');
      }
    }

    // Verify pickup of sword, swap to gun (drops sword), swap to shield (drops gun)
    sim.items = [];
    const p1 = sim.players.get('P1');
    p1.x = 0; p1.z = 0; p1.y = 0; p1.yaw = 0; p1.pickupCd = 0;

    const sw = sim.spawnSkyDrop('sword', { x: 0, z: 0 });
    sw.state = 'grounded'; sw.y = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.equipment, 'sword', 'P1 should pick up sword');

    p1.pickupCd = 0;
    const gn = sim.spawnSkyDrop('gun', { x: 0, z: 0 });
    gn.state = 'grounded'; gn.y = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.equipment, 'gun', 'P1 should swap to gun');
    assert.ok(sim.items.some((it) => it.type === 'sword' && it.state === 'grounded'), 'Old sword must drop on swap');

    p1.pickupCd = 0;
    const sh = sim.spawnSkyDrop('shield', { x: 0, z: 0 });
    sh.state = 'grounded'; sh.y = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.equipment, 'shield', 'P1 should swap to shield');
    assert.strictEqual(p1.shieldHp, MAX_SHIELD_HP, 'Shield must start at full 5 durability');
    assert.ok(sim.items.some((it) => it.type === 'gun' && it.state === 'grounded'), 'Old gun must drop on swap');
  });

  // ---- T4: Sword exact 3 hits to kill, strictly ZERO knockback, anti-multi-hit ----
  await test('T4: Sword kills in exact 3 hits, 0 knockback, no double-hit per swing', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');
    p1.x = 0; p1.z = 0; p1.y = 0; p1.yaw = 0; p1.equipment = 'sword'; p1.swordUses = MAX_SWORD_USES;
    p2.x = 0; p2.z = 1.4; p2.y = 0; p2.vx = 0; p2.vz = 0;

    // Hit 1
    sim.setInput('P1', { shove: true });
    sim.step(DT);
    assert.strictEqual(p2.hp, MAX_HP - 14, 'Sword hit 1 should deal 14 damage');
    assert.strictEqual(p2.vx, 0, 'Sword must NOT apply vx knockback');
    assert.strictEqual(p2.vz, 0, 'Sword must NOT apply vz knockback');
    assert.strictEqual(events.filter((e) => e.type === 'sword_hit').length, 1, 'Single swing must hit once');

    // Spam shove during cooldown -> must NOT double-hit
    sim.setInput('P1', { shove: true });
    sim.step(DT);
    assert.strictEqual(p2.hp, MAX_HP - 14, 'Sword cooldown must prevent instant second hit');

    // Hit 2
    tickSim(sim, 0.6);
    sim.setInput('P1', { shove: true });
    sim.step(DT);
    assert.strictEqual(p2.hp, MAX_HP - 28, 'Sword hit 2 should deal 14 damage (28 total)');
    assert.strictEqual(p2.alive, true, 'Victim must still be alive after 2 sword hits');
    assert.strictEqual(p2.vx, 0, 'Sword hit 2 must NOT knockback');
    assert.strictEqual(p2.vz, 0, 'Sword hit 2 must NOT knockback');

    // Hit 3 -> KILL!
    tickSim(sim, 0.6);
    sim.setInput('P1', { shove: true });
    sim.step(DT);
    assert.strictEqual(p2.alive, false, 'Victim must die on EXACT 3rd sword hit');
    assert.strictEqual(p2.hp, 0, 'Victim HP must be 0');
    assert.strictEqual(p2.lives, MAX_LIVES - 1, 'Victim should lose 1 life');
  });

  // ---- T5: Gun 1 bullet/sec auto-fire, exact 2 hits to kill, light knockback, facing dir, bullet despawn ----
  await test('T5: Gun auto-fires 1/sec, kills in exact 2 hits, light knockback, facing dir & despawn', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');
    p1.x = 0; p1.z = 0; p1.y = 0; p1.yaw = 0; p1.equipment = 'gun'; p1.gunAmmo = MAX_GUN_AMMO;
    p2.x = 0; p2.z = 4.0; p2.y = 0;

    // Hold attack for 2.2 seconds -> expect 3 bullets fired (at t=0, t=1.0, t=2.0), wait p2 dies on 2nd hit!
    for (let i = 0; i < Math.round(0.25 / DT); i++) {
      sim.setInput('P1', { attackHeld: true });
      sim.step(DT);
    }
    const firesAfter025 = events.filter((e) => e.type === 'gun_fire');
    assert.strictEqual(firesAfter025.length, 1, 'Gun must fire 1 bullet immediately when held');
    assert.ok(firesAfter025[0].dirZ > 0.99 && Math.abs(firesAfter025[0].dirX) < 0.01, 'Bullet must follow facing yaw');
    assert.strictEqual(p2.hp, MAX_HP - 21, 'Gun hit 1 must deal 21 damage');
    assert.ok(p2.vz > 1.5 && p2.vz < 8.5, `Bullet should apply light knockback, got vz=${p2.vz}`);
    assert.strictEqual(p2.alive, true, 'Victim must survive 1st bullet');

    // Keep holding up to 0.85s -> still only 1 bullet
    for (let i = 0; i < Math.round(0.6 / DT); i++) {
      sim.setInput('P1', { attackHeld: true });
      sim.step(DT);
    }
    assert.strictEqual(events.filter((e) => e.type === 'gun_fire').length, 1, 'Gun must NOT fire faster than 1/sec');

    // Hold past 1.0s -> 2nd bullet fires and kills p2!
    for (let i = 0; i < Math.round(0.5 / DT); i++) {
      sim.setInput('P1', { attackHeld: true });
      sim.step(DT);
    }
    assert.strictEqual(events.filter((e) => e.type === 'gun_fire').length, 2, 'Gun must fire 2nd bullet after 1.0s');
    assert.strictEqual(p2.alive, false, 'Victim must die on EXACT 2nd gun hit');

    // Test bullet despawn outside platform bounds
    p1.fireCd = 0;
    p1.yaw = Math.PI / 2; // shoot +X off platform
    p1.x = 6.0; p1.z = 0;
    sim.setInput('P1', { shove: true });
    sim.step(DT);
    assert.strictEqual(sim.bullets.length, 1, 'Bullet created');
    tickSim(sim, 1.0);
    assert.strictEqual(sim.bullets.length, 0, 'Bullet must despawn after leaving platform or max range');
  });

  // ---- T6: Shield blocks exact 5 hits, breaks on 5th, shield bash kills in exact 7 hits + normal knockback ----
  await test('T6: Shield blocks exact 5 damage hits then breaks; shield bash kills in exact 7 hits with knockback', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');
    p1.x = 0; p1.z = 0; p1.y = 0; p1.yaw = 0; p1.equipment = 'sword'; p1.swordUses = MAX_SWORD_USES;
    p2.x = 0; p2.z = 1.4; p2.y = 0; p2.equipment = 'shield'; p2.shieldHp = MAX_SHIELD_HP;

    for (let hit = 1; hit <= 5; hit++) {
      p1.attackCd = 0;
      sim.setInput('P1', { shove: true });
      sim.step(DT);
      assert.strictEqual(p2.hp, MAX_HP, `Shield must prevent HP loss on hit ${hit}`);
      if (hit < 5) {
        assert.strictEqual(p2.equipment, 'shield', `Shield must stay intact after hit ${hit}`);
        assert.strictEqual(p2.shieldHp, 5 - hit, `Shield durability should be ${5 - hit}`);
      } else {
        assert.strictEqual(p2.equipment, null, 'Shield must break on 5th hit');
        assert.strictEqual(p2.shieldHp, 0, 'Shield durability must be 0');
      }
    }
    assert.strictEqual(events.filter((e) => e.type === 'shield_break').length, 1, 'shield_break event must fire');

    // Now test shield bash attacking unarmed opponent -> exact 7 hits to kill + normal knockback
    p1.equipment = 'shield'; p1.shieldHp = 5; p1.shoveCd = 0;
    p2.equipment = null; p2.hp = MAX_HP; p2.alive = true; p2.x = 0; p2.z = 1.4; p2.vx = 0; p2.vz = 0;

    for (let hit = 1; hit <= 7; hit++) {
      p2.x = 0; p2.z = 1.4; p2.y = 0; p2.vx = 0; p2.vz = 0; p2.grounded = true; p2.staggerTimer = 0;
      p1.shoveCd = 0; p1.staggerTimer = 0;
      sim.setInput('P1', { shove: true });
      sim.step(DT);
      if (hit === 1) {
        assert.ok(p2.vz > 7.5, `Shield bash must apply normal shove knockback, got vz=${p2.vz}`);
      }
      if (hit < 7) {
        assert.strictEqual(p2.alive, true, `Victim must survive shield bash hit ${hit}`);
        assert.strictEqual(p2.hp, MAX_HP - hit * 6, `HP mismatch after shield bash hit ${hit}`);
      } else {
        assert.strictEqual(p2.alive, false, 'Victim must die on EXACT 7th shield bash hit');
      }
    }
  });

  // ---- T7: Platform fall death, drop weapon on death, unarmed respawn, last survivor & DRAW ----
  await test('T7: Fall death drops weapon safely, unarmed respawn after 2s, last survivor win & DRAW tie', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');

    // Give p2 a gun and drop them off platform
    p2.equipment = 'gun';
    p2.lastSafeX = 2.0; p2.lastSafeZ = 2.0;
    p2.x = 9.0; p2.z = 0; p2.y = -2.0; p2.vy = -8.0; p2.grounded = false; p2.falling = true;

    tickSim(sim, 1.5);
    assert.strictEqual(p2.alive, false, 'Falling player must die');
    assert.strictEqual(p2.respawning, true, 'Player with 1 life remaining must respawn');
    assert.strictEqual(p2.lives, 1, 'Lives should drop from 2 to 1');
    assert.ok(
      sim.items.some((it) => it.type === 'gun' && Math.abs(it.x) <= 5.45 && Math.abs(it.z) <= 5.45),
      'Weapon carried by falling player must drop safely on platform'
    );

    // Wait for respawn (2s)
    tickSim(sim, 2.2);
    assert.strictEqual(p2.alive, true, 'Player must respawn alive');
    assert.strictEqual(p2.equipment, null, 'Respawned player must start unarmed');
    assert.strictEqual(p2.hp, MAX_HP, 'Respawned player must have full HP');

    // Eliminate P2 permanently (last life) -> LAST_SURVIVOR
    p2.spawnProtectTimer = 0;
    sim.handlePlayerDeath(p2, 'sword', 'P1');
    tickSim(sim, 1.6);
    assert.strictEqual(sim.finished, true, 'Match must finish when 1 survivor remains');
    assert.strictEqual(sim.roundResult.reason, 'LAST_SURVIVOR', 'Expected LAST_SURVIVOR');
    assert.deepStrictEqual(sim.roundResult.winners, ['P1'], 'P1 should win');

    // Simultaneous last-life death -> DRAW
    const drawSim = new WeaponRainSim(makeParticipants(2), {}, () => {});
    const a = drawSim.players.get('P1');
    const b = drawSim.players.get('P2');
    a.lives = 1; b.lives = 1;
    drawSim.handlePlayerDeath(a, 'gun', 'P2');
    drawSim.handlePlayerDeath(b, 'gun', 'P1');
    tickSim(drawSim, 1.6);
    assert.strictEqual(drawSim.finished, true, 'Draw round must finish');
    assert.strictEqual(drawSim.roundResult.reason, 'DRAW', 'Expected DRAW reason on simultaneous death');
    assert.strictEqual(drawSim.roundResult.isDraw, true, 'Expected isDraw=true');
    assert.strictEqual(drawSim.roundResult.winners.length, 0, 'No single winner on draw');
  });

  // ---- T9: Gun 5-bullet limit, Sword 7-swing limit, Shield unlimited bash attacks, preserved drop charges ----
  await test('T9: Gun 5 ammo limit, Sword 7 swing limit, Shield unlimited bashes & drop charge preservation', () => {
    const events = [];
    const sim = new WeaponRainSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');
    p1.x = 0; p1.z = 0; p1.yaw = 0;
    p2.x = 0; p2.z = 5.0; // out of sword range, safe from accidental death

    // Gun: pick up fresh gun (5 ammo), shoot twice, drop & verify preserved durability = 3
    const gItem = sim.spawnSkyDrop('gun', { x: 0, z: 0 });
    gItem.state = 'grounded'; gItem.y = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.gunAmmo, 5, 'Gun must start with 5 ammo');

    p1.yaw = Math.PI; // shoot away from p2
    sim.setInput('P1', { shove: true }); sim.step(DT);
    assert.strictEqual(p1.gunAmmo, 4);
    p1.fireCd = 0;
    sim.setInput('P1', { shove: true }); sim.step(DT);
    assert.strictEqual(p1.gunAmmo, 3);
    const droppedGun = sim.dropPlayerEquipment(p1, false);
    assert.strictEqual(droppedGun.durability, 3, 'Dropped gun must preserve 3 remaining bullets');

    // Re-equip dropped gun (3 ammo) and fire remaining 3 shots -> depleted on 3rd!
    p1.pickupCd = 0; droppedGun.dropLockTimer = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.gunAmmo, 3);
    for (let i = 0; i < 3; i++) {
      p1.fireCd = 0;
      sim.setInput('P1', { shove: true }); sim.step(DT);
    }
    assert.strictEqual(p1.equipment, null, 'Gun must disappear when ammo hits 0');
    assert.strictEqual(p1.gunAmmo, 0);
    assert.ok(events.some((e) => e.type === 'weapon_depleted' && e.weapon === 'gun'), 'Expected gun weapon_depleted event');

    // Sword: pick up fresh sword (7 uses), swing 3 times -> drop preserves 4, swing 4 more -> depleted!
    sim.items = [];
    p1.pickupCd = 0;
    const sItem = sim.spawnSkyDrop('sword', { x: 0, z: 0 });
    sItem.state = 'grounded'; sItem.y = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.swordUses, 7, 'Sword must start with 7 uses');
    for (let i = 0; i < 3; i++) {
      p1.attackCd = 0;
      sim.setInput('P1', { shove: true }); sim.step(DT);
    }
    assert.strictEqual(p1.swordUses, 4);
    const droppedSword = sim.dropPlayerEquipment(p1, false);
    assert.strictEqual(droppedSword.durability, 4, 'Dropped sword must preserve 4 remaining uses');

    p1.pickupCd = 0; droppedSword.dropLockTimer = 0;
    sim.resolvePickups();
    assert.strictEqual(p1.swordUses, 4);
    for (let i = 0; i < 4; i++) {
      p1.attackCd = 0;
      sim.setInput('P1', { shove: true }); sim.step(DT);
    }
    assert.strictEqual(p1.equipment, null, 'Sword must disappear when uses hit 0');
    assert.strictEqual(p1.swordUses, 0);
    assert.ok(events.some((e) => e.type === 'weapon_depleted' && e.weapon === 'sword'), 'Expected sword weapon_depleted event');

    // Shield: 10 consecutive bash attacks must NOT deplete shield!
    p1.equipment = 'shield'; p1.shieldHp = MAX_SHIELD_HP;
    for (let i = 0; i < 10; i++) {
      p1.shoveCd = 0;
      sim.setInput('P1', { shove: true }); sim.step(DT);
    }
    assert.strictEqual(p1.equipment, 'shield', 'Shield bash attacks must remain unlimited');
    assert.strictEqual(p1.shieldHp, MAX_SHIELD_HP, 'Attacking with shield must not reduce its 5 defense charges');
  });

  // ---- T10: Deadly Ricochet mode (#05) physics, bounce, jump-over, kill credit, win/draw/timeout ----
  await test('T10: Deadly Ricochet telegraph->launch, wall/pillar bounce, jump-over, shove kill credit & end states', () => {
    const events = [];
    const sim = new DeadlyRicochetSim(makeParticipants(2), {}, (ev) => events.push(ev));
    const p1 = sim.players.get('P1');
    const p2 = sim.players.get('P2');

    // Place players far from initial test blade
    p1.x = -5.0; p1.z = -5.0; p2.x = 5.0; p2.z = 5.0;
    const tele = sim.spawnTelegraph({ x: -6.0, z: 0, dirX: 1, dirZ: 0 });
    assert.ok(tele, 'Telegraph must spawn');
    tickSim(sim, 1.55);
    assert.strictEqual(sim.blades.length, 1, 'Telegraph must launch into sawblade');
    assert.ok(events.some((e) => e.type === 'blade_launch'));

    // Blade moving straight +X toward central pillar (0,0) must bounce off pillar!
    tickSim(sim, 1.2);
    assert.ok(events.some((e) => e.type === 'blade_bounce'), 'Blade must bounce off pillar/wall');

    // Test wall bounce clamping
    const b = sim.blades[0];
    b.x = ARENA_HALF + 2; b.vx = 6; b.z = 3; b.vz = 0;
    sim.updateBlades(DT);
    assert.ok(b.x <= ARENA_HALF - BLADE_RADIUS + 0.01, 'Blade must bounce inside arena walls');
    assert.ok(b.vx < 0, 'Blade vx must reflect inward off right wall');

    // Test jump-over immunity when y >= 0.85
    p1.x = 0; p1.z = 4.0; p1.y = 1.05; p1.alive = true;
    b.x = 0; b.z = 4.0;
    sim.checkBladeHits();
    assert.strictEqual(p1.alive, true, 'Jumping player (y >= 0.82) must survive blade passing beneath');

    // Test lethal ground contact + shove kill credit
    p1.y = 0; p1.lastShovedBy = 'P2'; p1.lastShovedAt = sim.elapsed;
    sim.checkBladeHits();
    assert.strictEqual(p1.alive, false, 'Grounded player hit by blade must be eliminated');
    assert.strictEqual(p2.eliminations, 1, 'Recent shover must receive elimination credit');
    tickSim(sim, 1.6);
    assert.strictEqual(sim.finished, true);
    assert.strictEqual(sim.roundResult.reason, 'LAST_SURVIVOR');

    // Simultaneous death -> DRAW
    const drawSim = new DeadlyRicochetSim(makeParticipants(2), {}, () => {});
    const da = drawSim.players.get('P1');
    const db = drawSim.players.get('P2');
    drawSim.eliminatePlayer(da, 'sawblade');
    drawSim.eliminatePlayer(db, 'sawblade');
    tickSim(drawSim, 1.6);
    assert.strictEqual(drawSim.roundResult.reason, 'DRAW');
    assert.strictEqual(drawSim.roundResult.isDraw, true);

    // Timeout -> TIME_SURVIVED
    const timeSim = new DeadlyRicochetSim(makeParticipants(2), {}, () => {});
    timeSim.elapsed = MAX_ROUND_DURATION;
    tickSim(timeSim, 1.6);
    assert.strictEqual(timeSim.roundResult.reason, 'TIME_SURVIVED');
  });

  // ---- T1 & T2: Real WebSocket Server Tests (Single+Bots & 2-Client Multiplayer Sync + Anti-Spoof) ----
  const srv = createGameServer({ host: '127.0.0.1', port: 0, silent: true });
  const handle = await srv.listen();
  try {
    await test('T1: Single-player + bots Weapon Rain lifecycle via real WebSocket', async () => {
      const ws = await connectWs(handle.port);
      try {
        await ws.waitFor((m) => m.type === 'welcome');
        ws.sendJson({ type: 'create_room', name: 'HOST', mode: 'arcade', gameSelection: 'weapon_rain', initialBots: 2 });
        const joined = await ws.waitFor((m) => m.type === 'room_joined');
        assert.strictEqual(joined.code.length, 6);
        ws.sendJson({ type: 'start_match' });
        const init = await ws.waitFor((m) => m.type === 'sim_init');
        assert.strictEqual(init.gameType, 'weapon_rain');
        assert.strictEqual(init.snapshot.players.length, 3);
        await ws.waitFor((m) => m.type === 'sim_start', 5000);
        const st = await ws.waitFor((m) => m.type === 'sim_state', 3000);
        assert.strictEqual(st.snapshot.gameType, 'weapon_rain');
        assert.ok(typeof st.snapshot.nextDropIn === 'number');
      } finally {
        ws.close();
      }
    });

    await test('T2: 2-Client MP sync, atomic pickup race, spoofed damage/pickup rejected', async () => {
      const c1 = await connectWs(handle.port);
      const c2 = await connectWs(handle.port);
      try {
        const w1 = await c1.waitFor((m) => m.type === 'welcome');
        const w2 = await c2.waitFor((m) => m.type === 'welcome');

        c1.sendJson({ type: 'create_room', name: 'ALICE', mode: 'arcade', gameSelection: 'weapon_rain' });
        const j1 = await c1.waitFor((m) => m.type === 'room_joined');
        c2.sendJson({ type: 'join_room', code: j1.code, name: 'BOB' });
        await c2.waitFor((m) => m.type === 'room_joined');
        c2.sendJson({ type: 'toggle_ready', ready: true });
        await c1.waitFor((m) => m.type === 'room_state' && m.room.members.length === 2 && m.room.members.every((x) => x.ready));

        c1.sendJson({ type: 'start_match' });
        const init1 = await c1.waitFor((m) => m.type === 'sim_init');
        const init2 = await c2.waitFor((m) => m.type === 'sim_init');
        assert.strictEqual(init1.gameType, 'weapon_rain');
        assert.strictEqual(init2.gameType, 'weapon_rain');

        await c1.waitFor((m) => m.type === 'sim_start', 5000);
        await c2.waitFor((m) => m.type === 'sim_start', 5000);

        // Attempt spoofed client messages — server must ignore them!
        c1.sendJson({ type: 'deal_damage', targetId: w2.clientId, amount: 999 });
        c1.sendJson({ type: 'give_equipment', equipment: 'gun' });
        c1.sendJson({ type: 'pickup_item', itemId: 1 });

        const room = handle.roomManager.rooms.get(j1.code);
        assert.ok(room && room.sim);
        const p1 = room.sim.players.get(w1.clientId);
        const p2 = room.sim.players.get(w2.clientId);
        assert.strictEqual(p1.equipment, null, 'Spoofed equipment message must be ignored');
        assert.strictEqual(p2.hp, MAX_HP, 'Spoofed damage message must be ignored');

        // Race condition: both players standing on exact same item position simultaneously
        p1.x = 0; p1.z = 0; p1.y = 0; p1.pickupCd = 0;
        p2.x = 0; p2.z = 0; p2.y = 0; p2.pickupCd = 0;
        const raceItem = room.sim.spawnSkyDrop('sword', { x: 0, z: 0 });
        raceItem.state = 'grounded'; raceItem.y = 0;

        // Wait for next sim_state broadcast on BOTH clients
        const [s1, s2] = await Promise.all([
          c1.waitFor((m) => m.type === 'sim_state' && m.snapshot.players.some((p) => p.equipment === 'sword'), 3000),
          c2.waitFor((m) => m.type === 'sim_state' && m.snapshot.players.some((p) => p.equipment === 'sword'), 3000),
        ]);
        const holders1 = s1.snapshot.players.filter((p) => p.equipment === 'sword').map((p) => p.id);
        const holders2 = s2.snapshot.players.filter((p) => p.equipment === 'sword').map((p) => p.id);
        assert.strictEqual(holders1.length, 1, 'EXACTLY one player must win atomic pickup race');
        assert.deepStrictEqual(holders1, holders2, 'Both clients must agree on exact same holder');
      } finally {
        c1.close();
        c2.close();
      }
    });

    // ---- T8: Regression tests on all 5 modes via WebSocket ----
    for (const modeKey of ['stable_footing', 'moving_platforms', 'hot_bomb', 'weapon_rain', 'deadly_ricochet']) {
      await test(`T8: Existing mode regression check — ${modeKey}`, async () => {
        const ws = await connectWs(handle.port);
        try {
          await ws.waitFor((m) => m.type === 'welcome');
          ws.sendJson({ type: 'create_room', name: 'REG', mode: 'arcade', gameSelection: modeKey, initialBots: 2 });
          await ws.waitFor((m) => m.type === 'room_joined');
          ws.sendJson({ type: 'start_match' });
          const init = await ws.waitFor((m) => m.type === 'sim_init');
          assert.strictEqual(init.gameType, modeKey);
          await ws.waitFor((m) => m.type === 'sim_start', 5000);
          ws.sendJson({ type: 'input', moveX: 1, moveZ: 0, jump: true, shove: true, dash: false, taunt: false });
          const st = await ws.waitFor((m) => m.type === 'sim_state', 3000);
          assert.strictEqual(st.snapshot.gameType, modeKey);
          assert.strictEqual(st.snapshot.players.length, 3);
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
