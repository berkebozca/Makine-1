// Articulated Low-Poly Blender-Authored Original Test Subject Character System
// Uses 100% original sculpted GLB parts (/models/original_character_kit.glb),
// matte hand-painted textures, reactive facial expressions, automatic blinking & silhouette outlines.
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/three-jsm/loaders/GLTFLoader.js';
import { AVATAR_CATALOG } from './settings.js';
import { getIndustrialTextures, getFaceExpressionTexture } from './textures.js';
import { applyPS1Material } from './renderer.js';
import { loadMpAssets, getMpAssets, MpBody } from './mpCharacter.js';

const KIT_URL = '/models/original_character_kit.glb';
const HAT_PART_NAMES = [
  null,
  'Hat_HardHat',
  'Hat_SteelHelmet',
  'Hat_RoundGlasses',
  'Hat_Shades',
  'Hat_TrafficCone',
  'Hat_TopHat',
  'Hat_DrinkHelmet',
  'Hat_DrillHat',
  'Hat_GasMask',
];

const OUTFIT_PART_NAMES = [
  null,
  'Outfit_Apron',
  'Outfit_LabCoat',
  'Outfit_ArmorVest',
  'Outfit_Harness',
];

let kitGeometries = null;
let kitPromise = null;

export function loadCharacterKit() {
  return Promise.all([loadOriginalKit(), loadMpAssets()]).then(([kit]) => kit);
}

function loadOriginalKit() {
  if (kitGeometries) return Promise.resolve(kitGeometries);
  if (kitPromise) return kitPromise;

  kitPromise = new Promise((resolve) => {
    const loader = new GLTFLoader();
    loader.load(
      KIT_URL,
      (gltf) => {
        const map = {};
        gltf.scene.traverse((obj) => {
          if (obj.isMesh && obj.geometry) {
            const key = obj.name;
            map[key] = obj.geometry;
          }
        });
        kitGeometries = map;
        resolve(map);
      },
      undefined,
      (err) => {
        console.error('Character kit load failed, falling back to procedural:', err);
        kitGeometries = {};
        resolve(kitGeometries);
      }
    );
  });
  return kitPromise;
}

function makeMat(params) {
  return applyPS1Material(new THREE.MeshStandardMaterial(params));
}

let sharedOutlineMat = null;
function getOutlineMaterial() {
  if (!sharedOutlineMat) {
    sharedOutlineMat = applyPS1Material(
      new THREE.MeshBasicMaterial({
        color: 0x090c0a,
        side: THREE.BackSide,
      })
    );
  }
  return sharedOutlineMat;
}

function makeMesh(partName, fallbackGeo, material, opts = {}) {
  const geo = (kitGeometries && kitGeometries[partName]) || fallbackGeo;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = opts.castShadow !== false;
  mesh.receiveShadow = opts.receiveShadow !== false;

  if (opts.outline && geo) {
    const outline = new THREE.Mesh(geo, getOutlineMaterial());
    const s = opts.outlineScale || 1.055;
    outline.scale.set(s, s * 0.995, s);
    mesh.add(outline);
  }
  return mesh;
}

function makeNameSprite(name, accentHex, isSelf = false, labelWidth = 2.5) {
  const c = document.createElement('canvas');
  c.width = 320;
  c.height = 80;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, c.width, c.height);

  ctx.fillStyle = isSelf ? 'rgba(6, 26, 10, 0.92)' : 'rgba(8, 10, 9, 0.88)';
  ctx.fillRect(10, 10, 300, 60);
  ctx.strokeStyle = isSelf ? '#6dff7b' : accentHex;
  ctx.lineWidth = 5;
  ctx.strokeRect(10, 10, 300, 60);

  ctx.font = 'bold 34px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isSelf ? '#98ffa2' : '#f2f7f2';
  ctx.fillText(String(name || 'ÖZNE').slice(0, 12), 160, 42);

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;

  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(labelWidth, labelWidth * 0.25, 1);
  sprite.position.set(0, 2.55, 0);
  sprite.renderOrder = 10;
  return sprite;
}

