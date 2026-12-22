// PS1 Low-Poly + Ordered Bayer Dithering + CRT Post-Processing Renderer
import * as THREE from '/vendor/three/three.module.js';
import { RESOLUTION_MAP } from './settings.js';

// Shared uniform object injected into all PS1 materials for real-time toggling
export const ps1Uniforms = {
  uVertexSnap: { value: 1.0 },
  uSnapRes: { value: new THREE.Vector2(180.0, 135.0) },
};

/**
 * Enhances any standard Three.js material with authentic PS1 clip-space vertex jitter.
 */
export function applyPS1Material(material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uVertexSnap = ps1Uniforms.uVertexSnap;
    shader.uniforms.uSnapRes = ps1Uniforms.uSnapRes;
    shader.vertexShader =
      `uniform float uVertexSnap;\nuniform vec2 uSnapRes;\n` + shader.vertexShader;
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `
      #include <project_vertex>
      if (uVertexSnap > 0.5 && gl_Position.w > 0.001) {
        vec4 snapped = gl_Position;
        snapped.xyz = gl_Position.xyz / gl_Position.w;
        snapped.xy = floor(uSnapRes * snapped.xy + 0.5) / uSnapRes;
        snapped.xyz *= gl_Position.w;
        gl_Position = snapped;
      }
      `
    );
  };
  material.needsUpdate = true;
  return material;
}

