// Procedural PS1-Era Grimy Industrial Textures (100% original canvas generation)
import * as THREE from '/vendor/three/three.module.js';

function mulberry32(seed) {
  let a = seed | 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function finalizeTexture(canvas, repeatX = 1, repeatY = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createConcreteTexture() {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(1019);

  ctx.fillStyle = '#3c403c';
  ctx.fillRect(0, 0, size, size);

  // Coarse gritty concrete speckle
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = rng();
      const base = 72 + Math.floor(n * 30);
      const tint = rng() < 0.12 ? -14 : 0;
      ctx.fillStyle = `rgb(${base + tint},${base + 3 + tint},${base - 2 + tint})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Damp grime streaks dripping down
  for (let i = 0; i < 18; i++) {
    const x = Math.floor(rng() * size);
    const w = 2 + Math.floor(rng() * 5);
    const h = 25 + Math.floor(rng() * 85);
    ctx.fillStyle = `rgba(18, 22, 16, ${0.18 + rng() * 0.25})`;
    ctx.fillRect(x, 0, w, h);
  }

  // Concrete slab seams & bolts
  ctx.strokeStyle = 'rgba(12,14,12,0.7)';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);
  ctx.beginPath();
  ctx.moveTo(0, size / 2);
  ctx.lineTo(size, size / 2);
  ctx.stroke();

  // Rust blotches
  for (let i = 0; i < 8; i++) {
    const rx = rng() * size;
    const ry = rng() * size;
    const r = 4 + rng() * 12;
    ctx.fillStyle = `rgba(92, 46, 22, ${0.15 + rng() * 0.2})`;
    ctx.fillRect(rx - r / 2, ry - r / 2, r, r * 0.7);
  }

  return finalizeTexture(c, 2, 2);
}

function createRustedSteelTexture() {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(4207);

  ctx.fillStyle = '#2d3130';
  ctx.fillRect(0, 0, size, size);

  // Horizontal brushed steel & rust mottling
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = rng();
      if (n > 0.78) {
        ctx.fillStyle = `rgb(${78 + ((n * 30) | 0)}, ${42 + ((n * 14) | 0)}, ${24})`;
      } else {
        const v = 34 + ((n * 24) | 0);
        ctx.fillStyle = `rgb(${v},${v + 3},${v + 2})`;
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Heavy plate border & rivets
  ctx.strokeStyle = '#141716';
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, size - 4, size - 4);
  ctx.fillStyle = '#606864';
  const rivets = [10, size - 14];
  for (const rx of rivets) {
    for (const ry of rivets) {
      ctx.fillRect(rx, ry, 4, 4);
    }
  }

  return finalizeTexture(c, 1, 1);
}

function createTileGrateTexture(warning = false) {
  const size = 96;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(warning ? 8811 : 7731);

  // Base steel border frame
  ctx.fillStyle = warning ? '#6e2518' : '#4a534f';
  ctx.fillRect(0, 0, size, size);

  // Speckle wear
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = rng();
      if (warning) {
        const r = 115 + ((n * 65) | 0);
        const g = 34 + ((n * 26) | 0);
        ctx.fillStyle = `rgb(${r},${g},18)`;
      } else {
        const v = 62 + ((n * 34) | 0);
        const rust = n > 0.84 ? 26 : 0;
        ctx.fillStyle = `rgb(${v + rust},${v + 4},${v + 1})`;
      }
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Hazard corner accents
  ctx.strokeStyle = warning ? '#ff5528' : '#bfa03a';
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, size - 8, size - 8);

  // Dark inner bevel
  ctx.fillStyle = warning ? '#3b110c' : '#252b29';
  ctx.fillRect(10, 10, size - 20, size - 20);

  // Industrial steel tread / grate diamond pattern
  ctx.fillStyle = warning ? '#9c3a24' : '#5e6b66';
  for (let y = 14; y < size - 14; y += 8) {
    for (let x = 14; x < size - 14; x += 8) {
      ctx.fillRect(x, y, 5, 5);
      if (rng() > 0.72) {
        ctx.fillStyle = warning ? '#e05a22' : '#85623d';
        ctx.fillRect(x + 1, y + 1, 3, 2);
        ctx.fillStyle = warning ? '#9c3a24' : '#5e6b66';
      }
    }
  }

  // Corner bolts
  ctx.fillStyle = warning ? '#ffbb44' : '#7b857e';
  const b = [7, size - 11];
  for (const bx of b) {
    for (const by of b) {
      ctx.fillRect(bx, by, 4, 4);
    }
  }

  // Outer dark seam
  ctx.strokeStyle = '#090b0a';
  ctx.lineWidth = 2;
  ctx.strokeRect(1, 1, size - 2, size - 2);

  return finalizeTexture(c, 1, 1);
}

function createHazardStripeTexture() {
  const size = 64;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(5512);

  ctx.fillStyle = '#b88f22';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#181a18';
  for (let i = -size; i < size * 2; i += 16) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 8, 0);
    ctx.lineTo(i - size + 8, size);
    ctx.lineTo(i - size, size);
    ctx.closePath();
    ctx.fill();
  }

  // Chipped paint & dirt
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(20,22,20,0.45)' : 'rgba(92,50,24,0.35)';
    ctx.fillRect(rng() * size, rng() * size, 2 + rng() * 3, 2 + rng() * 3);
  }

  return finalizeTexture(c, 4, 1);
}

function createCrtMonitorTexture() {
  const w = 128;
  const h = 96;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#06140a';
  ctx.fillRect(0, 0, w, h);

  // Phosphor grid lines
  ctx.strokeStyle = 'rgba(72, 255, 110, 0.16)';
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 12) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 12) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Terminal header text bars
  ctx.fillStyle = '#48ff78';
  ctx.fillRect(8, 8, 68, 5);
  ctx.fillStyle = '#2ab850';
  ctx.fillRect(8, 20, 95, 3);
  ctx.fillRect(8, 28, 72, 3);
  ctx.fillRect(8, 36, 84, 3);
  ctx.fillStyle = '#ffb536';
  ctx.fillRect(8, 52, 54, 4);
  ctx.fillStyle = '#ff4433';
  ctx.fillRect(8, 64, 108, 12);

  // Scanlines
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  for (let y = 0; y < h; y += 2) {
    ctx.fillRect(0, y, w, 1);
  }

  return finalizeTexture(c, 1, 1);
}

function createFabricTexture() {
  const size = 128;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(9903);

  // Hand-painted matte clay/canvas base
  ctx.fillStyle = '#d4d4ce';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const weave = (x + y) % 4 === 0 ? 8 : -8;
      const brush = Math.sin(x * 0.14 + y * 0.04) * 10;
      const dirt = Math.floor((rng() - 0.5) * 24);
      const v = Math.max(120, Math.min(238, Math.round(204 + weave + brush + dirt)));
      ctx.fillStyle = `rgb(${v},${v},${v - 5})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Subtle painted crease & grime streaks
  for (let i = 0; i < 14; i++) {
    ctx.fillStyle = `rgba(34, 30, 26, ${0.09 + rng() * 0.14})`;
    ctx.fillRect(rng() * size, rng() * size, 5 + rng() * 18, 8 + rng() * 28);
  }
  // Vertical seam lines
  ctx.strokeStyle = 'rgba(28, 26, 22, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, 0);
  ctx.lineTo(size * 0.5, size);
  ctx.stroke();

  return finalizeTexture(c, 1, 1);
}

function createHandsBootsTexture() {
  const size = 96;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(3109);

  // Warm weathered rubber/leather industrial workwear tone
  ctx.fillStyle = '#6b5b4e';
  ctx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const n = (rng() - 0.5) * 28;
      const r = Math.max(40, Math.min(180, Math.round(108 + n)));
      const g = Math.max(35, Math.min(165, Math.round(92 + n * 0.9)));
      const b = Math.max(30, Math.min(150, Math.round(78 + n * 0.85)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }
  for (let i = 0; i < 10; i++) {
    ctx.fillStyle = `rgba(22, 18, 15, ${0.18 + rng() * 0.22})`;
    ctx.fillRect(rng() * size, rng() * size, 6 + rng() * 14, 4 + rng() * 10);
  }
  return finalizeTexture(c, 1, 1);
}

function createConeStripeTexture() {
  const size = 64;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const rng = mulberry32(7411);
  ctx.fillStyle = '#cf5219';
  ctx.fillRect(0, 0, size, size);
  // Reflective scuffed white bands
  ctx.fillStyle = '#dfd9cc';
  ctx.fillRect(0, 18, size, 10);
  ctx.fillRect(0, 38, size, 8);
  for (let i = 0; i < 140; i++) {
    ctx.fillStyle = `rgba(28, 22, 16, ${0.12 + rng() * 0.25})`;
    ctx.fillRect(rng() * size, rng() * size, 2 + rng() * 4, 2 + rng() * 3);
  }
  return finalizeTexture(c, 1, 1);
}

const faceTextureCache = new Map();

/**
 * Generates original hand-painted low-poly matte facial expression textures (128x128).
 * expression: 0=Dikkatli, 1=Şüpheci, 2=Panik, 3=Öfkeli, 4=Boş Bakış, 5=Serinkanlı
 */
export function getFaceExpressionTexture(expression = 0, blink = false) {
  const key = `${expression}_${blink ? 1 : 0}`;
  if (faceTextureCache.has(key)) return faceTextureCache.get(key);

  const w = 128;
  const h = 128;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');
  const rng = mulberry32(2000 + expression * 31);

  // Pale matte weathered skin base matching head material
  ctx.fillStyle = '#d4b89c';
  ctx.fillRect(0, 0, w, h);

  // Subtle painted cheek / jaw shadow & mottled skin grain
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const n = (rng() - 0.5) * 14;
      const edgeShade = Math.abs(x - w / 2) / (w / 2);
      const dark = edgeShade * 18 + (y > 90 ? (y - 90) * 0.45 : 0);
      const r = Math.max(90, Math.min(235, Math.round(212 - dark + n)));
      const g = Math.max(75, Math.min(215, Math.round(184 - dark + n * 0.9)));
      const b = Math.max(65, Math.min(195, Math.round(156 - dark + n * 0.85)));
      ctx.fillStyle = `rgb(${r},${g},${b})`;
      ctx.fillRect(x, y, 2, 2);
    }
  }

  // Tired hollow dark under-eye rings (signature uneasy industrial vibe)
  ctx.fillStyle = 'rgba(72, 48, 42, 0.36)';
  ctx.beginPath();
  ctx.ellipse(38, 56, 17, 13, 0, 0, Math.PI * 2);
  ctx.ellipse(90, 56, 17, 13, 0, 0, Math.PI * 2);
  ctx.fill();

  const eyesClosed = blink || expression === 5;
  const eyeCenters = [38, 90];
  const eyeY = 51;

  for (let i = 0; i < 2; i++) {
    const ex = eyeCenters[i];
    const side = i === 0 ? -1 : 1;

    if (eyesClosed) {
      // Closed calm/blinking eyelid crease
      ctx.strokeStyle = '#2d201c';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(ex - 14, eyeY + 2);
      ctx.quadraticCurveTo(ex, eyeY + 8, ex + 14, eyeY + 2);
      ctx.stroke();
    } else {
      // Sclera (slightly off-white eerie painted eyeball)
      const eyeH = expression === 2 ? 15 : expression === 1 ? 8 : expression === 4 ? 11 : 12;
      ctx.fillStyle = '#e7e2d5';
      ctx.beginPath();
      ctx.ellipse(ex, eyeY, 14, eyeH, 0, 0, Math.PI * 2);
      ctx.fill();

      // Dark outline around eye socket
      ctx.strokeStyle = '#2a1d19';
      ctx.lineWidth = 3;
      ctx.stroke();

      // Pupil (tiny pinpoint for panic, heavy dark for angry/alert)
      const pRadius = expression === 2 ? 3.2 : expression === 4 ? 4.2 : 5.5;
      const pOffX = expression === 1 ? side * 2 : 0;
      const pOffY = expression === 4 ? 2 : 0;
      ctx.fillStyle = '#141110';
      ctx.beginPath();
      ctx.arc(ex + pOffX, eyeY + pOffY, pRadius, 0, Math.PI * 2);
      ctx.fill();

      // Tiny cold specular dot
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(ex + pOffX - 2, eyeY + pOffY - 3, 2, 2);

      // Heavy upper eyelid cut for Suspicious / Angry / Vacant
      if (expression === 1 || expression === 4) {
        ctx.fillStyle = '#c4a487';
        ctx.fillRect(ex - 16, eyeY - 16, 32, expression === 1 ? 12 : 9);
        ctx.strokeStyle = '#2a1d19';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(ex - 15, eyeY - (expression === 1 ? 4 : 7));
        ctx.lineTo(ex + 15, eyeY - (expression === 1 ? 4 : 7));
        ctx.stroke();
      }
    }

    // Expressive Eyebrows
    ctx.strokeStyle = '#2b221c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    if (expression === 2) {
      // Worried high arched panic brows
      ctx.moveTo(ex - 13, eyeY - 22 - side * 3);
      ctx.lineTo(ex + 13, eyeY - 22 + side * 3);
    } else if (expression === 3) {
      // Slanted angry brows
      ctx.moveTo(ex - 14, eyeY - 18 + side * 6);
      ctx.lineTo(ex + 14, eyeY - 18 - side * 6);
    } else if (expression === 1) {
      // Asymmetric suspicious brows
      const offset = i === 0 ? -15 : -21;
      ctx.moveTo(ex - 13, eyeY + offset);
      ctx.lineTo(ex + 13, eyeY + offset + side * 2);
    } else {
      // Stark flat heavy industrial brows
      ctx.moveTo(ex - 13, eyeY - 17);
      ctx.lineTo(ex + 13, eyeY - 17);
    }
    ctx.stroke();
  }

  // Mouth expression
  ctx.strokeStyle = '#38221e';
  ctx.fillStyle = '#261412';
  ctx.lineWidth = 3.5;
  if (expression === 2) {
    // Tense open gasp
    ctx.beginPath();
    ctx.ellipse(64, 96, 12, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 3) {
    // Clenched grimace with teeth line
    ctx.fillStyle = '#ddd6c5';
    ctx.fillRect(46, 91, 36, 9);
    ctx.strokeRect(46, 91, 36, 9);
    ctx.beginPath();
    ctx.moveTo(46, 95.5);
    ctx.lineTo(82, 95.5);
    ctx.stroke();
  } else if (expression === 1) {
    // Crooked uneasy smirk
    ctx.beginPath();
    ctx.moveTo(49, 96);
    ctx.quadraticCurveTo(66, 97, 80, 90);
    ctx.stroke();
  } else if (expression === 4) {
    // Drooping slack mouth
    ctx.beginPath();
    ctx.moveTo(50, 98);
    ctx.quadraticCurveTo(64, 91, 78, 98);
    ctx.stroke();
  } else {
    // Stark thin neutral line
    ctx.beginPath();
    ctx.moveTo(48, 95);
    ctx.lineTo(80, 95);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  faceTextureCache.set(key, tex);
  return tex;
}

let cached = null;

export function getIndustrialTextures() {
  if (cached) return cached;
  cached = {
    concrete: createConcreteTexture(),
    rustedSteel: createRustedSteelTexture(),
    tileGrate: createTileGrateTexture(false),
    tileWarning: createTileGrateTexture(true),
    hazardStripe: createHazardStripeTexture(),
    crtScreen: createCrtMonitorTexture(),
    fabric: createFabricTexture(),
    handsBoots: createHandsBootsTexture(),
    coneStripe: createConeStripeTexture(),
  };
  return cached;
}
