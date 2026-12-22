// Live 3D Concrete Testing Chamber: Main Menu, 5-Booth Lobby & Avatar Customization Studio
import * as THREE from '/vendor/three/three.module.js';
import { getIndustrialTextures } from './textures.js';
import { applyPS1Material } from './renderer.js';
import { TestSubjectRig } from './character.js';

function mat(params) {
  return applyPS1Material(new THREE.MeshStandardMaterial(params));
}

export class LobbyChamberScene {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b100c);
    this.scene.fog = new THREE.FogExp2(0x0b100c, 0.048);

    this.camera = new THREE.PerspectiveCamera(54, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 80);
    this.camera.position.set(1.8, 2.35, 6.6);
    this.camPosTarget = new THREE.Vector3(1.8, 2.35, 6.6);
    this.camLookCurrent = new THREE.Vector3(0.4, 1.35, -0.8);
    this.camLookTarget = new THREE.Vector3(0.4, 1.35, -0.8);

    this.mode = 'menu'; // 'menu' | 'customize' | 'customize_face' | 'lobby' | 'podium'
    this.previewYaw = 0.22;
    this.dragging = false;
    this.lastDragX = 0;

    this.textures = getIndustrialTextures();
    this.booths = [];
    this.lobbyRigs = new Array(5).fill(null);
    this.fanBlade = null;
    this.flickerLight = null;
    this.hangingLamp = null;
    this.redBeacon = null;

    this.buildChamber();
    this.buildFiveBooths();
    this.buildCustomizationPedestal();
    this.buildDustParticles();
  }

  buildChamber() {
    const concreteMat = mat({ map: this.textures.concrete, color: 0x8d968e, roughness: 0.92, metalness: 0.04 });
    const floorMat = mat({ map: this.textures.concrete, color: 0x677069, roughness: 0.88, metalness: 0.08 });
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x858c86, roughness: 0.76, metalness: 0.18 });
    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.82, metalness: 0.08 });

    // Concrete floor
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(26, 22), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    this.scene.add(floor);

    // Back wall, side walls, ceiling
    const backWall = new THREE.Mesh(new THREE.PlaneGeometry(26, 10), concreteMat);
    backWall.position.set(0, 5, -5.8);
    backWall.receiveShadow = true;
    this.scene.add(backWall);

    const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(22, 10), concreteMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-11, 5, 2);
    this.scene.add(leftWall);

    const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(22, 10), concreteMat);
    rightWall.rotation.y = -Math.PI / 2;
    rightWall.position.set(11, 5, 2);
    this.scene.add(rightWall);

    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(26, 22), concreteMat);
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, 7.6, 0);
    this.scene.add(ceiling);

    // Hazard stripe trim along bottom of back wall
    const hazardTrim = new THREE.Mesh(new THREE.BoxGeometry(24, 0.35, 0.12), hazardMat);
    hazardTrim.position.set(0, 0.18, -5.72);
    this.scene.add(hazardTrim);

    // Heavy structural concrete pillars & rusted pipes
    for (let x = -8; x <= 8; x += 4) {
      const pillar = new THREE.Mesh(new THREE.BoxGeometry(0.75, 7.8, 0.8), concreteMat);
      pillar.position.set(x, 3.9, -5.45);
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      this.scene.add(pillar);
    }

    // Overhead pipes
    for (let i = 0; i < 3; i++) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 24, 7), steelMat);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, 6.2 - i * 0.42, -4.6 + i * 0.35);
      this.scene.add(pipe);
    }

    // Industrial Exhaust Fan mounted on back wall
    const fanFrame = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.14, 6, 12), steelMat);
    fanFrame.position.set(3.4, 4.3, -5.65);
    this.scene.add(fanFrame);

    this.fanBlade = new THREE.Group();
    this.fanBlade.position.set(3.4, 4.3, -5.6);
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.0, 0.06), steelMat);
      blade.rotation.z = (i * Math.PI) / 2;
      blade.position.set(Math.sin((i * Math.PI) / 2) * 0.5, Math.cos((i * Math.PI) / 2) * 0.5, 0);
      this.fanBlade.add(blade);
    }
    this.scene.add(this.fanBlade);

    // Control desk with glowing CRT monitor on the right side (shown in Main Menu only so Lobby Booth 05 stays clear!)
    this.menuDeskGroup = new THREE.Group();
    const desk = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.95, 1.0), steelMat);
    desk.position.set(3.6, 0.48, -1.6);
    desk.rotation.y = -0.45;
    desk.castShadow = true;
    desk.receiveShadow = true;
    this.menuDeskGroup.add(desk);

    const monitorBody = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.72, 0.72), steelMat);
    monitorBody.position.set(3.55, 1.32, -1.65);
    monitorBody.rotation.y = -0.45;
    this.menuDeskGroup.add(monitorBody);

    const crtScreenMat = new THREE.MeshBasicMaterial({ map: this.textures.crtScreen });
    const crtFace = new THREE.Mesh(new THREE.PlaneGeometry(0.68, 0.52), crtScreenMat);
    crtFace.position.set(3.38, 1.33, -1.32);
    crtFace.rotation.y = -0.45;
    this.menuDeskGroup.add(crtFace);

    const crtGlow = new THREE.PointLight(0x5dff7e, 4.5, 8.0, 1.0);
    crtGlow.position.set(3.15, 1.5, -0.8);
    this.menuDeskGroup.add(crtGlow);
    this.scene.add(this.menuDeskGroup);

    // Hanging industrial cage lamp above menu focal area
    this.hangingLamp = new THREE.Group();
    this.hangingLamp.position.set(1.2, 7.6, -0.5);
    const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 2.8, 5), steelMat);
    cord.position.y = -1.4;
    const shade = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.35, 8, 1, true), steelMat);
    shade.position.y = -2.85;
    const bulb = new THREE.Mesh(
      new THREE.SphereGeometry(0.12, 6, 6),
      new THREE.MeshBasicMaterial({ color: 0xeff7d4 })
    );
    bulb.position.y = -2.98;
    this.hangingLamp.add(cord, shade, bulb);
    this.scene.add(this.hangingLamp);

    // Industrial chamber lighting (balanced for linear->sRGB post shader)
    const hemi = new THREE.HemisphereLight(0x6b806d, 0x1b211c, 0.75);
    this.scene.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xc8d8be, 0.7);
    keyDir.position.set(3, 8, 6);
    this.scene.add(keyDir);

    this.flickerLight = new THREE.SpotLight(0xe2f2c4, 18, 22, Math.PI / 2.6, 0.5, 1.0);
    this.flickerLight.position.set(1.2, 4.7, 0.4);
    this.flickerLight.target.position.set(1.15, 0.4, -0.4);
    this.flickerLight.castShadow = true;
    this.flickerLight.shadow.mapSize.set(512, 512);
    this.scene.add(this.flickerLight, this.flickerLight.target);

    // Dim eerie green back fill
    const backFill = new THREE.PointLight(0x3a8f52, 6.5, 22, 1.0);
    backFill.position.set(-4.2, 3.8, -1.8);
    this.scene.add(backFill);

    // Distant red warning beacon
    this.redBeacon = new THREE.PointLight(0xff3322, 5.5, 16, 1.0);
    this.redBeacon.position.set(-6.5, 5.2, -4.4);
    this.scene.add(this.redBeacon);
  }

  buildFiveBooths() {
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x6f7570, roughness: 0.78, metalness: 0.18 });
    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.85, metalness: 0.1 });

    // 5 industrial holding stalls arranged tightly so all 5 stay cleanly inside viewport!
    const spacing = 1.72;
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * spacing;
      const z = -2.6 + Math.abs(i - 2) * 0.28;
      const group = new THREE.Group();
      group.position.set(x, 0, z);

      // Platform base
      const pad = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.18, 1.5), steelMat);
      pad.position.y = 0.09;
      pad.receiveShadow = true;
      group.add(pad);

      const trim = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.08, 0.12), hazardMat);
      trim.position.set(0, 0.06, 0.76);
      group.add(trim);

      // Overhead gantry frame & ready indicator bulb
      const postL = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.85, 0.1), steelMat);
      postL.position.set(-0.72, 1.42, -0.68);
      const postR = postL.clone();
      postR.position.x = 0.72;
      const topBar = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.12, 0.14), steelMat);
      topBar.position.set(0, 2.8, -0.68);
      group.add(postL, postR, topBar);

      const bulbMat = new THREE.MeshBasicMaterial({ color: 0x262b26 });
      const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.12, 0.16), bulbMat);
      bulb.position.set(0, 2.7, -0.58);
      group.add(bulb);

      const spot = new THREE.PointLight(0xb2d1b2, 1.2, 6.5, 1.0);
      spot.position.set(0, 2.55, 0.55);
      group.add(spot);

      this.scene.add(group);
      this.booths.push({ group, bulbMat, spot, x, z });
    }
  }

  buildCustomizationPedestal() {
    // Rotating turntable pedestal placed in foreground right-center for Main Menu & Customization Studio
    const steelMat = mat({ map: this.textures.rustedSteel, color: 0x7a807a, roughness: 0.75, metalness: 0.18 });
    const hazardMat = mat({ map: this.textures.hazardStripe, roughness: 0.8, metalness: 0.1 });

    this.pedestalGroup = new THREE.Group();
    this.pedestalGroup.position.set(1.15, 0, 0.25);

    const disk = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.18, 0.24, 12), steelMat);
    disk.position.y = 0.12;
    disk.receiveShadow = true;
    this.pedestalGroup.add(disk);

    const ring = new THREE.Mesh(new THREE.CylinderGeometry(1.16, 1.16, 0.08, 12, 1, true), hazardMat);
    ring.position.y = 0.08;
    this.pedestalGroup.add(ring);

    this.previewRig = new TestSubjectRig({
      name: 'ÖZNE-01',
      showLabel: false,
    });
    this.previewRig.root.position.set(0, 0.24, 0);
    this.pedestalGroup.add(this.previewRig.root);

    this.scene.add(this.pedestalGroup);
  }

  buildDustParticles() {
    const count = 140;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 16;
      positions[i * 3 + 1] = Math.random() * 6.5;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 10 - 1;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pMat = new THREE.PointsMaterial({
      color: 0x9eb89e,
      size: 0.06,
      transparent: true,
      opacity: 0.4,
    });
    this.dust = new THREE.Points(geo, pMat);
    this.scene.add(this.dust);
  }

  setMode(mode) {
    this.mode = mode;
    if (this.menuDeskGroup) {
      this.menuDeskGroup.visible = mode === 'menu' || mode === 'podium';
    }
    if (mode === 'menu') {
      this.pedestalGroup.visible = true;
      this.camPosTarget.set(-0.3, 2.2, 4.75);
      this.camLookTarget.set(1.5, 1.38, -0.3);
    } else if (mode === 'customize') {
      this.pedestalGroup.visible = true;
      this.previewYaw = -0.22;
      this.camPosTarget.set(0.45, 1.55, 2.85);
      this.camLookTarget.set(1.15, 1.25, 0.25);
    } else if (mode === 'customize_face') {
      this.pedestalGroup.visible = true;
      this.previewYaw = -0.18;
      this.camPosTarget.set(0.85, 1.98, 1.55);
      this.camLookTarget.set(1.15, 1.88, 0.25);
    } else if (mode === 'lobby') {
      this.pedestalGroup.visible = false;
      this.camPosTarget.set(0, 2.85, 7.1);
      this.camLookTarget.set(0, 0.75, -2.5);
    } else if (mode === 'podium') {
      this.pedestalGroup.visible = true;
      this.previewYaw = 0;
      this.camPosTarget.set(1.15, 1.85, 3.1);
      this.camLookTarget.set(1.15, 1.32, 0.25);
    }
  }

  rebuildPreviewRig(avatar, name) {
    if (this.previewRig) {
      this.pedestalGroup.remove(this.previewRig.root);
      this.previewRig.dispose();
    }
    this.previewRig = new TestSubjectRig({
      name: name || 'ÖZNE-01',
      avatar,
      showLabel: false,
      lobbyPoseIndex: 0,
    });
    this.previewRig.root.position.set(0, 0.24, 0);
    this.pedestalGroup.add(this.previewRig.root);

    // Clear any pre-kit lobby rigs so next sync builds full sculpted GLB rigs
    for (let slot = 0; slot < 5; slot++) {
      if (this.lobbyRigs[slot]) {
        this.booths[slot].group.remove(this.lobbyRigs[slot].root);
        this.lobbyRigs[slot].dispose();
        this.lobbyRigs[slot] = null;
      }
    }
  }

  updatePreviewAvatar(avatar, name) {
    this.previewRig.applyAvatar(avatar);
    if (name) this.previewRig.name = name;
  }

  syncLobbyMembers(members, selfId) {
    // Dispose old rigs that changed or emptied
    const bySlot = new Map();
    for (const m of members || []) {
      bySlot.set(m.slot, m);
    }

    for (let slot = 0; slot < 5; slot++) {
      const booth = this.booths[slot];
      const member = bySlot.get(slot);

      if (!member) {
        if (this.lobbyRigs[slot]) {
          booth.group.remove(this.lobbyRigs[slot].root);
          this.lobbyRigs[slot].dispose();
          this.lobbyRigs[slot] = null;
        }
        booth.bulbMat.color.setHex(0x222622);
        booth.spot.intensity = 0.25;
        booth.spot.color.setHex(0x556655);
        continue;
      }

      let rig = this.lobbyRigs[slot];
      if (!rig) {
        rig = new TestSubjectRig({
          name: member.name,
          slot,
          avatar: member.avatar,
          isSelf: member.id === selfId,
          showLabel: true,
          labelWidth: 1.52,
          lobbyPoseIndex: slot % 5,
        });
        rig.root.position.set(0, 0.16, 0);
        rig.root.rotation.y = (2 - slot) * 0.16;
        booth.group.add(rig.root);
        this.lobbyRigs[slot] = rig;
      } else {
        rig.applyAvatar(member.avatar);
        rig.setLabel(member.name, member.id === selfId);
      }

      // Status indicator bulb: bright green if ready, amber if waiting
      if (member.ready) {
        booth.bulbMat.color.setHex(0x5dff6b);
        booth.spot.color.setHex(0xc8ffce);
        booth.spot.intensity = 6.2;
      } else {
        booth.bulbMat.color.setHex(0xffb536);
        booth.spot.color.setHex(0xffd896);
        booth.spot.intensity = 4.6;
      }
    }
  }

  rotatePreview(deltaX) {
    this.previewYaw += deltaX * 0.012;
  }

  update(dt, elapsed, aspect) {
    if (Math.abs(this.camera.aspect - aspect) > 0.002) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }

    // Smooth camera transitions + slight handheld breath
    const lerpAmt = Math.min(1, dt * 4.5);
    this.camera.position.lerp(this.camPosTarget, lerpAmt);
    this.camLookCurrent.lerp(this.camLookTarget, lerpAmt);

    const swayX = Math.sin(elapsed * 0.65) * 0.04;
    const swayY = Math.cos(elapsed * 0.85) * 0.03;
    this.camera.lookAt(
      this.camLookCurrent.x + swayX,
      this.camLookCurrent.y + swayY,
      this.camLookCurrent.z
    );

    // Exhaust fan rotation & hanging lamp sway
    if (this.fanBlade) this.fanBlade.rotation.z -= dt * 2.2;
    if (this.hangingLamp) this.hangingLamp.rotation.z = Math.sin(elapsed * 1.1) * 0.045;

    // Subtle fluorescent flicker
    if (this.flickerLight) {
      const buzz = Math.sin(elapsed * 37) * Math.sin(elapsed * 13);
      const drop = buzz > 0.93 ? 0.55 : 1.0;
      this.flickerLight.intensity = 18 * drop;
    }

    // Slow red beacon pulse
    if (this.redBeacon) {
      this.redBeacon.intensity = 4.2 + Math.sin(elapsed * 2.6) * 2.2;
    }

    // Preview turntable character
    if (this.pedestalGroup.visible) {
      if (this.mode === 'menu' || this.mode === 'podium') {
        this.previewYaw += dt * 0.32;
      }
      this.previewRig.root.rotation.y = this.previewYaw;
      this.previewRig.animate(dt, { speed: 0 });
    }

    // Lobby booths characters
    for (let i = 0; i < 5; i++) {
      const rig = this.lobbyRigs[i];
      if (rig) {
        rig.animate(dt, { speed: 0 });
      }
    }

    // Drift dust motes gently
    if (this.dust) {
      this.dust.rotation.y = elapsed * 0.02;
    }
  }
}
