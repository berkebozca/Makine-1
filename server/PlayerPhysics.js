// Shared Authoritative Character Controller (Movement, Facing, Jump, Landing, Dash, Shove, Collisions)
// Used identically across ALL 3 minigames so controls and physics feel 100% consistent.

const PLAYER_RADIUS = 0.42;
const MOVE_SPEED = 5.65;
const GROUND_ACCEL = 36.0;
const AIR_ACCEL = 22.0;
const GROUND_FRICTION = 11.5;
const AIR_DRAG = 1.6;
const JUMP_VELOCITY = 9.4;
const GRAVITY = 26.5;
const DASH_SPEED = 12.8;
const COYOTE_TIME = 0.095;
const JUMP_BUFFER_TIME = 0.11;
const TURN_SPEED = 19.0;

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function normalizeAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function createPlayerState(p, sx, sy, sz, yaw) {
  return {
    id: p.id,
    slot: p.slot,
    name: p.name,
    isBot: !!p.isBot,
    avatar: p.avatar,
    x: sx,
    y: sy,
    z: sz,
    vx: 0,
    vy: 0,
    vz: 0,
    yaw,
    grounded: true,
    hasJumped: false,
    coyoteTimer: 0,
    jumpBufferTimer: 0,
    landTimer: 0,
    alive: true,
    falling: false,
    screamSent: false,
    shoveCd: 0,
    shoveAnim: 0,
    dashCd: 0,
    dashTimer: 0,
    staggerTimer: 0,
    tauntCd: 0,
    tauntTimer: 0,
    lastShovedBy: null,
    lastShovedAt: -99,
    eliminations: 0,
    survivedTime: 0,
    speedMult: 1.0,
    carryVx: 0,
    carryVz: 0,
    input: { moveX: 0, moveZ: 0, jump: false, shove: false, attackHeld: false, dash: false, taunt: false, interact: false },
    botState: {
      rethinkTimer: Math.random() * 0.2,
      targetX: sx,
      targetZ: sz,
      aggression: 0.48 + Math.random() * 0.42,
      wantJump: false,
    },
  };
}

function applyClientInput(p, input) {
  if (!p || p.isBot) return;
  const mx = Number(input.moveX) || 0;
  const mz = Number(input.moveZ) || 0;
  const mag = Math.hypot(mx, mz);
  p.input.moveX = mag > 1 ? mx / mag : mx;
  p.input.moveZ = mag > 1 ? mz / mag : mz;
  if (input.jump) p.input.jump = true;
  if (input.shove) p.input.shove = true;
  p.input.attackHeld = !!input.attackHeld;
  if (input.dash) p.input.dash = true;
  if (input.taunt) p.input.taunt = true;
  if (input.interact) p.input.interact = true;
}

/**
 * Steps one player's unified movement, facing direction, jump/landing physics, dash, shove, and taunt.
 * env = {
 *   elapsed: number,
 *   hasAbyss: boolean,
 *   arenaBounds: number,
 *   shoveForce: number,
 *   getGroundSupport(x, z, prevY, player) => { supported, groundY, carryVx, carryVz },
 *   resolveObstacles?(p),
 *   onShoveHit?(attacker, victim),
 *   onEliminate(p),
 *   onEvent(ev),
 *   allPlayers: Map
 * }
 */
