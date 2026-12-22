// Deadly Ricochet ("ÖLÜMCÜL SEKME") 3D Chamber, Central Bumper Pillar & Sawblade Visual Controller
import * as THREE from 'three';

const ARENA_HALF = 7.2;
const PILLAR_RADIUS = 1.45;
const BLADE_RADIUS = 0.72;

export function buildDeadlyRicochetArena(textures, matFn) {
  const group = new THREE.Group();
  const floorMat = matFn({ map: textures.concrete, color: 0x6f7670, roughness: 0.9, metalness: 0.08 });
  const wallMat = matFn({ map: textures.rustedSteel, color: 0x646c67, roughness: 0.78, metalness: 0.24 });
  const hazardMat = matFn({ map: textures.hazardStripe, roughness: 0.78, metalness: 0.1 });

  // Solid 14.4 x 14.4 enclosed concrete chamber floor
  const floor = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2 + 0.8, 0.5, ARENA_HALF * 2 + 0.8), floorMat);
  floor.position.y = -0.25;
  floor.receiveShadow = true;
  group.add(floor);

  // Inner hazard floor caution border
  const rimH = new THREE.BoxGeometry(ARENA_HALF * 2, 0.04, 0.36);
  const rimV = new THREE.BoxGeometry(0.36, 0.04, ARENA_HALF * 2);
  for (const [geo, pos] of [
    [rimH, [0, 0.015, -ARENA_HALF + 0.18]],
    [rimH, [0, 0.015, ARENA_HALF - 0.18]],
    [rimV, [-ARENA_HALF + 0.18, 0.015, 0]],
    [rimV, [ARENA_HALF - 0.18, 0.015, 0]],
  ]) {
    const m = new THREE.Mesh(geo, hazardMat);
    m.position.set(...pos);
    group.add(m);
  }

  // Steel containment barrier walls (low front wall so camera sees clearly inside!)
  const wallThick = 0.45;
  const backWall = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2 + 0.9, 1.85, wallThick), wallMat);
  backWall.position.set(0, 0.92, -ARENA_HALF - wallThick * 0.5);
  backWall.castShadow = true;
  backWall.receiveShadow = true;

  const frontWall = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2 + 0.9, 0.52, wallThick), hazardMat);
  frontWall.position.set(0, 0.26, ARENA_HALF + wallThick * 0.5);

  const leftWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, 1.55, ARENA_HALF * 2 + 0.9), wallMat);
  leftWall.position.set(-ARENA_HALF - wallThick * 0.5, 0.77, 0);
  leftWall.castShadow = true;

  const rightWall = new THREE.Mesh(new THREE.BoxGeometry(wallThick, 1.55, ARENA_HALF * 2 + 0.9), wallMat);
  rightWall.position.set(ARENA_HALF + wallThick * 0.5, 0.77, 0);
  rightWall.castShadow = true;

  group.add(backWall, frontWall, leftWall, rightWall);

  // Hazard trim bands on back, left, right walls
  const backTrim = new THREE.Mesh(new THREE.BoxGeometry(ARENA_HALF * 2 + 0.94, 0.24, wallThick + 0.06), hazardMat);
  backTrim.position.set(0, 1.72, -ARENA_HALF - wallThick * 0.5);
  const sideTrimGeo = new THREE.BoxGeometry(wallThick + 0.06, 0.24, ARENA_HALF * 2 + 0.94);
  const leftTrim = new THREE.Mesh(sideTrimGeo, hazardMat);
  leftTrim.position.set(-ARENA_HALF - wallThick * 0.5, 1.44, 0);
  const rightTrim = new THREE.Mesh(sideTrimGeo, hazardMat);
  rightTrim.position.set(ARENA_HALF + wallThick * 0.5, 1.44, 0);
  group.add(backTrim, leftTrim, rightTrim);

  // Central octagonal solid steel bumper pillar (matches PILLAR_RADIUS = 1.45)
  const pillar = new THREE.Mesh(new THREE.CylinderGeometry(PILLAR_RADIUS, PILLAR_RADIUS, 2.0, 12), wallMat);
  pillar.position.y = 1.0;
  pillar.castShadow = true;
  pillar.receiveShadow = true;
  group.add(pillar);

  const pillarCap = new THREE.Mesh(new THREE.CylinderGeometry(PILLAR_RADIUS + 0.06, PILLAR_RADIUS + 0.06, 0.22, 12), hazardMat);
  pillarCap.position.y = 1.92;
  group.add(pillarCap);

  const pillarRing = new THREE.Mesh(
    new THREE.RingGeometry(PILLAR_RADIUS + 0.04, PILLAR_RADIUS + 0.28, 24),
    new THREE.MeshBasicMaterial({ color: 0xff3b22, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
  );
  pillarRing.rotation.x = -Math.PI / 2;
  pillarRing.position.y = 0.025;
  group.add(pillarRing);

  return group;
}

function createSawbladeMesh() {
  const group = new THREE.Group();
  const discGroup = new THREE.Group();

  const steelMat = new THREE.MeshStandardMaterial({
    color: 0xd0d8d4,
    roughness: 0.28,
    metalness: 0.85,
  });
  const bloodEdgeMat = new THREE.MeshStandardMaterial({
    color: 0xff3b26,
    emissive: 0xaa160c,
    emissiveIntensity: 0.7,
    roughness: 0.35,
    metalness: 0.4,
  });
  const hubMat = new THREE.MeshStandardMaterial({ color: 0x262928, roughness: 0.6, metalness: 0.5 });

  // Main horizontal spinning blade disc
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(BLADE_RADIUS - 0.06, BLADE_RADIUS - 0.06, 0.09, 14), steelMat);
  disc.position.y = 0.38;
  disc.castShadow = true;
  discGroup.add(disc);

  // 10 sharp saw teeth around rim
  const toothGeo = new THREE.ConeGeometry(0.14, 0.26, 4);
  for (let i = 0; i < 10; i++) {
    const ang = (i / 10) * Math.PI * 2;
    const tooth = new THREE.Mesh(toothGeo, bloodEdgeMat);
    tooth.position.set(Math.cos(ang) * (BLADE_RADIUS - 0.04), 0.38, Math.sin(ang) * (BLADE_RADIUS - 0.04));
    tooth.rotation.z = -Math.PI / 2;
    tooth.rotation.y = -ang + 0.32;
    discGroup.add(tooth);
  }

  // Center axle hub & glowing hazard warning halo on floor
  const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.24, 8), hubMat);
  hub.position.y = 0.42;
  discGroup.add(hub);

  const halo = new THREE.Mesh(
    new THREE.RingGeometry(BLADE_RADIUS - 0.14, BLADE_RADIUS + 0.08, 20),
    new THREE.MeshBasicMaterial({ color: 0xff301c, transparent: true, opacity: 0.65, side: THREE.DoubleSide })
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.03;

  group.add(discGroup, halo);
  group.userData = { discGroup, halo };
  return group;
}

