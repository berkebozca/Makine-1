// Laser Arena ("LAZER ARENASI") 3D Circular Chamber, Emitter Turrets, Beam & Ring Visual Controller
import * as THREE from 'three';

const ARENA_RADIUS = 9.0;
const HUB_RADIUS = 0.65;

export function buildLaserArena(textures, matFn) {
  const group = new THREE.Group();
  const floorMat = matFn({ map: textures.concrete, color: 0x3b4440, roughness: 0.88, metalness: 0.14 });
  const steelMat = matFn({ map: textures.rustedSteel, color: 0x626b67, roughness: 0.72, metalness: 0.3 });
  const hazardMat = matFn({ map: textures.hazardStripe, roughness: 0.78, metalness: 0.12 });

  // Solid circular chamber deck (matches ARENA_RADIUS = 9.0)
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(ARENA_RADIUS + 0.15, ARENA_RADIUS + 0.55, 0.56, 36), floorMat);
  deck.position.y = -0.28;
  deck.receiveShadow = true;
  group.add(deck);

  // Subtle concentric metallic distance rings on the arena floor
  const guideMat = new THREE.MeshBasicMaterial({ color: 0x26443d, side: THREE.DoubleSide, transparent: true, opacity: 0.65 });
  for (const r of [2.4, 4.8, 7.2]) {
    const ring = new THREE.Mesh(new THREE.RingGeometry(r - 0.05, r + 0.05, 48), guideMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.014;
    group.add(ring);
  }

  // Outer perimeter hazard caution ring
  const hazardRing = new THREE.Mesh(
    new THREE.RingGeometry(ARENA_RADIUS - 0.48, ARENA_RADIUS, 48),
    new THREE.MeshBasicMaterial({ map: textures.hazardStripe, side: THREE.DoubleSide })
  );
  hazardRing.rotation.x = -Math.PI / 2;
  hazardRing.position.y = 0.018;
  group.add(hazardRing);

  // Low outer containment rim + 12 laser emitter turrets
  const rimWall = new THREE.Mesh(new THREE.TorusGeometry(ARENA_RADIUS + 0.12, 0.18, 6, 48), steelMat);
  rimWall.rotation.x = Math.PI / 2;
  rimWall.position.y = 0.22;
  group.add(rimWall);

  const turretCount = 12;
  const turretLensMat = new THREE.MeshBasicMaterial({ color: 0xff2640 });
  for (let i = 0; i < turretCount; i++) {
    const ang = (i / turretCount) * Math.PI * 2;
    const tx = Math.cos(ang) * (ARENA_RADIUS + 0.22);
    const tz = Math.sin(ang) * (ARENA_RADIUS + 0.22);

    const turret = new THREE.Group();
    turret.position.set(tx, 0, tz);
    turret.lookAt(0, 0, 0);

    const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 1.35, 0.62), steelMat);
    base.position.y = 0.67;
    base.castShadow = true;

    const band = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.2, 0.68), hazardMat);
    band.position.y = 1.24;

    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.36, 8), steelMat);
    nozzle.rotation.x = Math.PI / 2;
    nozzle.position.set(0, 0.92, 0.34);

    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), turretLensMat);
    lens.position.set(0, 0.92, 0.52);

    turret.add(base, band, nozzle, lens);
    group.add(turret);
  }

  // Central emitter hub pylon (matches HUB_RADIUS = 0.65)
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(HUB_RADIUS - 0.08, HUB_RADIUS, 1.65, 16), steelMat);
  hub.position.y = 0.825;
  hub.castShadow = true;
  hub.receiveShadow = true;
  group.add(hub);

  const hubBand = new THREE.Mesh(new THREE.CylinderGeometry(HUB_RADIUS + 0.04, HUB_RADIUS + 0.04, 0.22, 16), hazardMat);
  hubBand.position.y = 1.52;
  group.add(hubBand);

  const hubCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.46, 0.46, 0.34, 12),
    new THREE.MeshBasicMaterial({ color: 0xffb536 })
  );
  hubCore.position.y = 0.45;
  group.add(hubCore);

  const hubBeacon = new THREE.Mesh(
    new THREE.SphereGeometry(0.28, 10, 10),
    new THREE.MeshBasicMaterial({ color: 0xff2640 })
  );
  hubBeacon.position.y = 1.82;
  group.add(hubBeacon);

  return group;
}