function stepPlayerPhysics(p, dt, env) {
  if (!p.alive) return;
  p.survivedTime = env.elapsed;

  if (p.shoveCd > 0) p.shoveCd = Math.max(0, p.shoveCd - dt);
  if (p.shoveAnim > 0) p.shoveAnim = Math.max(0, p.shoveAnim - dt);
  if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt);
  if (p.dashTimer > 0) p.dashTimer = Math.max(0, p.dashTimer - dt);
  if (p.staggerTimer > 0) p.staggerTimer = Math.max(0, p.staggerTimer - dt);
  if (p.tauntCd > 0) p.tauntCd = Math.max(0, p.tauntCd - dt);
  if (p.tauntTimer > 0) p.tauntTimer = Math.max(0, p.tauntTimer - dt);
  if (p.landTimer > 0) p.landTimer = Math.max(0, p.landTimer - dt);
  if (p.coyoteTimer > 0) p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
  if (p.jumpBufferTimer > 0) p.jumpBufferTimer = Math.max(0, p.jumpBufferTimer - dt);

  // Lethal abyss fall state
  if (p.falling) {
    p.vy -= GRAVITY * 1.1 * dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    p.vx *= Math.pow(0.45, dt);
    p.vz *= Math.pow(0.45, dt);

    if (!p.screamSent && p.y < -1.1) {
      p.screamSent = true;
      env.onEvent({ type: 'player_falling', id: p.id, x: p.x, z: p.z });
    }
    if (p.y < -11.5) {
      env.onEliminate(p);
    }
    return;
  }

  // Buffer jump input so pressing Space slightly before touchdown feels ultra-responsive
  if (p.input.jump) {
    p.jumpBufferTimer = JUMP_BUFFER_TIME;
    p.input.jump = false;
  }

  // Taunt action
  if (p.input.taunt && p.tauntCd <= 0) {
    p.tauntCd = 2.5;
    p.tauntTimer = 1.2;
    env.onEvent({ type: 'taunt', id: p.id, x: p.x, z: p.z });
  }
  p.input.taunt = false;

  // Dash action (instant facing toward dash direction)
  if (p.input.dash && p.dashCd <= 0 && p.staggerTimer <= 0) {
    let dx = p.input.moveX;
    let dz = p.input.moveZ;
    const mag = Math.hypot(dx, dz);
    if (mag > 0.08) {
      dx /= mag;
      dz /= mag;
      p.yaw = Math.atan2(dx, dz);
    } else {
      dx = Math.sin(p.yaw);
      dz = Math.cos(p.yaw);
    }
    p.vx = dx * DASH_SPEED;
    p.vz = dz * DASH_SPEED;
    p.dashTimer = 0.2;
    p.dashCd = 2.35;
    env.onEvent({ type: 'dash', id: p.id, x: p.x, y: p.y, z: p.z, yaw: p.yaw });
  }
  p.input.dash = false;

  // Attack / Shove action (modes can override via env.onAttack without affecting existing modes)
  if (env.onAttack) {
    env.onAttack(p, dt);
    p.input.shove = false;
  } else {
    if (p.input.shove && p.shoveCd <= 0 && p.staggerTimer <= 0) {
      p.shoveCd = 1.25;
      p.shoveAnim = 0.28;
      performShove(p, env);
    }
    p.input.shove = false;
  }

  // Jump execution — strictly disallowed in mid-air (no double jump!)
  if (p.jumpBufferTimer > 0 && !p.hasJumped && (p.grounded || p.coyoteTimer > 0) && p.staggerTimer <= 0) {
    p.vy = JUMP_VELOCITY;
    p.grounded = false;
    p.hasJumped = true;
    p.coyoteTimer = 0;
    p.jumpBufferTimer = 0;
    p.landTimer = 0;
    // Inherit moving platform momentum smoothly into jump arc
    p.vx += p.carryVx * 0.55;
    p.vz += p.carryVz * 0.55;
    p.carryVx = 0;
    p.carryVz = 0;
    env.onEvent({ type: 'jump', id: p.id, x: p.x, y: p.y, z: p.z });
  }

  // Horizontal movement & crisp directional facing (always faces movement vector, holds last facing when stopped)
  const mx = p.input.moveX;
  const mz = p.input.moveZ;
  const inputMag = Math.hypot(mx, mz);
  const maxSpeed = MOVE_SPEED * (p.speedMult || 1.0);

  if (inputMag > 0.05) {
    const desiredVx = mx * maxSpeed;
    const desiredVz = mz * maxSpeed;
    const baseAccel = p.grounded ? GROUND_ACCEL : AIR_ACCEL;
    const controlScale = p.staggerTimer > 0 ? 0.24 : p.dashTimer > 0 ? 0.28 : 1.0;
    const stepAccel = baseAccel * controlScale * dt;

    p.vx += clamp(desiredVx - p.vx, -stepAccel, stepAccel);
    p.vz += clamp(desiredVz - p.vz, -stepAccel, stepAccel);

    // Smoothly turn to face exact movement direction (works both on ground and while steering mid-air!)
    if (p.staggerTimer <= 0 && p.dashTimer <= 0) {
      const targetYaw = Math.atan2(mx, mz);
      const diff = normalizeAngle(targetYaw - p.yaw);
      const maxTurn = TURN_SPEED * dt;
      if (Math.abs(diff) <= maxTurn) {
        p.yaw = targetYaw;
      } else {
        p.yaw = normalizeAngle(p.yaw + Math.sign(diff) * maxTurn);
      }
    }
  } else if (p.dashTimer <= 0) {
    const drag = p.grounded ? GROUND_FRICTION * (p.staggerTimer > 0 ? 0.42 : 1.0) : AIR_DRAG;
    const damp = Math.exp(-drag * dt);
    p.vx *= damp;
    p.vz *= damp;
    if (p.grounded && Math.hypot(p.vx, p.vz) < 0.05) {
      p.vx = 0;
      p.vz = 0;
    }
    // Note: p.yaw is intentionally untouched when stopped so player keeps facing their last direction!
  }

  // Integrate horizontal position (including moving platform carry when grounded)
  const prevY = p.y;
  p.x += (p.vx + (p.grounded ? p.carryVx : 0)) * dt;
  p.z += (p.vz + (p.grounded ? p.carryVz : 0)) * dt;

  // Arena bounds & solid obstacle collision (e.g., crates & arena walls in Hot Bomb)
  const bound = env.arenaBounds || 12.5;
  p.x = clamp(p.x, -bound, bound);
  p.z = clamp(p.z, -bound, bound);
  if (env.resolveObstacles) {
    env.resolveObstacles(p);
  }

  // Vertical integration & ground/platform landing detection
  const wasGrounded = p.grounded;
  const prevVy = p.vy;

  if (!p.grounded) {
    // Brief hover grace only if dashing right at ground level with no jump
    if (p.dashTimer > 0 && !p.hasJumped && p.vy <= 0 && p.y >= -0.15) {
      p.vy = 0;
    } else {
      p.vy -= GRAVITY * dt;
    }
    p.y += p.vy * dt;
  }

  const support = env.getGroundSupport(p.x, p.z, prevY, p);

  if (support.supported) {
    if (wasGrounded) {
      // Smoothly stick to moving/bobbing platform height
      if (Math.abs(support.groundY - p.y) <= 0.48) {
        p.y = support.groundY;
        p.vy = 0;
        p.grounded = true;
        p.hasJumped = false;
        p.carryVx = support.carryVx || 0;
        p.carryVz = support.carryVz || 0;
      } else if (p.y > support.groundY + 0.48) {
        // Stepped off an elevated crate onto lower floor -> fall naturally
        p.grounded = false;
        p.coyoteTimer = COYOTE_TIME;
        p.carryVx = 0;
        p.carryVz = 0;
      }
    } else {
      // Airborne landing check: crossing down onto or slightly below platform surface
      if (p.vy <= 0 && prevY >= support.groundY - 0.36 && p.y <= support.groundY + 0.04) {
        p.y = support.groundY;
        p.vy = 0;
        p.grounded = true;
        p.hasJumped = false;
        p.carryVx = support.carryVx || 0;
        p.carryVz = support.carryVz || 0;
        if (prevVy < -3.2) {
          p.landTimer = 0.2;
          env.onEvent({ type: 'land', id: p.id, x: p.x, y: p.y, z: p.z });
        }
      }
    }
  } else {
    // No ground beneath player
    if (wasGrounded) {
      p.grounded = false;
      p.carryVx = 0;
      p.carryVz = 0;
      if (!p.hasJumped) {
        p.coyoteTimer = COYOTE_TIME;
      }
    }
    if (env.hasAbyss && p.y < -1.15 && p.vy < 0) {
      p.falling = true;
    }
  }
}