const POST_VERTEX_SHADER = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const POST_FRAGMENT_SHADER = `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uCrtEnabled;
  uniform float uScanline;
  uniform float uCurvature;
  uniform float uDither;
  uniform float uColorDepth;
  uniform float uGrain;
  uniform float uGlitch;
  uniform float uDangerFlash;

  varying vec2 vUv;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float bayer4x4(vec2 pos) {
    int x = int(mod(pos.x, 4.0));
    int y = int(mod(pos.y, 4.0));
    int index = y * 4 + x;
    if (index == 0) return 0.0 / 16.0;
    if (index == 1) return 8.0 / 16.0;
    if (index == 2) return 2.0 / 16.0;
    if (index == 3) return 10.0 / 16.0;
    if (index == 4) return 12.0 / 16.0;
    if (index == 5) return 4.0 / 16.0;
    if (index == 6) return 14.0 / 16.0;
    if (index == 7) return 6.0 / 16.0;
    if (index == 8) return 3.0 / 16.0;
    if (index == 9) return 11.0 / 16.0;
    if (index == 10) return 1.0 / 16.0;
    if (index == 11) return 9.0 / 16.0;
    if (index == 12) return 15.0 / 16.0;
    if (index == 13) return 7.0 / 16.0;
    if (index == 14) return 13.0 / 16.0;
    return 5.0 / 16.0;
  }

  vec2 curveUV(vec2 uv, float amount) {
    vec2 centered = uv * 2.0 - 1.0;
    vec2 offset = abs(centered.yx) / vec2(4.2 - amount * 1.6, 3.6 - amount * 1.3);
    centered = centered + centered * offset * offset * amount;
    return centered * 0.5 + 0.5;
  }

  void main() {
    vec2 uv = vUv;

    if (uCrtEnabled > 0.5 && uCurvature > 0.001) {
      uv = curveUV(uv, uCurvature);
    }

    // Black CRT bezel outside curved area
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      gl_FragColor = vec4(0.015, 0.02, 0.015, 1.0);
      return;
    }

    // Horizontal tear glitch during eliminations / shoves
    if (uGlitch > 0.005) {
      float band = floor(uv.y * 28.0);
      float n = hash12(vec2(band, floor(uTime * 24.0)));
      if (n > 0.65) {
        uv.x += (n - 0.82) * 0.14 * uGlitch;
      }
    }

    // Chromatic aberration (stronger at edges + during glitch)
    vec2 fromCenter = uv - 0.5;
    float edgeDist = dot(fromCenter, fromCenter);
    float chroma = (uCrtEnabled > 0.5 ? 0.0018 : 0.0) + edgeDist * 0.0032 * uCrtEnabled + uGlitch * 0.015;

    float r = texture2D(tDiffuse, uv + vec2(chroma, 0.0)).r;
    float g = texture2D(tDiffuse, uv).g;
    float b = texture2D(tDiffuse, uv - vec2(chroma, 0.0)).b;
    vec3 col = vec3(r, g, b);

    // Linear-to-sRGB gamma correction (WebGLRenderTarget stores linear colors!)
    col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));

    // Subtle Klubnika-style cold industrial green/ochre tone grade
    col *= vec3(0.98, 1.02, 0.94);

    // Ordered 4x4 Bayer dithering + PS1 color depth quantization
    if (uDither > 0.5 && uColorDepth < 250.0) {
      vec2 pixelCoord = floor(uv * uResolution);
      float threshold = bayer4x4(pixelCoord) - 0.5;
      float levels = max(4.0, uColorDepth);
      col = floor(col * levels + threshold * 0.8 + 0.5) / levels;
    }

    // CRT scanlines & subtle phosphor shadow mask
    if (uCrtEnabled > 0.5) {
      float scan = sin(uv.y * uResolution.y * 3.14159265) * 0.5 + 0.5;
      float scanFactor = mix(1.0, 0.74 + 0.26 * scan, uScanline);
      col *= scanFactor;

      // Subtle vertical RGB triad mask
      float triad = mod(floor(gl_FragCoord.x), 3.0);
      vec3 mask = triad < 0.5 ? vec3(1.03, 0.97, 0.97)
                : triad < 1.5 ? vec3(0.97, 1.03, 0.97)
                              : vec3(0.97, 0.97, 1.03);
      col *= mix(vec3(1.0), mask, uScanline * 0.3);

      // CRT corner vignette
      float vig = clamp(1.0 - edgeDist * (0.95 + uCurvature * 0.65), 0.34, 1.0);
      col *= vig;
    }

    // Film grain & static noise
    float noise = (hash12(gl_FragCoord.xy + fract(uTime * 17.3) * 100.0) - 0.5);
    col += noise * (uGrain * 0.16 + uGlitch * 0.25);

    // Elimination / danger crimson pulse
    if (uDangerFlash > 0.001) {
      float border = smoothstep(0.18, 0.72, edgeDist * 2.2);
      col = mix(col, vec3(0.85, 0.07, 0.05), uDangerFlash * (0.28 + 0.55 * border));
    }

    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`;