function makeTauntSprite() {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = 'rgba(20, 10, 8, 0.9)';
  ctx.fillRect(14, 10, 100, 44);
  ctx.strokeStyle = '#ffb536';
  ctx.lineWidth = 4;
  ctx.strokeRect(14, 10, 100, 44);
  ctx.font = 'bold 28px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffb536';
  ctx.fillText('!!', 64, 34);

  const tex = new THREE.CanvasTexture(c);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sprite.scale.set(1.1, 0.55, 1);
  sprite.position.set(0, 3.1, 0);
  sprite.visible = false;
  sprite.renderOrder = 11;
  return sprite;
}

export class TestSubjectRig {
  constructor(options = {}) {
    this.root = new THREE.Group();
    this.bodyPivot = new THREE.Group();
    this.root.add(this.bodyPivot);

    this.textures = getIndustrialTextures();
    this.avatar = {
      head: options.avatar?.head ?? 1,
      suitColor: options.avatar?.suitColor ?? 0,
      outfit: options.avatar?.outfit ?? options.avatar?.gear ?? 0,
      expression: options.avatar?.expression ?? 0,
      visorColor: options.avatar?.visorColor ?? 0,
    };
    this.name = options.name || 'ÖZNE-01';
    this.slot = options.slot ?? 0;
    this.isSelf = !!options.isSelf;
    this.showLabel = options.showLabel !== false;
    this.labelWidth = options.labelWidth || 2.5;
    this.lobbyPoseIndex = options.lobbyPoseIndex ?? -1;

    this.walkPhase = Math.random() * Math.PI * 2;
    this.idleSeed = Math.random() * 100;
    this.blinkTimer = 1.6 + Math.random() * 3.0;
    this.blinkDuration = 0;
    this.activeFaceKey = '';

    // Matte hand-painted low-poly industrial materials (low metalness, high roughness like reference aesthetic)
    this.suitMat = makeMat({
      color: 0x5f6f78,
      map: this.textures.fabric,
      roughness: 0.95,
      metalness: 0.02,
    });
    this.beltMat = makeMat({
      color: 0x222422,
      roughness: 0.86,
      metalness: 0.06,
    });
    this.handsBootsMat = makeMat({
      color: 0xb6a190,
      map: this.textures.handsBoots,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.skinMat = makeMat({
      color: 0xd4b89c,
      roughness: 0.92,
      metalness: 0.01,
    });
    this.faceMat = makeMat({
      color: 0xffffff,
      map: getFaceExpressionTexture(this.avatar.expression, false),
      roughness: 0.94,
      metalness: 0.01,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.collarMat = makeMat({
      color: 0x45483d,
      map: this.textures.rustedSteel,
      roughness: 0.82,
      metalness: 0.1,
    });
    this.ledMat = makeMat({
      color: 0x5dff6b,
      emissive: 0x5dff6b,
      emissiveIntensity: 1.6,
      roughness: 0.3,
      metalness: 0.0,
    });

    // Cosmetic & outfit materials
    this.darkGearMat = makeMat({ color: 0x262927, map: this.textures.fabric, roughness: 0.88, metalness: 0.06 });
    this.labCoatMat = makeMat({ color: 0xc2c4ba, map: this.textures.fabric, roughness: 0.95, metalness: 0.02 });
    this.steelArmorMat = makeMat({ color: 0x6c7470, map: this.textures.rustedSteel, roughness: 0.74, metalness: 0.18 });
    this.hardHatMat = makeMat({ color: 0xc9a028, map: this.textures.fabric, roughness: 0.68, metalness: 0.04 });
    this.coneMat = makeMat({ color: 0xffffff, map: this.textures.coneStripe, roughness: 0.72, metalness: 0.02 });
    this.redCapMat = makeMat({ color: 0xab352b, map: this.textures.fabric, roughness: 0.78, metalness: 0.04 });
    this.khakiHatMat = makeMat({ color: 0x7d724e, map: this.textures.fabric, roughness: 0.92, metalness: 0.02 });

    if (getMpAssets()) {
      this.mp = new MpBody();
      this.bodyPivot.add(this.mp.group);
    } else {
      this.buildArticulatedBody();
    }

    // Local player subtle phosphor highlight ring under feet
    if (this.isSelf) {
      const ringGeo = new THREE.RingGeometry(0.46, 0.6, 18);
      const ringMat = new THREE.MeshBasicMaterial({
        color: 0x5dff6b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.65,
      });
      this.selfRing = new THREE.Mesh(ringGeo, ringMat);
      this.selfRing.rotation.x = -Math.PI / 2;
      this.selfRing.position.y = 0.04;
      this.root.add(this.selfRing);
    }

    this.nameSprite = null;
    this.tauntSprite = makeTauntSprite();
    this.root.add(this.tauntSprite);

    this.bombGroup = this.buildBombAttachment();
    this.bombGroup.visible = false;
    this.bodyPivot.add(this.bombGroup);

    this.applyAvatar(this.avatar);
    if (this.showLabel) {
      this.setLabel(this.name, this.isSelf);
    }
  }

  buildArticulatedBody() {
    // Hips height at y = 0.90 (lanky stylized leg ratio ~47.5% of total ~1.90 height!)
    this.hipsGroup = new THREE.Group();
    this.hipsGroup.position.set(0, 0.90, 0);
    this.bodyPivot.add(this.hipsGroup);

    // Torso pivot sits right on hips
    this.torsoGroup = new THREE.Group();
    this.hipsGroup.add(this.torsoGroup);

    const torsoMesh = makeMesh('Part_Torso', new THREE.CylinderGeometry(0.2, 0.16, 0.56, 10), this.suitMat, {
      outline: true,
      outlineScale: 1.045,
    });
    const beltMesh = makeMesh('Part_Belt', new THREE.CylinderGeometry(0.18, 0.18, 0.06, 10), this.beltMat);
    this.torsoGroup.add(torsoMesh, beltMesh);

    // Outfit overlay container mounted on torso
    this.outfitGroup = new THREE.Group();
    this.torsoGroup.add(this.outfitGroup);

    // Neck & Industrial Tracking Collar (mounted at y = 0.54)
    this.neckGroup = new THREE.Group();
    this.neckGroup.position.set(0, 0.54, 0);
    this.torsoGroup.add(this.neckGroup);

    const neckMesh = makeMesh('Part_Neck', new THREE.CylinderGeometry(0.068, 0.074, 0.16, 8), this.skinMat);
    const collarMesh = makeMesh('Part_Collar', new THREE.CylinderGeometry(0.12, 0.12, 0.09, 10), this.collarMat, {
      outline: true,
      outlineScale: 1.05,
    });
    const collarLed = makeMesh('Part_CollarLED', new THREE.BoxGeometry(0.05, 0.028, 0.02), this.ledMat, {
      castShadow: false,
    });
    this.neckGroup.add(neckMesh, collarMesh, collarLed);

    // Sculpted Organic Head + UV-Mapped Dynamic FacePlate + Cosmetic Slot (mounted at y = 0.13 inside neck)
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 0.13, 0);
    this.neckGroup.add(this.headGroup);

    const headMesh = makeMesh('Part_Head', new THREE.SphereGeometry(0.14, 12, 10), this.skinMat, {
      outline: true,
      outlineScale: 1.05,
    });
    const faceMesh = makeMesh('Part_FacePlate', new THREE.PlaneGeometry(0.18, 0.18), this.faceMat, {
      castShadow: false,
      receiveShadow: true,
    });
    this.headGroup.add(headMesh, faceMesh);

    this.hatGroup = new THREE.Group();
    this.headGroup.add(this.hatGroup);

    // --- LEFT ARM (Shoulder -> Elbow -> Sculpted Hand) ---
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.245, 0.47, 0);
    this.torsoGroup.add(this.leftArm);
    this.leftArm.add(makeMesh('Part_UpperArm', new THREE.CylinderGeometry(0.065, 0.055, 0.32, 8), this.suitMat, { outline: true }));

    this.leftForearm = new THREE.Group();
    this.leftForearm.position.set(0, -0.30, 0);
    this.leftArm.add(this.leftForearm);
    this.leftForearm.add(makeMesh('Part_Forearm', new THREE.CylinderGeometry(0.055, 0.048, 0.30, 8), this.suitMat, { outline: true }));

    const lHand = makeMesh('Part_Hand_L', new THREE.BoxGeometry(0.09, 0.14, 0.07), this.handsBootsMat, { outline: true });
    lHand.position.set(0, -0.28, 0);
    this.leftForearm.add(lHand);

    // --- RIGHT ARM (Shoulder -> Elbow -> Sculpted Hand) ---
    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.245, 0.47, 0);
    this.torsoGroup.add(this.rightArm);
    this.rightArm.add(makeMesh('Part_UpperArm', new THREE.CylinderGeometry(0.065, 0.055, 0.32, 8), this.suitMat, { outline: true }));

    this.rightForearm = new THREE.Group();
    this.rightForearm.position.set(0, -0.30, 0);
    this.rightArm.add(this.rightForearm);
    this.rightForearm.add(makeMesh('Part_Forearm', new THREE.CylinderGeometry(0.055, 0.048, 0.30, 8), this.suitMat, { outline: true }));

    const rHand = makeMesh('Part_Hand_R', new THREE.BoxGeometry(0.09, 0.14, 0.07), this.handsBootsMat, { outline: true });
    rHand.position.set(0, -0.28, 0);
    this.rightForearm.add(rHand);

    // --- LEFT LEG (Hip -> Knee -> Chunky Boot) ---
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.105, 0, 0);
    this.hipsGroup.add(this.leftLeg);
    this.leftLeg.add(makeMesh('Part_Thigh', new THREE.CylinderGeometry(0.08, 0.068, 0.40, 8), this.suitMat, { outline: true }));

    this.leftShin = new THREE.Group();
    this.leftShin.position.set(0, -0.38, 0);
    this.leftLeg.add(this.leftShin);
    this.leftShin.add(makeMesh('Part_Shin', new THREE.CylinderGeometry(0.068, 0.06, 0.36, 8), this.suitMat, { outline: true }));

    const lBoot = makeMesh('Part_Boot', new THREE.BoxGeometry(0.13, 0.16, 0.24), this.handsBootsMat, { outline: true });
    lBoot.position.set(0, -0.35, 0);
    this.leftShin.add(lBoot);

    // --- RIGHT LEG (Hip -> Knee -> Chunky Boot) ---
    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.105, 0, 0);
    this.hipsGroup.add(this.rightLeg);
    this.rightLeg.add(makeMesh('Part_Thigh', new THREE.CylinderGeometry(0.08, 0.068, 0.40, 8), this.suitMat, { outline: true }));