function performShove(attacker, env) {
  const fx = Math.sin(attacker.yaw);
  const fz = Math.cos(attacker.yaw);
  const force = env.shoveForce || 11.2;
  let hitAny = false;

  for (const victim of env.allPlayers.values()) {
    if (victim.id === attacker.id || !victim.alive || victim.falling) continue;
    const dx = victim.x - attacker.x;
    const dz = victim.z - attacker.z;
    const dy = Math.abs(victim.y - attacker.y);
    const dist = Math.hypot(dx, dz);
    if (dist > 2.08 || dist < 0.001 || dy > 1.35) continue;

    const nx = dx / dist;
    const nz = dz / dist;
    const dot = nx * fx + nz * fz;
    if (dot > 0.22 || dist < 0.95) {
      let kx = fx * 0.55 + nx * 0.45;
      let kz = fz * 0.55 + nz * 0.45;
      const km = Math.hypot(kx, kz) || 1;
      kx /= km;
      kz /= km;

      victim.vx = kx * force;
      victim.vz = kz * force;
      // Small upward pop on shove makes knockback feel punchy
      if (victim.grounded) {
        victim.vy = 2.4;
        victim.grounded = false;
      }
      victim.staggerTimer = 0.34;
      victim.dashTimer = 0;
      victim.lastShovedBy = attacker.id;
      victim.lastShovedAt = env.elapsed;
      hitAny = true;

      if (env.onShoveHit) env.onShoveHit(attacker, victim);

      env.onEvent({
        type: 'shove_hit',
        attackerId: attacker.id,
        victimId: victim.id,
        x: (attacker.x + victim.x) * 0.5,
        y: Math.max(attacker.y, victim.y) + 0.9,
        z: (attacker.z + victim.z) * 0.5,
      });
    }
  }

  env.onEvent({
    type: 'shove_swing',
    id: attacker.id,
    hit: hitAny,
    x: attacker.x,
    z: attacker.z,
    yaw: attacker.yaw,
  });
}

