// Live 3D Multi-Mode Arena Renderer
// Supports all 3 playable 5-player minigames with unified PS1/CRT industrial aesthetic:
//   1. stable_footing   — #01 SAĞLAM BASMA (7x7 collapsing steel tile grid over abyss)
//   2. moving_platforms — #02 HAREKETLİ PLATFORMLAR (7 moving & shrinking hydraulic steel platforms)
//   3. hot_bomb         — #03 BOMBA SENDE (enclosed industrial chamber + jumpable crates/catwalk + 3D ticking bomb)
import * as THREE from 'three';
import { getIndustrialTextures } from './textures.js';
import { applyPS1Material } from './renderer.js';
import { TestSubjectRig } from './character.js';
import { buildWeaponRainPlatform, WeaponRainVisualController } from './weaponRainVisuals.js';
import { buildDeadlyRicochetArena, DeadlyRicochetVisualController } from './deadlyRicochetVisuals.js';
import { MazeVisualController } from './mazeVisuals.js';
import { buildLaserArena, LaserArenaVisualController } from './laserArenaVisuals.js';

const GRID_SIZE = 7;
const TILE_SIZE = 2.0;

function mat(params) {
  return applyPS1Material(new THREE.MeshStandardMaterial(params));
}

export class StableFootingArenaScene {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x090d0a);
    this.scene.fog = new THREE.FogExp2(0x090d0a, 0.02);

    this.camera = new THREE.PerspectiveCamera(48, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 130);
    this.camera.position.set(0, 15.5, 13.8);
    this.camera.lookAt(0, -0.5, 0.4);
    this.camLook = new THREE.Vector3(0, -0.5, 0.4);

    this.textures = getIndustrialTextures();
    this.gameType = 'stable_footing';
    this.tiles = [];
    this.movingPlatMeshes = [];
    this.bombObstacleMeshes = [];
    this.rigs = new Map();
    this.particles = [];
    this.beacons = [];
    this.abyssGlow = null;

    this.selfId = null;
    this.spectateId = null;
    this.cameraMode = 'classic';
    this.goreLevel = 'high';
    this.solidTilesCount = 49;
    this.bombHolderId = null;
    this.bombUrgency = 0;

    this.shaftGroup = new THREE.Group();
    this.stableGroup = new THREE.Group();
    this.movingGroup = new THREE.Group();
    this.hotBombGroup = new THREE.Group();
    this.weaponRainGroup = new THREE.Group();
    this.ricochetGroup = new THREE.Group();
    this.mazeGroup = new THREE.Group();
    this.laserArenaGroup = new THREE.Group();
    this.scene.add(
      this.shaftGroup,
      this.stableGroup,
      this.movingGroup,
      this.hotBombGroup,
      this.weaponRainGroup,
      this.ricochetGroup,
      this.mazeGroup,
      this.laserArenaGroup
    );

    this.mazeOverviewCam = true;

    this.buildShaftEnvironment();
    this.buildStableFootingGrid();
    this.buildMovingPlatformsArena();
    this.buildHotBombArena();
    this.weaponRainGroup.add(buildWeaponRainPlatform(this.textures, mat));
    this.weaponRainVisuals = new WeaponRainVisualController(this.scene);
    this.ricochetGroup.add(buildDeadlyRicochetArena(this.textures, mat));
    this.ricochetVisuals = new DeadlyRicochetVisualController(this.scene);
    this.mazeVisuals = new MazeVisualController(this.mazeGroup);
    this.laserArenaGroup.add(buildLaserArena(this.textures, mat));
    this.laserVisuals = new LaserArenaVisualController(this.laserArenaGroup);
    this.setArenaMode('stable_footing');
  }

  buildShaftEnvironment() {
    const concreteMat = mat({ map: this.textures.concrete, color: 0x626b64, roughness: 0.94, metalness: 0.04 });
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x7c827d, roughness: 0.76, metalness: 0.18 });
    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.82, metalness: 0.08 });

    const wallDist = 17.5;
    const wallSpecs = [
      { pos: [0, -2, -wallDist], rotY: 0 },
      { pos: [-wallDist, -2, 0], rotY: Math.PI / 2 },
      { pos: [wallDist, -2, 0], rotY: -Math.PI / 2 },
    ];
    for (const w of wallSpecs) {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(38, 48), concreteMat);
      mesh.position.set(...w.pos);
      mesh.rotation.y = w.rotY;
      this.shaftGroup.add(mesh);
    }

    const pillarPositions = [
      [-11.0, -11.0],
      [11.0, -11.0],
      [-11.0, 11.0],
      [11.0, 11.0],
      [0, -14.0],
      [-14.0, 0],
      [14.0, 0],
    ];
    for (const [px, pz] of pillarPositions) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(1.35, 44, 1.35), steelMat);
      pillar.position.set(px, -4, pz);
      this.shaftGroup.add(pillar);

      const band = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 1.5), hazardMat);
      band.position.set(px, 0.5, pz);
      this.shaftGroup.add(band);
    }

    // 4 Corner Warning Beacons
    const corners = [
      [-8.2, -8.2],
      [8.2, -8.2],
      [-8.2, 8.2],
      [8.2, 8.2],
    ];
    for (const [cx, cz] of corners) {
      const beaconGroup = new THREE.Group();
      beaconGroup.position.set(cx, 1.4, cz);
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.3, 0.4, 7), steelMat);
      const lens = new THREE.Mesh(
        new THREE.CylinderGeometry(0.2, 0.2, 0.28, 7),
        new THREE.MeshBasicMaterial({ color: 0xff3b22 })
      );
      lens.position.y = 0.26;
      beaconGroup.add(housing, lens);

      const bLight = new THREE.PointLight(0xff3b20, 6.5, 14, 1.0);
      bLight.position.set(0, 0.6, 0);
      beaconGroup.add(bLight);

      this.shaftGroup.add(beaconGroup);
      this.beacons.push({ group: beaconGroup, light: bLight, phase: cx + cz });
    }

    // Deep glowing crimson furnace pit
    const abyssPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(46, 46),
      new THREE.MeshBasicMaterial({ color: 0x330804 })
    );
    abyssPlane.rotation.x = -Math.PI / 2;
    abyssPlane.position.y = -18;
    this.shaftGroup.add(abyssPlane);

    this.abyssGlow = new THREE.PointLight(0xe82e18, 22, 36, 1.0);
    this.abyssGlow.position.set(0, -12.5, 0);
    this.shaftGroup.add(this.abyssGlow);

    // Crisp overhead industrial lighting
    const hemi = new THREE.HemisphereLight(0x98b09a, 0x2a1a18, 0.95);
    this.scene.add(hemi);

    const keyLight = new THREE.DirectionalLight(0xeaf5d8, 1.65);
    keyLight.position.set(6, 19, 9);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 2;
    keyLight.shadow.camera.far = 42;
    keyLight.shadow.camera.left = -12;
    keyLight.shadow.camera.right = 12;
    keyLight.shadow.camera.top = 12;
    keyLight.shadow.camera.bottom = -12;
    this.scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x74b084, 0.85);
    rimLight.position.set(-10, 10, -10);
    this.scene.add(rimLight);
  }

  buildStableFootingGrid() {
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x7c827d, roughness: 0.76, metalness: 0.18 });
    const rimDist = 7.45;
    const rimGeoH = new THREE.BoxGeometry(15.4, 0.45, 0.45);
    const rimGeoV = new THREE.BoxGeometry(0.45, 0.45, 15.4);
    for (const [geo, pos] of [
      [rimGeoH, [0, -0.42, -rimDist]],
      [rimGeoH, [0, -0.42, rimDist]],
      [rimGeoV, [-rimDist, -0.42, 0]],
      [rimGeoV, [rimDist, -0.42, 0]],
    ]) {
      const m = new THREE.Mesh(geo, steelMat);
      m.position.set(...pos);
      this.stableGroup.add(m);
    }

    for (const [cx, cz] of [[-7.4, -7.4], [7.4, -7.4], [-7.4, 7.4], [7.4, 7.4]]) {
      const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 18, 6), steelMat);
      chain.position.set(cx * 1.15, 8.2, cz * 1.15);
      chain.rotation.z = cx > 0 ? -0.18 : 0.18;
      chain.rotation.x = cz > 0 ? 0.18 : -0.18;
      this.stableGroup.add(chain);
    }

    const geo = new THREE.BoxGeometry(TILE_SIZE - 0.1, 0.34, TILE_SIZE - 0.1);
    const sideMat = mat({ map: this.textures.rustedSteel, color: 0x5c625e, roughness: 0.8, metalness: 0.18 });

    for (let row = 0; row < GRID_SIZE; row++) {
      for (let col = 0; col < GRID_SIZE; col++) {
        const x = (col - (GRID_SIZE - 1) / 2) * TILE_SIZE;
        const z = (row - (GRID_SIZE - 1) / 2) * TILE_SIZE;
        const topMat = mat({
          map: this.textures.tileGrate,
          color: 0xe4ebe3,
          roughness: 0.78,
          metalness: 0.14,
          emissive: new THREE.Color(0x000000),
          emissiveIntensity: 0,
        });
        const mesh = new THREE.Mesh(geo, [sideMat, sideMat, topMat, sideMat, sideMat, sideMat]);
        mesh.position.set(x, -0.17, z);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        this.stableGroup.add(mesh);

        this.tiles.push({
          idx: row * GRID_SIZE + col,
          mesh,
          topMat,
          baseX: x,
          baseZ: z,
          state: 0,
          warnRatio: 0,
          fallVy: 0,
          rotVelX: 0,
          rotVelZ: 0,
        });
      }
    }
  }

  buildMovingPlatformsArena() {
    // Overhead circular & lane rail track visual guides above the abyss
    const railMat = mat({ map: this.textures.rustedSteel, color: 0x555c58, roughness: 0.8, metalness: 0.2 });
    const ringRail = new THREE.Mesh(new THREE.TorusGeometry(4.55, 0.12, 6, 28), railMat);
    ringRail.rotation.x = Math.PI / 2;
    ringRail.position.y = -0.9;
    this.movingGroup.add(ringRail);

    for (const zLane of [-5.2, 5.2]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.18, 0.24), railMat);
      bar.position.set(0, -0.75, zLane);
      this.movingGroup.add(bar);
    }

    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.78, metalness: 0.1 });
    const unitGeo = new THREE.BoxGeometry(2.0, 0.42, 2.0);
    const pistonGeo = new THREE.CylinderGeometry(0.28, 0.36, 4.5, 8);

    // 7 dynamic hydraulic steel platforms (scaled live from snapshot halfW / halfD!)
    for (let i = 0; i < 7; i++) {
      const holder = new THREE.Group();
      const topMat = mat({
        map: this.textures.tileGrate,
        color: i === 0 ? 0xd9f0db : 0xe4ebe3,
        roughness: 0.76,
        metalness: 0.15,
        emissive: new THREE.Color(0x000000),
        emissiveIntensity: 0,
      });
      const deck = new THREE.Mesh(unitGeo, [hazardMat, hazardMat, topMat, railMat, hazardMat, hazardMat]);
      deck.position.y = -0.21;
      deck.receiveShadow = true;
      deck.castShadow = true;

      const piston = new THREE.Mesh(pistonGeo, railMat);
      piston.position.y = -2.6;

      holder.add(deck, piston);
      this.movingGroup.add(holder);
      this.movingPlatMeshes.push({
        id: i,
        holder,
        deck,
        topMat,
        currPos: new THREE.Vector3(),
        targetPos: new THREE.Vector3(),
        halfW: 2,
        halfD: 2,
        warn: false,
        dipping: false,
      });
    }
  }

  buildHotBombArena() {
    const floorMat = mat({ map: this.textures.concrete, color: 0x737d75, roughness: 0.9, metalness: 0.08 });
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x7a827d, roughness: 0.76, metalness: 0.18 });
    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.8, metalness: 0.1 });
    const crateTopMat = mat({ map: this.textures.tileGrate, color: 0xdbe3dc, roughness: 0.78, metalness: 0.16 });

    // Solid circular concrete chamber floor (radius 8.6)
    const floor = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 8.9, 0.6, 24), floorMat);
    floor.position.y = -0.3;
    floor.receiveShadow = true;
    this.hotBombGroup.add(floor);

    // Hazard safety ring inlay on floor
    const innerRing = new THREE.Mesh(
      new THREE.RingGeometry(7.9, 8.45, 24),
      new THREE.MeshBasicMaterial({ map: this.textures.hazardStripe, side: THREE.DoubleSide })
    );
    innerRing.rotation.x = -Math.PI / 2;
    innerRing.position.y = 0.02;
    this.hotBombGroup.add(innerRing);

    // Enclosed industrial barrier segments around perimeter (16 posts + hazard rail)
    const segs = 16;
    const rWall = 8.55;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.42, 1.35, 0.42), steelMat);
      post.position.set(Math.cos(a) * rWall, 0.65, Math.sin(a) * rWall);
      post.castShadow = true;
      this.hotBombGroup.add(post);

      const nextA = ((i + 1) / segs) * Math.PI * 2;
      const mx = ((Math.cos(a) + Math.cos(nextA)) * 0.5) * rWall;
      const mz = ((Math.sin(a) + Math.sin(nextA)) * 0.5) * rWall;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(3.45, 0.36, 0.22), hazardMat);
      rail.position.set(mx, 0.78, mz);
      rail.lookAt(0, 0.78, 0);
      this.hotBombGroup.add(rail);
    }

    // Jumpable central catwalk + 4 steel crates (exact match to server/HotBombSim.js OBSTACLES!)
    const obstacleSpecs = [
      { x: 0, z: 0, halfW: 1.75, halfD: 1.75, height: 1.05 },
      { x: -4.2, z: -3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
      { x: 4.2, z: -3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
      { x: -4.2, z: 3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
      { x: 4.2, z: 3.6, halfW: 0.92, halfD: 0.92, height: 0.92 },
    ];
    for (const ob of obstacleSpecs) {
      const geo = new THREE.BoxGeometry(ob.halfW * 2, ob.height, ob.halfD * 2);
      const mesh = new THREE.Mesh(geo, [steelMat, steelMat, crateTopMat, steelMat, steelMat, steelMat]);
      mesh.position.set(ob.x, ob.height * 0.5, ob.z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.hotBombGroup.add(mesh);

      // Subtle hazard trim lip along top edge so jumpable height reads cleanly!
      const trim = new THREE.Mesh(
        new THREE.BoxGeometry(ob.halfW * 2 + 0.06, 0.1, ob.halfD * 2 + 0.06),
        hazardMat
      );
      trim.position.set(ob.x, ob.height - 0.06, ob.z);
      this.hotBombGroup.add(trim);
      this.bombObstacleMeshes.push(mesh);
    }
  }

  setArenaMode(gameType) {
    this.gameType = gameType || 'stable_footing';
    this.shaftGroup.visible = this.gameType !== 'maze_survival';
    this.stableGroup.visible = this.gameType === 'stable_footing';
    this.movingGroup.visible = this.gameType === 'moving_platforms';
    this.hotBombGroup.visible = this.gameType === 'hot_bomb';
    this.weaponRainGroup.visible = this.gameType === 'weapon_rain';
    this.ricochetGroup.visible = this.gameType === 'deadly_ricochet';
    this.mazeGroup.visible = this.gameType === 'maze_survival';
    this.laserArenaGroup.visible = this.gameType === 'laser_arena';
    this.camera.far = this.gameType === 'maze_survival' ? 560 : 130;
    this.camera.updateProjectionMatrix();
    if (this.scene.fog) {
      this.scene.fog.density = this.gameType === 'maze_survival' ? 0.011 : 0.02;
    }
  }

  toggleMazeCameraMode() {
    this.mazeOverviewCam = !this.mazeOverviewCam;
    return this.mazeOverviewCam;
  }

  resetRound(participants, selfId, snapshot, gameType = 'stable_footing') {
    this.selfId = selfId;
    this.spectateId = null;
    this.bombHolderId = null;
    this.bombUrgency = 0;
    this.setArenaMode(gameType || snapshot?.gameType || 'stable_footing');

    if (this.weaponRainVisuals) {
      this.weaponRainVisuals.clear(this.rigs);
    }
    if (this.ricochetVisuals) {
      this.ricochetVisuals.clear();
    }
    if (this.mazeVisuals) {
      this.mazeVisuals.clear();
    }
    if (this.laserVisuals) {
      this.laserVisuals.clear();
    }
    this.mazeOverviewCam = true;

    for (const entry of this.rigs.values()) {
      this.scene.remove(entry.rig.root);
      entry.rig.dispose();
    }
    this.rigs.clear();

    for (const p of this.particles) {
      this.scene.remove(p.mesh);
      p.mesh.geometry.dispose();
      p.mesh.material.dispose();
    }
    this.particles = [];

    // Reset Stable Footing tiles
    for (const t of this.tiles) {
      t.state = 0;
      t.warnRatio = 0;
      t.fallVy = 0;
      t.mesh.visible = true;
      t.mesh.position.set(t.baseX, -0.17, t.baseZ);
      t.mesh.rotation.set(0, 0, 0);
      t.topMat.map = this.textures.tileGrate;
      t.topMat.emissive.setHex(0x000000);
      t.topMat.emissiveIntensity = 0;
      t.topMat.needsUpdate = true;
    }

    // Spawn all 5 participants
    for (const p of participants) {
      const rig = new TestSubjectRig({
        name: p.name,
        slot: p.slot,
        avatar: p.avatar,
        isSelf: p.id === selfId,
        showLabel: true,
      });
      this.scene.add(rig.root);
      this.rigs.set(p.id, {
        id: p.id,
        name: p.name,
        rig,
        currPos: new THREE.Vector3(0, 0, 0),
        targetPos: new THREE.Vector3(0, 0, 0),
        currYaw: 0,
        targetYaw: 0,
        speed: 0,
        vy: 0,
        grounded: true,
        landTimer: 0,
        alive: true,
        falling: false,
        hasBomb: false,
        shoveAnim: 0,
        dashTimer: 0,
        staggerTimer: 0,
        tauntTimer: 0,
        swordSwingAnim: 0,
        gunRecoilAnim: 0,
        equipment: null,
        respawning: false,
      });
    }

    if (snapshot) {
      this.applySnapshot(snapshot, true);
    }
  }

  applySnapshot(snap, instant = false) {
    if (!snap) return;
    if (snap.gameType && snap.gameType !== this.gameType) {
      this.setArenaMode(snap.gameType);
    }

    // Update players
    this.bombHolderId = snap.bombHolderId || null;
    this.bombUrgency =
      snap.bombMaxFuse > 0 ? Math.max(0, Math.min(1, 1 - (snap.bombFuse || 0) / snap.bombMaxFuse)) : 0;

    for (const ps of snap.players || []) {
      const entry = this.rigs.get(ps.id);
      if (!entry) continue;

      entry.targetPos.set(ps.x, ps.y, ps.z);
      entry.targetYaw = ps.yaw;
      if (instant) {
        entry.currPos.copy(entry.targetPos);
        entry.currYaw = ps.yaw;
        entry.rig.root.position.copy(entry.currPos);
        entry.rig.root.rotation.y = entry.currYaw;
      }

      entry.speed = Math.hypot(ps.vx || 0, ps.vz || 0);
      entry.vy = ps.vy || 0;
      entry.grounded = ps.grounded !== false;
      entry.landTimer = ps.landTimer || 0;
      entry.alive = ps.alive;
      entry.falling = ps.falling;
      entry.hasBomb = !!ps.hasBomb;
      entry.shoveAnim = ps.shoveAnim || 0;
      entry.dashTimer = ps.dashTimer || 0;
      entry.staggerTimer = ps.staggerTimer || 0;
      entry.tauntTimer = ps.tauntTimer || 0;
      entry.swordSwingAnim = ps.swordSwingAnim || 0;
      entry.gunRecoilAnim = ps.gunRecoilAnim || 0;
      entry.equipment = ps.equipment || null;
      entry.respawning = !!ps.respawning;
      entry.inMaze = ps.inMaze !== false;
      entry.spectating = !!ps.spectating;
      entry.pressedButton = !!ps.pressedButton;
      if (this.gameType === 'maze_survival') {
        entry.rig.root.visible = !!ps.alive && !!ps.inMaze;
      } else {
        entry.rig.root.visible = !!ps.alive && !ps.respawning;
      }
    }

    // Mode 1: Stable Footing tiles
    if (this.gameType === 'stable_footing') {
      this.solidTilesCount = snap.solidTiles ?? 49;
      const states = snap.tileStates || [];
      const warns = snap.tileWarns || [];
      for (let i = 0; i < this.tiles.length; i++) {
        const t = this.tiles[i];
        const nextState = states[i] ?? 0;
        t.warnRatio = warns[i] ?? 0;

        if (nextState !== t.state) {
          const prev = t.state;
          t.state = nextState;
          if (nextState === 1) {
            t.topMat.map = this.textures.tileWarning;
            t.topMat.needsUpdate = true;
            this.spawnSparks(t.baseX, 0.1, t.baseZ, 4, 0xffaa22);
          } else if (nextState === 2 && prev !== 2) {
            t.fallVy = -1.2;
            t.rotVelX = (Math.random() - 0.5) * 4.5;
            t.rotVelZ = (Math.random() - 0.5) * 4.5;
            this.spawnSparks(t.baseX, 0.1, t.baseZ, 9, 0xff5522);
          } else if (nextState === 3) {
            t.mesh.visible = false;
          }
        }
      }
    }

    // Mode 2: Moving & Shrinking Platforms
    if (this.gameType === 'moving_platforms' && snap.platforms) {
      for (const ps of snap.platforms) {
        const pm = this.movingPlatMeshes[ps.id];
        if (!pm) continue;
        pm.targetPos.set(ps.x, ps.y, ps.z);
        pm.halfW = ps.halfW;
        pm.halfD = ps.halfD;
        pm.warn = !!ps.warn;
        pm.dipping = !!ps.dipping;
        if (instant) {
          pm.currPos.copy(pm.targetPos);
          pm.holder.position.copy(pm.currPos);
        }
        pm.deck.scale.set(ps.halfW, 1, ps.halfD);
      }
    }

    // Mode 4: Weapon Rain sky drops, bullets, held equipment & overhead status bars
    if (this.gameType === 'weapon_rain' && this.weaponRainVisuals) {
      this.weaponRainVisuals.applySnapshot(snap, this.rigs);
    }

    // Mode 5: Deadly Ricochet sawblades & laser launch telegraphs
    if (this.gameType === 'deadly_ricochet' && this.ricochetVisuals) {
      this.ricochetVisuals.applySnapshot(snap);
    }

    // Mode 6: Maze Survival walls, central button, start pads & A* zombies
    if (this.gameType === 'maze_survival' && this.mazeVisuals) {
      this.mazeVisuals.applySnapshot(snap, this.textures, mat);
    }

    // Mode 7: Laser Arena circular beams & shockwave rings
    if (this.gameType === 'laser_arena' && this.laserVisuals) {
      this.laserVisuals.applySnapshot(snap);
    }
  }

  spawnSparks(x, y, z, count, colorHex, speedScale = 1.0) {
    const geo = new THREE.BoxGeometry(0.12, 0.12, 0.12);
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(geo.clone(), new THREE.MeshBasicMaterial({ color: colorHex }));
      m.position.set(x + (Math.random() - 0.5) * 0.45, y, z + (Math.random() - 0.5) * 0.45);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vx: (Math.random() - 0.5) * 5.2 * speedScale,
        vy: (2.0 + Math.random() * 4.2) * speedScale,
        vz: (Math.random() - 0.5) * 5.2 * speedScale,
        life: 0.35 + Math.random() * 0.38,
        maxLife: 0.72,
      });
    }
    geo.dispose();
  }

  handleSimEvent(ev) {
    if (ev.type === 'shove_hit') {
      const col = this.goreLevel === 'high' ? 0xff4422 : 0xffcc44;
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 12, col, 1.3);
    } else if (ev.type === 'dash') {
      this.spawnSparks(ev.x, (ev.y || 0) + 0.2, ev.z, 7, 0x98b59c, 0.75);
    } else if (ev.type === 'jump') {
      this.spawnSparks(ev.x, (ev.y || 0) + 0.08, ev.z, 6, 0xb8c9b8, 0.65);
    } else if (ev.type === 'land') {
      this.spawnSparks(ev.x, (ev.y || 0) + 0.06, ev.z, 8, 0x9aa89c, 0.7);
    } else if (ev.type === 'player_falling') {
      const col = this.goreLevel === 'high' ? 0xb81414 : 0xff7722;
      this.spawnSparks(ev.x, 0.2, ev.z, 14, col, 1.25);
    } else if (ev.type === 'bomb_pass') {
      this.spawnSparks(ev.x, ev.y || 1.1, ev.z, 14, 0xffaa22, 1.3);
    } else if (ev.type === 'bomb_explode') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 26, 0xff3b18, 2.0);
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 18, 0xffcc33, 1.6);
    } else if (ev.type === 'sword_swing' && this.weaponRainVisuals) {
      this.weaponRainVisuals.spawnSlashArc(ev.x, ev.y || 1.0, ev.z, ev.yaw || 0);
    } else if (ev.type === 'sword_hit') {
      const col = this.goreLevel === 'high' ? 0xff2b22 : 0x5ee6ff;
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 14, col, 1.45);
    } else if (ev.type === 'gun_fire' && this.weaponRainVisuals) {
      this.weaponRainVisuals.triggerGunFlash(ev.id);
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 5, 0xffe066, 0.9);
    } else if (ev.type === 'bullet_hit') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 12, 0xff7722, 1.4);
    } else if (ev.type === 'shield_block') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 12, 0x48f5a2, 1.25);
    } else if (ev.type === 'shield_break') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 24, 0x48f5a2, 1.9);
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 12, 0xffaa22, 1.5);
    } else if (ev.type === 'item_pickup') {
      this.spawnSparks(ev.x, 0.7, ev.z, 10, 0x5dff6b, 1.0);
    } else if (ev.type === 'item_land') {
      this.spawnSparks(ev.x, 0.15, ev.z, 7, 0xffcc44, 0.85);
    } else if (ev.type === 'player_respawned') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 16, 0x5dff6b, 1.3);
    } else if (ev.type === 'weapon_depleted') {
      this.spawnSparks(ev.x, ev.y || 1.0, ev.z, 14, 0xffaa22, 1.3);
    } else if (ev.type === 'blade_launch') {
      this.spawnSparks(ev.x, 0.45, ev.z, 12, 0xff3b22, 1.4);
    } else if (ev.type === 'blade_bounce') {
      this.spawnSparks(ev.x, ev.y || 0.45, ev.z, 8, 0xffcc44, 1.2);
    } else if (ev.type === 'blade_kill') {
      const col = this.goreLevel === 'high' ? 0xcc1818 : 0xffaa22;
      this.spawnSparks(ev.x, ev.y || 0.7, ev.z, 22, col, 1.8);
    } else if (ev.type === 'button_pressed' && this.mazeVisuals) {
      this.mazeVisuals.launchFirework(ev.fireworkX || 0, ev.fireworkZ || 0);
      this.spawnSparks(0, 1.2, 0, 18, 0xff3b22, 1.8);
    } else if (ev.type === 'zombie_spawn') {
      this.spawnSparks(ev.x, 0.8, ev.z, 18, 0x5dff40, 1.4);
    } else if (ev.type === 'player_caught') {
      this.spawnSparks(ev.x, 0.9, ev.z, 22, 0xcc1818, 1.7);
    } else if (ev.type === 'laser_fire') {
      this.spawnSparks(0, 1.6, 0, 10, 0xff4455, 1.2);
    } else if (ev.type === 'laser_kill') {
      const col = this.goreLevel === 'high' ? 0xff2233 : 0xffaa22;
      this.spawnSparks(ev.x, ev.y || 0.8, ev.z, 22, col, 1.85);
    } else if (ev.type === 'laser_tier_up') {
      this.spawnSparks(0, 1.8, 0, 16, 0x48e5ff, 1.45);
    }
  }

  cycleSpectate(dir = 1) {
    const aliveIds = [...this.rigs.values()].filter((r) => r.alive && !r.respawning).map((r) => r.id);
    if (aliveIds.length === 0) return null;
    const idx = aliveIds.indexOf(this.spectateId);
    const nextIdx = (idx + dir + aliveIds.length) % aliveIds.length;
    this.spectateId = aliveIds[nextIdx];
    return this.rigs.get(this.spectateId)?.name || null;
  }

  getSpectateName() {
    const self = this.rigs.get(this.selfId);
    if (self && self.alive && !self.respawning) return null;
    const currentSpec = this.rigs.get(this.spectateId);
    if (!this.spectateId || !currentSpec?.alive || currentSpec?.respawning) {
      const firstAlive = [...this.rigs.values()].find((r) => r.alive && !r.respawning);
      this.spectateId = firstAlive ? firstAlive.id : null;
    }
    return this.spectateId ? this.rigs.get(this.spectateId)?.name : null;
  }

  update(dt, elapsed, aspect) {
    if (Math.abs(this.camera.aspect - aspect) > 0.002) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    // Smoothly interpolate & animate all 5 players (crisp shortest-angle yaw facing!)
    for (const entry of this.rigs.values()) {
      if (!entry.alive || entry.respawning || (this.gameType === 'maze_survival' && !entry.inMaze)) {
        entry.rig.root.visible = false;
        continue;
      }
      entry.rig.root.visible = true;
      const lerpFactor = Math.min(1, dt * 22);
      entry.currPos.lerp(entry.targetPos, lerpFactor);

      let diff = entry.targetYaw - entry.currYaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      entry.currYaw += diff * Math.min(1, dt * 22);

      entry.rig.root.position.copy(entry.currPos);
      entry.rig.root.rotation.y = entry.currYaw;
      entry.rig.setBombState(entry.hasBomb && entry.alive, this.bombUrgency, elapsed);
      entry.rig.animate(dt, entry);
    }

    // Mode 1: Vibrating / plunging tiles
    if (this.gameType === 'stable_footing') {
      for (let i = 0; i < this.tiles.length; i++) {
        const t = this.tiles[i];
        if (t.state === 1) {
          const intensity = 0.25 + t.warnRatio * 1.4;
          const vib = 0.03 + t.warnRatio * 0.085;
          t.mesh.position.x = t.baseX + (Math.random() - 0.5) * vib;
          t.mesh.position.z = t.baseZ + (Math.random() - 0.5) * vib;
          t.mesh.position.y = -0.17 - t.warnRatio * 0.08;
          const blink = Math.sin(elapsed * (10 + t.warnRatio * 24)) * 0.5 + 0.5;
          t.topMat.emissive.setRGB(0.85 * blink, 0.18 * (1 - t.warnRatio) * blink, 0.03);
          t.topMat.emissiveIntensity = intensity;
        } else if (t.state === 2) {
          t.fallVy -= 26 * dt;
          t.mesh.position.y += t.fallVy * dt;
          t.mesh.rotation.x += t.rotVelX * dt;
          t.mesh.rotation.z += t.rotVelZ * dt;
          if (t.mesh.position.y < -18) t.mesh.visible = false;
        }
      }
    }

    // Mode 2: Moving & shrinking hydraulic platforms interpolation + alarm flash
    if (this.gameType === 'moving_platforms') {
      for (const pm of this.movingPlatMeshes) {
        pm.currPos.lerp(pm.targetPos, Math.min(1, dt * 22));
        const vib = pm.warn ? 0.08 : 0;
        pm.holder.position.set(
          pm.currPos.x + (Math.random() - 0.5) * vib,
          pm.currPos.y,
          pm.currPos.z + (Math.random() - 0.5) * vib
        );
        if (pm.warn || pm.dipping) {
          const blink = Math.sin(elapsed * 22) * 0.5 + 0.5;
          pm.topMat.emissive.setRGB(0.95 * blink, 0.15 * blink, 0.04);
          pm.topMat.emissiveIntensity = 1.25;
        } else {
          pm.topMat.emissive.setHex(0x000000);
          pm.topMat.emissiveIntensity = 0;
        }
      }
    }

    // Mode 4: Weapon Rain animations
    if (this.gameType === 'weapon_rain' && this.weaponRainVisuals) {
      this.weaponRainVisuals.update(dt, elapsed, this.rigs);
    }

    // Mode 5: Deadly Ricochet blade spin & telegraph pulse
    if (this.gameType === 'deadly_ricochet' && this.ricochetVisuals) {
      this.ricochetVisuals.update(dt, elapsed);
    }

    // Mode 6: Maze Survival zombie & firework animations
    if (this.gameType === 'maze_survival' && this.mazeVisuals) {
      this.mazeVisuals.update(dt, elapsed);
    }

    // Mode 7: Laser Arena beam & ring blink/pulse
    if (this.gameType === 'laser_arena' && this.laserVisuals) {
      this.laserVisuals.update(dt, elapsed);
    }

    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        p.mesh.geometry.dispose();
        p.mesh.material.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= 14 * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.scale.setScalar(Math.max(0.01, p.life / p.maxLife));
    }

    // Beacons & furnace glow
    const panic =
      this.gameType === 'hot_bomb'
        ? this.bombUrgency
        : Math.max(0, 1 - this.solidTilesCount / 49);
    for (const b of this.beacons) {
      b.light.intensity = 2.0 + (Math.sin(elapsed * (3 + panic * 11) + b.phase) * 0.5 + 0.5) * (2.5 + panic * 5.0);
    }
    if (this.abyssGlow) {
      this.abyssGlow.intensity = 22 + Math.sin(elapsed * 2.1) * 5;
    }

    // Camera framing tailored cleanly across all arenas
    const focusEntry = this.getCameraFocusTarget();
    const desiredCamPos = new THREE.Vector3();
    const desiredLook = new THREE.Vector3();

    if (this.gameType === 'maze_survival') {
      const self = this.rigs.get(this.selfId);
      const isSelfActive = !!(self && self.alive && self.inMaze);
      if (isSelfActive) {
        // High-angle corridor chase camera: walls clearly separate corridors without blocking south view!
        if (this.scene.fog) this.scene.fog.density = 0.011;
        desiredCamPos.set(self.currPos.x, 15.5, self.currPos.z + 6.8);
        desiredLook.set(self.currPos.x, 0.5, self.currPos.z);
      } else if (this.mazeOverviewCam || !focusEntry) {
        // Full bird's-eye overview of the ENTIRE 260x260 maze for spectators!
        if (this.scene.fog) this.scene.fog.density = 0.0008;
        desiredCamPos.set(0, 265.0, 82.0);
        desiredLook.set(0, 0.0, 0.0);
      } else {
        if (this.scene.fog) this.scene.fog.density = 0.011;
        desiredCamPos.set(focusEntry.currPos.x, 16.5, focusEntry.currPos.z + 7.2);
        desiredLook.set(focusEntry.currPos.x, 0.5, focusEntry.currPos.z);
      }
    } else if (this.cameraMode === 'close' && focusEntry) {
      desiredCamPos.set(focusEntry.currPos.x * 0.74, 10.8 + focusEntry.currPos.y * 0.35, focusEntry.currPos.z * 0.74 + 9.4);
      desiredLook.set(focusEntry.currPos.x * 0.78, 0.35 + focusEntry.currPos.y * 0.4, focusEntry.currPos.z * 0.78);
    } else {
      const fx = focusEntry ? focusEntry.currPos.x * 0.22 : 0;
      const fz = focusEntry ? focusEntry.currPos.z * 0.2 : 0;
      const camH = this.gameType === 'hot_bomb' ? 16.0 : this.gameType === 'laser_arena' ? 16.5 : 15.6;
      const camZ = this.gameType === 'hot_bomb' ? 14.4 : this.gameType === 'laser_arena' ? 14.8 : 13.8;
      desiredCamPos.set(fx, camH, camZ + fz);
      desiredLook.set(fx * 0.55, 0.0, fz * 0.55 + 0.3);
    }

    this.camera.position.lerp(desiredCamPos, Math.min(1, dt * 5.0));
    this.camLook.lerp(desiredLook, Math.min(1, dt * 5.5));
    this.camera.lookAt(this.camLook);
  }

  getCameraFocusTarget() {
    const self = this.rigs.get(this.selfId);
    if (self && self.alive && !self.falling && !self.respawning) return self;
    if (this.spectateId) {
      const spec = this.rigs.get(this.spectateId);
      if (spec && spec.alive && !spec.respawning) return spec;
    }
    for (const r of this.rigs.values()) {
      if (r.alive && !r.respawning) return r;
    }
    return null;
  }
}
