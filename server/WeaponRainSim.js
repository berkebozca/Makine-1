// Authoritative 5-Player "SİLAH YAĞMURU" (Weapon Rain) Simulation Engine
// Powered by shared PlayerPhysics controller with custom server-authoritative combat & sky drops.

const {
  PLAYER_RADIUS,
  clamp,
  createPlayerState,
  applyClientInput,
  stepPlayerPhysics,
  resolvePlayerCollisions,
  serializePlayerSnapshot,
} = require('./PlayerPhysics');

const PLATFORM_HALF = 7.0;
const SAFE_SPAWN_HALF = 5.4;
const DROP_INTERVAL = 5.0;
const EQUIPMENT_TYPES = ['sword', 'gun', 'shield'];

const MAX_HP = 42;
const SWORD_DAMAGE = 14;  // Exact 3 hits to kill (14 * 3 = 42)
const GUN_DAMAGE = 21;    // Exact 2 hits to kill (21 * 2 = 42)
const SHIELD_DAMAGE = 6;  // Exact 7 hits to kill (6 * 7 = 42)
const MAX_SHIELD_HP = 5;  // Absorbs 5 incoming enemy damage hits (unlimited shield bash attacks)
const MAX_GUN_AMMO = 5;   // Total 5 bullets per gun pickup
const MAX_SWORD_USES = 7; // Total 7 swings per sword pickup
const MAX_LIVES = 2;

const SWORD_CD = 0.55;
const SWORD_ANIM = 0.30;
const SWORD_RANGE = 2.35;

const GUN_FIRE_CD = 1.0;  // Strictly 1 bullet per second
const GUN_RECOIL_ANIM = 0.18;
const BULLET_SPEED = 18.0;
const BULLET_RADIUS = 0.24;
const MAX_BULLET_DIST = 16.0;
const BULLET_KNOCKBACK = 4.4;
const BULLET_KNOCKBACK_SHIELDED = 3.4;

const SHIELD_BASH_CD = 0.75;
const UNARMED_SHOVE_CD = 1.15;
const SHOVE_ANIM = 0.28;
const SHOVE_RANGE = 2.08;

const PICKUP_RADIUS = 1.05;
const ITEM_FALL_SPEED = -9.0;
const ITEM_SPAWN_Y = 14.0;
const ITEM_LIFETIME = 18.0;
const DROPPED_ITEM_LIFETIME = 14.0;
const DROP_LOCK_TIME = 1.0;
const RESPAWN_DELAY = 2.0;
const SPAWN_PROTECT_TIME = 0.85;
const MIN_ITEM_SPACING = 1.8;

// Closest point on 2D segment AB to point P, returns distance
function distPointToSegment2D(px, pz, ax, az, bx, bz) {
  const abx = bx - ax;
  const abz = bz - az;
  const lenSq = abx * abx + abz * abz;
  let t = 0;
  if (lenSq > 0.000001) {
    t = clamp(((px - ax) * abx + (pz - az) * abz) / lenSq, 0, 1);
  }
  const cx = ax + abx * t;
  const cz = az + abz * t;
  return Math.hypot(px - cx, pz - cz);
}

class WeaponRainSim {
  constructor(participants, rules, onEvent) {
    this.gameType = 'weapon_rain';
    this.rules = {
      difficulty: rules.difficulty === 'brutal' ? 'brutal' : 'normal',
      shovePower: clamp(Number(rules.shovePower ?? 1.0), 0.5, 1.8),
    };
    this.onEvent = onEvent || (() => {});

    this.elapsed = 0;
    this.finished = false;
    this.finishDelay = 0;
    this.roundResult = null;
    this.killFeed = [];

    this.items = [];
    this.nextItemId = 1;
    this.dropTimer = DROP_INTERVAL;

    this.bullets = [];
    this.nextBulletId = 1;

    this.players = new Map();
    const count = participants.length;
    const spawnRadius = count <= 2 ? 3.5 : 4.2;
    participants.forEach((p, i) => {
      const angle = -Math.PI / 2 + (i * Math.PI * 2) / Math.max(count, 1);
      const sx = clamp(Math.cos(angle) * spawnRadius, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);
      const sz = clamp(Math.sin(angle) * spawnRadius, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);
      const st = createPlayerState(p, sx, 0, sz, Math.atan2(-sx, -sz));
      Object.assign(st, {
        hp: MAX_HP,
        maxHp: MAX_HP,
        lives: MAX_LIVES,
        deaths: 0,
        equipment: null, // null | 'sword' | 'gun' | 'shield'
        shieldHp: 0,
        shieldMaxHp: MAX_SHIELD_HP,
        gunAmmo: 0,
        gunMaxAmmo: MAX_GUN_AMMO,
        swordUses: 0,
        swordMaxUses: MAX_SWORD_USES,
        attackCd: 0,
        fireCd: 0,
        swordSwingAnim: 0,
        gunRecoilAnim: 0,
        hurtFlash: 0,
        pickupCd: 0,
        respawning: false,
        respawnTimer: 0,
        spawnProtectTimer: 0,
        lastSafeX: sx,
        lastSafeZ: sz,
        lastHitBy: null,
        lastHitCause: null,
        lastHitAt: -99,
      });
      this.players.set(p.id, st);
    });
  }

