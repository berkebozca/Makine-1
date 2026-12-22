// Weapon Rain ("SİLAH YAĞMURU") 3D Arena Platform & Equipment Visual Controller
// Strictly decoupled from character files — attaches held items to rig.bodyPivot without touching character meshes/bones/models.
import * as THREE from 'three';

const PLATFORM_HALF = 7.0;

export function buildWeaponRainPlatform(textures, matFn) {
  const group = new THREE.Group();
  const steelMat = matFn({ map: textures.rustedSteel, color: 0x7c827d, roughness: 0.76, metalness: 0.2 });
  const topMat = matFn({
    map: textures.tileGrate,
    color: 0xd9e6dc,
    roughness: 0.76,
    metalness: 0.15,
  });
  const hazardMat = matFn({ map: textures.hazardStripe, roughness: 0.8, metalness: 0.08 });

  // Solid 14x14 industrial deck matching server PLATFORM_HALF = 7.0
  const deckGeo = new THREE.BoxGeometry(PLATFORM_HALF * 2, 0.48, PLATFORM_HALF * 2);
  const deck = new THREE.Mesh(deckGeo, [steelMat, steelMat, topMat, steelMat, steelMat, steelMat]);
  deck.position.y = -0.24;
  deck.receiveShadow = true;
  deck.castShadow = true;
  group.add(deck);

  // Subtle top hazard border rails framing the lethal abyss drop-off
  const rimDist = PLATFORM_HALF + 0.08;
  const barH = new THREE.BoxGeometry(PLATFORM_HALF * 2 + 0.32, 0.14, 0.24);
  const barV = new THREE.BoxGeometry(0.24, 0.14, PLATFORM_HALF * 2 + 0.32);
  for (const [geo, pos] of [
    [barH, [0, -0.02, -rimDist]],
    [barH, [0, -0.02, rimDist]],
    [barV, [-rimDist, -0.02, 0]],
    [barV, [rimDist, -0.02, 0]],
  ]) {
    const m = new THREE.Mesh(geo, hazardMat);
    m.position.set(...pos);
    group.add(m);
  }

  // Heavy lower support frame & 4 suspension chains
  const underGeo = new THREE.BoxGeometry(PLATFORM_HALF * 2 - 0.6, 0.55, PLATFORM_HALF * 2 - 0.6);
  const under = new THREE.Mesh(underGeo, steelMat);
  under.position.y = -0.72;
  group.add(under);

  for (const [cx, cz] of [
    [-7.3, -7.3],
    [7.3, -7.3],
    [-7.3, 7.3],
    [7.3, 7.3],
  ]) {
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 18, 6), steelMat);
    chain.position.set(cx * 1.12, 8.2, cz * 1.12);
    chain.rotation.z = cx > 0 ? -0.18 : 0.18;
    chain.rotation.x = cz > 0 ? 0.18 : -0.18;
    group.add(chain);

    const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.9, 0.32), hazardMat);
    post.position.set(Math.sign(cx) * (PLATFORM_HALF - 0.18), 0.45, Math.sign(cz) * (PLATFORM_HALF - 0.18));
    group.add(post);
  }

  // Central drop-zone cross stencil for clear spatial reading
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(1.4, 1.62, 24),
    new THREE.MeshBasicMaterial({ color: 0x5dff6b, transparent: true, opacity: 0.25, side: THREE.DoubleSide })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.015;
  group.add(ring);

  return group;
}