function resolvePlayerCollisions(playersMap, onContact) {
  const aliveList = [];
  for (const p of playersMap.values()) {
    if (p.alive && !p.falling) aliveList.push(p);
  }
  const minDist = PLAYER_RADIUS * 2.05;
  for (let i = 0; i < aliveList.length; i++) {
    for (let j = i + 1; j < aliveList.length; j++) {
      const a = aliveList[i];
      const b = aliveList[j];
      const dy = Math.abs(b.y - a.y);
      if (dy > 1.35) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 0.0001 && dist < minDist) {
        const overlap = (minDist - dist) * 0.5;
        const nx = dx / dist;
        const nz = dz / dist;
        a.x -= nx * overlap;
        a.z -= nz * overlap;
        b.x += nx * overlap;
        b.z += nz * overlap;
        const relVx = a.vx - b.vx;
        const relVz = a.vz - b.vz;
        const sepVel = relVx * nx + relVz * nz;
        if (sepVel > 0) {
          const impulse = sepVel * 0.45;
          a.vx -= nx * impulse;
          a.vz -= nz * impulse;
          b.vx += nx * impulse;
          b.vz += nz * impulse;
        }
        if (onContact) onContact(a, b);
      }
    }
  }
}

function serializePlayerSnapshot(p, extra = null) {
  const obj = {
    id: p.id,
    slot: p.slot,
    x: Number(p.x.toFixed(3)),
    y: Number(p.y.toFixed(3)),
    z: Number(p.z.toFixed(3)),
    vx: Number(p.vx.toFixed(2)),
    vy: Number(p.vy.toFixed(2)),
    vz: Number(p.vz.toFixed(2)),
    yaw: Number(p.yaw.toFixed(3)),
    grounded: p.grounded,
    landTimer: Number(p.landTimer.toFixed(2)),
    alive: p.alive,
    falling: p.falling,
    shoveCd: Number(p.shoveCd.toFixed(2)),
    shoveAnim: Number(p.shoveAnim.toFixed(2)),
    dashCd: Number(p.dashCd.toFixed(2)),
    dashTimer: Number(p.dashTimer.toFixed(2)),
    staggerTimer: Number(p.staggerTimer.toFixed(2)),
    tauntTimer: Number(p.tauntTimer.toFixed(2)),
    eliminations: p.eliminations,
  };
  if (extra) Object.assign(obj, extra);
  return obj;
}

module.exports = {
  PLAYER_RADIUS,
  MOVE_SPEED,
  JUMP_VELOCITY,
  GRAVITY,
  clamp,
  normalizeAngle,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  performShove,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
};