export class PS1Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(1);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.BasicShadowMap; // Crisp retro pixelated shadows!
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.28;

    this.targetWidth = 480;
    this.targetHeight = 360;
    this.renderTarget = this.createTarget(this.targetWidth, this.targetHeight);

    this.postScene = new THREE.Scene();
    this.postCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.postMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tDiffuse: { value: this.renderTarget.texture },
        uResolution: { value: new THREE.Vector2(this.targetWidth, this.targetHeight) },
        uTime: { value: 0 },
        uCrtEnabled: { value: 1.0 },
        uScanline: { value: 0.52 },
        uCurvature: { value: 0.24 },
        uDither: { value: 1.0 },
        uColorDepth: { value: 32.0 },
        uGrain: { value: 0.2 },
        uGlitch: { value: 0.0 },
        uDangerFlash: { value: 0.0 },
      },
      vertexShader: POST_VERTEX_SHADER,
      fragmentShader: POST_FRAGMENT_SHADER,
      depthTest: false,
      depthWrite: false,
    });

    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.postMaterial);
    this.postScene.add(quad);

    this.glitchAmount = 0;
    this.dangerFlash = 0;
    this.shakeAmount = 0;
    this.settings = null;

    this.handleResize();
    window.addEventListener('resize', () => this.handleResize());
  }

  createTarget(w, h) {
    return new THREE.WebGLRenderTarget(w, h, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      depthBuffer: true,
    });
  }

  applySettings(settings) {
    this.settings = settings;
    const u = this.postMaterial.uniforms;
    u.uCrtEnabled.value = settings.crtEnabled ? 1.0 : 0.0;
    u.uScanline.value = Number(settings.scanlineIntensity ?? 0.52);
    u.uCurvature.value = Number(settings.curvature ?? 0.24);
    u.uDither.value = settings.ditherEnabled ? 1.0 : 0.0;
    u.uColorDepth.value = Number(settings.colorDepth ?? 32);
    u.uGrain.value = Number(settings.grainIntensity ?? 0.2);
    ps1Uniforms.uVertexSnap.value = settings.vertexSnap ? 1.0 : 0.0;
    this.handleResize();
  }

  triggerGlitch(intensity = 0.75) {
    this.glitchAmount = Math.max(this.glitchAmount, intensity);
  }

  triggerDangerFlash(intensity = 0.85) {
    this.dangerFlash = Math.max(this.dangerFlash, intensity);
  }

  triggerShake(intensity = 0.35) {
    if (this.settings && !this.settings.screenShake) return;
    this.shakeAmount = Math.max(this.shakeAmount, intensity);
  }

  handleResize() {
    const w = Math.max(320, window.innerWidth);
    const h = Math.max(240, window.innerHeight);
    this.renderer.setSize(w, h, false);

    const resKey = this.settings ? this.settings.resolution : '480x360';
    const preset = RESOLUTION_MAP[resKey] || RESOLUTION_MAP['480x360'];

    let rtW = preset.width;
    let rtH = preset.height;
    if (rtW === 0 || rtH === 0) {
      rtW = w;
      rtH = h;
    } else {
      // Preserve viewport aspect ratio while matching retro vertical pixel density
      const aspect = w / h;
      rtH = preset.height;
      rtW = Math.max(240, Math.round(rtH * aspect));
    }

    if (rtW !== this.targetWidth || rtH !== this.targetHeight) {
      this.targetWidth = rtW;
      this.targetHeight = rtH;
      this.renderTarget.dispose();
      this.renderTarget = this.createTarget(rtW, rtH);
      this.postMaterial.uniforms.tDiffuse.value = this.renderTarget.texture;
      this.postMaterial.uniforms.uResolution.value.set(rtW, rtH);
      ps1Uniforms.uSnapRes.value.set(Math.min(220, rtW * 0.42), Math.min(165, rtH * 0.42));
    }
  }

  getAspect() {
    return window.innerWidth / Math.max(1, window.innerHeight);
  }

  render(scene, camera, dt, elapsed) {
    this.glitchAmount = Math.max(0, this.glitchAmount - dt * 2.4);
    this.dangerFlash = Math.max(0, this.dangerFlash - dt * 1.9);
    this.shakeAmount = Math.max(0, this.shakeAmount - dt * 2.6);

    // Apply micro camera shake offset temporarily
    let ox = 0;
    let oy = 0;
    if (this.shakeAmount > 0.002) {
      ox = (Math.random() - 0.5) * this.shakeAmount * 0.55;
      oy = (Math.random() - 0.5) * this.shakeAmount * 0.55;
      camera.position.x += ox;
      camera.position.y += oy;
    }

    this.renderer.setRenderTarget(this.renderTarget);
    this.renderer.render(scene, camera);

    if (ox !== 0 || oy !== 0) {
      camera.position.x -= ox;
      camera.position.y -= oy;
    }

    this.postMaterial.uniforms.uTime.value = elapsed;
    this.postMaterial.uniforms.uGlitch.value = this.glitchAmount;
    this.postMaterial.uniforms.uDangerFlash.value = this.dangerFlash;

    this.renderer.setRenderTarget(null);
    this.renderer.render(this.postScene, this.postCamera);
  }
}
