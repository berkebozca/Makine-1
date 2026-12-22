// Local-only loader for the user's own extracted Machine Party assets (public/models/mp_local, gitignored).
import * as THREE from 'three';
import { GLTFLoader } from '/vendor/three-jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from '/vendor/three-jsm/utils/SkeletonUtils.js';

const BASE = '/models/mp_local/';
export const MP_SUITS = ['blue', 'green', 'purple', 'red', 'yellow', null]; // null = orijinal beyaz
export const MP_COSMETICS = [
  null,
  'hard_hat',
  'maska_helmet',
  'reading_glasses',
  'glasses_sunglasses',
  'traffic_cone',
  'tophat',
  'beer_hat',
  'drill_sgt_hat',
  'cap_blade',
  'rubiks_cube',
];
const COSMETIC_ALIGN = {
  hard_hat: { bone: 'hat', m: [-4.4703484e-8, 0.1583304, -0.9873862, 0.073, -1.8626451e-9, 0.9873862, 0.15833038, -0.045, 1, 9.313226e-9, -3.7252903e-8, 0] },
  maska_helmet: { bone: 'hat', m: [7.8010664e-5, 0.018698016, -0.94765496, 0.14080398, -0.035887193, 0.94697505, 0.018681668, -0.25333482, 0.94715995, 0.035878647, 7.8588596e-4, -0.0127572995] },
  reading_glasses: { bone: 'head', m: [0.00952975, -0.141247, -0.989929, 0.253487, -0.0227329, 0.989687, -0.141432, 0.231504, 0.999696, 0.0238517, 0.00622053, -0.0139316] },
  glasses_sunglasses: { bone: 'head', m: [-4.94335e-4, -0.0133705, -0.99991, 0.249448, -0.00512526, 0.999898, -0.0133678, 0.222335, 0.999987, 0.00511819, -5.62828e-4, 6.0644e-5] },
  traffic_cone: { bone: 'hat', m: [8.235251e-5, -0.037861828, 0.99928296, 0.003989991, 0.01972697, 0.999088, 0.03785286, 0.022721278, -0.999805, 0.019709704, 8.291773e-4, 4.8916205e-4] },
  tophat: { bone: 'hat', m: [8.158974e-5, 0.019726971, -0.999805, -0.037711527, -0.037862033, 0.999088, 0.019709742, -0.012129298, 0.99928296, 0.037853032, 8.2841865e-4, 0.0011413771] },
  beer_hat: { bone: 'hat', m: [1.0025692e-6, -1.4175761e-11, -0.974152, -0.0142675, -1.7719703e-12, 0.974151, -1.4175778e-11, -0.0986309, 0.974151, 1.7719849e-12, 1.0025702e-6, -0.022806684] },
  drill_sgt_hat: { bone: 'hat', m: [-4.4703484e-8, 0.10154249, -0.9948314, 0.026, 1.8626451e-9, 0.9948314, 0.10154248, -0.018, 1, 3.7252903e-9, -3.7252903e-8, 0] },
  cap_blade: { bone: 'hat', m: [0.003480548, 0.113083966, -0.949544, 0.084976204, 0.004266754, 0.94953805, 0.11309913, -0.106761985, 0.956244, -0.0046484363, 0.0029515137, -0.0011991335] },
  rubiks_cube: { bone: 'hat', m: [-5.221995e-4, 0.0957382, -0.995406, -0.042844664, -0.03484504, 0.9947999, 0.095698185, -0.28462917, 0.9993929, 0.034734927, 0.0028165167, -0.0064088996] },
};
const TARGET_HEIGHT = 1.9;

let assets = null;
let loadPromise = null;
const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();
const suitTexCache = new Map();
const cosmeticCache = new Map();

export function getMpAssets() {
  return assets;
}

export function loadMpAssets() {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    try {
      const body = await loader.loadAsync(BASE + 'full_character.glb');
      const clips = [];
      for (const url of ['character.glb', 'crawl_anims.glb', 'sitting_poses.glb']) {
        try {
          const g = await loader.loadAsync(BASE + url);
          for (const c of g.animations) if (!clips.find((x) => x.name === c.name)) clips.push(c);
        } catch (e) {
          console.warn('MP anim load failed', url, e);
        }
      }
      const box = new THREE.Box3().setFromObject(body.scene);
      const h = box.max.y - box.min.y;
      const c = box.getCenter(new THREE.Vector3());
      assets = { scene: body.scene, clips, scale: TARGET_HEIGHT / h, minY: box.min.y, cx: c.x, cz: c.z };
      // Preload cosmetics in background
      MP_COSMETICS.filter(Boolean).forEach((n) => loadCosmetic(n));
    } catch (e) {
      console.warn('MP local assets not found, using procedural character.', e);
      assets = null;
    }
    return assets;
  })();
  return loadPromise;
}

