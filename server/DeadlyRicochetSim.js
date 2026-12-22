// Authoritative 5-Player "ÖLÜMCÜL SEKME" (Deadly Ricochet) Simulation Engine
// Enclosed industrial concrete chamber with central bumper pillar & ricocheting circular sawblades.
// Players must dodge, jump over blades (Space), and shove rivals into incoming paths!

const {
  PLAYER_RADIUS,
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const ARENA_HALF = 7.2;
const PILLAR_RADIUS = 1.45;
const BLADE_RADIUS = 0.72;
const MAX_ROUND_DURATION = 65.0;
const TELEGRAPH_DURATION = 1.45;

class DeadlyRicochetSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'deadly_ricochet';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.isBrutal = this.rules.difficulty === 'brutal';
    this.onEvent = onEvent || (() => {});

    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.roundResult = null;
    this.killFeed = [];

    this.maxBlades = this.isBrutal ? 8 : 6;
    this.spawnInterval = this.isBrutal ? 5.5 : 7.5;
    this.spawnTimer = 0.8; // First telegraph appears quickly
    this.blades = [];
    this.telegraphs = [];
    this.nextBladeId = 1;

    this.players = new Map();
    const count = participants.length;
    participants.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(count, 1);
      const sx = Math.cos(angle) * 4.6;
      const sz = Math.sin(angle) * 4.6;
      this.players.set(p.id, createPlayerState(p, sx, 0, sz, Math.atan2(-sx, -sz)));
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  spawnTelegraph(forcedSpec = null) {
    if (this.blades.length + this.telegraphs.length >= this.maxBlades) return null;

    let x = 0;
    let z = 0;
    let dirX = 0;
    let dirZ = 1;

    if (forcedSpec) {
      x = forcedSpec.x;
      z = forcedSpec.z;
      const mag = Math.hypot(forcedSpec.dirX, forcedSpec.dirZ) || 1;
      dirX = forcedSpec.dirX / mag;
      dirZ = forcedSpec.dirZ / mag;
    } else {
      const wall = Math.floor(Math.random() * 4); // 0:N(-z), 1:S(+z), 2:W(-x), 3:E(+x)
      const offset = (Math.random() * 2 - 1) * 5.2;
      const edge = ARENA_HALF - BLADE_RADIUS - 0.1;
      let baseAng = 0;
      if (wall === 0) {
        x = offset;
        z = -edge;
        baseAng = 0; // inward +Z
      } else if (wall === 1) {
        x = offset;
        z = edge;
        baseAng = Math.PI; // inward -Z
      } else if (wall === 2) {
        x = -edge;
        z = offset;
        baseAng = Math.PI / 2; // inward +X
      } else {
        x = edge;
        z = offset;
        baseAng = -Math.PI / 2; // inward -X
      }
      // Diagonal non-axis-aligned angle for lively ricochets
      const spread = (Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.52);
      const ang = baseAng + spread;
      dirX = Math.sin(ang);
      dirZ = Math.cos(ang);
    }

    const tele = {
      id: this.nextBladeId++,
      x: Number(x.toFixed(2)),
      z: Number(z.toFixed(2)),
      dirX: Number(dirX.toFixed(3)),
      dirZ: Number(dirZ.toFixed(3)),
      timer: TELEGRAPH_DURATION,
      duration: TELEGRAPH_DURATION,
    };
    this.telegraphs.push(tele);
    this.onEvent({ type: 'blade_telegraph', id: tele.id, x: tele.x, z: tele.z, dirX: tele.dirX, dirZ: tele.dirZ });
    return tele;
  }

  launchBladeFromTelegraph(tele) {
    const baseSpeed = this.isBrutal ? 7.6 : 6.2;
    const speedScale = 1 + clamp(this.elapsed / 60, 0, 0.55);
    const speed = baseSpeed * speedScale;
    const blade = {
      id: tele.id,
      x: tele.x,
      z: tele.z,
      vx: tele.dirX * speed,
      vz: tele.dirZ * speed,
      baseDirX: tele.dirX,
      baseDirZ: tele.dirZ,
      spin: 0,
      bounceCd: 0,
    };
    this.blades.push(blade);
    this.onEvent({ type: 'blade_launch', id: blade.id, x: blade.x, z: blade.z });
    return blade;
  }

  resolveObstacles(p) {
    // Keep players inside enclosed square steel walls
    const maxPos = ARENA_HALF - PLAYER_RADIUS;
    if (p.x < -maxPos) {
      p.x = -maxPos;
      if (p.vx < 0) p.vx = -p.vx * 0.25;
    } else if (p.x > maxPos) {
      p.x = maxPos;
      if (p.vx > 0) p.vx = -p.vx * 0.25;
    }
    if (p.z < -maxPos) {
      p.z = -maxPos;
      if (p.vz < 0) p.vz = -p.vz * 0.25;
    } else if (p.z > maxPos) {
      p.z = maxPos;
      if (p.vz > 0) p.vz = -p.vz * 0.25;
    }

    // Central solid bumper pillar collision
    const minDist = PILLAR_RADIUS + PLAYER_RADIUS;
    const dist = Math.hypot(p.x, p.z);
    if (dist > 0.0001 && dist < minDist) {
      const nx = p.x / dist;
      const nz = p.z / dist;
      p.x = nx * minDist;
      p.z = nz * minDist;
      const vn = p.vx * nx + p.vz * nz;
      if (vn < 0) {
        p.vx -= nx * vn * 1.2;
        p.vz -= nz * vn * 1.2;
      }
    } else if (dist <= 0.0001) {
      p.x = minDist;
    }
  }

  updateBlades(dt) {
    // Update telegraphs
    for (let i = this.telegraphs.length - 1; i >= 0; i--) {
      const tele = this.telegraphs[i];
      tele.timer -= dt;
      if (tele.timer <= 0) {
        this.telegraphs.splice(i, 1);
        this.launchBladeFromTelegraph(tele);
      }
    }

    const baseSpeed = this.isBrutal ? 7.6 : 6.2;
    const targetSpeed = baseSpeed * (1 + clamp(this.elapsed / 60, 0, 0.55));
    const wallLimit = ARENA_HALF - BLADE_RADIUS;
    const pillarLimit = PILLAR_RADIUS + BLADE_RADIUS;

    // Move blades & bounce off walls / central pillar
    for (const b of this.blades) {
      if (b.bounceCd > 0) b.bounceCd = Math.max(0, b.bounceCd - dt);

      // Maintain smooth escalating speed
      const spd = Math.hypot(b.vx, b.vz) || 1;
      b.vx = (b.vx / spd) * targetSpeed;
      b.vz = (b.vz / spd) * targetSpeed;

      b.x += b.vx * dt;
      b.z += b.vz * dt;
      b.spin += dt * 16.0;

      let bounced = false;
      if (b.x <= -wallLimit) {
        b.x = -wallLimit;
        b.vx = Math.abs(b.vx);
        bounced = true;
      } else if (b.x >= wallLimit) {
        b.x = wallLimit;
        b.vx = -Math.abs(b.vx);
        bounced = true;
      }
      if (b.z <= -wallLimit) {
        b.z = -wallLimit;
        b.vz = Math.abs(b.vz);
        bounced = true;
      } else if (b.z >= wallLimit) {
        b.z = wallLimit;
        b.vz = -Math.abs(b.vz);
        bounced = true;
      }

      // Central bumper pillar bounce
      const distP = Math.hypot(b.x, b.z);
      if (distP > 0.0001 && distP < pillarLimit) {
        const nx = b.x / distP;
        const nz = b.z / distP;
        b.x = nx * pillarLimit;
        b.z = nz * pillarLimit;
        const dot = b.vx * nx + b.vz * nz;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vz -= 2 * dot * nz;
          bounced = true;
        }
      }

      if (bounced && b.bounceCd <= 0) {
        b.bounceCd = 0.08;
        this.onEvent({ type: 'blade_bounce', id: b.id, x: b.x, y: 0.45, z: b.z });
      }
    }

    // Elastic blade-blade collisions
    const minBladeDist = BLADE_RADIUS * 2.02;
    for (let i = 0; i < this.blades.length; i++) {
      for (let j = i + 1; j < this.blades.length; j++) {
        const a = this.blades[i];
        const b = this.blades[j];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d > 0.0001 && d < minBladeDist) {
          const nx = dx / d;
          const nz = dz / d;
          const overlap = (minBladeDist - d) * 0.5;
          a.x -= nx * overlap;
          a.z -= nz * overlap;
          b.x += nx * overlap;
          b.z += nz * overlap;
          const rvx = a.vx - b.vx;
          const rvz = a.vz - b.vz;
          const relN = rvx * nx + rvz * nz;
          if (relN > 0) {
            a.vx -= relN * nx;
            a.vz -= relN * nz;
            b.vx += relN * nx;
            b.vz += relN * nz;
            if (a.bounceCd <= 0) {
              a.bounceCd = 0.08;
              this.onEvent({ type: 'blade_bounce', id: a.id, x: (a.x + b.x) * 0.5, y: 0.45, z: (a.z + b.z) * 0.5 });
            }
          }
        }
      }
    }
  }

  checkBladeHits() {
    const killRadius = PLAYER_RADIUS + BLADE_RADIUS - 0.12;
    for (const p of this.players.values()) {
      if (!p.alive) continue;
      // Players who jump cleanly over a blade (p.y >= 0.82) survive!
      if (p.y >= 0.82) continue;

      for (const b of this.blades) {
        if (Math.hypot(p.x - b.x, p.z - b.z) <= killRadius) {
          this.eliminatePlayer(p, 'sawblade');
          break;
        }
      }
    }
  }

  eliminatePlayer(p, cause = 'sawblade') {
    if (!p || !p.alive) return;
    p.alive = false;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;

    let killer = null;
    if (p.lastShovedBy && p.lastShovedBy !== p.id && this.elapsed - p.lastShovedAt <= 3.5) {
      killer = this.players.get(p.lastShovedBy) || null;
      if (killer) killer.eliminations += 1;
    }

    const entry = {
      time: this.elapsed,
      cause,
      victimId: p.id,
      victimName: p.name,
      victimSlot: p.slot,
      killerId: killer ? killer.id : null,
      killerName: killer ? killer.name : null,
      killerSlot: killer ? killer.slot : null,
    };
    this.killFeed.push(entry);
    this.onEvent({ type: 'blade_kill', ...entry, x: p.x, y: p.y + 0.7, z: p.z });
    this.onEvent({ type: 'eliminated', ...entry });
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    // Periodic sawblade spawning
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      if (this.blades.length + this.telegraphs.length < this.maxBlades) {
        this.spawnTelegraph();
      }
      this.spawnTimer = this.spawnInterval;
    }

    this.updateBlades(dt);

    for (const p of this.players.values()) {
      if (p.isBot && p.alive) this.updateBot(p, dt);
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: false,
      arenaBounds: ARENA_HALF,
      shoveForce: (this.isBrutal ? 12.6 : 10.8) * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: () => ({ supported: true, groundY: 0, carryVx: 0, carryVz: 0 }),
      resolveObstacles: (pl) => this.resolveObstacles(pl),
      onEliminate: (pl) => this.eliminatePlayer(pl, 'disconnect'),
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      stepPlayerPhysics(p, dt, env);
    }

    resolvePlayerCollisions(this.players);
    this.checkBladeHits();
    this.checkRoundEnd(dt);
  }

  checkRoundEnd(dt) {
    const alive = [...this.players.values()].filter((p) => p.alive);
    const totalCount = this.players.size;

    let shouldFinish = false;
    let reason = '';

    if (totalCount >= 2 && alive.length <= 1) {
      shouldFinish = true;
      reason = alive.length === 1 ? 'LAST_SURVIVOR' : 'DRAW';
    } else if (totalCount === 1 && alive.length === 0) {
      shouldFinish = true;
      reason = 'ALL_ELIMINATED';
    } else if (this.elapsed >= MAX_ROUND_DURATION) {
      shouldFinish = true;
      reason = 'TIME_SURVIVED';
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= 1.45) {
        this.finished = true;
        const standings = [...this.players.values()].map((p) => ({
          id: p.id,
          slot: p.slot,
          name: p.name,
          isBot: p.isBot,
          alive: p.alive,
          eliminations: p.eliminations,
          survivedTime: Number(p.survivedTime.toFixed(1)),
          roundPoints: (p.alive ? 100 : Math.floor(p.survivedTime * 2)) + p.eliminations * 45,
        }));
        standings.sort((a, b) => b.roundPoints - a.roundPoints);

        this.roundResult = {
          gameType: this.gameType,
          reason,
          isDraw: reason === 'DRAW',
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
    bot.botState.rethinkTimer -= dt;

    // Evaluate nearest dangerous blade (with 0.4s lookahead)
    let closestThreat = null;
    let threatDist = Infinity;
    for (const b of this.blades) {
      const fx = b.x + b.vx * 0.35;
      const fz = b.z + b.vz * 0.35;
      const dNow = Math.hypot(b.x - bot.x, b.z - bot.z);
      const dFut = Math.hypot(fx - bot.x, fz - bot.z);
      const dEff = Math.min(dNow, dFut);
      if (dEff < threatDist) {
        threatDist = dEff;
        closestThreat = b;
      }
    }

    let mx = 0;
    let mz = 0;

    if (closestThreat && threatDist < 4.2) {
      const awayX = bot.x - closestThreat.x;
      const awayZ = bot.z - closestThreat.z;
      const d = Math.hypot(awayX, awayZ) || 1;
      // Perpendicular dodge + away vector
      const bSpeed = Math.hypot(closestThreat.vx, closestThreat.vz) || 1;
      const bdx = closestThreat.vx / bSpeed;
      const bdz = closestThreat.vz / bSpeed;
      const side = (bot.x - closestThreat.x) * -bdz + (bot.z - closestThreat.z) * bdx >= 0 ? 1 : -1;
      mx = -bdz * side * 0.85 + (awayX / d) * 0.55;
      mz = bdx * side * 0.85 + (awayZ / d) * 0.55;

      const dNow = Math.hypot(closestThreat.x - bot.x, closestThreat.z - bot.z);
      const approaching = (bot.x - closestThreat.x) * closestThreat.vx + (bot.z - closestThreat.z) * closestThreat.vz > 0;
      if (dNow < 2.0 && approaching && bot.grounded) {
        bot.input.jump = true;
      } else if (dNow < 1.55 && approaching && bot.dashCd <= 0) {
        bot.input.dash = true;
      }
    } else if (bot.botState.rethinkTimer <= 0) {
      bot.botState.rethinkTimer = 0.55 + Math.random() * 0.35;
      const ang = Math.random() * Math.PI * 2;
      bot.botState.targetX = Math.cos(ang) * 4.4;
      bot.botState.targetZ = Math.sin(ang) * 4.4;
    }

    if (!closestThreat || threatDist >= 4.2) {
      const dx = bot.botState.targetX - bot.x;
      const dz = bot.botState.targetZ - bot.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.35) {
        mx = dx / d;
        mz = dz / d;
      }
    }

    // Avoid hugging outer walls or central pillar
    if (Math.abs(bot.x) > 5.8) mx -= Math.sign(bot.x) * 0.85;
    if (Math.abs(bot.z) > 5.8) mz -= Math.sign(bot.z) * 0.85;
    const pDist = Math.hypot(bot.x, bot.z);
    if (pDist < PILLAR_RADIUS + 1.35 && pDist > 0.01) {
      mx += (bot.x / pDist) * 1.1;
      mz += (bot.z / pDist) * 1.1;
    }

    const mag = Math.hypot(mx, mz);
    bot.input.moveX = mag > 0.05 ? mx / mag : 0;
    bot.input.moveZ = mag > 0.05 ? mz / mag : 0;

    // Opportunistic shove against nearby rivals
    if (bot.shoveCd <= 0) {
      for (const other of this.players.values()) {
        if (other.id === bot.id || !other.alive) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < 1.85 && Math.random() < 0.04) {
          bot.yaw = Math.atan2(other.x - bot.x, other.z - bot.z);
          bot.input.shove = true;
          break;
        }
      }
    }
  }

  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) players.push(serializePlayerSnapshot(p));

    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Number(Math.max(0, MAX_ROUND_DURATION - this.elapsed).toFixed(1)),
      bladeCount: this.blades.length,
      maxBlades: this.maxBlades,
      arenaHalf: ARENA_HALF,
      pillarRadius: PILLAR_RADIUS,
      players,
      blades: this.blades.map((b) => ({
        id: b.id,
        x: Number(b.x.toFixed(2)),
        z: Number(b.z.toFixed(2)),
        vx: Number(b.vx.toFixed(2)),
        vz: Number(b.vz.toFixed(2)),
        spin: Number(b.spin.toFixed(2)),
      })),
      telegraphs: this.telegraphs.map((t) => ({
        id: t.id,
        x: t.x,
        z: t.z,
        dirX: t.dirX,
        dirZ: t.dirZ,
        progress: Number(clamp(1 - t.timer / Math.max(t.duration, 0.1), 0, 1).toFixed(2)),
      })),
    };
  }
}

module.exports = {
  DeadlyRicochetSim,
  ARENA_HALF,
  PILLAR_RADIUS,
  BLADE_RADIUS,
  MAX_ROUND_DURATION,
};