export function createEquipmentMesh(type) {
  const group = new THREE.Group();
  group.userData.type = type;

  if (type === 'sword') {
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xbef5ff,
      emissive: 0x2299cc,
      emissiveIntensity: 0.45,
      roughness: 0.25,
      metalness: 0.85,
    });
    const guardMat = new THREE.MeshStandardMaterial({ color: 0xd4a438, roughness: 0.4, metalness: 0.7 });
    const gripMat = new THREE.MeshStandardMaterial({ color: 0x2a1c14, roughness: 0.85, metalness: 0.1 });

    const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.045, 0.28, 6), gripMat);
    grip.position.y = -0.14;
    const guard = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.065, 0.09), guardMat);
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.11, 1.02, 0.032), bladeMat);
    blade.position.y = 0.54;
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 4), bladeMat);
    tip.rotation.y = Math.PI / 4;
    tip.position.y = 1.15;

    group.add(grip, guard, blade, tip);
  } else if (type === 'gun') {
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x2c3230, roughness: 0.52, metalness: 0.7 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xffaa28,
      emissive: 0xff6e12,
      emissiveIntensity: 0.55,
      roughness: 0.35,
      metalness: 0.4,
    });

    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.56), bodyMat);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.042, 0.42, 6), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.03, 0.42);
    const muzzle = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.058, 0.08, 6), accentMat);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, 0.03, 0.62);
    const mag = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.24, 0.12), accentMat);
    mag.position.set(0, -0.17, 0.06);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.2, 0.1), bodyMat);
    handle.position.set(0, -0.14, -0.18);
    handle.rotation.x = 0.22;

    const muzzleFlash = new THREE.Mesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xffdf6b, transparent: true, opacity: 0.95 })
    );
    muzzleFlash.position.set(0, 0.03, 0.74);
    muzzleFlash.visible = false;
    group.userData.muzzleFlash = muzzleFlash;

    group.add(receiver, barrel, muzzle, mag, handle, muzzleFlash);
  } else if (type === 'shield') {
    const rimMat = new THREE.MeshStandardMaterial({ color: 0x455666, roughness: 0.5, metalness: 0.75 });
    const coreMat = new THREE.MeshStandardMaterial({
      color: 0x42e09b,
      emissive: 0x1ca872,
      emissiveIntensity: 0.65,
      roughness: 0.28,
      metalness: 0.35,
    });

    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.88, 1.06, 0.1), rimMat);
    const inner = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.82, 0.12), coreMat);
    const boss = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.16, 6), rimMat);
    boss.rotation.x = Math.PI / 2;
    boss.position.z = 0.04;

    group.userData.coreMat = coreMat;
    group.add(plate, inner, boss);
  }

  return group;
}

const EQUIP_COLOR_MAP = {
  sword: 0x48dcff,
  gun: 0xffa82b,
  shield: 0x48f5a2,
};

function makeStatusSprite() {
  const c = document.createElement('canvas');
  c.width = 160;
  c.height = 44;
  const ctx = c.getContext('2d');
  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.55, 0.42, 1);
  sprite.position.set(0, 2.98, 0);
  sprite.renderOrder = 12;
  sprite.userData = { canvas: c, ctx, tex, lastKey: '' };
  return sprite;
}

function drawStatusSprite(sprite, hp, maxHp, shieldHp, shieldMaxHp, equipment, lives, gunAmmo = 0, gunMaxAmmo = 5, swordUses = 0, swordMaxUses = 7) {
  const key = `${hp}|${maxHp}|${shieldHp}|${equipment || ''}|${lives}|${gunAmmo}|${swordUses}`;
  const ud = sprite.userData;
  if (ud.lastKey === key) return;
  ud.lastKey = key;

  const ctx = ud.ctx;
  ctx.clearRect(0, 0, 160, 44);

  // Background frame
  ctx.fillStyle = 'rgba(6, 10, 8, 0.84)';
  ctx.fillRect(6, 10, 148, 28);
  ctx.strokeStyle = 'rgba(93, 255, 107, 0.5)';
  ctx.lineWidth = 2;
  ctx.strokeRect(6, 10, 148, 28);

  // HP bar
  const ratio = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
  ctx.fillStyle = '#1b241d';
  ctx.fillRect(12, 15, 136, 10);
  ctx.fillStyle = ratio > 0.5 ? '#5dff6b' : ratio > 0.25 ? '#ffb536' : '#ff3b30';
  ctx.fillRect(12, 15, Math.round(136 * ratio), 10);

  // Equipment durability / ammo / swing count bar underneath
  if (equipment === 'shield' && shieldHp > 0) {
    for (let i = 0; i < shieldMaxHp; i++) {
      ctx.fillStyle = i < shieldHp ? '#48f5a2' : '#1b2b22';
      ctx.fillRect(12 + i * 28, 28, 24, 6);
    }
  } else if (equipment === 'sword') {
    ctx.fillStyle = '#5ee6ff';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`KILIÇ ${swordUses}/${swordMaxUses}`, 12, 35);
  } else if (equipment === 'gun') {
    ctx.fillStyle = '#ffb536';
    ctx.font = 'bold 10px monospace';
    ctx.fillText(`SİLAH ${gunAmmo}/${gunMaxAmmo}`, 12, 35);
  }

  // Remaining lives indicator
  ctx.fillStyle = '#ff6d66';
  ctx.font = 'bold 11px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('♥'.repeat(Math.max(0, lives)), 146, 35);
  ctx.textAlign = 'left';

  ud.tex.needsUpdate = true;
}