export class LaserArenaVisualController {
  constructor(parentGroup) {
    this.parent = parentGroup;
    this.beamMeshes = new Map(); // id -> { group, core, sheath, curtain, endA, endB, state, jumpable, isSniper, locked, ratio }
    this.ringMeshes = new Map(); // id -> { group, core, sheath, matCore, matSheath, state, radius, ratio }
    this.unitCylGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1, false);
    this.unitCurtainGeo = new THREE.BoxGeometry(1, 1, 1);
    this.unitEndGeo = new THREE.SphereGeometry(1, 8, 8);
    this.unitTorusGeo = new THREE.TorusGeometry(1, 0.06, 8, 48);
  }

  createBeamEntry(l) {
    const group = new THREE.Group();
    const coreMat = new THREE.MeshBasicMaterial({
      color: l.jumpable ? 0xffb536 : 0xff2640,
      transparent: true,
      opacity: 0.92,
    });
    const sheathMat = new THREE.MeshBasicMaterial({
      color: l.jumpable ? 0x48e5ff : 0xff4b60,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    });
    const curtainMat = new THREE.MeshBasicMaterial({
      color: 0xff2640,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
    });

    const core = new THREE.Mesh(this.unitCylGeo, coreMat);
    core.rotation.z = Math.PI / 2;

    const sheath = new THREE.Mesh(this.unitCylGeo, sheathMat);
    sheath.rotation.z = Math.PI / 2;

    const curtain = new THREE.Mesh(this.unitCurtainGeo, curtainMat);
    curtain.visible = !l.jumpable;

    const endA = new THREE.Mesh(this.unitEndGeo, coreMat);
    const endB = new THREE.Mesh(this.unitEndGeo, coreMat);

    group.add(core, sheath, curtain, endA, endB);
    this.parent.add(group);

    return {
      group,
      core,
      sheath,
      curtain,
      endA,
      endB,
      coreMat,
      sheathMat,
      curtainMat,
      state: l.state,
      jumpable: !!l.jumpable,
      isSniper: !!l.isSniper,
      locked: !!l.locked,
      ratio: l.telegraphRatio || 0,
    };
  }

  createRingEntry(r) {
    const group = new THREE.Group();
    const matCore = new THREE.MeshBasicMaterial({
      color: 0x48e5ff,
      transparent: true,
      opacity: 0.92,
    });
    const matSheath = new THREE.MeshBasicMaterial({
      color: 0xffb536,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
    });
    const core = new THREE.Mesh(this.unitTorusGeo, matCore);
    core.rotation.x = Math.PI / 2;
    const sheath = new THREE.Mesh(this.unitTorusGeo, matSheath);
    sheath.rotation.x = Math.PI / 2;
    sheath.scale.set(1.0, 1.0, 2.2);

    group.add(core, sheath);
    this.parent.add(group);

    return {
      group,
      core,
      sheath,
      matCore,
      matSheath,
      state: r.state,
      radius: r.radius,
      ratio: r.telegraphRatio || 0,
    };
  }

  applySnapshot(snap) {
    const seenBeams = new Set();
    for (const l of snap.lasers || []) {
      seenBeams.add(l.id);
      let entry = this.beamMeshes.get(l.id);
      if (!entry) {
        entry = this.createBeamEntry(l);
        this.beamMeshes.set(l.id, entry);
      }
      entry.state = l.state;
      entry.jumpable = !!l.jumpable;
      entry.isSniper = !!l.isSniper;
      entry.locked = !!l.locked;
      entry.ratio = l.telegraphRatio ?? 1;

      const dx = l.bx - l.ax;
      const dz = l.bz - l.az;
      const len = Math.max(0.05, Math.hypot(dx, dz));
      const mx = (l.ax + l.bx) * 0.5;
      const mz = (l.az + l.bz) * 0.5;
      const ang = -Math.atan2(dz, dx);

      entry.group.position.set(mx, l.y || (l.jumpable ? 0.45 : 1.0), mz);
      entry.group.rotation.y = ang;

      const isActive = l.state === 'active';
      const coreR = isActive ? (l.isSniper ? 0.24 : 0.16) : 0.04;
      const sheathR = isActive ? (l.isSniper ? 0.42 : 0.3) : 0.09;

      entry.core.scale.set(coreR, len, coreR);
      entry.sheath.scale.set(sheathR, len, sheathR);
      entry.endA.position.set(-len * 0.5, 0, 0);
      entry.endB.position.set(len * 0.5, 0, 0);
      entry.endA.scale.setScalar(coreR * 1.15);
      entry.endB.scale.setScalar(coreR * 1.15);

      if (!l.jumpable) {
        entry.curtain.visible = true;
        entry.curtain.scale.set(len, isActive ? 1.85 : 0.35, isActive ? 0.16 : 0.04);
      } else {
        entry.curtain.visible = false;
      }

      if (l.jumpable) {
        entry.coreMat.color.setHex(isActive ? 0xffc845 : 0x48e5ff);
        entry.sheathMat.color.setHex(isActive ? 0x48e5ff : 0xffb536);
      } else if (l.isSniper && isActive) {
        entry.coreMat.color.setHex(0xffffff);
        entry.sheathMat.color.setHex(0xff1e3a);
        entry.curtainMat.color.setHex(0xff1e3a);
      } else if (l.isSniper && l.locked) {
        entry.coreMat.color.setHex(0xffe066);
        entry.sheathMat.color.setHex(0xff2640);
        entry.curtainMat.color.setHex(0xff2640);
      } else {
        entry.coreMat.color.setHex(0xff2640);
        entry.sheathMat.color.setHex(0xff5268);
        entry.curtainMat.color.setHex(0xff2640);
      }
    }

    for (const [id, entry] of this.beamMeshes.entries()) {
      if (!seenBeams.has(id)) {
        this.disposeBeam(entry);
        this.beamMeshes.delete(id);
      }
    }

    const seenRings = new Set();
    for (const r of snap.rings || []) {
      seenRings.add(r.id);
      let entry = this.ringMeshes.get(r.id);
      if (!entry) {
        entry = this.createRingEntry(r);
        this.ringMeshes.set(r.id, entry);
      }
      entry.state = r.state;
      entry.radius = Math.max(0.25, r.radius);
      entry.ratio = r.telegraphRatio ?? 1;

      const isActive = r.state === 'active';
      entry.group.position.y = r.y || 0.42;
      entry.core.scale.set(entry.radius, entry.radius, isActive ? 2.1 : 0.7);
      entry.sheath.scale.set(entry.radius, entry.radius, isActive ? 3.8 : 1.4);
      entry.matCore.color.setHex(isActive ? 0xffc845 : 0x48e5ff);
      entry.matSheath.color.setHex(isActive ? 0x48e5ff : 0xffb536);
    }

    for (const [id, entry] of this.ringMeshes.entries()) {
      if (!seenRings.has(id)) {
        this.disposeRing(entry);
        this.ringMeshes.delete(id);
      }
    }
  }

  update(_dt, elapsed) {
    for (const entry of this.beamMeshes.values()) {
      if (entry.state === 'telegraph') {
        const freq = entry.isSniper && entry.locked ? 34 : 14 + entry.ratio * 18;
        const blink = Math.sin(elapsed * freq) * 0.5 + 0.5;
        entry.coreMat.opacity = 0.25 + blink * 0.65;
        entry.sheathMat.opacity = 0.08 + blink * 0.2;
        entry.curtainMat.opacity = 0.05 + blink * 0.14;
      } else {
        const pulse = Math.sin(elapsed * 32) * 0.08;
        entry.coreMat.opacity = 0.96;
        entry.sheathMat.opacity = 0.36 + pulse;
        entry.curtainMat.opacity = 0.26 + pulse * 0.6;
      }
    }

    for (const entry of this.ringMeshes.values()) {
      if (entry.state === 'telegraph') {
        const blink = Math.sin(elapsed * (12 + entry.ratio * 20)) * 0.5 + 0.5;
        entry.matCore.opacity = 0.2 + blink * 0.68;
        entry.matSheath.opacity = 0.08 + blink * 0.2;
      } else {
        const pulse = Math.sin(elapsed * 26) * 0.09;
        entry.matCore.opacity = 0.95;
        entry.matSheath.opacity = 0.38 + pulse;
      }
    }
  }

  disposeBeam(entry) {
    this.parent.remove(entry.group);
    entry.coreMat.dispose();
    entry.sheathMat.dispose();
    entry.curtainMat.dispose();
  }

  disposeRing(entry) {
    this.parent.remove(entry.group);
    entry.matCore.dispose();
    entry.matSheath.dispose();
  }

  clear() {
    for (const entry of this.beamMeshes.values()) this.disposeBeam(entry);
    this.beamMeshes.clear();
    for (const entry of this.ringMeshes.values()) this.disposeRing(entry);
    this.ringMeshes.clear();
  }
}
