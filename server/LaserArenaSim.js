// Authoritative 5-Player "LAZER ARENASI" (Laser Arena) Simulation Engine
// Circular industrial chamber with escalating random laser patterns every 10 seconds.
// Low beams & rings can be jumped over (Space); tall beams, crosses, chords & snipers must be dodged.
// If 2+ players survive to 90 seconds, the round ends in TIME_SURVIVED.

const {
  PLAYER_RADIUS,
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const ARENA_RADIUS = 9.0;
const HUB_RADIUS = 0.65;
const MAX_ROUND_DURATION = 90.0;
const TIER_INTERVAL = 10.0;
const JUMP_CLEAR_HEIGHT = 0.78;
const BEAM_HIT_RADIUS = 0.24;
const SNIPER_HIT_RADIUS = 0.30;
const RING_HIT_HALF_WIDTH = 0.48;
const LASER_PATTERNS = ['sweeper', 'chord', 'ring', 'cross', 'sniper'];

function pointToSegmentDist(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const abLenSq = abx * abx + abz * abz;
  if (abLenSq <= 1e-8) return Math.hypot(px - ax, pz - az);
  const t = clamp(((px - ax) * abx + (pz - az) * abz) / abLenSq, 0, 1);
  return Math.hypot(px - (ax + abx * t), pz - (az + abz * t));
}

function getUnlockedPatterns(tier) {
  const pool = ['sweeper', 'chord'];
  if (tier >= 2) pool.push('ring');
  if (tier >= 3) pool.push('cross');
  if (tier >= 4) pool.push('sniper');
  return pool;
}

function computeTierParams(tier, isBrutal) {
  const speedMult = Number((Math.min(2.25, 1.0 + (tier - 1) * 0.16) * (isBrutal ? 1.15 : 1.0)).toFixed(3));
  const telegraphDur = Number(Math.max(0.75, (isBrutal ? 1.15 : 1.32) - (tier - 1) * 0.08).toFixed(3));
  const waveInterval = Number(Math.max(1.35, (isBrutal ? 2.4 : 2.9) - (tier - 1) * 0.22).toFixed(3));
  return { speedMult, telegraphDur, waveInterval };
}

function buildLineAcrossCircle(px, pz, dirX, dirZ, radius) {
  // Intersect ray (px, pz) + t*(dirX, dirZ) with circle x^2 + z^2 = radius^2
  const len = Math.hypot(dirX, dirZ) || 1;
  const dx = dirX / len;
  const dz = dirZ / len;
  const b = 2 * (px * dx + pz * dz);
  const c = px * px + pz * pz - radius * radius;
  const disc = Math.max(0, b * b - 4 * c);
  const sqrtD = Math.sqrt(disc);
  const t1 = (-b - sqrtD) / 2;
  const t2 = (-b + sqrtD) / 2;
  return {
    ax: px + dx * t1,
    az: pz + dz * t1,
    bx: px + dx * t2,
    bz: pz + dz * t2,
  };
}

class LaserArenaSim {
  constructor(participants, rules = {}, onEvent) {
    this.gameType = 'laser_arena';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.isBrutal = this.rules.difficulty === 'brutal';
    this.onEvent = onEvent || (() => {});

    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.pendingEndReason = null;
    this.roundResult = null;
    this.killFeed = [];

    this.tier = 1;
    const initParams = computeTierParams(1, this.isBrutal);
    this.speedMult = initParams.speedMult;
    this.telegraphDur = initParams.telegraphDur;
    this.waveInterval = initParams.waveInterval;
    this.waveTimer = 0.85; // First telegraph arrives promptly

    this.lasers = [];
    this.rings = [];
    this.nextHazardId = 1;

    this.players = new Map();
    const count = participants.length;
    participants.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(count, 1);
      const sx = Math.cos(angle) * 5.2;
      const sz = Math.sin(angle) * 5.2;
      this.players.set(p.id, createPlayerState(p, sx, 0, sz, Math.atan2(-sx, -sz)));
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  getUnlockedPatterns() {
    return getUnlockedPatterns(this.tier);
  }

  resolveObstacles(p) {
    const dist = Math.hypot(p.x, p.z);
    // Keep players inside circular arena wall
    const maxR = ARENA_RADIUS - PLAYER_RADIUS;
    if (dist > maxR && dist > 1e-6) {
      const nx = p.x / dist;
      const nz = p.z / dist;
      p.x = nx * maxR;
      p.z = nz * maxR;
      const outward = p.vx * nx + p.vz * nz;
      if (outward > 0) {
        p.vx -= nx * outward * 1.25;
        p.vz -= nz * outward * 1.25;
      }
    }
    // Keep players outside central emitter hub pylon
    const minR = HUB_RADIUS + PLAYER_RADIUS;
    if (dist < minR) {
      const nx = dist > 1e-6 ? p.x / dist : 1;
      const nz = dist > 1e-6 ? p.z / dist : 0;
      p.x = nx * minR;
      p.z = nz * minR;
      const inward = p.vx * nx + p.vz * nz;
      if (inward < 0) {
        p.vx -= nx * inward * 1.25;
        p.vz -= nz * inward * 1.25;
      }
    }
  }

  spawnPattern(forcedPattern = null) {
    const pool = this.getUnlockedPatterns();
    const pattern = forcedPattern && LASER_PATTERNS.includes(forcedPattern)
      ? forcedPattern
      : pool[Math.floor(Math.random() * pool.length)];

    const teleDur = this.telegraphDur;
    const speed = this.speedMult;
    const groupId = this.nextHazardId++;

    if (pattern === 'sweeper') {
      const double = this.tier >= 3;
      const startAngle = Math.random() * Math.PI * 2;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const armCount = double ? 2 : 1;
      const rotSpeed = dir * 0.95 * speed;
      const activeDur = 3.6;

      for (let i = 0; i < armCount; i++) {
        const ang = startAngle + i * Math.PI;
        const ax = Math.cos(ang) * HUB_RADIUS;
        const az = Math.sin(ang) * HUB_RADIUS;
        const bx = Math.cos(ang) * ARENA_RADIUS;
        const bz = Math.sin(ang) * ARENA_RADIUS;
        this.lasers.push({
          id: this.nextHazardId++,
          groupId,
          pattern: 'sweeper',
          state: 'telegraph',
          timer: teleDur,
          duration: teleDur,
          activeDur,
          angle: ang,
          rotSpeed,
          ax, az, bx, bz,
          y: 0.45,
          radius: BEAM_HIT_RADIUS,
          jumpable: true,
          isSniper: false,
          double,
        });
      }
      this.onEvent({ type: 'laser_warn', pattern: 'sweeper', groupId, jumpable: true, double });
      return { pattern: 'sweeper', groupId, double };
    }

    if (pattern === 'chord') {
      const count = this.tier >= 4 ? 4 : this.tier >= 3 ? 3 : 2;
      const activeDur = 0.85;
      for (let i = 0; i < count; i++) {
        const a1 = Math.random() * Math.PI * 2;
        const sep = 1.15 + Math.random() * (Math.PI * 2 - 2.3);
        const a2 = a1 + sep;
        const ax = Math.cos(a1) * ARENA_RADIUS;
        const az = Math.sin(a1) * ARENA_RADIUS;
        const bx = Math.cos(a2) * ARENA_RADIUS;
        const bz = Math.sin(a2) * ARENA_RADIUS;
        this.lasers.push({
          id: this.nextHazardId++,
          groupId,
          pattern: 'chord',
          state: 'telegraph',
          timer: teleDur,
          duration: teleDur,
          activeDur,
          ax, az, bx, bz,
          y: 1.0,
          radius: BEAM_HIT_RADIUS,
          jumpable: false,
          isSniper: false,
        });
      }
      this.onEvent({ type: 'laser_warn', pattern: 'chord', groupId, jumpable: false, count });
      return { pattern: 'chord', groupId, count };
    }

    if (pattern === 'ring') {
      const direction = Math.random() < 0.5 ? 'expand' : 'contract';
      const startRadius = direction === 'expand' ? 0.7 : ARENA_RADIUS - 0.1;
      const ringSpeed = 4.2 * speed;
      const ring = {
        id: this.nextHazardId++,
        groupId,
        pattern: 'ring',
        state: 'telegraph',
        timer: teleDur,
        duration: teleDur,
        direction,
        radius: startRadius,
        startRadius,
        speed: ringSpeed,
        y: 0.42,
        halfWidth: RING_HIT_HALF_WIDTH,
        jumpable: true,
      };
      this.rings.push(ring);
      this.onEvent({ type: 'laser_warn', pattern: 'ring', groupId, jumpable: true, direction });
      return { pattern: 'ring', groupId, direction };
    }

    if (pattern === 'cross') {
      const diameters = this.tier >= 5 ? 3 : 2;
      const baseAngle = Math.random() * Math.PI * 2;
      const dir = Math.random() < 0.5 ? 1 : -1;
      const rotSpeed = this.tier >= 4 ? dir * 0.45 * speed : 0;
      const activeDur = 1.35;
      const totalArms = diameters * 2;

      for (let i = 0; i < totalArms; i++) {
        const ang = baseAngle + (i * Math.PI) / diameters;
        const ax = Math.cos(ang) * HUB_RADIUS;
        const az = Math.sin(ang) * HUB_RADIUS;
        const bx = Math.cos(ang) * ARENA_RADIUS;
        const bz = Math.sin(ang) * ARENA_RADIUS;
        this.lasers.push({
          id: this.nextHazardId++,
          groupId,
          pattern: 'cross',
          state: 'telegraph',
          timer: teleDur,
          duration: teleDur,
          activeDur,
          angle: ang,
          rotSpeed,
          ax, az, bx, bz,
          y: 1.0,
          radius: BEAM_HIT_RADIUS,
          jumpable: false,
          isSniper: false,
          diameters,
        });
      }
      this.onEvent({ type: 'laser_warn', pattern: 'cross', groupId, jumpable: false, diameters });
      return { pattern: 'cross', groupId, diameters };
    }

    // pattern === 'sniper'
    const alive = [...this.players.values()].filter((p) => p.alive);
    const desiredTargets = this.tier >= 5 && alive.length >= 2 ? 2 : 1;
    const shuffled = alive.slice().sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, desiredTargets);
    const activeDur = 0.65;

    for (let i = 0; i < desiredTargets; i++) {
      const target = chosen[i] || null;
      const originAng = Math.random() * Math.PI * 2;
      const ox = Math.cos(originAng) * ARENA_RADIUS;
      const oz = Math.sin(originAng) * ARENA_RADIUS;
      const tx = target ? target.x : 0;
      const tz = target ? target.z : 0;
      const seg = buildLineAcrossCircle(ox, oz, tx - ox, tz - oz, ARENA_RADIUS);
      this.lasers.push({
        id: this.nextHazardId++,
        groupId,
        pattern: 'sniper',
        state: 'telegraph',
        timer: teleDur,
        duration: teleDur,
        activeDur,
        originX: ox,
        originZ: oz,
        targetId: target ? target.id : null,
        locked: false,
        ax: seg.ax, az: seg.az, bx: seg.bx, bz: seg.bz,
        y: 1.05,
        radius: SNIPER_HIT_RADIUS,
        jumpable: false,
        isSniper: true,
      });
    }
    this.onEvent({ type: 'laser_warn', pattern: 'sniper', groupId, jumpable: false, count: desiredTargets });
    return { pattern: 'sniper', groupId, count: desiredTargets };
  }

  eliminatePlayer(p, cause = 'laser') {
    if (!p || !p.alive) return;
    p.alive = false;
    p.falling = false;
    p.survivedTime = this.elapsed;

    let killer = null;
    if (p.lastShovedBy && this.elapsed - p.lastShovedAt <= 3.5) {
      const cand = this.players.get(p.lastShovedBy);
      if (cand && cand.id !== p.id) {
        killer = cand;
        killer.eliminations += 1;
      }
    }

    const ev = {
      type: 'eliminated',
      id: p.id,
      victimName: p.name,
      killerId: killer ? killer.id : null,
      killerName: killer ? killer.name : null,
      cause,
      survivedTime: Number(this.elapsed.toFixed(1)),
    };
    this.killFeed.push(ev);
    if (cause === 'laser') {
      this.onEvent({
        type: 'laser_kill',
        victimId: p.id,
        victimName: p.name,
        killerId: killer ? killer.id : null,
        killerName: killer ? killer.name : null,
        x: p.x,
        y: p.y + 0.7,
        z: p.z,
      });
    }
    this.onEvent(ev);
  }

  updateBot(bot, dt) {
    if (!bot.alive) return;
    const bs = bot.botState;
    bs.rethinkTimer -= dt;

    let avoidX = 0;
    let avoidZ = 0;
    let wantJump = false;

    // Avoid active or soon-firing lasers
    for (const l of this.lasers) {
      const dist = pointToSegmentDist(bot.x, bot.z, l.ax, l.az, l.bx, l.bz);
      const dangerDist = l.state === 'active' ? 1.85 : 1.45;
      if (dist < dangerDist) {
        if (l.jumpable && l.state === 'active' && dist < 1.2 && bot.grounded) {
          wantJump = true;
        } else {
          // Move perpendicular away from segment
          const abx = l.bx - l.ax;
          const abz = l.bz - l.az;
          const lenSq = abx * abx + abz * abz || 1;
          const t = clamp(((bot.x - l.ax) * abx + (bot.z - l.az) * abz) / lenSq, 0, 1);
          const cx = l.ax + abx * t;
          const cz = l.az + abz * t;
          const dx = bot.x - cx;
          const dz = bot.z - cz;
          const d = Math.hypot(dx, dz) || 1;
          const w = l.state === 'active' ? 2.6 : 1.3;
          avoidX += (dx / d) * w;
          avoidZ += (dz / d) * w;
        }
      }
    }

    // Jump over approaching rings
    const botR = Math.hypot(bot.x, bot.z);
    for (const ring of this.rings) {
      if (ring.state !== 'active') continue;
      const rDiff = botR - ring.radius;
      const approaching =
        (ring.direction === 'expand' && rDiff > 0 && rDiff < 1.35) ||
        (ring.direction === 'contract' && rDiff < 0 && rDiff > -1.35);
      if (approaching && bot.grounded) {
        wantJump = true;
      }
    }

    // Keep comfortably inside arena & outside center hub
    if (botR > ARENA_RADIUS - 1.6) {
      avoidX -= (bot.x / Math.max(0.1, botR)) * 2.2;
      avoidZ -= (bot.z / Math.max(0.1, botR)) * 2.2;
    } else if (botR < HUB_RADIUS + 1.4) {
      const rx = botR > 0.05 ? bot.x / botR : 1;
      const rz = botR > 0.05 ? bot.z / botR : 0;
      avoidX += rx * 2.2;
      avoidZ += rz * 2.2;
    }

    if (bs.rethinkTimer <= 0) {
      bs.rethinkTimer = 0.45 + Math.random() * 0.55;
      const ang = Math.random() * Math.PI * 2;
      const r = 2.6 + Math.random() * 4.2;
      bs.targetX = Math.cos(ang) * r;
      bs.targetZ = Math.sin(ang) * r;
    }

    let dx = bs.targetX - bot.x + avoidX * 2.6;
    let dz = bs.targetZ - bot.z + avoidZ * 2.6;
    const mag = Math.hypot(dx, dz);
    if (mag > 0.25) {
      bot.input.moveX = dx / mag;
      bot.input.moveZ = dz / mag;
    } else {
      bot.input.moveX = 0;
      bot.input.moveZ = 0;
    }

    bot.input.jump = wantJump;
    bot.input.dash = Math.hypot(avoidX, avoidZ) > 2.0 && bot.dashCd <= 0 && Math.random() < 0.06;
    bot.input.shove = false;

    if (bot.shoveCd <= 0) {
      for (const other of this.players.values()) {
        if (!other.alive || other.id === bot.id) continue;
        if (Math.hypot(other.x - bot.x, other.z - bot.z) < 1.55 && Math.random() < 0.08 * bs.aggression) {
          bot.input.shove = true;
          break;
        }
      }
    }
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    // 10-second tier escalation
    const newTier = Math.floor(this.elapsed / TIER_INTERVAL) + 1;
    if (newTier > this.tier) {
      this.tier = newTier;
      const params = computeTierParams(this.tier, this.isBrutal);
      this.speedMult = params.speedMult;
      this.telegraphDur = params.telegraphDur;
      this.waveInterval = params.waveInterval;
      this.onEvent({
        type: 'laser_tier_up',
        tier: this.tier,
        speedMult: this.speedMult,
        patterns: this.getUnlockedPatterns(),
      });
    }

    // Spawn waves
    this.waveTimer -= dt;
    if (this.waveTimer <= 0 && this.elapsed < MAX_ROUND_DURATION - 0.5) {
      this.waveTimer = this.waveInterval;
      this.spawnPattern();
      if (this.tier >= 5 && Math.random() < 0.35) {
        this.spawnPattern();
      }
    }

    // Step player physics
    const env = {
      elapsed: this.elapsed,
      hasAbyss: false,
      arenaBounds: ARENA_RADIUS,
      shoveForce: 10.6 * this.rules.shovePower,
      getGroundSupport: () => ({ supported: true, groundY: 0, carryVx: 0, carryVz: 0 }),
      resolveObstacles: (p) => this.resolveObstacles(p),
      onEliminate: (p) => this.eliminatePlayer(p, 'laser'),
      onEvent: this.onEvent,
      allPlayers: this.players,
    };

    for (const p of this.players.values()) {
      if (p.isBot && p.alive) this.updateBot(p, dt);
      stepPlayerPhysics(p, dt, env);
    }
    resolvePlayerCollisions(this.players);

    // Track fired groups so laser_fire emits once per wave/group transition
    const firedGroups = new Set();

    // Update beam lasers
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      if (l.state === 'telegraph') {
        l.timer -= dt;
        // Sniper tracks target for first 60% of telegraph, then locks for final 40%
        if (l.isSniper && !l.locked) {
          const elapsedTele = l.duration - l.timer;
          if (elapsedTele < l.duration * 0.6) {
            const target = l.targetId ? this.players.get(l.targetId) : null;
            if (target && target.alive) {
              const seg = buildLineAcrossCircle(l.originX, l.originZ, target.x - l.originX, target.z - l.originZ, ARENA_RADIUS);
              l.ax = seg.ax;
              l.az = seg.az;
              l.bx = seg.bx;
              l.bz = seg.bz;
            }
          } else {
            l.locked = true;
          }
        }
        if (l.timer <= 0) {
          l.state = 'active';
          l.timer = l.activeDur;
          l.duration = l.activeDur;
          if (!firedGroups.has(l.groupId)) {
            firedGroups.add(l.groupId);
            this.onEvent({ type: 'laser_fire', pattern: l.pattern, groupId: l.groupId });
          }
        }
      } else {
        l.timer -= dt;
        if (l.rotSpeed) {
          l.angle += l.rotSpeed * dt;
          l.ax = Math.cos(l.angle) * HUB_RADIUS;
          l.az = Math.sin(l.angle) * HUB_RADIUS;
          l.bx = Math.cos(l.angle) * ARENA_RADIUS;
          l.bz = Math.sin(l.angle) * ARENA_RADIUS;
        }
        // Lethal collision check against alive players
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (l.jumpable && p.y >= JUMP_CLEAR_HEIGHT) continue;
          const dist = pointToSegmentDist(p.x, p.z, l.ax, l.az, l.bx, l.bz);
          if (dist <= PLAYER_RADIUS + l.radius) {
            this.eliminatePlayer(p, 'laser');
          }
        }
        if (l.timer <= 0) {
          this.lasers.splice(i, 1);
        }
      }
    }

    // Update shockwave laser rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      if (ring.state === 'telegraph') {
        ring.timer -= dt;
        if (ring.timer <= 0) {
          ring.state = 'active';
          if (!firedGroups.has(ring.groupId)) {
            firedGroups.add(ring.groupId);
            this.onEvent({ type: 'laser_fire', pattern: 'ring', groupId: ring.groupId });
          }
        }
      } else {
        if (ring.direction === 'expand') {
          ring.radius += ring.speed * dt;
        } else {
          ring.radius -= ring.speed * dt;
        }
        // Lethal hit band (jumpable)
        for (const p of this.players.values()) {
          if (!p.alive) continue;
          if (ring.jumpable && p.y >= JUMP_CLEAR_HEIGHT) continue;
          const pr = Math.hypot(p.x, p.z);
          if (Math.abs(pr - ring.radius) <= ring.halfWidth) {
            this.eliminatePlayer(p, 'laser');
          }
        }
        if (
          (ring.direction === 'expand' && ring.radius > ARENA_RADIUS + 0.15) ||
          (ring.direction === 'contract' && ring.radius < 0.45)
        ) {
          this.rings.splice(i, 1);
        }
      }
    }

    // Win conditions
    const alive = [...this.players.values()].filter((p) => p.alive);
    const totalCount = this.players.size;

    if (this.elapsed >= MAX_ROUND_DURATION) {
      this.finishRound(alive.length === 1 ? 'LAST_SURVIVOR' : alive.length >= 2 ? 'TIME_SURVIVED' : 'ALL_ELIMINATED');
      return;
    }

    const terminalReason =
      totalCount >= 2 && alive.length === 1
        ? 'LAST_SURVIVOR'
        : alive.length === 0
        ? totalCount >= 2
          ? 'DRAW'
          : 'ALL_ELIMINATED'
        : null;

    if (terminalReason) {
      if (this.finishDelay <= 0) {
        this.finishDelay = 1.15;
        this.pendingEndReason = terminalReason;
      } else {
        this.finishDelay -= dt;
        if (this.finishDelay <= 0) {
          const finalAlive = [...this.players.values()].filter((p) => p.alive);
          const finalReason =
            totalCount >= 2 && finalAlive.length === 1
              ? 'LAST_SURVIVOR'
              : finalAlive.length === 0
              ? totalCount >= 2
                ? 'DRAW'
                : 'ALL_ELIMINATED'
              : this.pendingEndReason;
          this.finishRound(finalReason);
        }
      }
    } else {
      this.finishDelay = 0;
      this.pendingEndReason = null;
    }
  }

  finishRound(reason) {
    if (this.finished) return;
    this.finished = true;

    const all = [...this.players.values()].sort((a, b) => {
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      if (b.survivedTime !== a.survivedTime) return b.survivedTime - a.survivedTime;
      return b.eliminations - a.eliminations;
    });

    const standings = all.map((p, idx) => {
      const rankBonus = p.alive ? 100 : Math.max(10, 80 - idx * 18);
      const elimBonus = p.eliminations * 40;
      const surviveBonus = Math.round(p.survivedTime * 1.0);
      return {
        id: p.id,
        slot: p.slot,
        name: p.name,
        isBot: p.isBot,
        alive: p.alive,
        eliminations: p.eliminations,
        survivedTime: Number(p.survivedTime.toFixed(1)),
        roundPoints: rankBonus + elimBonus + surviveBonus,
      };
    });

    this.roundResult = {
      gameType: this.gameType,
      reason,
      isDraw: reason === 'DRAW',
      tierReached: this.tier,
      elapsed: Number(this.elapsed.toFixed(1)),
      standings,
    };
    this.onEvent({ type: 'round_end', result: this.roundResult });
  }

  getSnapshot() {
    const aliveCount = [...this.players.values()].filter((p) => p.alive).length;
    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Number(Math.max(0, MAX_ROUND_DURATION - this.elapsed).toFixed(1)),
      tier: this.tier,
      speedMult: this.speedMult,
      aliveCount,
      totalCount: this.players.size,
      lasers: this.lasers.map((l) => ({
        id: l.id,
        pattern: l.pattern,
        state: l.state,
        ax: Number(l.ax.toFixed(2)),
        az: Number(l.az.toFixed(2)),
        bx: Number(l.bx.toFixed(2)),
        bz: Number(l.bz.toFixed(2)),
        y: l.y,
        jumpable: l.jumpable,
        isSniper: !!l.isSniper,
        locked: !!l.locked,
        telegraphRatio: l.state === 'telegraph' ? Number(clamp(1 - l.timer / Math.max(0.01, l.duration), 0, 1).toFixed(2)) : 1,
      })),
      rings: this.rings.map((r) => ({
        id: r.id,
        state: r.state,
        direction: r.direction,
        radius: Number(r.radius.toFixed(2)),
        y: r.y,
        jumpable: r.jumpable,
        telegraphRatio: r.state === 'telegraph' ? Number(clamp(1 - r.timer / Math.max(0.01, r.duration), 0, 1).toFixed(2)) : 1,
      })),
      players: [...this.players.values()].map((p) => serializePlayerSnapshot(p)),
      finished: this.finished,
    };
  }
}

module.exports = {
  LaserArenaSim,
  ARENA_RADIUS,
  HUB_RADIUS,
  MAX_ROUND_DURATION,
  TIER_INTERVAL,
  JUMP_CLEAR_HEIGHT,
  LASER_PATTERNS,
  pointToSegmentDist,
  getUnlockedPatterns,
  computeTierParams,
};
