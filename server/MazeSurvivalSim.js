// Authoritative 5-Player "LABİRENT" (Maze Survival) Simulation Engine
// Massive 65x65 Procedural Industrial Maze (260x260m = 67,600 m², >10.6x previous map!),
// 8 perimeter start points, 5x5 central button hall, red firework cue, abundant dead ends,
// fast binary-heap A* zombies (max 4, slightly slower than players), 90s timer & spectator mode.

const {
  PLAYER_RADIUS,
  MOVE_SPEED,
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const GRID_SIZE = 65;
const CELL_SIZE = 4.0;
const HALF_WORLD = (GRID_SIZE * CELL_SIZE) / 2; // 130.0 (total 260x260 = 67,600 m²)
const CENTER_CELL = 32; // world (0, 0)

const ROUND_DURATION = 90.0;
const MAX_ZOMBIES = 4;
const ZOMBIE_RADIUS = 0.44;
const ZOMBIE_SPEED_NORMAL = 5.50; // Very close to player speed (5.65) for tense chases
const ZOMBIE_SPEED_BRUTAL = 5.62;
const ZOMBIE_SPAWN_ANIM = 1.4;
const BUTTON_INTERACT_RADIUS = 3.0;
const BUTTON_LOCK_DURATION = 0.8;

// 8 well-separated perimeter start points on the 65x65 maze
const START_CELLS = [
  { id: 0, c: 1, r: 1 },
  { id: 1, c: 32, r: 1 },
  { id: 2, c: 63, r: 1 },
  { id: 3, c: 63, r: 32 },
  { id: 4, c: 63, r: 63 },
  { id: 5, c: 32, r: 63 },
  { id: 6, c: 1, r: 63 },
  { id: 7, c: 1, r: 32 },
];

// Deterministic fast PRNG (Mulberry32)
function makeRng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function isWallCell(grid, c, r) {
  if (c < 0 || c >= GRID_SIZE || r < 0 || r >= GRID_SIZE) return true;
  return grid[r][c] === 1;
}

function countDeadEnds(grid) {
  let count = 0;
  for (let r = 1; r < GRID_SIZE - 1; r++) {
    for (let c = 1; c < GRID_SIZE - 1; c++) {
      if (grid[r][c] !== 0) continue;
      let openNeighbors = 0;
      if (grid[r - 1][c] !== 1) openNeighbors++;
      if (grid[r + 1][c] !== 1) openNeighbors++;
      if (grid[r][c - 1] !== 1) openNeighbors++;
      if (grid[r][c + 1] !== 1) openNeighbors++;
      if (openNeighbors === 1) count++;
    }
  }
  return count;
}

// Fast Binary-Heap A* using Int32Arrays (runs < 0.5 ms across 65x65)
const TOTAL_CELLS = GRID_SIZE * GRID_SIZE;
function findPathAStar(grid, startC, startR, goalC, goalR) {
  if (isWallCell(grid, startC, startR) || isWallCell(grid, goalC, goalR)) return [];
  if (startC === goalC && startR === goalR) return [{ c: goalC, r: goalR }];

  const startIdx = startR * GRID_SIZE + startC;
  const goalIdx = goalR * GRID_SIZE + goalC;

  const gScore = new Int32Array(TOTAL_CELLS);
  gScore.fill(0x3fffffff);
  const cameFrom = new Int32Array(TOTAL_CELLS);
  cameFrom.fill(-1);
  const closed = new Uint8Array(TOTAL_CELLS);

  // Min-heap storing packed indices with parallel fScore array
  const heapIdx = [];
  const heapF = [];

  const push = (idx, f) => {
    let i = heapIdx.length;
    heapIdx.push(idx);
    heapF.push(f);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heapF[p] <= heapF[i]) break;
      const ti = heapIdx[p]; heapIdx[p] = heapIdx[i]; heapIdx[i] = ti;
      const tf = heapF[p]; heapF[p] = heapF[i]; heapF[i] = tf;
      i = p;
    }
  };

  const pop = () => {
    const top = heapIdx[0];
    const lastI = heapIdx.pop();
    const lastF = heapF.pop();
    if (heapIdx.length > 0) {
      heapIdx[0] = lastI;
      heapF[0] = lastF;
      let i = 0;
      const n = heapIdx.length;
      while (true) {
        let s = i;
        const l = i * 2 + 1;
        const r = l + 1;
        if (l < n && heapF[l] < heapF[s]) s = l;
        if (r < n && heapF[r] < heapF[s]) s = r;
        if (s === i) break;
        const ti = heapIdx[s]; heapIdx[s] = heapIdx[i]; heapIdx[i] = ti;
        const tf = heapF[s]; heapF[s] = heapF[i]; heapF[i] = tf;
        i = s;
      }
    }
    return top;
  };

  gScore[startIdx] = 0;
  push(startIdx, Math.abs(goalC - startC) + Math.abs(goalR - startR));

  while (heapIdx.length > 0) {
    const cur = pop();
    if (closed[cur]) continue;
    if (cur === goalIdx) {
      const path = [];
      let k = cur;
      while (k !== -1) {
        path.push({ c: k % GRID_SIZE, r: (k / GRID_SIZE) | 0 });
        k = cameFrom[k];
      }
      path.reverse();
      return path;
    }
    closed[cur] = 1;

    const cc = cur % GRID_SIZE;
    const cr = (cur / GRID_SIZE) | 0;
    const nextG = gScore[cur] + 1;

    // 4 orthogonal neighbors
    if (cc + 1 < GRID_SIZE && grid[cr][cc + 1] !== 1) {
      const ni = cur + 1;
      if (!closed[ni] && nextG < gScore[ni]) {
        gScore[ni] = nextG;
        cameFrom[ni] = cur;
        push(ni, nextG + Math.abs(goalC - (cc + 1)) + Math.abs(goalR - cr));
      }
    }
    if (cc - 1 >= 0 && grid[cr][cc - 1] !== 1) {
      const ni = cur - 1;
      if (!closed[ni] && nextG < gScore[ni]) {
        gScore[ni] = nextG;
        cameFrom[ni] = cur;
        push(ni, nextG + Math.abs(goalC - (cc - 1)) + Math.abs(goalR - cr));
      }
    }
    if (cr + 1 < GRID_SIZE && grid[cr + 1][cc] !== 1) {
      const ni = cur + GRID_SIZE;
      if (!closed[ni] && nextG < gScore[ni]) {
        gScore[ni] = nextG;
        cameFrom[ni] = cur;
        push(ni, nextG + Math.abs(goalC - cc) + Math.abs(goalR - (cr + 1)));
      }
    }
    if (cr - 1 >= 0 && grid[cr - 1][cc] !== 1) {
      const ni = cur - GRID_SIZE;
      if (!closed[ni] && nextG < gScore[ni]) {
        gScore[ni] = nextG;
        cameFrom[ni] = cur;
        push(ni, nextG + Math.abs(goalC - cc) + Math.abs(goalR - (cr - 1)));
      }
    }
  }

  return [];
}

