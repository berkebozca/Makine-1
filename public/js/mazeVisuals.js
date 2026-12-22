// Maze Survival ("LABİRENT") 3D Maze Builder, Central Button, Red Fireworks & Zombie Visual Controller
// Uses ZERO modifications to existing player character models/textures/files.
import * as THREE from 'three';

const WALL_HEIGHT = 2.35;

function makePadLabelTexture(num) {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#0d1a11';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#5dff6b';
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, 112, 112);
  ctx.fillStyle = '#80ff8c';
  ctx.font = 'bold 54px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(num).padStart(2, '0'), 64, 66);
  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

function createZombieMesh() {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const skinMat = new THREE.MeshStandardMaterial({
    color: 0x5c8f46,
    emissive: 0x162b0d,
    emissiveIntensity: 0.45,
    roughness: 0.85,
    metalness: 0.05,
  });
  const ragMat = new THREE.MeshStandardMaterial({
    color: 0x3b2c2a,
    roughness: 0.92,
    metalness: 0.02,
  });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2b1f });

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.72, 0.36), ragMat);
  torso.position.y = 1.05;
  torso.rotation.x = 0.22; // Hunched forward menace
  torso.castShadow = true;

  const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.42, 0.42), skinMat);
  head.position.set(0, 1.58, 0.12);
  head.castShadow = true;

  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.06, 0.06), eyeMat);
  eyeL.position.set(-0.1, 1.62, 0.32);
  const eyeR = eyeL.clone();
  eyeR.position.x = 0.1;

  const armGeo = new THREE.BoxGeometry(0.18, 0.62, 0.18);
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.4, 1.24, 0.32);
  leftArm.rotation.x = -1.35;
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.4, 1.24, 0.32);
  rightArm.rotation.x = -1.35;

  const legGeo = new THREE.BoxGeometry(0.22, 0.68, 0.22);
  const leftLeg = new THREE.Mesh(legGeo, ragMat);
  leftLeg.position.set(-0.17, 0.34, 0);
  const rightLeg = new THREE.Mesh(legGeo, ragMat);
  rightLeg.position.set(0.17, 0.34, 0);

  const aura = new THREE.Mesh(
    new THREE.RingGeometry(0.55, 0.95, 18),
    new THREE.MeshBasicMaterial({ color: 0xff2b1f, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.y = 0.04;

  bodyPivot.add(torso, head, eyeL, eyeR, leftArm, rightArm, leftLeg, rightLeg);
  root.add(aura);
  root.userData = { bodyPivot, leftLeg, rightLeg, leftArm, rightArm, aura };
  return root;
}

function disposeTree(obj) {
  obj.traverse((child) => {
    if (child.isMesh) {
      if (child.geometry) child.geometry.dispose();
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      for (const m of mats) {
        if (!m) continue;
        if (m.userData?.ownsMap && m.map) m.map.dispose();
        m.dispose();
      }
    }
  });
}

export class MazeVisualController {
  constructor(parentGroup) {
    this.parentGroup = parentGroup;
    this.staticGroup = new THREE.Group();
    this.dynamicGroup = new THREE.Group();
    this.parentGroup.add(this.staticGroup, this.dynamicGroup);

    this.builtSignature = '';
    this.buttonPlunger = null;
    this.buttonLight = null;
    this.zombieMeshes = new Map(); // zombieId -> mesh
    this.fireworks = []; // rockets & burst sparks
  }

  clear() {
    while (this.staticGroup.children.length > 0) {
      const c = this.staticGroup.children[0];
      this.staticGroup.remove(c);
      disposeTree(c);
    }
    this.builtSignature = '';
    this.buttonPlunger = null;
    this.buttonLight = null;

    for (const m of this.zombieMeshes.values()) {
      this.dynamicGroup.remove(m);
      disposeTree(m);
    }
    this.zombieMeshes.clear();

    for (const fw of this.fireworks) {
      this.dynamicGroup.remove(fw.mesh);
      disposeTree(fw.mesh);
    }
    this.fireworks = [];
  }

  buildFromGrid(mazeGrid, cellSize, startCells, textures, matFn) {
    if (!mazeGrid || mazeGrid.length === 0) return;
    const gridSize = mazeGrid.length;
    const sig = `${gridSize}x${cellSize}`;
    if (this.builtSignature === sig && this.staticGroup.children.length > 0) return;

    this.clear();
    this.builtSignature = sig;
    const center = (gridSize - 1) / 2;
    const totalW = gridSize * cellSize;

    // 1. Massive solid concrete maze floor (well-lit so corridors read clearly)
    const floorMat = matFn({ map: textures.concrete, color: 0x7b867d, roughness: 0.9, metalness: 0.05 });
    const floor = new THREE.Mesh(new THREE.BoxGeometry(totalW, 0.5, totalW), floorMat);
    floor.position.y = -0.25;
    floor.receiveShadow = true;
    this.staticGroup.add(floor);

    // 2. Instanced/grouped industrial maze walls with top cap & clear contrast
    const wallMat = matFn({ map: textures.concrete, color: 0x5c6860, roughness: 0.86, metalness: 0.14 });
    const capMat = matFn({ map: textures.rustedSteel, color: 0x9aa69d, roughness: 0.65, metalness: 0.25 });
    const trimMat = matFn({ map: textures.hazardStripe, roughness: 0.78, metalness: 0.1 });

    const wallGeo = new THREE.BoxGeometry(cellSize, WALL_HEIGHT, cellSize);
    const capGeo = new THREE.BoxGeometry(cellSize + 0.04, 0.24, cellSize + 0.04);
    const wallList = [];
    for (let r = 0; r < gridSize; r++) {
      const row = mazeGrid[r];
      for (let c = 0; c < gridSize; c++) {
        const cell = row[c];
        if (cell === 1 || cell === '1' || cell === '#') wallList.push({ c, r });
      }
    }

    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallList.length);
    const capInst = new THREE.InstancedMesh(capGeo, capMat, wallList.length);
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    wallList.forEach(({ c, r }, idx) => {
      const wx = (c - center) * cellSize;
      const wz = (r - center) * cellSize;
      dummy.position.set(wx, WALL_HEIGHT * 0.5, wz);
      dummy.updateMatrix();
      wallInst.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(wx, WALL_HEIGHT + 0.1, wz);
      dummy.updateMatrix();
      capInst.setMatrixAt(idx, dummy.matrix);
    });
    wallInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    this.staticGroup.add(wallInst, capInst);

    // 3. Eight distinct numbered start pads on the perimeter
    const padGeo = new THREE.PlaneGeometry(cellSize * 0.82, cellSize * 0.82);
    for (const sc of startCells || []) {
      const tex = makePadLabelTexture(sc.id + 1);
      const pm = new THREE.MeshBasicMaterial({ map: tex });
      pm.userData.ownsMap = true;
      const pad = new THREE.Mesh(padGeo.clone(), pm);
      pad.rotation.x = -Math.PI / 2;
      pad.position.set((sc.c - center) * cellSize, 0.03, (sc.r - center) * cellSize);
      this.staticGroup.add(pad);
    }

    // 4. Central 5x5 Hall Glow Floor & Prominent Red Button Pedestal
    const hallFloor = new THREE.Mesh(
      new THREE.PlaneGeometry(cellSize * 5.0, cellSize * 5.0),
      new THREE.MeshBasicMaterial({ color: 0x1b2b1e })
    );
    hallFloor.rotation.x = -Math.PI / 2;
    hallFloor.position.y = 0.02;
    this.staticGroup.add(hallFloor);

    const hallRing = new THREE.Mesh(
      new THREE.RingGeometry(2.6, 3.2, 28),
      new THREE.MeshBasicMaterial({ color: 0xff3b22, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    hallRing.rotation.x = -Math.PI / 2;
    hallRing.position.y = 0.04;
    this.staticGroup.add(hallRing);

    const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.65, 0.8, 12), trimMat);
    pedestal.position.y = 0.4;
    this.staticGroup.add(pedestal);

    const plungerMat = new THREE.MeshStandardMaterial({
      color: 0xff2b1f,
      emissive: 0xd9180e,
      emissiveIntensity: 1.0,
      roughness: 0.28,
      metalness: 0.15,
    });
    this.buttonPlunger = new THREE.Mesh(new THREE.CylinderGeometry(1.15, 1.25, 0.48, 16), plungerMat);
    this.buttonPlunger.position.y = 0.96;
    this.staticGroup.add(this.buttonPlunger);

    // Tall translucent red sky beacon above button so players spot center orientation across the 260x260 maze!
    const beacon = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.3, 48, 10, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xff3b22, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    beacon.position.y = 24.5;
    this.staticGroup.add(beacon);

    this.buttonLight = new THREE.PointLight(0xff301c, 26, 28, 1.0);
    this.buttonLight.position.set(0, 3.5, 0);
    this.staticGroup.add(this.buttonLight);

    // Overhead cool industrial fill light specifically for the wide maze
    const mazeKey = new THREE.DirectionalLight(0xeef7ee, 1.45);
    mazeKey.position.set(18, 54, 24);
    this.staticGroup.add(mazeKey);

    const mazeFill = new THREE.HemisphereLight(0xb2ccb5, 0x3b403c, 1.15);
    this.staticGroup.add(mazeFill);
  }

  launchFirework(x = 0, z = 0) {
    // High-altitude red rocket visible across the massive 260x260 maze!
    const rocket = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff3b22 })
    );
    rocket.position.set(x, 1.8, z);
    this.dynamicGroup.add(rocket);
    this.fireworks.push({
      kind: 'rocket',
      mesh: rocket,
      vx: 0,
      vy: 42.0,
      vz: 0,
      life: 1.0,
      maxLife: 1.0,
      trailTimer: 0,
    });
  }

  spawnFireworkBurst(x, y, z) {
    const geo = new THREE.BoxGeometry(0.95, 0.95, 0.95);
    for (let i = 0; i < 40; i++) {
      const col = i % 3 === 0 ? 0xffdd55 : 0xff2b1f;
      const m = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ color: col }));
      m.position.set(x, y, z);
      this.dynamicGroup.add(m);
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * Math.PI;
      const spd = 14.0 + Math.random() * 22.0;
      this.fireworks.push({
        kind: 'spark',
        mesh: m,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd + 5.0,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        life: 1.2 + Math.random() * 0.65,
        maxLife: 1.85,
      });
    }
    geo.dispose();
  }

  applySnapshot(snap, textures, matFn) {
    if (!snap) return;
    if (snap.mazeGrid) {
      this.buildFromGrid(snap.mazeGrid, snap.cellSize || 4.0, snap.startCells || [], textures, matFn);
    }

    // Button press depression animation
    if (this.buttonPlunger) {
      const press = snap.buttonPressAnim || 0;
      this.buttonPlunger.position.y = 0.96 - press * 0.28;
    }

    // Sync zombies
    const seenZ = new Set();
    for (const z of snap.zombies || []) {
      seenZ.add(z.id);
      let m = this.zombieMeshes.get(z.id);
      if (!m) {
        m = createZombieMesh();
        this.dynamicGroup.add(m);
        this.zombieMeshes.set(z.id, m);
      }
      m.position.set(z.x, 0, z.z);
      m.rotation.y = z.yaw || 0;
      m.userData.spawnAnim = z.spawnAnim || 0;
      m.userData.state = z.state || 'chasing';
    }
    for (const [id, m] of this.zombieMeshes.entries()) {
      if (!seenZ.has(id)) {
        this.dynamicGroup.remove(m);
        disposeTree(m);
        this.zombieMeshes.delete(id);
      }
    }
  }

  update(dt, elapsed) {
    if (this.buttonLight) {
      this.buttonLight.intensity = 15 + Math.sin(elapsed * 5.0) * 5;
    }

    // Animate zombies (emerging rise animation + shambling chase gait)
    for (const m of this.zombieMeshes.values()) {
      const ud = m.userData;
      const sa = ud.spawnAnim || 0;
      if (sa > 0) {
        const emerge = 1 - Math.min(1, sa / 1.4);
        ud.bodyPivot.position.y = -1.6 + emerge * 1.6;
        ud.aura.scale.setScalar(0.6 + emerge * 0.7);
      } else {
        ud.bodyPivot.position.y = Math.abs(Math.sin(elapsed * 9.0)) * 0.08;
        const swing = Math.sin(elapsed * 9.5) * 0.55;
        ud.leftLeg.rotation.x = swing;
        ud.rightLeg.rotation.x = -swing;
        ud.leftArm.rotation.x = -1.35 + swing * 0.25;
        ud.rightArm.rotation.x = -1.35 - swing * 0.25;
        ud.aura.scale.setScalar(0.95 + Math.sin(elapsed * 8) * 0.08);
      }
    }

    // Animate crimson rockets & high-altitude firework bursts
    for (let i = this.fireworks.length - 1; i >= 0; i--) {
      const fw = this.fireworks[i];
      fw.life -= dt;
      if (fw.kind === 'rocket') {
        fw.mesh.position.x += fw.vx * dt;
        fw.mesh.position.y += fw.vy * dt;
        fw.mesh.position.z += fw.vz * dt;
        fw.trailTimer -= dt;
        if (fw.trailTimer <= 0) {
          fw.trailTimer = 0.04;
          const sm = new THREE.Mesh(
            new THREE.BoxGeometry(0.24, 0.24, 0.24),
            new THREE.MeshBasicMaterial({ color: 0xff5522 })
          );
          sm.position.copy(fw.mesh.position);
          this.dynamicGroup.add(sm);
          this.fireworks.push({ kind: 'spark', mesh: sm, vx: (Math.random() - 0.5) * 2, vy: -2, vz: (Math.random() - 0.5) * 2, life: 0.35, maxLife: 0.35 });
        }
        if (fw.life <= 0) {
          const pos = fw.mesh.position.clone();
          this.dynamicGroup.remove(fw.mesh);
          disposeTree(fw.mesh);
          this.fireworks.splice(i, 1);
          this.spawnFireworkBurst(pos.x, pos.y, pos.z);
        }
      } else {
        if (fw.life <= 0) {
          this.dynamicGroup.remove(fw.mesh);
          disposeTree(fw.mesh);
          this.fireworks.splice(i, 1);
          continue;
        }
        fw.vy -= 14.0 * dt;
        fw.mesh.position.x += fw.vx * dt;
        fw.mesh.position.y += fw.vy * dt;
        fw.mesh.position.z += fw.vz * dt;
        fw.mesh.scale.setScalar(Math.max(0.05, fw.life / fw.maxLife));
      }
    }
  }
}