function createTelegraphVisual(tele) {
  const group = new THREE.Group();

  const port = new THREE.Mesh(
    new THREE.CylinderGeometry(0.32, 0.4, 0.85, 8),
    new THREE.MeshBasicMaterial({ color: 0xff3b22, transparent: true, opacity: 0.8 })
  );
  port.position.set(tele.x, 0.42, tele.z);

  const laserLen = 11.0;
  const laser = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.06, laserLen),
    new THREE.MeshBasicMaterial({ color: 0xff301c, transparent: true, opacity: 0.72 })
  );
  const ang = Math.atan2(tele.dirX, tele.dirZ);
  laser.position.set(tele.x + tele.dirX * laserLen * 0.5, 0.34, tele.z + tele.dirZ * laserLen * 0.5);
  laser.rotation.y = ang;

  group.add(port, laser);
  group.userData = { port, laser };
  return group;
}

function disposeTree(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) if (m) m.dispose();
    }
  });
}

export class DeadlyRicochetVisualController {
  constructor(scene) {
    this.scene = scene;
    this.worldGroup = new THREE.Group();
    this.scene.add(this.worldGroup);
    this.bladeMeshes = new Map();
    this.teleMeshes = new Map();
  }

  clear() {
    for (const m of this.bladeMeshes.values()) {
      this.worldGroup.remove(m);
      disposeTree(m);
    }
    this.bladeMeshes.clear();

    for (const m of this.teleMeshes.values()) {
      this.worldGroup.remove(m);
      disposeTree(m);
    }
    this.teleMeshes.clear();
  }

  applySnapshot(snap) {
    if (!snap) return;

    // 1. Sync sawblades
    const seenBlades = new Set();
    for (const b of snap.blades || []) {
      seenBlades.add(b.id);
      let m = this.bladeMeshes.get(b.id);
      if (!m) {
        m = createSawbladeMesh();
        this.worldGroup.add(m);
        this.bladeMeshes.set(b.id, m);
      }
      m.position.set(b.x, 0, b.z);
      m.userData.targetSpin = b.spin || 0;
    }
    for (const [id, m] of this.bladeMeshes.entries()) {
      if (!seenBlades.has(id)) {
        this.worldGroup.remove(m);
        disposeTree(m);
        this.bladeMeshes.delete(id);
      }
    }

    // 2. Sync launch telegraphs
    const seenTele = new Set();
    for (const t of snap.telegraphs || []) {
      seenTele.add(t.id);
      let m = this.teleMeshes.get(t.id);
      if (!m) {
        m = createTelegraphVisual(t);
        this.worldGroup.add(m);
        this.teleMeshes.set(t.id, m);
      }
      m.userData.progress = t.progress || 0;
    }
    for (const [id, m] of this.teleMeshes.entries()) {
      if (!seenTele.has(id)) {
        this.worldGroup.remove(m);
        disposeTree(m);
        this.teleMeshes.delete(id);
      }
    }
  }

  update(dt, elapsed) {
    for (const m of this.bladeMeshes.values()) {
      m.userData.discGroup.rotation.y += dt * 18.0;
      const pulse = 0.92 + Math.sin(elapsed * 16) * 0.08;
      m.userData.halo.scale.setScalar(pulse);
    }

    for (const m of this.teleMeshes.values()) {
      const p = m.userData.progress || 0;
      const blink = Math.sin(elapsed * (14 + p * 28)) * 0.5 + 0.5;
      m.userData.laser.material.opacity = 0.25 + blink * 0.7;
      m.userData.port.material.opacity = 0.35 + blink * 0.6;
    }
  }
}