function buildMazeGrid(seed = 13379) {
  const rng = makeRng(seed);
  const grid = Array.from({ length: GRID_SIZE }, () => new Array(GRID_SIZE).fill(1));

  // 1. Iterative Randomized Depth-First Search (Recursive Backtracker) on odd cells
  //    Produces deeply winding, confusing corridors with hundreds of real dead ends.
  const visited = Array.from({ length: GRID_SIZE }, () => new Uint8Array(GRID_SIZE));
  const stack = [{ c: 31, r: 31 }];
  grid[31][31] = 0;
  visited[31][31] = 1;

  const dirs = [
    [0, -2],
    [2, 0],
    [0, 2],
    [-2, 0],
  ];

  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const neighbors = [];
    for (const [dc, dr] of dirs) {
      const nc = cur.c + dc;
      const nr = cur.r + dr;
      if (nc >= 1 && nc <= GRID_SIZE - 2 && nr >= 1 && nr <= GRID_SIZE - 2 && !visited[nr][nc]) {
        neighbors.push({ nc, nr, wc: cur.c + dc / 2, wr: cur.r + dr / 2 });
      }
    }
    if (neighbors.length === 0) {
      stack.pop();
      continue;
    }
    const pick = neighbors[Math.floor(rng() * neighbors.length)];
    grid[pick.wr][pick.wc] = 0;
    grid[pick.nr][pick.nc] = 0;
    visited[pick.nr][pick.nc] = 1;
    stack.push({ c: pick.nc, r: pick.nr });
  }

  // 2. Carve grand 5x5 central button hall (30..34, 30..34) with 4 cardinal entrances
  for (let r = CENTER_CELL - 2; r <= CENTER_CELL + 2; r++) {
    for (let c = CENTER_CELL - 2; c <= CENTER_CELL + 2; c++) {
      grid[r][c] = 2;
    }
  }
  grid[CENTER_CELL - 3][CENTER_CELL] = 0;
  grid[CENTER_CELL + 3][CENTER_CELL] = 0;
  grid[CENTER_CELL][CENTER_CELL - 3] = 0;
  grid[CENTER_CELL][CENTER_CELL + 3] = 0;
  // Also connect doorway cells directly into adjacent odd rows/cols
  grid[CENTER_CELL - 3][CENTER_CELL - 1] = 0;
  grid[CENTER_CELL + 3][CENTER_CELL + 1] = 0;
  grid[CENTER_CELL - 1][CENTER_CELL - 3] = 0;
  grid[CENTER_CELL + 1][CENTER_CELL + 3] = 0;

  // 3. Carve all 8 perimeter start pads & connect mid-edge starts cleanly to odd corridors
  for (const sc of START_CELLS) {
    grid[sc.r][sc.c] = 3;
    if (sc.c % 2 === 0) {
      grid[sc.r][sc.c - 1] = 0;
      grid[sc.r][sc.c + 1] = 0;
    }
    if (sc.r % 2 === 0) {
      grid[sc.r - 1][sc.c] = 0;
      grid[sc.r + 1][sc.c] = 0;
    }
  }

  // 4. Selective ~7% interior wall openings to add loops while preserving dead-end tips!
  const isDeadEndTip = (c, r) => {
    if (grid[r][c] !== 0) return false;
    let n = 0;
    if (grid[r - 1][c] !== 1) n++;
    if (grid[r + 1][c] !== 1) n++;
    if (grid[r][c - 1] !== 1) n++;
    if (grid[r][c + 1] !== 1) n++;
    return n === 1;
  };

  for (let r = 2; r < GRID_SIZE - 2; r++) {
    for (let c = 2; c < GRID_SIZE - 2; c++) {
      if (grid[r][c] !== 1) continue;
      // Avoid breaking central hall perimeter except its 4 gates
      if (Math.abs(r - CENTER_CELL) <= 3 && Math.abs(c - CENTER_CELL) <= 3) continue;
      const horiz = grid[r][c - 1] !== 1 && grid[r][c + 1] !== 1 && grid[r - 1][c] === 1 && grid[r + 1][c] === 1;
      const vert = grid[r - 1][c] !== 1 && grid[r + 1][c] !== 1 && grid[r][c - 1] === 1 && grid[r][c + 1] === 1;
      if (!horiz && !vert) continue;
      if (
        horiz && (isDeadEndTip(c - 1, r) || isDeadEndTip(c + 1, r)) ||
        vert && (isDeadEndTip(c, r - 1) || isDeadEndTip(c, r + 1))
      ) {
        continue;
      }
      if (rng() < 0.07) {
        grid[r][c] = 0;
      }
    }
  }

  // 5. Shortest-path balance pass: ensure every start point can reach center in <= 74 cells (~52s optimal)
  //    by punching sparse strategic shortcuts along the corridor toward center if a start winds too far!
  for (const sc of START_CELLS) {
    let guard = 0;
    while (guard++ < 48) {
      const path = findPathAStar(grid, sc.c, sc.r, CENTER_CELL, CENTER_CELL);
      const len = path.length > 0 ? path.length - 1 : 9999;
      if (len <= 74) break;
      // Punch 1 interior wall midway between start and center to shave excess detours cleanly
      const t = 0.25 + (guard % 5) * 0.14;
      const mc = clamp(Math.round(sc.c + (CENTER_CELL - sc.c) * t), 2, GRID_SIZE - 3);
      const mr = clamp(Math.round(sc.r + (CENTER_CELL - sc.r) * t), 2, GRID_SIZE - 3);
      for (let rad = 0; rad <= 4; rad++) {
        let punched = false;
        for (let dr = -rad; dr <= rad && !punched; dr++) {
          for (let dc = -rad; dc <= rad && !punched; dc++) {
            const cc = clamp(mc + dc, 2, GRID_SIZE - 3);
            const rr = clamp(mr + dr, 2, GRID_SIZE - 3);
            if (grid[rr][cc] === 1) {
              grid[rr][cc] = 0;
              punched = true;
            }
          }
        }
        if (punched) break;
      }
    }
  }

  // Guarantee solid outer boundary walls & preserve start pad markers
  for (let i = 0; i < GRID_SIZE; i++) {
    grid[0][i] = 1;
    grid[GRID_SIZE - 1][i] = 1;
    grid[i][0] = 1;
    grid[i][GRID_SIZE - 1] = 1;
  }
  for (const sc of START_CELLS) {
    grid[sc.r][sc.c] = 3;
  }
  return grid;
}

