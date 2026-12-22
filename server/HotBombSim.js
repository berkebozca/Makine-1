// Authoritative 5-Player "BOMBA SENDE" (Hot Bomb Tag Elimination) Simulation
// Powered by shared PlayerPhysics controller (unified facing, jump onto crates/catwalk, dash, shove).

const {
  PLAYER_RADIUS,
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const ARENA_RADIUS = 8.4;

// Jumpable industrial steel crates & central elevated catwalk inside the enclosed chamber
const OBSTACLES = [
  { id: 'center', x: 0, z: 0, halfW: 1.75, halfD: 1.75, height: 1.05 },
  { id: 'c1', x: -4.2, z: -3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
  { id: 'c2', x: 4.2, z: -3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
  { id: 'c3', x: -4.2, z: 3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
  { id: 'c4', x: 4.2, z: 3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
];

class HotBombSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'hot_bomb';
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

    this.bombHolderId = null;
    this.bombFuse = 0;
    this.bombMaxFuse = 11.5;
    this.bombWave = 0;
    this.bombRespawnTimer = 1.2;
    this.swapCooldown = 0;
    this.lastPassedBy = null;
    this.tickSoundTimer = 0;

    this.players = new Map();
    const count = participants.length;
    participants.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(count, 1);
      const sx = Math.cos(angle) * 5.6;
      const sz = Math.sin(angle) * 5.6;
      this.players.set(p.id, createPlayerState(p, sx, 0, sz, Math.atan2(-sx, -sz)));
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  assignNewBomb() {
    const alive = [...this.players.values()].filter((p) => p.alive);
    if (alive.length < 2 && this.players.size >= 2) return;
    if (alive.length === 0) return;

    this.bombWave += 1;
    const chosen = alive[Math.floor(Math.random() * alive.length)];
    this.bombHolderId = chosen.id;
    const baseFuse = this.isBrutal ? 9.5 : 12.0;
    this.bombMaxFuse = Math.max(6.8, baseFuse - (this.bombWave - 1) * 0.9);
    this.bombFuse = this.bombMaxFuse;
    this.swapCooldown = 0.65;
    this.lastPassedBy = null;
    this.tickSoundTimer = 0.45;

    this.onEvent({
      type: 'bomb_assigned',
      holderId: chosen.id,
      holderName: chosen.name,
      fuse: this.bombFuse,
    });
  }

  transferBomb(fromPlayer, toPlayer) {
    if (this.swapCooldown > 0) return false;
    if (!fromPlayer || !toPlayer || !fromPlayer.alive || !toPlayer.alive) return false;
    if (this.bombHolderId !== fromPlayer.id) return false;

    this.bombHolderId = toPlayer.id;
    this.lastPassedBy = fromPlayer.id;
    this.swapCooldown = 0.72;

    // Slight celebratory separation pop so players don't stay glued
    const dx = toPlayer.x - fromPlayer.x;
    const dz = toPlayer.z - fromPlayer.z;
    const d = Math.hypot(dx, dz) || 1;
    toPlayer.vx += (dx / d) * 3.8;
    toPlayer.vz += (dz / d) * 3.8;

    this.onEvent({
      type: 'bomb_pass',
      fromId: fromPlayer.id,
      fromName: fromPlayer.name,
      toId: toPlayer.id,
      toName: toPlayer.name,
      x: (fromPlayer.x + toPlayer.x) * 0.5,
      y: Math.max(fromPlayer.y, toPlayer.y) + 1.1,
      z: (fromPlayer.z + toPlayer.z) * 0.5,
    });
    return true;
  }

  detonateBomb() {
    const victim = this.players.get(this.bombHolderId);
    this.bombHolderId = null;
    this.bombFuse = 0;

    if (!victim || !victim.alive) {
      this.bombRespawnTimer = 1.6;
      return;
    }

    victim.alive = false;
    let killer = null;
    if (this.lastPassedBy && this.lastPassedBy !== victim.id) {
      killer = this.players.get(this.lastPassedBy) || null;
      if (killer) killer.eliminations += 1;
    }

    // Blast wave pushes nearby surviving players dramatically
    for (const other of this.players.values()) {
      if (!other.alive) continue;
      const dx = other.x - victim.x;
      const dz = other.z - victim.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.01 && dist < 5.2) {
        const push = (1 - dist / 5.2) * 10.5;
        other.vx += (dx / dist) * push;
        other.vz += (dz / dist) * push;
        if (other.grounded) {
          other.vy = 4.2;
          other.grounded = false;
        }
      }
    }

    this.onEvent({
      type: 'bomb_explode',
      victimId: victim.id,
      victimName: victim.name,
      x: victim.x,
      y: victim.y + 0.9,
      z: victim.z,
    });

    const entry = {
      time: this.elapsed,
      victimId: victim.id,
      victimName: victim.name,
      victimSlot: victim.slot,
      killerId: killer ? killer.id : null,
      killerName: killer ? killer.name : null,
      killerSlot: killer ? killer.slot : null,
      bombKill: true,
    };
    this.killFeed.push(entry);
    this.onEvent({ type: 'eliminated', ...entry });

    this.bombRespawnTimer = 1.9;
  }

  getGroundSupport(x, z, prevY) {
    let groundY = 0;
    const pad = 0.22;
    for (const ob of OBSTACLES) {
      if (Math.abs(x - ob.x) <= ob.halfW + pad && Math.abs(z - ob.z) <= ob.halfD + pad) {
        if (prevY >= ob.height - 0.34) {
          groundY = Math.max(groundY, ob.height);
        }
      }
    }
    return { supported: true, groundY, carryVx: 0, carryVz: 0 };
  }

  resolveObstacles(p) {
    // Circular outer concrete barrier wall
    const distFromCenter = Math.hypot(p.x, p.z);
    const maxR = ARENA_RADIUS - PLAYER_RADIUS;
    if (distFromCenter > maxR) {
      const nx = p.x / distFromCenter;
      const nz = p.z / distFromCenter;
      p.x = nx * maxR;
      p.z = nz * maxR;
      const vn = p.vx * nx + p.vz * nz;
      if (vn > 0) {
        p.vx -= nx * vn * 1.2;
        p.vz -= nz * vn * 1.2;
      }
    }

    // Horizontal solid collision against crates/catwalk ONLY when player feet are below crate top
    for (const ob of OBSTACLES) {
      if (p.y >= ob.height - 0.28) continue;
      const halfX = ob.halfW + PLAYER_RADIUS;
      const halfZ = ob.halfD + PLAYER_RADIUS;
      const dx = p.x - ob.x;
      const dz = p.z - ob.z;
      if (Math.abs(dx) < halfX && Math.abs(dz) < halfZ) {
        const penX = halfX - Math.abs(dx);
        const penZ = halfZ - Math.abs(dz);
        if (penX < penZ) {
          p.x += dx >= 0 ? penX : -penX;
          p.vx = 0;
        } else {
          p.z += dz >= 0 ? penZ : -penZ;
          p.vz = 0;
        }
      }
    }
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;
    if (this.swapCooldown > 0) this.swapCooldown = Math.max(0, this.swapCooldown - dt);

    // Bomb timer / respawn director
    const aliveCount = [...this.players.values()].filter((p) => p.alive).length;
    if (!this.bombHolderId) {
      if ((this.players.size >= 2 && aliveCount >= 2) || (this.players.size === 1 && aliveCount === 1)) {
        this.bombRespawnTimer -= dt;
        if (this.bombRespawnTimer <= 0) this.assignNewBomb();
      }
    } else {
      const holder = this.players.get(this.bombHolderId);
      if (!holder || !holder.alive) {
        this.bombHolderId = null;
        this.bombRespawnTimer = 1.4;
      } else {
        this.bombFuse -= dt;
        // Accelerating ticking sound cues!
        this.tickSoundTimer -= dt;
        const urgency = clamp(1 - this.bombFuse / Math.max(this.bombMaxFuse, 1), 0, 1);
        if (this.tickSoundTimer <= 0 && this.bombFuse > 0) {
          this.tickSoundTimer = Math.max(0.11, 0.58 - urgency * 0.45);
          this.onEvent({ type: 'bomb_tick', urgency: Number(urgency.toFixed(2)), fuse: Number(this.bombFuse.toFixed(1)) });
        }
        if (this.bombFuse <= 0) {
          this.detonateBomb();
        }
      }
    }

    // Carrier gets +16% speed boost so tagging is exciting!
    for (const p of this.players.values()) {
      p.speedMult = p.id === this.bombHolderId ? 1.16 : 1.0;
      if (p.isBot && p.alive) this.updateBot(p, dt);
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: false,
      arenaBounds: ARENA_RADIUS,
      shoveForce: (this.isBrutal ? 12.2 : 10.2) * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: (x, z, prevY) => this.getGroundSupport(x, z, prevY),
      resolveObstacles: (pl) => this.resolveObstacles(pl),
      onShoveHit: (attacker, victim) => {
        if (this.bombHolderId === attacker.id) {
          this.transferBomb(attacker, victim);
        }
      },
      onEliminate: () => {},
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      stepPlayerPhysics(p, dt, env);
    }

    // Contact-based bomb transfer (checks both solid collision AND slightly generous tag distance!)
    resolvePlayerCollisions(this.players, (a, b) => {
      if (this.bombHolderId === a.id) this.transferBomb(a, b);
      else if (this.bombHolderId === b.id) this.transferBomb(b, a);
    });

    if (this.bombHolderId && this.swapCooldown <= 0) {
      const holder = this.players.get(this.bombHolderId);
      if (holder && holder.alive) {
        for (const other of this.players.values()) {
          if (other.id === holder.id || !other.alive) continue;
          const dist = Math.hypot(other.x - holder.x, other.z - holder.z);
          if (dist < 1.24 && Math.abs(other.y - holder.y) < 1.25) {
            if (this.transferBomb(holder, other)) break;
          }
        }
      }
    }

    this.checkRoundEnd(dt);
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
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= 1.5) {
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
    const isCarrier = this.bombHolderId === bot.id;
    const carrier = this.bombHolderId ? this.players.get(this.bombHolderId) : null;

    if (isCarrier) {
      // Hunt nearest alive victim aggressively!
      let nearest = null;
      let minD = 1e9;
      for (const other of this.players.values()) {
        if (other.id === bot.id || !other.alive) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < minD) {
          minD = d;
          nearest = other;
        }
      }
      if (nearest) {
        const dx = nearest.x - bot.x;
        const dz = nearest.z - bot.z;
        const d = Math.hypot(dx, dz) || 1;
        bot.input.moveX = dx / d;
        bot.input.moveZ = dz / d;
        if (nearest.y > bot.y + 0.45 && d < 2.6 && bot.grounded) bot.input.jump = true;
        if (d > 2.0 && d < 4.5 && bot.dashCd <= 0 && this.swapCooldown <= 0) bot.input.dash = true;
        if (d < 1.8 && bot.shoveCd <= 0 && this.swapCooldown <= 0) bot.input.shove = true;
      }
    } else if (carrier && carrier.alive) {
      // Flee away from the bomb carrier, weaving around arena center & jumping onto crates!
      const awayX = bot.x - carrier.x;
      const awayZ = bot.z - carrier.z;
      const d = Math.hypot(awayX, awayZ) || 1;
      // Blend away vector with tangential circling so bots don't get stuck against the outer wall
      const wallPullX = -bot.x * 0.24;
      const wallPullZ = -bot.z * 0.24;
      const tangDir = bot.slot % 2 === 0 ? 1 : -1;
      const tx = (-awayZ / d) * tangDir * 0.48;
      const tz = (awayX / d) * tangDir * 0.48;

      let mx = awayX / d + tx + wallPullX;
      let mz = awayZ / d + tz + wallPullZ;
      const mag = Math.hypot(mx, mz) || 1;
      bot.input.moveX = mx / mag;
      bot.input.moveZ = mz / mag;

      // Shove carrier away if they get dangerously close!
      if (d < 1.95 && bot.shoveCd <= 0 && this.swapCooldown <= 0) {
        bot.yaw = Math.atan2(carrier.x - bot.x, carrier.z - bot.z);
        bot.input.shove = true;
      }
      if (d < 3.0 && bot.dashCd <= 0) bot.input.dash = true;
      if (bot.grounded && Math.random() < 0.025) bot.input.jump = true;
    } else {
      // Wander while waiting for next bomb wave
      if (bot.botState.rethinkTimer <= 0) {
        bot.botState.rethinkTimer = 0.7;
        const a = Math.random() * Math.PI * 2;
        bot.botState.targetX = Math.cos(a) * 4.5;
        bot.botState.targetZ = Math.sin(a) * 4.5;
      }
      const dx = bot.botState.targetX - bot.x;
      const dz = bot.botState.targetZ - bot.z;
      const d = Math.hypot(dx, dz);
      bot.input.moveX = d > 0.3 ? dx / d : 0;
      bot.input.moveZ = d > 0.3 ? dz / d : 0;
    }
  }

  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push(serializePlayerSnapshot(p, { hasBomb: p.id === this.bombHolderId }));
    }

    const holder = this.bombHolderId ? this.players.get(this.bombHolderId) : null;
    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      bombHolderId: this.bombHolderId,
      bombHolderName: holder ? holder.name : null,
      bombFuse: Number(Math.max(0, this.bombFuse).toFixed(1)),
      bombMaxFuse: Number(this.bombMaxFuse.toFixed(1)),
      bombWave: this.bombWave,
      obstacles: OBSTACLES,
      arenaRadius: ARENA_RADIUS,
      players,
    };
  }
}

module.exports = { HotBombSim, OBSTACLES, ARENA_RADIUS };
