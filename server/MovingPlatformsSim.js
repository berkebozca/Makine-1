// Authoritative 5-Player "HAREKETLİ PLATFORMLAR" (Moving & Shrinking Platforms) Simulation
// Powered by shared PlayerPhysics controller (unified facing, jump, platform carry, dash, shove).

const {
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const MAX_ROUND_DURATION = 65.0;

class MovingPlatformsSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'moving_platforms';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.isBrutal = this.rules.difficulty === 'brutal';
    this.onEvent = onEvent;

    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.roundResult = null;
    this.killFeed = [];
    this.hazardTimer = 4.2;

    // 7 moving & shrinking suspended hydraulic steel platforms!
    // P0: Center core (shrinks steadily, slight vertical heave)
    // P1..P4: 4 orbiting industrial decks around center
    // P5..P6: 2 sliding shuttle bridges oscillating across opposite flanks
    this.platforms = [
      {
        id: 0,
        kind: 'core',
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vz: 0,
        baseHalfW: 2.35,
        baseHalfD: 2.35,
        minHalfW: 0.95,
        minHalfD: 0.95,
        halfW: 2.35,
        halfD: 2.35,
        angle: 0,
        radius: 0,
        warnTimer: 0,
        dipTimer: 0,
      },
      ...Array.from({ length: 4 }, (_, i) => {
        const ang = (i * Math.PI) / 2 + Math.PI / 4;
        const r = 4.55;
        return {
          id: i + 1,
          kind: 'orbit',
          x: Math.cos(ang) * r,
          y: 0,
          z: Math.sin(ang) * r,
          vx: 0,
          vz: 0,
          baseHalfW: 1.78,
          baseHalfD: 1.78,
          minHalfW: 0.82,
          minHalfD: 0.82,
          halfW: 1.78,
          halfD: 1.78,
          baseAngle: ang,
          radius: r,
          warnTimer: 0,
          dipTimer: 0,
        };
      }),
      {
        id: 5,
        kind: 'shuttle',
        x: -3.2,
        y: 0.12,
        z: -5.4,
        vx: 0,
        vz: 0,
        baseHalfW: 1.65,
        baseHalfD: 1.35,
        minHalfW: 0.85,
        minHalfD: 0.78,
        halfW: 1.65,
        halfD: 1.35,
        axis: 'x',
        lane: -5.2,
        phase: 0,
        warnTimer: 0,
        dipTimer: 0,
      },
      {
        id: 6,
        kind: 'shuttle',
        x: 3.2,
        y: 0.12,
        z: 5.4,
        vx: 0,
        vz: 0,
        baseHalfW: 1.65,
        baseHalfD: 1.35,
        minHalfW: 0.85,
        minHalfD: 0.78,
        halfW: 1.65,
        halfD: 1.35,
        axis: 'x',
        lane: 5.2,
        phase: Math.PI,
        warnTimer: 0,
        dipTimer: 0,
      },
    ];

    // Spawn 5 participants cleanly across center + 4 orbiting decks
    this.players = new Map();
    participants.forEach((p, i) => {
      const plat = this.platforms[i % 5];
      const sx = plat.x;
      const sz = plat.z;
      const yaw = i === 0 ? 0 : Math.atan2(-sx, -sz);
      this.players.set(p.id, createPlayerState(p, sx, plat.y, sz, yaw));
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  updatePlatforms(dt) {
    const shrinkProgress = clamp(this.elapsed / (this.isBrutal ? 34 : 46), 0, 1);
    const orbitSpeed = (this.isBrutal ? 0.56 : 0.38) * (1 + shrinkProgress * 0.65);

    // Periodic hydraulic drop warning on one random non-dropped outer platform
    this.hazardTimer -= dt;
    if (this.hazardTimer <= 0) {
      this.hazardTimer = this.isBrutal ? 3.2 : 4.6;
      const candidates = this.platforms.filter((pl) => pl.id !== 0 && pl.warnTimer <= 0 && pl.dipTimer <= 0);
      if (candidates.length > 0) {
        const chosen = candidates[Math.floor(Math.random() * candidates.length)];
        chosen.warnTimer = this.isBrutal ? 1.65 : 2.15;
        this.onEvent({ type: 'tiles_warn', indices: [chosen.id] });
      }
    }

    for (const pl of this.platforms) {
      const prevX = pl.x;
      const prevZ = pl.z;

      // Shrink platform smoothly over time
      pl.halfW = pl.baseHalfW + (pl.minHalfW - pl.baseHalfW) * shrinkProgress;
      pl.halfD = pl.baseHalfD + (pl.minHalfD - pl.baseHalfD) * shrinkProgress;

      if (pl.kind === 'core') {
        pl.x = Math.sin(this.elapsed * 0.55) * 0.85;
        pl.z = Math.cos(this.elapsed * 0.45) * 0.65;
        pl.y = Math.sin(this.elapsed * 1.2) * 0.14;
      } else if (pl.kind === 'orbit') {
        const ang = pl.baseAngle + this.elapsed * orbitSpeed;
        const r = pl.radius + Math.sin(this.elapsed * 0.9 + pl.id) * 0.72;
        pl.x = Math.cos(ang) * r;
        pl.z = Math.sin(ang) * r;
        pl.y = Math.sin(this.elapsed * 1.4 + pl.id * 1.5) * 0.22;
      } else if (pl.kind === 'shuttle') {
        pl.x = Math.sin(this.elapsed * (this.isBrutal ? 0.95 : 0.72) + pl.phase) * 4.4;
        pl.z = pl.lane + Math.cos(this.elapsed * 0.6 + pl.phase) * 0.55;
        pl.y = 0.15;
      }

      // Hydraulic warning & temporary plunge hazard
      if (pl.warnTimer > 0) {
        pl.warnTimer -= dt;
        if (pl.warnTimer <= 0) {
          pl.dipTimer = 2.6;
          this.onEvent({ type: 'tiles_drop', indices: [pl.id] });
        }
      } else if (pl.dipTimer > 0) {
        pl.dipTimer = Math.max(0, pl.dipTimer - dt);
        const depth = Math.sin((pl.dipTimer / 2.6) * Math.PI) * 6.5;
        pl.y -= depth;
      }

      pl.vx = (pl.x - prevX) / Math.max(dt, 0.001);
      pl.vz = (pl.z - prevZ) / Math.max(dt, 0.001);
    }
  }

  getGroundSupport(x, z, prevY) {
    const pad = 0.24;
    let best = null;
    for (const pl of this.platforms) {
      if (pl.dipTimer > 0 && pl.y < -1.2) continue;
      if (Math.abs(x - pl.x) <= pl.halfW + pad && Math.abs(z - pl.z) <= pl.halfD + pad) {
        if (prevY >= pl.y - 0.55) {
          if (!best || pl.y > best.groundY) {
            best = {
              supported: true,
              groundY: pl.y,
              carryVx: pl.vx,
              carryVz: pl.vz,
              platform: pl,
            };
          }
        }
      }
    }
    return best || { supported: false, groundY: -99, carryVx: 0, carryVz: 0 };
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    this.updatePlatforms(dt);

    for (const p of this.players.values()) {
      if (p.isBot && p.alive && !p.falling) this.updateBot(p, dt);
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: true,
      arenaBounds: 11.5,
      shoveForce: (this.isBrutal ? 13.0 : 10.8) * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: (x, z, prevY) => this.getGroundSupport(x, z, prevY),
      onEliminate: (pl) => this.eliminatePlayer(pl),
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      stepPlayerPhysics(p, dt, env);
    }

    resolvePlayerCollisions(this.players);
    this.checkRoundEnd(dt);
  }

  eliminatePlayer(p) {
    if (!p.alive) return;
    p.alive = false;

    let killer = null;
    if (p.lastShovedBy && this.elapsed - p.lastShovedAt <= 4.5) {
      killer = this.players.get(p.lastShovedBy) || null;
      if (killer) killer.eliminations += 1;
    }

    const entry = {
      time: this.elapsed,
      victimId: p.id,
      victimName: p.name,
      victimSlot: p.slot,
      killerId: killer ? killer.id : null,
      killerName: killer ? killer.name : null,
      killerSlot: killer ? killer.slot : null,
    };
    this.killFeed.push(entry);
    this.onEvent({ type: 'eliminated', ...entry });
  }

  checkRoundEnd(dt) {
    const alive = [...this.players.values()].filter((p) => p.alive);
    const totalCount = this.players.size;

    let shouldFinish = false;
    let reason = '';

    if (totalCount >= 2 && alive.length <= 1) {
      shouldFinish = true;
      reason = alive.length === 1 ? 'LAST_SURVIVOR' : 'ALL_ELIMINATED';
    } else if (totalCount === 1 && alive.length === 0) {
      shouldFinish = true;
      reason = 'ALL_ELIMINATED';
    } else if (this.elapsed >= MAX_ROUND_DURATION) {
      shouldFinish = true;
      reason = 'TIME_SURVIVED';
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= 1.35) {
        this.finished = true;
        const standings = [...this.players.values()].map((p) => ({
          id: p.id,
          slot: p.slot,
          name: p.name,
          isBot: p.isBot,
          alive: p.alive,
          eliminations: p.eliminations,
          survivedTime: Number(p.survivedTime.toFixed(1)),
          roundPoints: (p.alive ? 100 : Math.floor(p.survivedTime * 2)) + p.eliminations * 40,
        }));
        standings.sort((a, b) => b.roundPoints - a.roundPoints);

        this.roundResult = {
          gameType: this.gameType,
          reason,
          winners: alive.map((p) => p.id),
          standings,
          killFeed: this.killFeed,
          duration: Number(this.elapsed.toFixed(1)),
        };
        this.onEvent({ type: 'round_end', result: this.roundResult });
      }
    }
  }

  updateBot(bot, dt) {
    const sup = this.getGroundSupport(bot.x, bot.z, bot.y);
    const curPlat = sup.platform || null;
    const inDanger = !curPlat || curPlat.warnTimer > 0 || curPlat.dipTimer > 0;

    bot.botState.rethinkTimer -= dt;
    if (bot.botState.rethinkTimer <= 0 || inDanger) {
      bot.botState.rethinkTimer = 0.16;

      // Pick safest reachable platform
      let bestPlat = curPlat && !inDanger ? curPlat : null;
      let bestScore = bestPlat ? bestPlat.halfW * 2.5 - Math.hypot(bestPlat.x - bot.x, bestPlat.z - bot.z) * 0.4 : -1e9;

      for (const pl of this.platforms) {
        if (pl.warnTimer > 0 || pl.dipTimer > 0) continue;
        const leadX = pl.x + pl.vx * 0.35;
        const leadZ = pl.z + pl.vz * 0.35;
        const dist = Math.hypot(leadX - bot.x, leadZ - bot.z);
        if (dist > 6.4) continue;
        const score = pl.halfW * 2.4 - dist * 0.8 + (pl.id === 0 ? 0.6 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestPlat = pl;
        }
      }

      if (bestPlat) {
        bot.botState.targetX = bestPlat.x + bestPlat.vx * 0.25;
        bot.botState.targetZ = bestPlat.z + bestPlat.vz * 0.25;
        bot.botState.targetPlatId = bestPlat.id;
      }

      // Opportunistic shove if sharing a platform with a rival!
      if (!inDanger && bot.shoveCd <= 0 && bot.grounded) {
        for (const other of this.players.values()) {
          if (other.id === bot.id || !other.alive || other.falling) continue;
          const d = Math.hypot(other.x - bot.x, other.z - bot.z);
          if (d < 1.85 && Math.random() < bot.botState.aggression) {
            bot.yaw = Math.atan2(other.x - bot.x, other.z - bot.z);
            bot.input.shove = true;
            break;
          }
        }
      }
    }

    const dx = bot.botState.targetX - bot.x;
    const dz = bot.botState.targetZ - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.28) {
      bot.input.moveX = dx / dist;
      bot.input.moveZ = dz / dist;

      // Jump when stepping toward a different platform over a gap!
      if (bot.grounded && (!curPlat || curPlat.id !== bot.botState.targetPlatId)) {
        const aheadSup = this.getGroundSupport(bot.x + (dx / dist) * 0.9, bot.z + (dz / dist) * 0.9, bot.y);
        if (!aheadSup.supported) {
          bot.input.jump = true;
        }
      }
    } else {
      bot.input.moveX = 0;
      bot.input.moveZ = 0;
    }
  }

  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) players.push(serializePlayerSnapshot(p));

    const platforms = this.platforms.map((pl) => ({
      id: pl.id,
      x: Number(pl.x.toFixed(3)),
      y: Number(pl.y.toFixed(3)),
      z: Number(pl.z.toFixed(3)),
      halfW: Number(pl.halfW.toFixed(3)),
      halfD: Number(pl.halfD.toFixed(3)),
      warn: pl.warnTimer > 0,
      dipping: pl.dipTimer > 0,
    }));

    const scalePct = Math.round((this.platforms[0].halfW / this.platforms[0].baseHalfW) * 100);

    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Number(Math.max(0, MAX_ROUND_DURATION - this.elapsed).toFixed(1)),
      scalePct,
      players,
      platforms,
    };
  }
}

module.exports = { MovingPlatformsSim };
