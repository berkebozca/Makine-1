// Persistent Settings, Avatar Cosmetics & Keybinds Manager (Turkish UI)

const STORAGE_KEY = 'makine_partisi_ayarlar_v1';

export const DEFAULT_SETTINGS = {
  // Display / PS1 & CRT Graphics
  resolution: '480x360', // '320x240' | '480x360' | '640x480' | '960x540' | 'native'
  crtEnabled: true,
  scanlineIntensity: 0.52,
  curvature: 0.24,
  ditherEnabled: true,
  colorDepth: 32, // 16 | 32 | 64 | 256
  vertexSnap: true,
  grainIntensity: 0.2,
  screenShake: true,
  showFps: false,

  // Audio
  masterVolume: 0.8,
  musicVolume: 0.5,
  sfxVolume: 0.85,
  uiVolume: 0.75,

  // Gameplay & Profile
  playerName: 'ÖZNE-01',
  serverUrl: '', // Empty = auto/local; or remote WAN URL e.g. https://makine-partisi.onrender.com
  goreLevel: 'high', // 'high' | 'reduced'
  cameraMode: 'classic', // 'classic' | 'close'
  avatar: {
    head: 1,
    suitColor: 0,
    outfit: 0,
    expression: 0,
    visorColor: 0,
  },
  keybinds: {
    up: 'KeyW',
    down: 'KeyS',
    left: 'KeyA',
    right: 'KeyD',
    jump: 'Space',
    shove: 'KeyF',
    dash: 'ShiftLeft',
    taunt: 'KeyE',
  },
};

export const AVATAR_CATALOG = {
  heads: [
    'BAŞLIK YOK (AÇIK KAFA)',
    'İŞÇİ BARETİ',
    'MASKA KASK',
    'YUVARLAK GÖZLÜK',
    'GÜNEŞ GÖZLÜĞÜ',
    'TRAFİK KONİSİ',
    'SİLİNDİR ŞAPKA',
    'BİRA ŞAPKASI',
    'KOMUTAN ŞAPKASI',
    'BIÇAKLI ŞAPKA',
    'RUBİK KÜPÜ',
  ],
  suitColors: [
    { name: 'MAVİ', hex: '#5f6f78', accent: '#86a2b3' },
    { name: 'YEŞİL', hex: '#6e7657', accent: '#99a86e' },
    { name: 'MOR', hex: '#7c606e', accent: '#ad8097' },
    { name: 'KIRMIZI', hex: '#915048', accent: '#c46c62' },
    { name: 'SARI', hex: '#948848', accent: '#c7b75d' },
    { name: 'BEYAZ', hex: '#b4b7ae', accent: '#dce0d5' },
  ],
  outfits: [
    'STANDART DENEY TULUMU',
    'AĞIR LASTİK ÖNLÜK',
    'LABORATUVAR ÖNLÜĞÜ',
    'ZIRHLI GÖĞÜS YELEĞİ',
    'ATÖLYE ASKISI & ÇANTA',
  ],
  expressions: [
    'DİKKATLİ (AÇIK GÖZ)',
    'ŞÜPHECİ (KISIK)',
    'PANİK (KORKMUŞ)',
    'ÖFKELİ (SABOTAJCI)',
    'BOŞ BAKIŞ (YORGUN)',
    'SERİNKANLI (KAPALI)',
  ],
  visorColors: [
    { name: 'FOSFOR YEŞİLİ', hex: '#5dff6b' },
    { name: 'KEHRİBAR SARISI', hex: '#ffb536' },
    { name: 'ALARM KIRMIZISI', hex: '#ff3b30' },
    { name: 'SOĞUK CAMGÖBEĞİ', hex: '#48e5ff' },
    { name: 'SOLUK BEYAZ', hex: '#e2ede4' },
  ],
};

export const RESOLUTION_MAP = {
  '320x240': { width: 320, height: 240, label: '320×240 (HAM PS1)' },
  '480x360': { width: 480, height: 360, label: '480×360 (KLASİK RETRO)' },
  '640x480': { width: 640, height: 480, label: '640×480 (ENDÜSTRİYEL)' },
  '960x540': { width: 960, height: 540, label: '960×540 (KESKİN)' },
  native: { width: 0, height: 0, label: 'TAM ÇÖZÜNÜRLÜK' },
};

export function formatKeyCode(code) {
  if (!code) return '---';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  const map = {
    Space: 'BOŞLUK',
    ShiftLeft: 'SOL SHIFT',
    ShiftRight: 'SAĞ SHIFT',
    ControlLeft: 'SOL CTRL',
    ControlRight: 'SAĞ CTRL',
    AltLeft: 'SOL ALT',
    ArrowUp: 'YUKARI OK',
    ArrowDown: 'AŞAĞI OK',
    ArrowLeft: 'SOL OK',
    ArrowRight: 'SAĞ OK',
    Enter: 'ENTER',
    Tab: 'TAB',
  };
  return map[code] || code.toUpperCase();
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

class SettingsStore {
  constructor() {
    this.data = this.load();
    this.listeners = new Set();
  }

  load() {
    const base = deepClone(DEFAULT_SETTINGS);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      const mergedAvatar = { ...base.avatar, ...(parsed.avatar || {}) };
      if (mergedAvatar.outfit === undefined && mergedAvatar.gear !== undefined) {
        mergedAvatar.outfit = mergedAvatar.gear;
      }
      mergedAvatar.head = Math.max(0, Math.min(AVATAR_CATALOG.heads.length - 1, Number(mergedAvatar.head) | 0));
      mergedAvatar.suitColor = Math.max(0, Math.min(AVATAR_CATALOG.suitColors.length - 1, Number(mergedAvatar.suitColor) | 0));
      mergedAvatar.outfit = Math.max(0, Math.min(AVATAR_CATALOG.outfits.length - 1, Number(mergedAvatar.outfit) | 0));
      mergedAvatar.expression = Math.max(0, Math.min(AVATAR_CATALOG.expressions.length - 1, Number(mergedAvatar.expression) | 0));
      mergedAvatar.visorColor = Math.max(0, Math.min(AVATAR_CATALOG.visorColors.length - 1, Number(mergedAvatar.visorColor) | 0));
      const mergedKeybinds = { ...base.keybinds, ...(parsed.keybinds || {}) };
      // Seamless migration: previous prototype used Space for Shove; now Space is Jump and F is Shove!
      if (!parsed.keybinds?.jump && mergedKeybinds.shove === 'Space') {
        mergedKeybinds.jump = 'Space';
        mergedKeybinds.shove = 'KeyF';
      }
      return {
        ...base,
        ...parsed,
        avatar: mergedAvatar,
        keybinds: mergedKeybinds,
      };
    } catch {
      return base;
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      // ignore storage quota errors
    }
  }

  get() {
    return this.data;
  }

  update(patch) {
    Object.assign(this.data, patch);
    this.save();
    this.notify();
  }

  updateAvatar(patch) {
    Object.assign(this.data.avatar, patch);
    this.save();
    this.notify();
  }

  updateKeybind(action, code) {
    this.data.keybinds[action] = code;
    this.save();
    this.notify();
  }

  reset() {
    const savedName = this.data.playerName;
    this.data = deepClone(DEFAULT_SETTINGS);
    this.data.playerName = savedName || DEFAULT_SETTINGS.playerName;
    this.save();
    this.notify();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    for (const fn of this.listeners) {
      try {
        fn(this.data);
      } catch (e) {
        console.error(e);
      }
    }
  }
}

export const settingsStore = new SettingsStore();