function encodeGridStrings(grid) {
  return grid.map((row) => row.join(''));
}

function cellToWorld(c, r) {
  return {
    x: (c - CENTER_CELL) * CELL_SIZE,
    z: (r - CENTER_CELL) * CELL_SIZE,
  };
}

function worldToCell(x, z) {
  const c = clamp(Math.floor(x / CELL_SIZE + CENTER_CELL + 0.5), 0, GRID_SIZE - 1);
  const r = clamp(Math.floor(z / CELL_SIZE + CENTER_CELL + 0.5), 0, GRID_SIZE - 1);
  return { c, r };
}

function resolveMazeWalls(grid, entity, radius) {
  const maxBound = HALF_WORLD - CELL_SIZE - radius;
  entity.x = clamp(entity.x, -maxBound, maxBound);
  entity.z = clamp(entity.z, -maxBound, maxBound);

  const cell = worldToCell(entity.x, entity.z);
  const halfCell = CELL_SIZE * 0.5;

  for (let pass = 0; pass < 2; pass++) {
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        const nc = cell.c + dc;
        const nr = cell.r + dr;
        if (!isWallCell(grid, nc, nr)) continue;

        const wc = cellToWorld(nc, nr);
        const minX = wc.x - halfCell;
        const maxX = wc.x + halfCell;
        const minZ = wc.z - halfCell;
        const maxZ = wc.z + halfCell;

        const closestX = clamp(entity.x, minX, maxX);
        const closestZ = clamp(entity.z, minZ, maxZ);
        const dx = entity.x - closestX;
        const dz = entity.z - closestZ;
        const distSq = dx * dx + dz * dz;

        if (distSq < radius * radius) {
          if (distSq > 0.000001) {
            const dist = Math.sqrt(distSq);
            const push = radius - dist;
            const nx = dx / dist;
            const nz = dz / dist;
            entity.x += nx * push;
            entity.z += nz * push;
            const vn = (entity.vx || 0) * nx + (entity.vz || 0) * nz;
            if (vn < 0) {
              if (entity.vx !== undefined) entity.vx -= nx * vn;
              if (entity.vz !== undefined) entity.vz -= nz * vn;
            }
          } else {
            const penL = Math.abs(entity.x - minX);
            const penR = Math.abs(maxX - entity.x);
            const penT = Math.abs(entity.z - minZ);
            const penB = Math.abs(maxZ - entity.z);
            const m = Math.min(penL, penR, penT, penB);
            if (m === penL) entity.x = minX - radius;
            else if (m === penR) entity.x = maxX + radius;
            else if (m === penT) entity.z = minZ - radius;
            else entity.z = maxZ + radius;
          }
        }
      }
    }
  }
}