  setInput(playerId, input) {
    applyClientInput(this.players.get(playerId), input);
  }

  isPositionSupported(x, z) {
    const pad = 0.22;
    return Math.abs(x) <= PLATFORM_HALF + pad && Math.abs(z) <= PLATFORM_HALF + pad;
  }

  pickSafeDropPosition() {
    let best = { x: 0, z: 0 };
    let bestMinDist = -1;
    for (let attempt = 0; attempt < 24; attempt++) {
      const x = (Math.random() * 2 - 1) * SAFE_SPAWN_HALF;
      const z = (Math.random() * 2 - 1) * SAFE_SPAWN_HALF;
      let minDist = Infinity;
      for (const item of this.items) {
        const d = Math.hypot(item.x - x, item.z - z);
        if (d < minDist) minDist = d;
      }
      if (minDist >= MIN_ITEM_SPACING) {
        return { x: Number(x.toFixed(2)), z: Number(z.toFixed(2)) };
      }
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        best = { x, z };
      }
    }
    return { x: Number(best.x.toFixed(2)), z: Number(best.z.toFixed(2)) };
  }

  spawnSkyDrop(forcedType = null, forcedPos = null) {
    const type = EQUIPMENT_TYPES.includes(forcedType)
      ? forcedType
      : EQUIPMENT_TYPES[Math.floor(Math.random() * EQUIPMENT_TYPES.length)];
    const pos = forcedPos
      ? {
          x: clamp(Number(forcedPos.x), -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF),
          z: clamp(Number(forcedPos.z), -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF),
        }
      : this.pickSafeDropPosition();

    const item = {
      id: this.nextItemId++,
      type,
      x: pos.x,
      y: ITEM_SPAWN_Y,
      z: pos.z,
      state: 'falling',
      vy: ITEM_FALL_SPEED,
      durability: type === 'shield' ? MAX_SHIELD_HP : type === 'gun' ? MAX_GUN_AMMO : MAX_SWORD_USES,
      lifeTimer: ITEM_LIFETIME,
      dropperId: null,
      dropLockTimer: 0,
    };
    this.items.push(item);
    this.onEvent({
      type: 'item_spawn',
      itemId: item.id,
      itemType: item.type,
      x: item.x,
      z: item.z,
    });
    return item;
  }

  dropPlayerEquipment(p, offsetFromPlayer = false) {
    if (!p.equipment) return null;
    const eqType = p.equipment;
    const durability =
      eqType === 'shield'
        ? Math.max(1, p.shieldHp)
        : eqType === 'gun'
        ? Math.max(1, p.gunAmmo)
        : Math.max(1, p.swordUses);

    p.equipment = null;
    p.shieldHp = 0;
    p.gunAmmo = 0;
    p.swordUses = 0;

    let dx = 0;
    let dz = 0;
    if (offsetFromPlayer) {
      const ang = p.yaw + Math.PI;
      dx = Math.sin(ang) * 0.85;
      dz = Math.cos(ang) * 0.85;
    }

    const baseX = p.falling || !this.isPositionSupported(p.x, p.z) ? p.lastSafeX : p.x;
    const baseZ = p.falling || !this.isPositionSupported(p.x, p.z) ? p.lastSafeZ : p.z;
    const dropX = clamp(baseX + dx, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);
    const dropZ = clamp(baseZ + dz, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);

    const item = {
      id: this.nextItemId++,
      type: eqType,
      x: Number(dropX.toFixed(2)),
      y: 0,
      z: Number(dropZ.toFixed(2)),
      state: 'grounded',
      vy: 0,
      durability,
      lifeTimer: DROPPED_ITEM_LIFETIME,
      dropperId: p.id,
      dropLockTimer: DROP_LOCK_TIME,
    };
    this.items.push(item);
    this.onEvent({
      type: 'item_drop',
      itemId: item.id,
      itemType: item.type,
      ownerId: p.id,
      x: item.x,
      z: item.z,
    });
    return item;
  }

  updateItems(dt) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.state === 'falling') {
        item.y += item.vy * dt;
        if (item.y <= 0) {
          item.y = 0;
          item.vy = 0;
          item.state = 'grounded';
          this.onEvent({
            type: 'item_land',
            itemId: item.id,
            itemType: item.type,
            x: item.x,
            z: item.z,
          });
        }
      } else {
        if (item.dropLockTimer > 0) item.dropLockTimer = Math.max(0, item.dropLockTimer - dt);
        item.lifeTimer -= dt;
        if (item.lifeTimer <= 0) {
          this.items.splice(i, 1);
          this.onEvent({ type: 'item_despawn', itemId: item.id, itemType: item.type });
        }
      }
    }
  }

  resolvePickups() {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (item.state !== 'grounded') continue;

      let bestPlayer = null;
      let bestDist = Infinity;

      for (const p of this.players.values()) {
        if (!p.alive || p.falling || p.respawning) continue;
        if (p.pickupCd > 0) continue;
        if (item.dropperId === p.id && item.dropLockTimer > 0) continue;
        if (Math.abs(p.y) > 1.25) continue;

        // Skip no-op swap (identical equipment with equal/lower remaining charges)
        if (p.equipment === item.type) {
          const curCharges =
            item.type === 'shield' ? p.shieldHp : item.type === 'gun' ? p.gunAmmo : p.swordUses;
          if (item.durability <= curCharges) continue;
        }

        const dist = Math.hypot(p.x - item.x, p.z - item.z);
        if (dist <= PICKUP_RADIUS) {
          if (
            dist < bestDist - 0.0001 ||
            (Math.abs(dist - bestDist) <= 0.0001 && (!bestPlayer || String(p.id) < String(bestPlayer.id)))
          ) {
            bestDist = dist;
            bestPlayer = p;
          }
        }
      }

      if (bestPlayer) {
        this.items.splice(i, 1);
        if (bestPlayer.equipment) {
          this.dropPlayerEquipment(bestPlayer, true);
        }
        bestPlayer.equipment = item.type;
        bestPlayer.shieldHp = item.type === 'shield' ? item.durability : 0;
        bestPlayer.gunAmmo = item.type === 'gun' ? item.durability : 0;
        bestPlayer.swordUses = item.type === 'sword' ? item.durability : 0;
        bestPlayer.pickupCd = 0.55;
        bestPlayer.fireCd = 0;

        this.onEvent({
          type: 'item_pickup',
          itemId: item.id,
          itemType: item.type,
          playerId: bestPlayer.id,
          playerName: bestPlayer.name,
          x: item.x,
          z: item.z,
          durability: item.durability,
        });
      }
    }
  }

  applyDamage(victim, attacker, amount, cause, knockbackForce, dirX, dirZ, popY = 0, stagger = 0) {
    if (!victim.alive || victim.falling || victim.respawning) return false;
    if (victim.spawnProtectTimer > 0) return false;

    victim.lastHitBy = attacker ? attacker.id : null;
    victim.lastHitCause = cause;
    victim.lastHitAt = this.elapsed;

    // Knockback handling (sword strictly applies 0 knockback!)
    const applyKb = (force, upPop, stag) => {
      if (force <= 0) return;
      const km = Math.hypot(dirX, dirZ) || 1;
      const nx = dirX / km;
      const nz = dirZ / km;
      if (cause === 'gun') {
        // Light knockback impulse capped so a single bullet never flings a player far
        victim.vx = clamp(victim.vx * 0.4 + nx * force, -8.0, 8.0);
        victim.vz = clamp(victim.vz * 0.4 + nz * force, -8.0, 8.0);
        if (upPop > 0 && victim.grounded) {
          victim.vy = upPop;
          victim.grounded = false;
        }
      } else {
        victim.vx = nx * force;
        victim.vz = nz * force;
        if (upPop > 0 && victim.grounded) {
          victim.vy = upPop;
          victim.grounded = false;
        }
      }
      if (stag > 0) {
        victim.staggerTimer = Math.max(victim.staggerTimer, stag);
        victim.dashTimer = 0;
      }
      victim.lastShovedBy = attacker ? attacker.id : victim.lastShovedBy;
      victim.lastShovedAt = this.elapsed;
    };

    // Shield absorbs incoming damage hits (5 hits total)
    if (amount > 0 && victim.equipment === 'shield' && victim.shieldHp > 0) {
      victim.shieldHp -= 1;
      const shieldedKb = cause === 'sword' ? 0 : cause === 'gun' ? BULLET_KNOCKBACK_SHIELDED : knockbackForce;
      applyKb(shieldedKb, cause === 'shield_bash' || cause === 'shove' ? popY : 0, cause === 'gun' ? 0.08 : stagger);

      this.onEvent({
        type: 'shield_block',
        attackerId: attacker ? attacker.id : null,
        victimId: victim.id,
        remaining: victim.shieldHp,
        cause,
        x: victim.x,
        y: victim.y + 1.0,
        z: victim.z,
      });

      if (victim.shieldHp <= 0) {
        victim.equipment = null;
        victim.shieldHp = 0;
        this.onEvent({
          type: 'shield_break',
          playerId: victim.id,
          playerName: victim.name,
          x: victim.x,
          y: victim.y + 1.0,
          z: victim.z,
        });
      }
      return true;
    }

    // Normal hit (unshielded or knockback-only unarmed shove)
    applyKb(knockbackForce, popY, stagger);

    if (amount > 0) {
      victim.hp = Math.max(0, victim.hp - amount);
      victim.hurtFlash = 0.25;
      if (victim.hp <= 0) {
        this.handlePlayerDeath(victim, cause, attacker ? attacker.id : null);
      }
    }
    return true;
  }

  performSwordAttack(attacker) {
    if (attacker.swordUses <= 0) return;
    attacker.swordUses -= 1;
    attacker.attackCd = SWORD_CD;
    attacker.swordSwingAnim = SWORD_ANIM;

    const fx = Math.sin(attacker.yaw);
    const fz = Math.cos(attacker.yaw);
    const hitSet = new Set();
    let hitAny = false;

    for (const victim of this.players.values()) {
      if (victim.id === attacker.id || !victim.alive || victim.falling || victim.respawning) continue;
      if (hitSet.has(victim.id)) continue;

      const dx = victim.x - attacker.x;
      const dz = victim.z - attacker.z;
      const dy = Math.abs(victim.y - attacker.y);
      const dist = Math.hypot(dx, dz);
      if (dist > SWORD_RANGE || dy > 1.45) continue;

      const nx = dist > 0.001 ? dx / dist : fx;
      const nz = dist > 0.001 ? dz / dist : fz;
      const dot = nx * fx + nz * fz;
      if (dot > 0.15 || dist < 1.0) {
        hitSet.add(victim.id);
        hitAny = true;
        // STRICTLY 0 knockback for sword attacks!
        const prevShield = victim.equipment === 'shield' ? victim.shieldHp : 0;
        const applied = this.applyDamage(victim, attacker, SWORD_DAMAGE, 'sword', 0, nx, nz, 0, 0);
        if (applied && !(prevShield > 0)) {
          this.onEvent({
            type: 'sword_hit',
            attackerId: attacker.id,
            victimId: victim.id,
            damage: SWORD_DAMAGE,
            hpLeft: victim.hp,
            x: (attacker.x + victim.x) * 0.5,
            y: Math.max(attacker.y, victim.y) + 1.0,
            z: (attacker.z + victim.z) * 0.5,
          });
        }
      }
    }

    this.onEvent({
      type: 'sword_swing',
      id: attacker.id,
      hit: hitAny,
      usesLeft: attacker.swordUses,
      x: attacker.x,
      y: attacker.y + 1.0,
      z: attacker.z,
      yaw: attacker.yaw,
    });

    if (attacker.swordUses <= 0) {
      attacker.equipment = null;
      attacker.swordUses = 0;
      this.onEvent({
        type: 'weapon_depleted',
        weapon: 'sword',
        playerId: attacker.id,
        playerName: attacker.name,
        x: attacker.x,
        y: attacker.y + 1.0,
        z: attacker.z,
      });
    }
  }

  performGunFire(attacker) {
    if (attacker.gunAmmo <= 0) return null;
    attacker.gunAmmo -= 1;
    attacker.fireCd = GUN_FIRE_CD;
    attacker.gunRecoilAnim = GUN_RECOIL_ANIM;

    const dirX = Math.sin(attacker.yaw);
    const dirZ = Math.cos(attacker.yaw);
    const startX = attacker.x + dirX * 0.65;
    const startZ = attacker.z + dirZ * 0.65;
    const bullet = {
      id: this.nextBulletId++,
      ownerId: attacker.id,
      x: startX,
      y: attacker.y + 1.02,
      z: startZ,
      dirX,
      dirZ,
      distTraveled: 0,
    };
    this.bullets.push(bullet);

    this.onEvent({
      type: 'gun_fire',
      id: attacker.id,
      bulletId: bullet.id,
      ammoLeft: attacker.gunAmmo,
      x: startX,
      y: bullet.y,
      z: startZ,
      dirX,
      dirZ,
    });

    if (attacker.gunAmmo <= 0) {
      attacker.equipment = null;
      attacker.gunAmmo = 0;
      this.onEvent({
        type: 'weapon_depleted',
        weapon: 'gun',
        playerId: attacker.id,
        playerName: attacker.name,
        x: attacker.x,
        y: attacker.y + 1.0,
        z: attacker.z,
      });
    }
    return bullet;
  }

  performShieldOrShove(attacker, hasShield) {
    attacker.shoveCd = hasShield ? SHIELD_BASH_CD : UNARMED_SHOVE_CD;
    attacker.shoveAnim = SHOVE_ANIM;

    const fx = Math.sin(attacker.yaw);
    const fz = Math.cos(attacker.yaw);
    const force = 10.5 * this.rules.shovePower;
    const dmg = hasShield ? SHIELD_DAMAGE : 0;
    const cause = hasShield ? 'shield_bash' : 'shove';
    let hitAny = false;

    for (const victim of this.players.values()) {
      if (victim.id === attacker.id || !victim.alive || victim.falling || victim.respawning) continue;
      const dx = victim.x - attacker.x;
      const dz = victim.z - attacker.z;
      const dy = Math.abs(victim.y - attacker.y);
      const dist = Math.hypot(dx, dz);
      if (dist > SHOVE_RANGE || dist < 0.001 || dy > 1.35) continue;

      const nx = dx / dist;
      const nz = dz / dist;
      const dot = nx * fx + nz * fz;
      if (dot > 0.22 || dist < 0.95) {
        let kx = fx * 0.55 + nx * 0.45;
        let kz = fz * 0.55 + nz * 0.45;
        const km = Math.hypot(kx, kz) || 1;
        kx /= km;
        kz /= km;

        hitAny = true;
        this.applyDamage(victim, attacker, dmg, cause, force, kx, kz, 2.2, 0.30);

        this.onEvent({
          type: 'shove_hit',
          attackerId: attacker.id,
          victimId: victim.id,
          shieldBash: hasShield,
          damage: dmg,
          hpLeft: victim.hp,
          x: (attacker.x + victim.x) * 0.5,
          y: Math.max(attacker.y, victim.y) + 0.9,
          z: (attacker.z + victim.z) * 0.5,
        });
      }
    }

    this.onEvent({
      type: 'shove_swing',
      id: attacker.id,
      hit: hitAny,
      x: attacker.x,
      z: attacker.z,
      yaw: attacker.yaw,
    });
  }

  handleAttack(p) {
    if (p.staggerTimer > 0) return;

    if (p.equipment === 'gun') {
      // Supports both pressing attack AND holding attack for automatic 1 bullet/sec fire!
      if ((p.input.shove || p.input.attackHeld) && p.fireCd <= 0) {
        this.performGunFire(p);
      }
    } else if (p.equipment === 'sword') {
      if (p.input.shove && p.attackCd <= 0) {
        this.performSwordAttack(p);
      }
    } else if (p.equipment === 'shield') {
      if (p.input.shove && p.shoveCd <= 0) {
        this.performShieldOrShove(p, true);
      }
    } else {
      if (p.input.shove && p.shoveCd <= 0) {
        this.performShieldOrShove(p, false);
      }
    }
  }

  updateBullets(dt) {
    const hitRadius = PLAYER_RADIUS + BULLET_RADIUS;
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i];
      const prevX = b.x;
      const prevZ = b.z;
      const stepDist = BULLET_SPEED * dt;
      b.x += b.dirX * stepDist;
      b.z += b.dirZ * stepDist;
      b.distTraveled += stepDist;

      // Swept segment-to-circle player collision
      let hitVictim = null;
      for (const p of this.players.values()) {
        if (p.id === b.ownerId || !p.alive || p.falling || p.respawning) continue;
        if (Math.abs(p.y + 0.95 - b.y) > 1.35) continue;
        const d = distPointToSegment2D(p.x, p.z, prevX, prevZ, b.x, b.z);
        if (d <= hitRadius) {
          hitVictim = p;
          break;
        }
      }

      if (hitVictim) {
        const owner = this.players.get(b.ownerId) || null;
        const prevShield = hitVictim.equipment === 'shield' ? hitVictim.shieldHp : 0;
        this.applyDamage(hitVictim, owner, GUN_DAMAGE, 'gun', BULLET_KNOCKBACK, b.dirX, b.dirZ, 0.55, 0.14);
        if (!(prevShield > 0)) {
          this.onEvent({
            type: 'bullet_hit',
            attackerId: b.ownerId,
            victimId: hitVictim.id,
            bulletId: b.id,
            damage: GUN_DAMAGE,
            hpLeft: hitVictim.hp,
            x: b.x,
            y: b.y,
            z: b.z,
          });
        }
        this.bullets.splice(i, 1);
        continue;
      }

      // Despawn bullets leaving platform bounds or exceeding maximum range
      if (
        b.distTraveled >= MAX_BULLET_DIST ||
        Math.abs(b.x) > PLATFORM_HALF + 2.0 ||
        Math.abs(b.z) > PLATFORM_HALF + 2.0
      ) {
        this.bullets.splice(i, 1);
      }
    }
  }

  handlePlayerDeath(p, cause, explicitKillerId = null) {
    if (!p.alive) return;

    // Always drop carried equipment safely before clearing state
    if (p.equipment) {
      this.dropPlayerEquipment(p, false);
    }

    let killer = null;
    if (explicitKillerId && explicitKillerId !== p.id) {
      killer = this.players.get(explicitKillerId) || null;
    } else if (p.lastHitBy && p.lastHitBy !== p.id && this.elapsed - p.lastHitAt <= 4.5) {
      killer = this.players.get(p.lastHitBy) || null;
    } else if (p.lastShovedBy && p.lastShovedBy !== p.id && this.elapsed - p.lastShovedAt <= 4.5) {
      killer = this.players.get(p.lastShovedBy) || null;
    }
    if (killer) killer.eliminations += 1;

    p.alive = false;
    p.falling = false;
    p.deaths += 1;
    p.lives = Math.max(0, p.lives - 1);
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;

    if (p.lives > 0) {
      p.respawning = true;
      p.respawnTimer = RESPAWN_DELAY;
      this.onEvent({
        type: 'player_died',
        cause,
        willRespawn: true,
        livesLeft: p.lives,
        victimId: p.id,
        victimName: p.name,
        victimSlot: p.slot,
        killerId: killer ? killer.id : null,
        killerName: killer ? killer.name : null,
        killerSlot: killer ? killer.slot : null,
      });
    } else {
      p.respawning = false;
      p.respawnTimer = 0;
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
      this.onEvent({ type: 'eliminated', ...entry });
    }
  }

  eliminatePlayer(p) {
    // Used by RoomManager on disconnect / forced removal
    if (!p || (!p.alive && !p.respawning)) return;
    p.lives = 1;
    p.alive = true;
    p.respawning = false;
    this.handlePlayerDeath(p, 'disconnect', null);
  }

  respawnPlayer(p) {
    let bestPos = { x: 0, z: 0 };
    let bestScore = -1;
    for (let attempt = 0; attempt < 16; attempt++) {
      const cx = (Math.random() * 2 - 1) * 4.8;
      const cz = (Math.random() * 2 - 1) * 4.8;
      let minDist = Infinity;
      for (const other of this.players.values()) {
        if (other.id === p.id || !other.alive || other.falling) continue;
        const d = Math.hypot(other.x - cx, other.z - cz);
        if (d < minDist) minDist = d;
      }
      if (minDist > bestScore) {
        bestScore = minDist;
        bestPos = { x: cx, z: cz };
      }
    }

    p.x = bestPos.x;
    p.y = 1.5;
    p.z = bestPos.z;
    p.vx = 0;
    p.vy = 0;
    p.vz = 0;
    p.grounded = false;
    p.hasJumped = false;
    p.alive = true;
    p.falling = false;
    p.screamSent = false;
    p.respawning = false;
    p.respawnTimer = 0;
    p.hp = MAX_HP;
    p.equipment = null; // Always respawns unarmed
    p.shieldHp = 0;
    p.gunAmmo = 0;
    p.swordUses = 0;
    p.attackCd = 0;
    p.fireCd = 0;
    p.swordSwingAnim = 0;
    p.gunRecoilAnim = 0;
    p.hurtFlash = 0;
    p.staggerTimer = 0;
    p.dashTimer = 0;
    p.spawnProtectTimer = SPAWN_PROTECT_TIME;
    p.lastSafeX = bestPos.x;
    p.lastSafeZ = bestPos.z;
    p.lastHitBy = null;
    p.lastHitCause = null;
    p.lastShovedBy = null;

    this.onEvent({
      type: 'player_respawned',
      id: p.id,
      name: p.name,
      x: p.x,
      y: p.y,
      z: p.z,
      livesLeft: p.lives,
    });
  }

  step(dt) {
    if (this.finished) return;
    this.elapsed += dt;

    // Server-authoritative 5-second sky equipment drop cadence
    this.dropTimer -= dt;
    if (this.dropTimer <= 0) {
      this.dropTimer += DROP_INTERVAL;
      this.spawnSkyDrop();
    }

    // Per-player Weapon Rain timers & respawn countdown
    for (const p of this.players.values()) {
      if (p.attackCd > 0) p.attackCd = Math.max(0, p.attackCd - dt);
      if (p.fireCd > 0) p.fireCd = Math.max(0, p.fireCd - dt);
      if (p.swordSwingAnim > 0) p.swordSwingAnim = Math.max(0, p.swordSwingAnim - dt);
      if (p.gunRecoilAnim > 0) p.gunRecoilAnim = Math.max(0, p.gunRecoilAnim - dt);
      if (p.hurtFlash > 0) p.hurtFlash = Math.max(0, p.hurtFlash - dt);
      if (p.pickupCd > 0) p.pickupCd = Math.max(0, p.pickupCd - dt);
      if (p.spawnProtectTimer > 0) p.spawnProtectTimer = Math.max(0, p.spawnProtectTimer - dt);

      if (p.respawning) {
        p.respawnTimer -= dt;
        if (p.respawnTimer <= 0) {
          this.respawnPlayer(p);
        }
      }
      if (p.isBot && p.alive && !p.falling) {
        this.updateBot(p, dt);
      }
    }

    const env = {
      elapsed: this.elapsed,
      hasAbyss: true,
      arenaBounds: 11.5,
      shoveForce: 10.5 * this.rules.shovePower,
      allPlayers: this.players,
      getGroundSupport: (x, z) => ({
        supported: this.isPositionSupported(x, z),
        groundY: 0,
        carryVx: 0,
        carryVz: 0,
      }),
      onAttack: (pl) => this.handleAttack(pl),
      onEliminate: (pl) => this.handlePlayerDeath(pl, 'fall', null),
      onEvent: this.onEvent,
    };

    for (const p of this.players.values()) {
      stepPlayerPhysics(p, dt, env);
      if (p.alive && !p.falling && this.isPositionSupported(p.x, p.z) && Math.abs(p.x) <= PLATFORM_HALF && Math.abs(p.z) <= PLATFORM_HALF) {
        p.lastSafeX = clamp(p.x, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);
        p.lastSafeZ = clamp(p.z, -SAFE_SPAWN_HALF, SAFE_SPAWN_HALF);
      }
    }

    resolvePlayerCollisions(this.players);
    this.updateItems(dt);
    this.resolvePickups();
    this.updateBullets(dt);
    this.checkRoundEnd(dt);
  }

  checkRoundEnd(dt) {
    const contenders = [...this.players.values()].filter((p) => p.lives > 0);
    const totalCount = this.players.size;

    let shouldFinish = false;
    let reason = '';

    if (totalCount >= 2 && contenders.length <= 1) {
      shouldFinish = true;
      reason = contenders.length === 1 ? 'LAST_SURVIVOR' : 'DRAW';
    } else if (totalCount === 1 && contenders.length === 0) {
      shouldFinish = true;
      reason = 'ALL_ELIMINATED';
    }

    if (shouldFinish) {
      this.finishDelay += dt;
      if (this.finishDelay >= 1.45) {
        this.finished = true;
        const winners = contenders.map((p) => p.id);
        const standings = [...this.players.values()].map((p) => ({
          id: p.id,
          slot: p.slot,
          name: p.name,
          isBot: p.isBot,
          alive: p.lives > 0,
          lives: p.lives,
          deaths: p.deaths,
          eliminations: p.eliminations,
          survivedTime: Number(p.survivedTime.toFixed(1)),
          roundPoints: (p.lives > 0 ? 100 : Math.floor(p.survivedTime * 2)) + p.eliminations * 40 + p.lives * 25,
        }));
        standings.sort((a, b) => {
          if (b.lives !== a.lives) return b.lives - a.lives;
          return b.roundPoints - a.roundPoints;
        });

        this.roundResult = {
          gameType: this.gameType,
          reason,
          isDraw: reason === 'DRAW',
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
    bot.input.attackHeld = false;
    bot.botState.rethinkTimer -= dt;

    // Pull safely away from abyss edges
    const nearEdge = Math.abs(bot.x) > 5.0 || Math.abs(bot.z) > 5.0;
    if (nearEdge) {
      const mag = Math.hypot(bot.x, bot.z) || 1;
      bot.input.moveX = -bot.x / mag;
      bot.input.moveZ = -bot.z / mag;
      return;
    }

    // Find closest alive opponent
    let nearestEnemy = null;
    let enemyDist = Infinity;
    for (const other of this.players.values()) {
      if (other.id === bot.id || !other.alive || other.falling || other.respawning) continue;
      const d = Math.hypot(other.x - bot.x, other.z - bot.z);
      if (d < enemyDist) {
        enemyDist = d;
        nearestEnemy = other;
      }
    }

    // Look for grounded equipment when unarmed or low on remaining charges
    let desiredItem = null;
    if (
      !bot.equipment ||
      (bot.equipment === 'shield' && bot.shieldHp <= 1) ||
      (bot.equipment === 'gun' && bot.gunAmmo <= 1) ||
      (bot.equipment === 'sword' && bot.swordUses <= 1)
    ) {
      let bestDist = Infinity;
      for (const item of this.items) {
        if (item.state !== 'grounded') continue;
        if (item.dropperId === bot.id && item.dropLockTimer > 0) continue;
        const d = Math.hypot(item.x - bot.x, item.z - bot.z);
        if (d < bestDist) {
          bestDist = d;
          desiredItem = item;
        }
      }
    }

    if (desiredItem) {
      const dx = desiredItem.x - bot.x;
      const dz = desiredItem.z - bot.z;
      const d = Math.hypot(dx, dz) || 1;
      bot.input.moveX = dx / d;
      bot.input.moveZ = dz / d;
      return;
    }

    if (!nearestEnemy) {
      bot.input.moveX = 0;
      bot.input.moveZ = 0;
      return;
    }

    const dx = nearestEnemy.x - bot.x;
    const dz = nearestEnemy.z - bot.z;
    const d = Math.hypot(dx, dz) || 1;

    if (bot.equipment === 'gun') {
      bot.yaw = Math.atan2(dx, dz);
      // Maintain medium kiting distance 3.0..7.5 and hold automatic fire
      if (d < 3.0) {
        bot.input.moveX = -dx / d;
        bot.input.moveZ = -dz / d;
      } else if (d > 7.5) {
        bot.input.moveX = dx / d;
        bot.input.moveZ = dz / d;
      } else {
        bot.input.moveX = (-dz / d) * (bot.slot % 2 === 0 ? 0.6 : -0.6);
        bot.input.moveZ = (dx / d) * (bot.slot % 2 === 0 ? 0.6 : -0.6);
      }
      bot.input.attackHeld = true;
      if (bot.fireCd <= 0) bot.input.shove = true;
    } else if (bot.equipment === 'sword') {
      bot.input.moveX = dx / d;
      bot.input.moveZ = dz / d;
      if (d <= 2.0 && bot.attackCd <= 0) {
        bot.yaw = Math.atan2(dx, dz);
        bot.input.shove = true;
      }
    } else {
      bot.input.moveX = dx / d;
      bot.input.moveZ = dz / d;
      if (d <= 1.85 && bot.shoveCd <= 0) {
        bot.yaw = Math.atan2(dx, dz);
        bot.input.shove = true;
      }
    }
  }

  getSnapshot() {
    const players = [];
    for (const p of this.players.values()) {
      players.push(
        serializePlayerSnapshot(p, {
          hp: p.hp,
          maxHp: p.maxHp,
          lives: p.lives,
          maxLives: MAX_LIVES,
          deaths: p.deaths,
          equipment: p.equipment,
          shieldHp: p.shieldHp,
          shieldMaxHp: MAX_SHIELD_HP,
          gunAmmo: p.gunAmmo,
          gunMaxAmmo: MAX_GUN_AMMO,
          swordUses: p.swordUses,
          swordMaxUses: MAX_SWORD_USES,
          attackCd: Number(p.attackCd.toFixed(2)),
          fireCd: Number(p.fireCd.toFixed(2)),
          swordSwingAnim: Number(p.swordSwingAnim.toFixed(2)),
          gunRecoilAnim: Number(p.gunRecoilAnim.toFixed(2)),
          hurtFlash: Number(p.hurtFlash.toFixed(2)),
          respawning: p.respawning,
          respawnTimer: Number(Math.max(0, p.respawnTimer).toFixed(1)),
          spawnProtect: p.spawnProtectTimer > 0,
        })
      );
    }

    return {
      gameType: this.gameType,
      elapsed: Number(this.elapsed.toFixed(2)),
      nextDropIn: Number(Math.max(0, this.dropTimer).toFixed(1)),
      platformHalf: PLATFORM_HALF,
      players,
      items: this.items.map((it) => ({
        id: it.id,
        type: it.type,
        x: Number(it.x.toFixed(2)),
        y: Number(it.y.toFixed(2)),
        z: Number(it.z.toFixed(2)),
        state: it.state,
        durability: it.durability,
        lifeTimer: Number(Math.max(0, it.lifeTimer).toFixed(1)),
      })),
      bullets: this.bullets.map((b) => ({
        id: b.id,
        ownerId: b.ownerId,
        x: Number(b.x.toFixed(2)),
        y: Number(b.y.toFixed(2)),
        z: Number(b.z.toFixed(2)),
        dirX: Number(b.dirX.toFixed(3)),
        dirZ: Number(b.dirZ.toFixed(3)),
      })),
    };
  }
}

module.exports = {
  WeaponRainSim,
  PLATFORM_HALF,
  MAX_HP,
  MAX_SHIELD_HP,
  MAX_GUN_AMMO,
  MAX_SWORD_USES,
  MAX_LIVES,
  DROP_INTERVAL,
  EQUIPMENT_TYPES,
  SWORD_DAMAGE,
  GUN_DAMAGE,
  SHIELD_DAMAGE,
  GUN_FIRE_CD,
  MAX_BULLET_DIST,
};