function disposeObjectTree(obj) {
  obj.traverse((child) => {
    if (child.isMesh || child.isSprite) {
      if (child.geometry) child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.map && m.userData?.ownsMap !== false && child.isSprite) m.map.dispose();
        m.dispose();
      }
    }
  });
}

export class WeaponRainVisualController {
  constructor(scene) {
    this.scene = scene;
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);

    this.itemVisuals = new Map();    // itemId -> { group, mesh, shadow, beacon, data }
    this.bulletMeshes = new Map();   // bulletId -> mesh
    this.playerMounts = new Map();   // playerId -> { root, heldType, heldMesh, slashArc, statusSprite, flashTimer }
    this.slashEffects = [];          // transient slash arcs
  }

  clear(rigs = null) {
    for (const v of this.itemVisuals.values()) {
      this.worldGroup.remove(v.group);
      disposeObjectTree(v.group);
    }
    this.itemVisuals.clear();

    for (const m of this.bulletMeshes.values()) {
      this.worldGroup.remove(m);
      disposeObjectTree(m);
    }
    this.bulletMeshes.clear();

    for (const eff of this.slashEffects) {
      this.worldGroup.remove(eff.mesh);
      disposeObjectTree(eff.mesh);
    }
    this.slashEffects = [];

    for (const [pid, mount] of this.playerMounts.entries()) {
      if (mount.root.parent) mount.root.parent.remove(mount.root);
      if (mount.statusSprite?.parent) mount.statusSprite.parent.remove(mount.statusSprite);
      disposeObjectTree(mount.root);
      if (mount.statusSprite) disposeObjectTree(mount.statusSprite);
    }
    this.playerMounts.clear();
  }

  ensurePlayerMount(entry) {
    let mount = this.playerMounts.get(entry.id);
    if (mount && mount.rigRef === entry.rig) return mount;

    const root = new THREE.Group();
    entry.rig.bodyPivot.add(root);

    const statusSprite = makeStatusSprite();
    entry.rig.root.add(statusSprite);

    mount = {
      rigRef: entry.rig,
      root,
      heldType: null,
      heldMesh: null,
      statusSprite,
      flashTimer: 0,
      shieldHp: 0,
      shieldMaxHp: 5,
    };
    this.playerMounts.set(entry.id, mount);
    return mount;
  }

  spawnSlashArc(x, y, z, yaw) {
    const geo = new THREE.RingGeometry(0.85, 1.85, 16, 1, -Math.PI * 0.42, Math.PI * 0.84);
    const mat = new THREE.MeshBasicMaterial({
      color: 0x5ee6ff,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.rotation.z = -yaw + Math.PI / 2;
    mesh.position.set(x, y, z);
    this.worldGroup.add(mesh);
    this.slashEffects.push({ mesh, life: 0.22, maxLife: 0.22 });
  }

  triggerGunFlash(playerId) {
    const mount = this.playerMounts.get(playerId);
    if (mount) mount.flashTimer = 0.08;
  }

  applySnapshot(snap, rigs) {
    if (!snap) return;

    // 1. Sync sky-dropped & grounded items
    const seenItems = new Set();
    for (const it of snap.items || []) {
      seenItems.add(it.id);
      let vis = this.itemVisuals.get(it.id);
      if (!vis) {
        const g = new THREE.Group();
        const mesh = createEquipmentMesh(it.type);
        mesh.scale.setScalar(1.1);
        g.add(mesh);

        const col = EQUIP_COLOR_MAP[it.type] || 0x5dff6b;
        const shadow = new THREE.Mesh(
          new THREE.RingGeometry(0.28, 0.72, 18),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.8,
            side: THREE.DoubleSide,
          })
        );
        shadow.rotation.x = -Math.PI / 2;
        shadow.position.y = 0.03;
        g.add(shadow);

        const fillDisk = new THREE.Mesh(
          new THREE.CircleGeometry(0.5, 16),
          new THREE.MeshBasicMaterial({
            color: 0x050806,
            transparent: true,
            opacity: 0.55,
            side: THREE.DoubleSide,
          })
        );
        fillDisk.rotation.x = -Math.PI / 2;
        fillDisk.position.y = 0.025;
        g.add(fillDisk);

        const beacon = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.22, 14, 8, 1, true),
          new THREE.MeshBasicMaterial({
            color: col,
            transparent: true,
            opacity: 0.24,
            side: THREE.DoubleSide,
          })
        );
        beacon.position.y = 7.0;
        g.add(beacon);

        this.worldGroup.add(g);
        vis = { group: g, mesh, shadow, fillDisk, beacon, data: it };
        this.itemVisuals.set(it.id, vis);
      }
      vis.data = it;
      vis.group.position.set(it.x, 0, it.z);
    }

    for (const [id, vis] of this.itemVisuals.entries()) {
      if (!seenItems.has(id)) {
        this.worldGroup.remove(vis.group);
        disposeObjectTree(vis.group);
        this.itemVisuals.delete(id);
      }
    }

    // 2. Sync active bullets
    const seenBullets = new Set();
    for (const b of snap.bullets || []) {
      seenBullets.add(b.id);
      let m = this.bulletMeshes.get(b.id);
      if (!m) {
        const bg = new THREE.Group();
        const core = new THREE.Mesh(
          new THREE.BoxGeometry(0.14, 0.14, 0.62),
          new THREE.MeshBasicMaterial({ color: 0xffe066 })
        );
        const halo = new THREE.Mesh(
          new THREE.BoxGeometry(0.24, 0.24, 0.85),
          new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.55 })
        );
        bg.add(halo, core);
        this.worldGroup.add(bg);
        m = bg;
        this.bulletMeshes.set(b.id, m);
      }
      m.position.set(b.x, b.y, b.z);
      m.rotation.y = Math.atan2(b.dirX, b.dirZ);
    }

    for (const [id, m] of this.bulletMeshes.entries()) {
      if (!seenBullets.has(id)) {
        this.worldGroup.remove(m);
        disposeObjectTree(m);
        this.bulletMeshes.delete(id);
      }
    }

    // 3. Sync held equipment & overhead status bars
    for (const ps of snap.players || []) {
      const entry = rigs.get(ps.id);
      if (!entry) continue;
      const mount = this.ensurePlayerMount(entry);

      if (mount.heldType !== (ps.equipment || null)) {
        if (mount.heldMesh) {
          mount.root.remove(mount.heldMesh);
          disposeObjectTree(mount.heldMesh);
          mount.heldMesh = null;
        }
        mount.heldType = ps.equipment || null;
        if (mount.heldType) {
          mount.heldMesh = createEquipmentMesh(mount.heldType);
          mount.root.add(mount.heldMesh);
        }
      }

      mount.shieldHp = ps.shieldHp || 0;
      mount.shieldMaxHp = ps.shieldMaxHp || 5;

      // Update shield core tint by remaining durability
      if (mount.heldType === 'shield' && mount.heldMesh?.userData?.coreMat) {
        const ratio = mount.shieldHp / Math.max(1, mount.shieldMaxHp);
        const cm = mount.heldMesh.userData.coreMat;
        if (ratio > 0.6) {
          cm.color.setHex(0x42e09b);
          cm.emissive.setHex(0x1ca872);
        } else if (ratio > 0.3) {
          cm.color.setHex(0xffb536);
          cm.emissive.setHex(0xb87010);
        } else {
          cm.color.setHex(0xff4238);
          cm.emissive.setHex(0x9e1810);
        }
      }

      mount.root.visible = !!ps.alive && !ps.respawning;
      mount.statusSprite.visible = !!ps.alive && !ps.falling && !ps.respawning;
      if (mount.statusSprite.visible) {
        drawStatusSprite(
          mount.statusSprite,
          ps.hp ?? 42,
          ps.maxHp ?? 42,
          ps.shieldHp ?? 0,
          ps.shieldMaxHp ?? 5,
          ps.equipment,
          ps.lives ?? 0,
          ps.gunAmmo ?? 0,
          ps.gunMaxAmmo ?? 5,
          ps.swordUses ?? 0,
          ps.swordMaxUses ?? 7
        );
      }
    }
  }

  update(dt, elapsed, rigs) {
    // Animate items (falling shadow telegraph, grounded bob & spin, despawn blink)
    for (const vis of this.itemVisuals.values()) {
      const it = vis.data;
      if (it.state === 'falling') {
        const heightRatio = Math.max(0.25, Math.min(1, 1 - it.y / 14.0));
        vis.mesh.position.set(0, it.y + 0.5, 0);
        vis.mesh.rotation.y = elapsed * 2.4;
        const pulse = 0.85 + Math.sin(elapsed * 14) * 0.15;
        vis.shadow.scale.setScalar(heightRatio * pulse * 1.25);
        vis.shadow.material.opacity = 0.35 + heightRatio * 0.55;
        vis.fillDisk.scale.setScalar(heightRatio);
        vis.beacon.visible = true;
        vis.beacon.material.opacity = 0.18 + Math.sin(elapsed * 10) * 0.08;
        vis.mesh.visible = true;
      } else {
        vis.mesh.position.set(0, 0.72 + Math.sin(elapsed * 3.8 + it.id) * 0.14, 0);
        vis.mesh.rotation.y = elapsed * 1.8 + it.id;
        vis.shadow.scale.setScalar(0.95 + Math.sin(elapsed * 5) * 0.08);
        vis.shadow.material.opacity = 0.6;
        vis.fillDisk.scale.setScalar(0.75);
        vis.beacon.visible = false;
        // Despawn warning blink in last 3 seconds
        if (it.lifeTimer <= 3.0) {
          vis.mesh.visible = Math.floor(elapsed * 10) % 2 === 0;
        } else {
          vis.mesh.visible = true;
        }
      }
    }

    // Animate held weapons relative to character facing (+Z forward)
    for (const [pid, mount] of this.playerMounts.entries()) {
      const entry = rigs.get(pid);
      if (!entry || !mount.heldMesh) continue;

      if (mount.flashTimer > 0) mount.flashTimer = Math.max(0, mount.flashTimer - dt);

      if (mount.heldType === 'sword') {
        const swingP = entry.swordSwingAnim > 0 ? 1 - entry.swordSwingAnim / 0.30 : -1;
        if (swingP >= 0) {
          const arc = Math.sin(swingP * Math.PI);
          mount.heldMesh.position.set(0.45 - arc * 0.85, 1.05, 0.5 + arc * 0.35);
          mount.heldMesh.rotation.set(Math.PI * 0.42, -0.9 + swingP * 2.4, -0.4);
        } else {
          mount.heldMesh.position.set(0.52, 0.96, 0.32);
          mount.heldMesh.rotation.set(0.52, 0.08, -0.2);
        }
      } else if (mount.heldType === 'gun') {
        const rec = entry.gunRecoilAnim > 0 ? entry.gunRecoilAnim / 0.18 : 0;
        mount.heldMesh.position.set(0.4, 1.02 + rec * 0.04, 0.48 - rec * 0.14);
        mount.heldMesh.rotation.set(-rec * 0.22, 0, 0);
        if (mount.heldMesh.userData.muzzleFlash) {
          mount.heldMesh.userData.muzzleFlash.visible = mount.flashTimer > 0;
        }
      } else if (mount.heldType === 'shield') {
        const bash = entry.shoveAnim > 0 ? Math.sin((entry.shoveAnim / 0.28) * Math.PI) : 0;
        mount.heldMesh.position.set(0.0, 1.02, 0.56 + bash * 0.42);
        mount.heldMesh.rotation.set(bash * 0.18, 0, 0);
      }

      // Spawn-protection subtle pulse visibility on held gear
      mount.root.visible = entry.alive && !entry.respawning;
    }

    // Animate transient slash arcs
    for (let i = this.slashEffects.length - 1; i >= 0; i--) {
      const eff = this.slashEffects[i];
      eff.life -= dt;
      if (eff.life <= 0) {
        this.worldGroup.remove(eff.mesh);
        disposeObjectTree(eff.mesh);
        this.slashEffects.splice(i, 1);
        continue;
      }
      const p = eff.life / eff.maxLife;
      eff.mesh.material.opacity = p * 0.9;
      eff.mesh.scale.setScalar(1.0 + (1 - p) * 0.28);
    }
  }
}