    this.rightShin = new THREE.Group();
    this.rightShin.position.set(0, -0.38, 0);
    this.rightLeg.add(this.rightShin);
    this.rightShin.add(makeMesh('Part_Shin', new THREE.CylinderGeometry(0.068, 0.06, 0.36, 8), this.suitMat, { outline: true }));

    const rBoot = makeMesh('Part_Boot', new THREE.BoxGeometry(0.13, 0.16, 0.24), this.handsBootsMat, { outline: true });
    rBoot.position.set(0, -0.35, 0);
    this.rightShin.add(rBoot);
  }

  clearGroup(group) {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  applyAvatar(avatar) {
    const outfitIdx = avatar?.outfit !== undefined ? avatar.outfit : avatar?.gear ?? 0;
    this.avatar = {
      head: Math.max(0, Math.min(AVATAR_CATALOG.heads.length - 1, avatar?.head ?? 0)),
      suitColor: Math.max(0, Math.min(AVATAR_CATALOG.suitColors.length - 1, avatar?.suitColor ?? 0)),
      outfit: Math.max(0, Math.min(OUTFIT_PART_NAMES.length - 1, outfitIdx)),
      expression: Math.max(0, Math.min(AVATAR_CATALOG.expressions.length - 1, avatar?.expression ?? 0)),
      visorColor: Math.max(0, Math.min(AVATAR_CATALOG.visorColors.length - 1, avatar?.visorColor ?? 0)),
    };

    const suitSpec = AVATAR_CATALOG.suitColors[this.avatar.suitColor] || AVATAR_CATALOG.suitColors[0];
    const ledSpec = AVATAR_CATALOG.visorColors[this.avatar.visorColor] || AVATAR_CATALOG.visorColors[0];

    this.suitMat.color.set(suitSpec.hex);
    this.ledMat.color.set(ledSpec.hex);
    this.ledMat.emissive.set(ledSpec.hex);

    if (this.mp) {
      this.mp.setSuit(this.avatar.suitColor);
      this.mp.setCosmetic(this.avatar.head);
      this.mp.setLedColor(ledSpec.hex);
      if (this.showLabel) this.setLabel(this.name, this.isSelf);
      return;
    }

    this.setFaceExpression(this.avatar.expression, false);
    this.rebuildHat(this.avatar.head);
    this.rebuildOutfit(this.avatar.outfit);

    if (this.showLabel) {
      this.setLabel(this.name, this.isSelf);
    }
  }

  setFaceExpression(exprIndex, blink = false) {
    const key = `${exprIndex}_${blink ? 1 : 0}`;
    if (this.activeFaceKey === key) return;
    this.activeFaceKey = key;
    this.faceMat.map = getFaceExpressionTexture(exprIndex, blink);
    this.faceMat.needsUpdate = true;
  }

  rebuildHat(hatIndex) {
    this.clearGroup(this.hatGroup);
    const partName = HAT_PART_NAMES[hatIndex];
    if (!partName) return;

    const matMap = {
      Hat_HardHat: this.hardHatMat,
      Hat_SteelHelmet: this.steelArmorMat,
      Hat_RoundGlasses: this.darkGearMat,
      Hat_Shades: this.darkGearMat,
      Hat_TrafficCone: this.coneMat,
      Hat_TopHat: this.darkGearMat,
      Hat_DrinkHelmet: this.redCapMat,
      Hat_DrillHat: this.khakiHatMat,
      Hat_GasMask: this.darkGearMat,
    };

    const mesh = makeMesh(partName, new THREE.BoxGeometry(0.24, 0.16, 0.24), matMap[partName] || this.darkGearMat, {
      outline: partName !== 'Hat_RoundGlasses' && partName !== 'Hat_Shades',
      outlineScale: 1.045,
    });
    this.hatGroup.add(mesh);

    // Extra glowing eye lenses when wearing Heavy Steel Helmet or Gas Mask!
    if (partName === 'Hat_SteelHelmet') {
      const slit = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.032, 0.04), this.ledMat);
      slit.position.set(0, 0.172, 0.162);
      this.hatGroup.add(slit);
    } else if (partName === 'Hat_GasMask') {
      const goggleGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.02, 8);
      const gl = new THREE.Mesh(goggleGeo, this.ledMat);
      gl.rotation.x = Math.PI / 2;
      gl.position.set(-0.055, 0.192, 0.162);
      const gr = gl.clone();
      gr.position.x = 0.055;
      this.hatGroup.add(gl, gr);
    }
  }

  rebuildOutfit(outfitIndex) {
    this.clearGroup(this.outfitGroup);
    const partName = OUTFIT_PART_NAMES[outfitIndex];
    if (!partName) return;

    const matMap = {
      Outfit_Apron: this.darkGearMat,
      Outfit_LabCoat: this.labCoatMat,
      Outfit_ArmorVest: this.steelArmorMat,
      Outfit_Harness: this.darkGearMat,
    };
    const mesh = makeMesh(partName, new THREE.BoxGeometry(0.32, 0.4, 0.25), matMap[partName] || this.darkGearMat, {
      outline: true,
      outlineScale: 1.035,
    });
    this.outfitGroup.add(mesh);
  }

  setLabel(name, isSelf = this.isSelf) {
    this.name = name;
    this.isSelf = isSelf;
    if (this.nameSprite) {
      this.root.remove(this.nameSprite);
      this.nameSprite.material.map.dispose();
      this.nameSprite.material.dispose();
    }
    const suitSpec = AVATAR_CATALOG.suitColors[this.avatar.suitColor] || AVATAR_CATALOG.suitColors[0];
    this.nameSprite = makeNameSprite(name, suitSpec.accent, isSelf, this.labelWidth);
    this.root.add(this.nameSprite);
  }

  buildBombAttachment() {
    const group = new THREE.Group();
    // Strapped high on the character's chest/back + floating glowing ring so everyone spots the bomb carrier instantly!
    const casingMat = makeMat({ color: 0x242625, roughness: 0.75, metalness: 0.25 });
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xff2b1a });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xff3b22,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.2, 0.32, 8), casingMat);
    body.position.set(0, 1.32, -0.28);
    const core = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), coreMat);
    core.position.set(0, 1.52, -0.28);

    const halo = new THREE.Mesh(new THREE.RingGeometry(0.58, 0.74, 20), ringMat);
    halo.rotation.x = -Math.PI / 2;
    halo.position.set(0, 0.08, 0);

    const light = new THREE.PointLight(0xff2a14, 7.5, 6.5, 1.0);
    light.position.set(0, 1.75, 0);

    group.add(body, core, halo, light);
    group.userData = { coreMat, ringMat, halo, light };
    return group;
  }

  setBombState(hasBomb, urgency = 0, elapsed = 0) {
    if (!this.bombGroup) return;
    this.bombGroup.visible = !!hasBomb;
    if (!hasBomb) return;
    const { coreMat, ringMat, halo, light } = this.bombGroup.userData;
    const freq = 5 + urgency * 24;
    const pulse = Math.sin(elapsed * freq) * 0.5 + 0.5;
    coreMat.color.setRGB(1.0, 0.12 + pulse * 0.65, 0.08);
    ringMat.opacity = 0.45 + pulse * 0.5;
    const s = 1.0 + pulse * (0.14 + urgency * 0.16);
    halo.scale.set(s, s, 1);
    light.intensity = 4.5 + pulse * (5.5 + urgency * 6.0);
  }

  animate(dt, state) {
    const t = performance.now() * 0.001 + this.idleSeed;
    const speed = state.speed || 0;
    const vy = state.vy || 0;
    const grounded = state.grounded !== false;
    const landTimer = state.landTimer || 0;
    const falling = !!state.falling;
    const shoveAnim = state.shoveAnim || 0;
    const dashTimer = state.dashTimer || 0;
    const staggerTimer = state.staggerTimer || 0;
    const tauntTimer = state.tauntTimer || 0;

    if (this.mp) {
      this.animateMp(dt, t, { speed, vy, grounded, landTimer, falling, shoveAnim, dashTimer, staggerTimer, tauntTimer });
      return;
    }

    // Automatic organic eye blinking & reactive gameplay expressions!
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkDuration = 0.12;
      this.blinkTimer = 2.4 + Math.random() * 3.6;
    }
    if (this.blinkDuration > 0) this.blinkDuration -= dt;

    let activeExpr = this.avatar.expression;
    if (falling || staggerTimer > 0) {
      activeExpr = 2; // PANİK when shoved or falling into abyss!
    } else if (shoveAnim > 0) {
      activeExpr = 3; // ÖFKELİ when shoving a rival!
    }
    this.setFaceExpression(activeExpr, this.blinkDuration > 0 && activeExpr !== 2);

    // Subtle collar LED pulse
    this.ledMat.emissiveIntensity = 1.25 + Math.sin(t * 4.5) * 0.45;

    this.tauntSprite.visible = tauntTimer > 0;
    if (tauntTimer > 0) {
      this.tauntSprite.position.y = 3.05 + Math.sin(t * 20) * 0.08;
    }

    // Plummeting ragdoll tumble into the abyss
    if (falling) {
      this.bodyPivot.rotation.x += dt * 7.2;
      this.bodyPivot.rotation.z += dt * 5.0;
      this.leftArm.rotation.set(-2.4 + Math.sin(t * 24) * 0.45, 0, -0.45);
      this.rightArm.rotation.set(-2.4 - Math.sin(t * 24) * 0.45, 0, 0.45);
      this.leftForearm.rotation.x = -0.6;
      this.rightForearm.rotation.x = -0.6;
      this.leftLeg.rotation.x = Math.sin(t * 20) * 0.85;
      this.rightLeg.rotation.x = -Math.sin(t * 20) * 0.85;
      this.leftShin.rotation.x = 0.6;
      this.rightShin.rotation.x = 0.6;
      if (this.selfRing) this.selfRing.visible = false;
      return;
    }

    // Reset tumble smoothly
    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, 0, Math.min(1, dt * 12));
    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, Math.min(1, dt * 12));
    if (this.selfRing) this.selfRing.visible = true;

    if (speed > 0.35) {
      // Articulated 2-segment knee & elbow run cycle!
      this.walkPhase += dt * Math.min(15, 6.2 + speed * 1.4);
      const s = Math.sin(this.walkPhase);
      const c = Math.cos(this.walkPhase);

      this.leftLeg.rotation.x = s * 0.72;
      this.rightLeg.rotation.x = -s * 0.72;
      this.leftShin.rotation.x = Math.max(0.08, -c * 0.65 + 0.32);
      this.rightShin.rotation.x = Math.max(0.08, c * 0.65 + 0.32);

      this.leftArm.rotation.set(-s * 0.75, 0, 0.14);
      this.rightArm.rotation.set(s * 0.75, 0, -0.14);
      this.leftForearm.rotation.x = -0.55 - Math.max(0, s * 0.35);
      this.rightForearm.rotation.x = -0.55 - Math.max(0, -s * 0.35);

      this.bodyPivot.position.y = Math.abs(s) * 0.085;
      this.torsoGroup.rotation.x = dashTimer > 0 ? 0.36 : 0.14;
      this.torsoGroup.rotation.y = s * 0.09;
    } else {
      // Distinct eerie industrial idle / lobby poses!
      const pose = this.lobbyPoseIndex;
      this.leftLeg.rotation.x = THREE.MathUtils.lerp(this.leftLeg.rotation.x, pose === 1 ? -0.08 : 0.03, Math.min(1, dt * 10));
      this.rightLeg.rotation.x = THREE.MathUtils.lerp(this.rightLeg.rotation.x, pose === 1 ? 0.08 : -0.03, Math.min(1, dt * 10));
      this.leftShin.rotation.x = THREE.MathUtils.lerp(this.leftShin.rotation.x, 0.06, Math.min(1, dt * 10));
      this.rightShin.rotation.x = THREE.MathUtils.lerp(this.rightShin.rotation.x, 0.06, Math.min(1, dt * 10));

      const breathe = Math.sin(t * 2.1);
      this.bodyPivot.position.y = breathe * 0.018;
      this.torsoGroup.rotation.x = pose === 2 ? 0.1 : 0.04 + breathe * 0.015;
      this.torsoGroup.rotation.y = pose === 3 ? -0.14 : pose === 4 ? 0.14 : 0;

      if (pose === 2) {
        // Crossed / tense hunched posture
        this.leftArm.rotation.set(-0.35, 0.2, 0.25);
        this.rightArm.rotation.set(-0.35, -0.2, -0.25);
        this.leftForearm.rotation.x = -0.95;
        this.rightForearm.rotation.x = -0.95;
      } else {
        // Slouched uneasy industrial stance
        this.leftArm.rotation.set(breathe * 0.05, 0, 0.1 + breathe * 0.02);
        this.rightArm.rotation.set(-breathe * 0.05, 0, -0.1 - breathe * 0.02);
        this.leftForearm.rotation.x = -0.22;
        this.rightForearm.rotation.x = -0.22;
      }
    }

    // Heavy two-handed industrial shove thrust!
    if (shoveAnim > 0) {
      const p = Math.sin((shoveAnim / 0.28) * Math.PI);
      this.leftArm.rotation.set(-1.55 * p, 0, 0.16 * p);
      this.rightArm.rotation.set(-1.55 * p, 0, -0.16 * p);
      this.leftForearm.rotation.x = -0.18 * p;
      this.rightForearm.rotation.x = -0.18 * p;
      this.torsoGroup.rotation.x = 0.34 * p;
    } else if (staggerTimer > 0) {
      this.torsoGroup.rotation.x = -0.34;
      this.leftArm.rotation.set(-1.05, 0, -0.45);
      this.rightArm.rotation.set(-1.05, 0, 0.45);
      this.leftForearm.rotation.x = -0.3;
      this.rightForearm.rotation.x = -0.3;
    }

    // Keep head aligned cleanly with movement direction when running; subtle idle glance only when standing still
    if (speed > 0.35) {
      this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, 0, Math.min(1, dt * 16));
      this.headGroup.rotation.z = THREE.MathUtils.lerp(this.headGroup.rotation.z, 0, Math.min(1, dt * 16));
    } else {
      this.headGroup.rotation.y = Math.sin(t * 1.15) * 0.14;
      this.headGroup.rotation.z = Math.sin(t * 0.72) * 0.035;
    }

    // Jump & landing squash/stretch for fallback procedural rig
    let sy = 1.0;
    let sxz = 1.0;
    if (!grounded && !falling) {
      this.leftLeg.rotation.x = -0.45;
      this.rightLeg.rotation.x = 0.35;
      this.leftShin.rotation.x = 0.75;
      this.rightShin.rotation.x = 0.65;
      this.leftArm.rotation.x = -0.85;
      this.rightArm.rotation.x = -0.85;
      sy = 1.06;
      sxz = 0.96;
    } else if (landTimer > 0) {
      const p = Math.sin((landTimer / 0.2) * Math.PI);
      sy = 1.0 - 0.15 * p;
      sxz = 1.0 + 0.09 * p;
    }
    this.bodyPivot.scale.set(
      THREE.MathUtils.lerp(this.bodyPivot.scale.x, sxz, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(this.bodyPivot.scale.y, sy, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(this.bodyPivot.scale.z, sxz, Math.min(1, dt * 18))
    );
  }

  animateMp(dt, t, s) {
    this.tauntSprite.visible = s.tauntTimer > 0;
    if (s.tauntTimer > 0) this.tauntSprite.position.y = 3.05 + Math.sin(t * 20) * 0.08;

    if (s.falling) {
      this.mp.play('running', 2.2);
      this.bodyPivot.rotation.x += dt * 7.2;
      this.bodyPivot.rotation.z += dt * 5.0;
      this.bodyPivot.scale.set(1, 1, 1);
      if (this.selfRing) this.selfRing.visible = false;
      this.mp.update(dt);
      return;
    }

    this.bodyPivot.rotation.z = THREE.MathUtils.lerp(this.bodyPivot.rotation.z, 0, Math.min(1, dt * 14));
    if (this.selfRing) {
      this.selfRing.visible = true;
      // Keep self highlight ring subtly grounded even while jumping!
      this.selfRing.position.y = Math.max(0.04, 0.04 - (s.grounded ? 0 : 0.02));
    }

    // Animation sync with movement speed & jump/airborne state
    let targetScaleY = 1.0;
    let targetScaleXZ = 1.0;
    let targetPitch = 0;

    if (!s.grounded) {
      // Airborne jump stride pose: slowed mid-air stride + vertical stretch + rising/falling pitch
      this.mp.play('running', 0.28);
      targetPitch = s.vy > 1.2 ? -0.14 : s.vy < -1.2 ? 0.16 : 0.02;
      targetScaleY = 1.06;
      targetScaleXZ = 0.96;
    } else if (s.speed > 0.28) {
      // Crisp speed-synchronized run cycle
      const runRate = Math.max(0.6, Math.min(1.95, s.speed / 4.2));
      this.mp.play('running', runRate);
      targetPitch = 0.06;
    } else {
      this.mp.play('standing idle', 1.0);
    }

    // Landing impact cushion squash & forward bend recovery
    if (s.grounded && s.landTimer > 0) {
      const p = Math.sin((s.landTimer / 0.2) * Math.PI);
      targetScaleY = 1.0 - 0.16 * p;
      targetScaleXZ = 1.0 + 0.09 * p;
      targetPitch += 0.18 * p;
    }

    // Shove / dash / stagger pitch overlays
    if (s.shoveAnim > 0) targetPitch = 0.44 * Math.sin((s.shoveAnim / 0.28) * Math.PI);
    else if (s.dashTimer > 0) targetPitch = 0.3;
    else if (s.staggerTimer > 0) targetPitch = -0.35;

    this.bodyPivot.rotation.x = THREE.MathUtils.lerp(this.bodyPivot.rotation.x, targetPitch, Math.min(1, dt * 18));
    this.bodyPivot.scale.set(
      THREE.MathUtils.lerp(this.bodyPivot.scale.x, targetScaleXZ, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(this.bodyPivot.scale.y, targetScaleY, Math.min(1, dt * 18)),
      THREE.MathUtils.lerp(this.bodyPivot.scale.z, targetScaleXZ, Math.min(1, dt * 18))
    );
    this.bodyPivot.position.y = s.grounded && s.speed <= 0.28 ? Math.sin(t * 2.1) * 0.01 : 0;

    this.mp.update(dt);
  }

  dispose() {
    if (this.nameSprite) {
      this.nameSprite.material.map.dispose();
      this.nameSprite.material.dispose();
    }
    if (this.tauntSprite) {
      this.tauntSprite.material.map.dispose();
      this.tauntSprite.material.dispose();
    }
  }
}
