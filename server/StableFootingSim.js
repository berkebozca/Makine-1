// Authoritative 5-Player "SAĞLAM BASMA" (Stable Footing) Simulation Engine
// Powered by shared PlayerPhysics controller (unified facing, jump, landing, dash, shove).

const {
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const GRID_SIZE = 7;
const TILE_SIZE = 2.0;
const HALF_EXTENT = (GRID_SIZE * TILE_SIZE) / 2; // 7.0

const TILE_INTACT = 0;
const TILE_WARNING = 1;
const TILE_FALLING = 2;
const TILE_GONE = 3;

const DIFFICULTY_PRESETS = {
  normal: {
    baseInterval: 2.35,
    minInterval: 1.05,
    baseWarnTime: 2.15,
    minWarnTime: 1.25,
    batchMin: 2,
    batchMax: 4,
    shoveForce: 11.2,
  },
  brutal: {
    baseInterval: 1.65,
    minInterval: 0.72,
    baseWarnTime: 1.55,
    minWarnTime: 0.92,
    batchMin: 3,
    batchMax: 6,
    shoveForce: 13.4,
  },
};

function tileIndex(col, row) {
  return row * GRID_SIZE + col;
}

function tileCenter(col, row) {
  return {
    x: (col - (GRID_SIZE - 1) / 2) * TILE_SIZE,
    z: (row - (GRID_SIZE - 1) / 2) * TILE_SIZE,
  };
}

function worldToTile(x, z) {
  const col = Math.floor((x + HALF_EXTENT) / TILE_SIZE);
  const row = Math.floor((z + HALF_EXTENT) / TILE_SIZE);
  if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return null;
  return { col, row, idx: tileIndex(col, row) };
}

class StableFootingSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'stable_footing';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      tileThreshold: clamp(Number(rules.tileThreshold ?? 9), 0, 18),
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.preset = DIFFICULTY_PRESETS[this.rules.difficulty];
    this.onEvent = onEvent;

    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.thresholdReached = false;
    this.finalHoldTimer = 4.5;
    this.waveTimer = 2.0;
    this.waveCount = 0;
    this.roundResult = null;
    this.killFeed = [];
    this.eliminationOrder = [];

    this.tiles = [];
    for (let row = 0; row < GRID_SIZE; row++) {
      for (let col = 0; col < GRID_SIZE; col++) {
        const c = tileCenter(col, row);
        this.tiles.push({
          idx: tileIndex(col, row),
          col,
          row,
          x: c.x,
          z: c.z,
          state: TILE_INTACT,
          warnTimer: 0,
          warnDuration: 2.0,
          fallTimer: 0,
          pressure: 0,
          ring: Math.max(Math.abs(col - 3), Math.abs(row - 3)),
        });
      }
    }

    this.players = new Map();
    const count = participants.length;
    const spawnRadius = count <= 2 ? 3.2 : 3.9;
    participants.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(count, 1);
      const sx = Math.cos(angle) * spawnRadius;
      const sz = Math.sin(angle) * spawnRadius;
      this.players.set(p.id, createPlayerState(p, sx, 0, sz, Math.atan2(-sx, -sz)));
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  countSolidTiles() {
    let n = 0;
    for (let i = 0; i < this.tiles.length; i++) {
      if (this.tiles[i].state === TILE_INTACT || this.tiles[i].state === TILE_WARNING) n++;
    }
    return n;
  }

  isTileSolid(col, row) {
    if (col < 0 || col >= GRID_SIZE || row < 0 || row >= GRID_SIZE) return false;
    const t = this.tiles[tileIndex(col, row)];
    return t.state === TILE_INTACT || t.state === TILE_WARNING;
  }

  isPositionSupported(x, z) {
    const offsets = [
      [0, 0],
      [0.24, 0],
      [-0.24, 0],
      [0, 0.24],
      [0, -0.24],
    ];
    for (let i = 0; i < offsets.length; i++) {
      const cell = worldToTile(x + offsets[i][0], z + offsets[i][1]);
      if (cell && this.isTileSolid(cell.col, cell.row)) return true;
    }
    return false;
  }

  triggerWarning(tile, duration) {
    if (!tile || tile.state !== TILE_INTACT) return false;
    tile.state = TILE_WARNING;
    tile.warnDuration = duration;
    tile.warnTimer = duration;
    return true;
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    this.updateTileDirector(dt);

    const droppedTiles = [];
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      if (t.state === TILE_WARNING) {
        t.warnTimer -= dt;
        if (t.warnTimer <= 0) {
          t.state = TILE_FALLING;
          t.fallTimer = 1.25;
          droppedTiles.push(t.idx);
        }
      } else if (t.state === TILE_FALLING) {
        t.fallTimer -= dt;
        if (t.fallTimer <= 0) t.state = TILE_GONE;
      }
    }
    if (droppedTiles.length > 0) {
      this.onEvent({ type: 'tiles_drop', indices: droppedTiles });
    }

    for (const p of this.players.values()) {
      if (p.isBot && p.alive && !p.falling) this.updateBot(p, dt);
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: true,
      arenaBounds: 11.0,
      shoveForce: this.preset.shoveForce * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: (x, z) => ({
        supported: this.isPositionSupported(x, z),
        groundY: 0,
        carryVx: 0,
        carryVz: 0,
      }),
      onEliminate: (pl) => this.eliminatePlayer(pl),
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      stepPlayerPhysics(p, dt, env);
      if (p.alive && p.grounded) {
        const cell = worldToTile(p.x, p.z);
        if (cell && this.tiles[cell.idx].state === TILE_INTACT) {
          this.tiles[cell.idx].pressure += dt * 0.45;
        }
      }
    }

    resolvePlayerCollisions(this.players);
    this.checkRoundEnd(dt);
  }

  eliminatePlayer(p) {
    if (!p.alive) return;
    p.alive = false;
    this.eliminationOrder.push(p.id);

    let killer = null;
    if (p.lastShovedBy && this.elapsed - p.lastShovedAt <= 4.2) {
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

  updateTileDirector(dt) {
    const solidCount = this.countSolidTiles();
    const intactTiles = this.tiles.filter((t) => t.state === TILE_INTACT);

    if (this.rules.tileThreshold > 0 && solidCount <= this.rules.tileThreshold) {
      if (!this.thresholdReached) {
        this.thresholdReached = true;
        this.finalHoldTimer = 4.5;
        this.onEvent({
          type: 'threshold_reached',
          remaining: solidCount,
          holdSeconds: this.finalHoldTimer,
        });
      }
      return;
    }

    const canDropBudget =
      this.rules.tileThreshold > 0
        ? Math.max(0, intactTiles.length - Math.max(0, this.rules.tileThreshold - (solidCount - intactTiles.length)))
        : intactTiles.length;

    this.waveTimer -= dt;
    if (this.waveTimer > 0 || canDropBudget <= 0) return;

    this.waveCount += 1;
    const progress = clamp(1 - solidCount / (GRID_SIZE * GRID_SIZE), 0, 1);
    const interval = this.preset.baseInterval - (this.preset.baseInterval - this.preset.minInterval) * progress;
    const warnTime = this.preset.baseWarnTime - (this.preset.baseWarnTime - this.preset.minWarnTime) * progress;
    this.waveTimer = interval;

    const desiredBatch = clamp(
      Math.floor(
        this.preset.batchMin +
          Math.random() * (this.preset.batchMax - this.preset.batchMin + 1) +
          (progress > 0.55 ? 1 : 0)
      ),
      1,
      canDropBudget
    );

    const chosen = this.pickWaveTiles(intactTiles, desiredBatch);
    const warnedIndices = [];
    for (let i = 0; i < chosen.length; i++) {
      const stagger = chosen.length > 3 ? i * 0.09 : 0;
      if (this.triggerWarning(chosen[i], warnTime + stagger)) warnedIndices.push(chosen[i].idx);
    }

    if (warnedIndices.length > 0) {
      this.onEvent({ type: 'tiles_warn', indices: warnedIndices, warnTime, wave: this.waveCount });
    }
  }

  pickWaveTiles(intactTiles, count) {
    const result = [];
    const pool = [...intactTiles];
    const mode = this.waveCount % 5;

    if (mode === 1 || this.waveCount <= 2) {
      let maxRing = 0;
      for (const t of pool) if (t.ring > maxRing) maxRing = t.ring;
      const outer = pool.filter((t) => t.ring === maxRing);
      while (result.length < count && outer.length > 0) {
        result.push(outer.splice(Math.floor(Math.random() * outer.length), 1)[0]);
      }
    } else if (mode === 2) {
      const alive = [...this.players.values()].filter((p) => p.alive && !p.falling);
      if (alive.length > 0) {
        const victim = alive[Math.floor(Math.random() * alive.length)];
        const cell = worldToTile(victim.x, victim.z);
        if (cell) {
          const under = pool.findIndex((t) => t.idx === cell.idx);
          if (under >= 0) result.push(pool.splice(under, 1)[0]);
        }
      }
    } else if (mode === 3) {
      const useRow = Math.random() < 0.5;
      const lineIdx = Math.floor(Math.random() * GRID_SIZE);
      const lineTiles = pool.filter((t) => (useRow ? t.row === lineIdx : t.col === lineIdx));
      for (const t of lineTiles) {
        if (result.length < count) {
          result.push(t);
          const pIdx = pool.indexOf(t);
          if (pIdx >= 0) pool.splice(pIdx, 1);
        }
      }
    } else if (mode === 4) {
      pool.sort((a, b) => b.pressure - a.pressure);
      while (result.length < count && pool.length > 0 && pool[0].pressure > 0.6) {
        result.push(pool.shift());
      }
    }

    while (result.length < count && pool.length > 0) {
      const picked = pool.splice(Math.floor(Math.random() * pool.length), 1)[0];
      if (!result.includes(picked)) result.push(picked);
    }
    return result;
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
    } else if (this.thresholdReached) {
      this.finalHoldTimer -= dt;
      if (this.finalHoldTimer <= 0) {
        shouldFinish = true;
        reason = 'THRESHOLD_SURVIVED';
      }
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= (reason === 'THRESHOLD_SURVIVED' ? 0.2 : 1.45)) {
        this.finished = true;
        const winners = alive.map((p) => p.id);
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
          winners,
          standings,
          killFeed: this.killFeed,
          duration: Number(this.elapsed.toFixed(1)),
          remainingTiles: this.countSolidTiles(),
        };
        this.onEvent({ type: 'round_end', result: this.roundResult });
      }
    }
  }

  updateBot(bot, dt) {
    bot.botState.rethinkTimer -= dt;
    const currentCell = worldToTile(bot.x, bot.z);
    const standingTile = currentCell ? this.tiles[currentCell.idx] : null;
    const inDanger = !standingTile || standingTile.state !== TILE_INTACT;

    if (bot.botState.rethinkTimer <= 0 || inDanger) {
      bot.botState.rethinkTimer = 0.22 + Math.random() * 0.2;

      let bestTile = null;
      let bestScore = -1e9;
      for (let i = 0; i < this.tiles.length; i++) {
        const t = this.tiles[i];
        if (t.state !== TILE_INTACT) continue;

        const dist = Math.hypot(t.x - bot.x, t.z - bot.z);
        let neighbors = 0;
        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nc = t.col + dc;
          const nr = t.row + dr;
          if (nc >= 0 && nc < GRID_SIZE && nr >= 0 && nr < GRID_SIZE) {
            if (this.tiles[tileIndex(nc, nr)].state === TILE_INTACT) neighbors++;
          }
        }
        const centerDist = Math.hypot(t.x, t.z);
        const midCell = worldToTile((t.x + bot.x) * 0.5, (t.z + bot.z) * 0.5);
        const midSolid = midCell && this.isTileSolid(midCell.col, midCell.row);

        const score = neighbors * 2.4 - dist * 0.85 - centerDist * 0.35 + (midSolid ? 2.0 : -1.2) + Math.random() * 0.55;
        if (score > bestScore) {
          bestScore = score;
          bestTile = t;
        }
      }

      if (bestTile) {
        bot.botState.targetX = bestTile.x + (Math.random() - 0.5) * 0.45;
        bot.botState.targetZ = bestTile.z + (Math.random() - 0.5) * 0.45;
      }

      if (bot.shoveCd <= 0 && !inDanger && bot.grounded) {
        let closestEnemy = null;
        let closestDist = 2.15;
        for (const other of this.players.values()) {
          if (other.id === bot.id || !other.alive || other.falling) continue;
          const d = Math.hypot(other.x - bot.x, other.z - bot.z);
          if (d < closestDist) {
            closestDist = d;
            closestEnemy = other;
          }
        }
        if (closestEnemy && Math.random() < bot.botState.aggression) {
          bot.yaw = Math.atan2(closestEnemy.x - bot.x, closestEnemy.z - bot.z);
          if (closestDist < 1.85) {
            bot.input.shove = true;
          } else {
            bot.botState.targetX = closestEnemy.x;
            bot.botState.targetZ = closestEnemy.z;
          }
        }
      }
    }

    const dx = bot.botState.targetX - bot.x;
    const dz = bot.botState.targetZ - bot.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.25) {
      bot.input.moveX = dx / dist;
      bot.input.moveZ = dz / dist;

      // Jump across 1-tile missing gaps cleanly!
      if (bot.grounded && dist > 1.3 && dist < 4.2) {
        const ahead = worldToTile(bot.x + (dx / dist) * 1.1, bot.z + (dz / dist) * 1.1);
        if (!ahead || !this.isTileSolid(ahead.col, ahead.row)) {
          bot.input.jump = true;
        }
      } else if (inDanger && standingTile && standingTile.warnTimer < 0.55 && bot.dashCd <= 0) {
        bot.input.dash = true;
      }
    } else {
      bot.input.moveX = 0;
      bot.input.moveZ = 0;
    }

    if (bot.tauntCd <= 0 && Math.random() < 0.002) bot.input.taunt = true;
  }

  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) players.push(serializePlayerSnapshot(p));

    const tileStates = new Array(this.tiles.length);
    const tileWarns = new Array(this.tiles.length);
    for (let i = 0; i < this.tiles.length; i++) {
      const t = this.tiles[i];
      tileStates[i] = t.state;
      tileWarns[i] =
        t.state === TILE_WARNING ? Number(clamp(1 - t.warnTimer / Math.max(t.warnDuration, 0.1), 0, 1).toFixed(2)) : 0;
    }

    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      solidTiles: this.countSolidTiles(),
      tileThreshold: this.rules.tileThreshold,
      thresholdReached: this.thresholdReached,
      finalHoldTimer: Number(Math.max(0, this.finalHoldTimer).toFixed(1)),
      players,
      tileStates,
      tileWarns,
    };
  }
}

module.exports = {
  StableFootingSim,
  GRID_SIZE,
  TILE_SIZE,
  TILE_INTACT,
  TILE_WARNING,
  TILE_FALLING,
  TILE_GONE,
};