function loadCosmetic(name) {
  if (!cosmeticCache.has(name)) {
    cosmeticCache.set(
      name,
      loader.loadAsync(BASE + 'cosmetics/' + name + '.glb').then((g) => {
        g.scene.traverse((o) => {
          if (o.isMesh) o.castShadow = true;
        });
        return g.scene;
      })
    );
  }
  return cosmeticCache.get(name);
}

function getSuitTexture(color) {
  if (!suitTexCache.has(color)) {
    const t = texLoader.load(BASE + 'suits_full/' + color + '.png');
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    suitTexCache.set(color, t);
  }
  return suitTexCache.get(color);
}

export class MpBody {
  constructor() {
    this.group = new THREE.Group();
    this.model = SkeletonUtils.clone(assets.scene);
    this.model.scale.setScalar(assets.scale);
    this.model.position.set(-assets.cx * assets.scale, -assets.minY * assets.scale, -assets.cz * assets.scale);
    this.facing = new THREE.Group();
    // full_character.glb bind pose & running/idle animations face +X -> rotate -90 deg around Y so face & toes point +Z!
    this.facing.rotation.y = -Math.PI / 2;
    this.facing.add(this.model);
    this.group.add(this.facing);

    this.hatBone = null;
    this.headBone = null;
    this.suitMats = [];
    this.emissiveMats = [];
    this.model.traverse((o) => {
      if (o.isBone && o.name === 'hat') this.hatBone = o;
      if (o.isBone && o.name === 'head') this.headBone = o;
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
        o.frustumCulled = false;
        const mats = [].concat(o.material).map((m) => m.clone());
        o.material = Array.isArray(o.material) ? mats : mats[0];
        for (const m of mats) {
          if (m.name === 'base clothing') {
            m.userData.origMap = m.map;
            this.suitMats.push(m);
          }
          if (m.emissiveMap) this.emissiveMats.push(m);
        }
      }
    });

    this.mixer = new THREE.AnimationMixer(this.model);
    this.actions = {};
    for (const c of assets.clips) this.actions[c.name] = this.mixer.clipAction(c);
    this.current = null;
    this.cosmeticName = undefined;
    this.cosmeticObj = null;
    this.play('standing idle');
  }

  play(name, timeScale = 1) {
    const next = this.actions[name] || this.actions['standing idle'];
    if (!next) return;
    next.timeScale = timeScale;
    if (this.current === next) return;
    next.reset().play();
    if (this.current) next.crossFadeFrom(this.current, 0.15, false);
    this.current = next;
  }

  setSuit(index) {
    const color = MP_SUITS[index];
    for (const m of this.suitMats) {
      m.map = color ? getSuitTexture(color) : m.userData.origMap;
      m.needsUpdate = true;
    }
  }

  setLedColor(hex) {
    for (const m of this.emissiveMats) m.emissive.set(hex);
  }

  async setCosmetic(index) {
    const name = MP_COSMETICS[index] || null;
    if (name === this.cosmeticName) return;
    this.cosmeticName = name;
    if (this.cosmeticObj) {
      this.cosmeticObj.parent?.remove(this.cosmeticObj);
      this.cosmeticObj = null;
    }
    if (!name) return;
    const align = COSMETIC_ALIGN[name];
    const targetBone = (align?.bone === 'head' ? this.headBone : this.hatBone) || this.hatBone;
    if (!targetBone) return;
    const src = await loadCosmetic(name);
    if (this.cosmeticName !== name) return;
    const obj = src.clone();
    if (align) {
      const m = new THREE.Matrix4().set(...align.m, 0, 0, 0, 1);
      m.decompose(obj.position, obj.quaternion, obj.scale);
    }
    this.cosmeticObj = obj;
    targetBone.add(this.cosmeticObj);
  }

  update(dt) {
    this.mixer.update(dt);
  }
}