function hasLineOfSight(grid, x1, z1, x2, z2) {
  const dist = Math.hypot(x2 - x1, z2 - z1);
  if (dist < 0.05) return true;
  const steps = Math.ceil(dist / 0.5);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = x1 + (x2 - x1) * t;
    const z = z1 + (z2 - z1) * t;
    const cell = worldToCell(x, z);
    if (isWallCell(grid, cell.c, cell.r)) return false;
  }
  return true;
}

class MazeSurvivalSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'maze_survival';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.isBrutal = this.rules.difficulty === 'brutal';
    this.onEvent = onEvent || (() => {});

    this.grid = buildMazeGrid();
    this.encodedGrid = encodeGridStrings(this.grid);
    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.roundResult = null;
    this.killFeed = [];

    this.buttonLockTimer = 0;
    this.buttonPressAnim = 0;
    this.buttonPressCount = 0;

    this.zombies = [];
    this.nextZombieId = 1;

    const available = [...START_CELLS];
    for (let i = available.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [available[i], available[j]] = [available[j], available[i]];
    }

    this.players = new Map();
    participants.forEach((p, i) => {
      const sc = available[i % available.length];
      const pos = cellToWorld(sc.c, sc.r);
      const st = createPlayerState(p, pos.x, 0, pos.z, Math.atan2(-pos.x, -pos.z));
      Object.assign(st, {
        startCellIndex: sc.id,
        spawnX: pos.x,
        spawnZ: pos.z,
        inMaze: true,
        pressedButton: false,
        caught: false,
        spectating: false,
        pressOrder: 0,
        nearButton: false,
        botPath: [],
        botRepathTimer: Math.random() * 0.4,
      });
      this.players.set(p.id, st);
    });
  }

  setInput(playerId, input) {
    const p = this.players.get(playerId);
    if (!p || !p.inMaze || p.spectating) return;
    applyClientInput(p, input);
  }

  spawnZombieAt(owner) {
    if (this.zombies.length >= MAX_ZOMBIES) return null;
    const z = {
      id: this.nextZombieId++,
      ownerId: owner.id,
      x: owner.spawnX,
      z: owner.spawnZ,
      vx: 0,
      vz: 0,
      yaw: Math.atan2(-owner.spawnX, -owner.spawnZ),
      spawnAnimTimer: ZOMBIE_SPAWN_ANIM,
      state: 'spawning',
      targetId: null,
      lastKnownX: 0,
      lastKnownZ: 0,
      path: [],
      repathTimer: 0,
      speed: this.isBrutal ? ZOMBIE_SPEED_BRUTAL : ZOMBIE_SPEED_NORMAL,
    };
    this.zombies.push(z);
    this.onEvent({
      type: 'zombie_spawn',
      zombieId: z.id,
      ownerId: owner.id,
      startCellIndex: owner.startCellIndex,
      x: z.x,
      z: z.z,
      zombieCount: this.zombies.length,
    });
    return z;
  }

  handleButtonPresses(dt) {
    if (this.buttonLockTimer > 0) this.buttonLockTimer = Math.max(0, this.buttonLockTimer - dt);
    if (this.buttonPressAnim > 0) this.buttonPressAnim = Math.max(0, this.buttonPressAnim - dt * 1.4);

    const candidates = [];
    for (const p of this.players.values()) {
      const dist = Math.hypot(p.x, p.z);
      p.nearButton = p.alive && p.inMaze && !p.pressedButton && dist <= BUTTON_INTERACT_RADIUS;
      if (p.nearButton && (p.input.interact || p.input.shove)) {
        candidates.push({ p, dist });
      }
      p.input.interact = false;
    }

    if (candidates.length > 0 && this.buttonLockTimer <= 0) {
      candidates.sort((a, b) => {
        if (Math.abs(a.dist - b.dist) > 0.001) return a.dist - b.dist;
        return String(a.p.id) < String(b.p.id) ? -1 : 1;
      });
      const winner = candidates[0].p;
      winner.pressedButton = true;
      winner.inMaze = false;
      winner.spectating = true;
      winner.nearButton = false;
      winner.pressOrder = ++this.buttonPressCount;
      winner.vx = 0;
      winner.vy = 0;
      winner.vz = 0;
      winner.survivedTime = this.elapsed;

      this.buttonLockTimer = BUTTON_LOCK_DURATION;
      this.buttonPressAnim = 1.0;

      const spawned = this.spawnZombieAt(winner);

      this.onEvent({
        type: 'button_pressed',
        playerId: winner.id,
        playerName: winner.name,
        pressOrder: winner.pressOrder,
        zombieSpawned: !!spawned,
        zombieCount: this.zombies.length,
        maxZombies: MAX_ZOMBIES,
        fireworkX: 0,
        fireworkZ: 0,
      });
    }
  }

  updateZombies(dt) {
    const activePlayers = [...this.players.values()].filter(
      (p) => p.alive && p.inMaze && !p.pressedButton && !p.caught
    );

    for (const z of this.zombies) {
      if (z.spawnAnimTimer > 0) {
        z.spawnAnimTimer = Math.max(0, z.spawnAnimTimer - dt);
        z.state = 'spawning';
        continue;
      }

      if (activePlayers.length === 0) {
        z.vx = 0;
        z.vz = 0;
        z.state = 'idle';
        z.targetId = null;
        continue;
      }

      let nearest = null;
      let nearestDist = Infinity;
      for (const p of activePlayers) {
        const d = Math.hypot(p.x - z.x, p.z - z.z);
        if (d < nearestDist) {
          nearestDist = d;
          nearest = p;
        }
      }

      if (!nearest) continue;
      const targetChanged = z.targetId !== nearest.id;
      z.targetId = nearest.id;

      const visible = hasLineOfSight(this.grid, z.x, z.z, nearest.x, nearest.z);
      if (visible) {
        z.state = 'chasing';
        z.lastKnownX = nearest.x;
        z.lastKnownZ = nearest.z;
      } else {
        z.state = 'searching';
        if (Math.hypot(z.lastKnownX - z.x, z.lastKnownZ - z.z) < 1.6 || targetChanged) {
          z.lastKnownX = nearest.x;
          z.lastKnownZ = nearest.z;
        }
      }

      z.repathTimer -= dt;
      if (z.repathTimer <= 0 || targetChanged || z.path.length === 0) {
        z.repathTimer = 0.4;
        const startCell = worldToCell(z.x, z.z);
        const goalPos = visible ? { x: nearest.x, z: nearest.z } : { x: z.lastKnownX, z: z.lastKnownZ };
        const goalCell = worldToCell(goalPos.x, goalPos.z);
        const path = findPathAStar(this.grid, startCell.c, startCell.r, goalCell.c, goalCell.r);
        z.path = path.length > 1 ? path.slice(1) : path;
      }

      let tx = nearest.x;
      let tz = nearest.z;
      if (!visible || nearestDist > CELL_SIZE * 1.4) {
        if (z.path.length > 0) {
          const wp = cellToWorld(z.path[0].c, z.path[0].r);
          if (Math.hypot(wp.x - z.x, wp.z - z.z) < 0.85 && z.path.length > 1) {
            z.path.shift();
          }
          const curWp = cellToWorld(z.path[0].c, z.path[0].r);
          tx = curWp.x;
          tz = curWp.z;
        }
      }

      let dx = tx - z.x;
      let dz = tz - z.z;
      const dist = Math.hypot(dx, dz) || 1;
      dx /= dist;
      dz /= dist;

      let sepX = 0;
      let sepZ = 0;
      for (const other of this.zombies) {
        if (other.id === z.id || other.spawnAnimTimer > 0) continue;
        const ox = z.x - other.x;
        const oz = z.z - other.z;
        const od = Math.hypot(ox, oz);
        if (od > 0.001 && od < 1.15) {
          const push = (1.15 - od) * 1.4;
          sepX += (ox / od) * push;
          sepZ += (oz / od) * push;
        }
      }

      const moveX = dx + sepX;
      const moveZ = dz + sepZ;
      const mag = Math.hypot(moveX, moveZ) || 1;
      z.vx = (moveX / mag) * z.speed;
      z.vz = (moveZ / mag) * z.speed;
      z.x += z.vx * dt;
      z.z += z.vz * dt;
      z.yaw = Math.atan2(z.vx, z.vz);

      resolveMazeWalls(this.grid, z, ZOMBIE_RADIUS);

      const catchDist = PLAYER_RADIUS + ZOMBIE_RADIUS;
      for (const p of activePlayers) {
        if (!p.alive || !p.inMaze) continue;
        if (Math.hypot(p.x - z.x, p.z - z.z) <= catchDist) {
          this.catchPlayer(p, z);
        }
      }
    }
  }

  catchPlayer(p, zombie) {
    if (!p || !p.alive || !p.inMaze) return;
    p.alive = false;
    p.caught = true;
    p.inMaze = false;
    p.spectating = true;
    p.nearButton = false;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.survivedTime = this.elapsed;

    const entry = {
      time: this.elapsed,
      cause: 'zombie',
      victimId: p.id,
      victimName: p.name,
      victimSlot: p.slot,
      killerId: zombie ? `Z${zombie.id}` : null,
      killerName: 'ZOMBİ',
      killerSlot: -1,
    };
    this.killFeed.push(entry);
    this.onEvent({ type: 'player_caught', ...entry, x: p.x, y: 0.9, z: p.z });
    this.onEvent({ type: 'eliminated', ...entry });
  }

  eliminatePlayer(p) {
    if (!p || !p.inMaze) return;
    this.catchPlayer(p, null);
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    for (const p of this.players.values()) {
      if (p.isBot && p.alive && p.inMaze) {
        this.updateBot(p, dt);
      }
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: false,
      arenaBounds: HALF_WORLD - CELL_SIZE,
      shoveForce: 8.5 * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: () => ({ supported: true, groundY: 0, carryVx: 0, carryVz: 0 }),
      resolveObstacles: (pl) => resolveMazeWalls(this.grid, pl, PLAYER_RADIUS),
      onAttack: () => {},
      onEliminate: () => {},
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      if (!p.inMaze || !p.alive) continue;
      stepPlayerPhysics(p, dt, env);
      if (p.y > 1.85) {
        p.y = 1.85;
        if (p.vy > 0) p.vy = 0;
      }
    }

    resolvePlayerCollisions(this.players);
    this.handleButtonPresses(dt);
    this.updateZombies(dt);
    this.checkRoundEnd(dt);
  }

  checkRoundEnd(dt) {
    const active = [...this.players.values()].filter((p) => p.alive && p.inMaze);
    const escaped = [...this.players.values()].filter((p) => p.pressedButton);
    const caught = [...this.players.values()].filter((p) => p.caught);
    const timeUp = this.elapsed >= ROUND_DURATION;

    let shouldFinish = false;
    let reason = '';
    let winners = [];
    let zombiesWon = false;

    if (active.length === 0 && caught.length > 0) {
      shouldFinish = true;
      reason = 'ZOMBIES_WIN';
      zombiesWon = true;
      winners = [];
    } else if (active.length === 0 && caught.length === 0 && escaped.length > 0) {
      shouldFinish = true;
      reason = 'ALL_ESCAPED';
      winners = escaped.map((p) => p.id);
    } else if (timeUp && this.buttonPressCount === 0) {
      shouldFinish = true;
      reason = 'NO_BUTTON_PRESSED';
      winners = [];
    } else if (timeUp && this.buttonPressCount > 0 && active.length > 0) {
      shouldFinish = true;
      reason = 'TIME_SURVIVED';
      winners = active.map((p) => p.id);
    } else if (timeUp) {
      shouldFinish = true;
      reason = caught.length > 0 ? 'ZOMBIES_WIN' : 'TIME_SURVIVED';
      zombiesWon = caught.length > 0 && active.length === 0;
      winners = active.map((p) => p.id);
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= 1.45) {
        this.finished = true;
        const standings = [...this.players.values()].map((p) => {
          const status = p.pressedButton ? 'escaped' : p.caught ? 'caught' : 'survived';
          const pts =
            status === 'escaped'
              ? 120 - (p.pressOrder - 1) * 15
              : status === 'survived'
              ? 100
              : Math.floor(p.survivedTime * 1.5);
          return {
            id: p.id,
            slot: p.slot,
            name: p.name,
            isBot: p.isBot,
            alive: status !== 'caught',
            status,
            pressedButton: p.pressedButton,
            caught: p.caught,
            pressOrder: p.pressOrder,
            eliminations: 0,
            survivedTime: Number(p.survivedTime.toFixed(1)),
            roundPoints: Math.max(0, pts),
          };
        });
        standings.sort((a, b) => b.roundPoints - a.roundPoints);

        this.roundResult = {
          gameType: this.gameType,
          reason,
          zombiesWon,
          winners,
          standings,
          killFeed: this.killFeed,
          duration: Number(this.elapsed.toFixed(1)),
        };
        this.onEvent({ type: 'round_end', result: this.roundResult });
      }
    }
  }

  updateBot(bot, dt) {
    if (Math.hypot(bot.x, bot.z) <= BUTTON_INTERACT_RADIUS - 0.25) {
      bot.input.interact = true;
      return;
    }

    let nearestZombie = null;
    let zDist = Infinity;
    for (const z of this.zombies) {
      if (z.spawnAnimTimer > 0) continue;
      const d = Math.hypot(z.x - bot.x, z.z - bot.z);
      if (d < zDist) {
        zDist = d;
        nearestZombie = z;
      }
    }

    if (nearestZombie && zDist < 6.0) {
      const dx = bot.x - nearestZombie.x;
      const dz = bot.z - nearestZombie.z;
      const d = Math.hypot(dx, dz) || 1;
      bot.input.moveX = dx / d;
      bot.input.moveZ = dz / d;
      if (zDist < 3.0 && bot.dashCd <= 0) bot.input.dash = true;
      return;
    }

    bot.botRepathTimer -= dt;
    if (bot.botRepathTimer <= 0 || bot.botPath.length === 0) {
      bot.botRepathTimer = 0.85;
      const sc = worldToCell(bot.x, bot.z);
      const path = findPathAStar(this.grid, sc.c, sc.r, CENTER_CELL, CENTER_CELL);
      bot.botPath = path.length > 1 ? path.slice(1) : path;
    }

    if (bot.botPath.length > 0) {
      const wp = cellToWorld(bot.botPath[0].c, bot.botPath[0].r);
      if (Math.hypot(wp.x - bot.x, wp.z - bot.z) < 0.85 && bot.botPath.length > 1) {
        bot.botPath.shift();
      }
      const curWp = cellToWorld(bot.botPath[0].c, bot.botPath[0].r);
      const dx = curWp.x - bot.x;
      const dz = curWp.z - bot.z;
      const d = Math.hypot(dx, dz) || 1;
      bot.input.moveX = dx / d;
      bot.input.moveZ = dz / d;
    }
  }

  getSnapshot(includeStatic = false) {
    const players = [];
    let activeCount = 0;
    for (const p of this.players.values()) {
      if (p.alive && p.inMaze) activeCount++;
      players.push(
        serializePlayerSnapshot(p, {
          inMaze: p.inMaze,
          pressedButton: p.pressedButton,
          caught: p.caught,
          spectating: p.spectating,
          nearButton: p.nearButton,
          pressOrder: p.pressOrder,
          startCellIndex: p.startCellIndex,
        })
      );
    }

    const snap = {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      timeLeft: Number(Math.max(0, ROUND_DURATION - this.elapsed).toFixed(1)),
      activeCount,
      zombieCount: this.zombies.length,
      maxZombies: MAX_ZOMBIES,
      buttonPressCount: this.buttonPressCount,
      buttonPressAnim: Number(this.buttonPressAnim.toFixed(2)),
      startCells: START_CELLS,
      players,
      zombies: this.zombies.map((z) => ({
        id: z.id,
        x: Number(z.x.toFixed(2)),
        z: Number(z.z.toFixed(2)),
        yaw: Number(z.yaw.toFixed(3)),
        state: z.state,
        spawnAnim: Number(Math.max(0, z.spawnAnimTimer).toFixed(2)),
        targetId: z.targetId,
      })),
    };

    if (includeStatic) {
      snap.mazeGrid = this.encodedGrid;
      snap.cellSize = CELL_SIZE;
      snap.gridSize = GRID_SIZE;
    }
    return snap;
  }
}

module.exports = {
  MazeSurvivalSim,
  GRID_SIZE,
  CELL_SIZE,
  CENTER_CELL,
  HALF_WORLD,
  ROUND_DURATION,
  MAX_ZOMBIES,
  ZOMBIE_SPEED_NORMAL,
  ZOMBIE_SPEED_BRUTAL,
  BUTTON_INTERACT_RADIUS,
  START_CELLS,
  buildMazeGrid,
  countDeadEnds,
  cellToWorld,
  worldToCell,
  findPathAStar,
};
