// MAKİNE PARTİSİ — Main Application Controller (Menu, Lobby, Avatar Studio, Settings, Live Match)
import { settingsStore, AVATAR_CATALOG, RESOLUTION_MAP, formatKeyCode } from './settings.js';
import { audioEngine } from './audio.js';
import { netClient } from './network.js';
import { PS1Renderer } from './renderer.js';
import { loadCharacterKit } from './character.js';
import { LobbyChamberScene } from './lobbyScene.js';
import { StableFootingArenaScene } from './arenaScene.js';

const SIMULATION_ARCHIVE = [
  { id: '01', name: 'SAĞLAM BASMA', desc: 'Çöken çelik karolar üzerinde zıplayarak hayatta kal ve rakiplerini it.', active: true },
  { id: '02', name: 'HAREKETLİ PLATFORMLAR', desc: 'Hareket eden ve küçülen hidrolik platformlar arasında zıplayıp son kalan ol.', active: true },
  { id: '03', name: 'BOMBA SENDE', desc: 'Süre dolmadan bombayı başka bir özneye temas ederek aktar; patlayan elenir.', active: true },
  { id: '04', name: 'SİLAH YAĞMURU', desc: 'Her 5 saniyede gökten Kılıç, Otomatik Silah veya Kalkan düşer. Rakiplerini yen veya platformdan düşür!', active: true },
  { id: '05', name: 'ÖLÜMCÜL SEKME', desc: 'Dar beton hücrede seken testere bıçaklarından kaç, üzerlerinden zıpla ve rakiplerini it.', active: true },
  { id: '06', name: 'LABİRENT', desc: '90 sn içinde merkez düğmeye ulaş, zombilerden kaç ve hayatta kal!', active: true },
  { id: '07', name: 'LAZER ARENASI', desc: 'Yuvarlak arenada her 10 sn hızlanan lazerlerden kaç/zıpla. 2+ kişi kalırsa 90 sn sonunda biter!', active: true },
  { id: '08', name: 'SOFRA ADABI', desc: 'Gözetmen bakmazken bezelyeleri gizlice bitir.', active: false },
  { id: '09', name: 'TÜNEL TEHLİKESİ', desc: 'Hızlanan tren tünelinde sığınak oyuklarına sığ.', active: false },
  { id: '10', name: 'İÇERİDEN İŞ', desc: 'Kilitli odadaki sahte kabloları kesmeden düzeneği durdur.', active: false },
  { id: '11', name: 'SİGARA MOLASI', desc: 'Havalandırma kapanmadan önce nefesini kontrol et.', active: false },
  { id: '12', name: 'OMURGA KIRAN', desc: 'Ağır hidrolik preslerin ritmini oku ve ezilme.', active: false },
  { id: '13', name: 'ÖLÜMCÜL SEKME', desc: 'Dar beton hücrede seken çelik bıçaklardan kaç.', active: false },
  { id: '14', name: 'FORKLİFT SERTİFİKASI', desc: 'Dar yükleme rıhtımında rakiplerini çukura sür.', active: false },
  { id: '15', name: 'FİLTRE', desc: 'Zehirli gaz odasında son kalan temiz hava maskesini kap.', active: false },
];

const GAME_META = {
  stable_footing: {
    proto: 'SİMÜLASYON PROTOKOLÜ #01',
    hudTitle: 'SİMÜLASYON #01 // SAĞLAM BASMA',
    title: 'SAĞLAM BASMA',
    desc: 'ALTINIZDAKİ ÇELİK KAROLAR SIRA İLE ÇÖKEREK BOŞLUĞA DÜŞECEK.<br /><strong>BOŞLUKLARIN ÜZERİNDEN ZIPLA</strong> VE HEDEF EŞİĞE KADAR HAYATTA KAL.<br /><span class="danger-text">UYARI: DİĞER DENEY ÖZNELERİNİ BOŞLUĞA İTMEK SERBESTTİR.</span>',
  },
  moving_platforms: {
    proto: 'SİMÜLASYON PROTOKOLÜ #02',
    hudTitle: 'SİMÜLASYON #02 // HAREKETLİ PLATFORMLAR',
    title: 'HAREKETLİ PLATFORMLAR',
    desc: 'ASKIDAKİ HİDROLİK PLATFORMLAR SÜREKLİ HAREKET EDECEK VE GİDEREK KÜÇÜLECEK.<br /><strong>PLATFORMLAR ARASINDA ZIPLARAK</strong> DENGENİ KORU VE SON HAYATTA KALAN OL.<br /><span class="danger-text">UYARI: KIRMIZI YANAN PLATFORMLAR ANİDEN AŞAĞI ÇÖKER!</span>',
  },
  hot_bomb: {
    proto: 'SİMÜLASYON PROTOKOLÜ #03',
    hudTitle: 'SİMÜLASYON #03 // BOMBA SENDE',
    title: 'BOMBA SENDE',
    desc: 'RASTGELE BİR ÖZNEYE KIRMIZI ZAMANLI BOMBA TAKILACAK.<br /><strong>SÜRE DOLMADAN BAŞKA BİR OYUNCUYA TEMAS EDEREK VEYA İTEREK</strong> BOMBAYI AKTAR.<br /><span class="danger-text">UYARI: SÜRE BİTTİĞİNDE BOMBA KİMDEYSE PATLAYARAK ELENİR!</span>',
  },
  weapon_rain: {
    proto: 'SİMÜLASYON PROTOKOLÜ #04',
    hudTitle: 'SİMÜLASYON #04 // SİLAH YAĞMURU',
    title: 'SİLAH YAĞMURU',
    desc: 'HER 5 SANİYEDE BİR GÖKTEN RASTGELE EKİPMAN DÜŞECEK (AYNI ANDA EN FAZLA 1 EKİPMAN).<br /><strong>KILIÇ:</strong> 3 VURUŞ (7 HAK, İTME YOK) · <strong>SİLAH:</strong> 1 MERMİ/SN, 2 VURUŞ (5 MERMİ, HAFİF İTME) · <strong>KALKAN:</strong> 5 HASAR KORUMA, 7 VURUŞ (SINIRSIZ İTME).<br /><span class="danger-text">SON HAYATTA KALAN KAZANIR! PLATFORMDAN DÜŞEN ÖLÜR!</span>',
  },
  deadly_ricochet: {
    proto: 'SİMÜLASYON PROTOKOLÜ #05',
    hudTitle: 'SİMÜLASYON #05 // ÖLÜMCÜL SEKME',
    title: 'ÖLÜMCÜL SEKME',
    desc: 'DAR BETON HÜCREDE DUVARLARDAN VE MERKEZ SÜTUNDAN SEKEN ÇELİK TESTERELER ATEŞLENECEK.<br /><strong>KIRMIZI LAZER UYARILARINI İZLE, BOŞLUK İLE BIÇAKLARIN ÜZERİNDEN ZIPLA.</strong><br /><span class="danger-text">UYARI: RAKİPLERİNİ BIÇAKLARIN YOLUNA İTMEK SERBESTTİR!</span>',
  },
  maze_survival: {
    proto: 'SİMÜLASYON PROTOKOLÜ #06',
    hudTitle: 'SİMÜLASYON #06 // LABİRENT',
    title: 'LABİRENT',
    desc: '8 FARKLI GİRİŞTEN RASTGELE 5 ÖZNE LABİRENTTE DOĞAR. <strong>90 SANİYE</strong> İÇİNDE MERKEZDEKİ KIRMIZI DÜĞMEYE ULAŞ VE <strong>[E]</strong> İLE BAS!<br /><strong>HER BASIŞTA KIRMIZI HAVAİ FİŞEK FIRLAR</strong> VE BASANIN BAŞLANGIÇ NOKTASINDA 1 ZOMBİ DOĞAR (EN FAZLA 4).<br /><span class="danger-text">DÜĞMEYE BASAN VEYA YAKALANAN SEYİRCİ OLUR — [V] KUŞ BAKIŞI / [A-D] TAKİP!</span>',
  },
  laser_arena: {
    proto: 'SİMÜLASYON PROTOKOLÜ #07',
    hudTitle: 'SİMÜLASYON #07 // LAZER ARENASI',
    title: 'LAZER ARENASI',
    desc: 'YUVARLAK ARENADA HER <strong>10 SANİYEDE</strong> HIZLANAN VE ÇEŞİTLENEN RASTGELE LAZERLERDEN KAÇ!<br /><strong>SARI / CAMGÖBEĞİ ALÇAK LAZER &amp; HALKALARIN ÜZERİNDEN [BOŞLUK] İLE ZIPLA.</strong><br /><span class="danger-text">KIRMIZI KİRİŞ, ÇAPRAZ VE NİŞANCI LAZERLERDEN KAÇ — 2+ KİŞİ KALIRSA 90 SN SONUNDA BİTER!</span>',
  },
};

const KEYBIND_LABELS = {
  up: 'YUKARI HAREKET',
  down: 'AŞAĞI HAREKET',
  left: 'SOLA HAREKET',
  right: 'SAĞA HAREKET',
  jump: 'ZIPLAMA',
  shove: 'İTME / SABOTAJ',
  dash: 'ATILMA (DASH)',
  taunt: 'SİNYAL / ALAY',
};

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

class MakinePartisiApp {
  constructor() {
    this.canvas = $('#game-canvas');
    this.ps1Renderer = new PS1Renderer(this.canvas);
    this.lobbyScene = new LobbyChamberScene();
    this.arenaScene = new StableFootingArenaScene();

    this.activeSceneKey = 'lobby'; // 'lobby' | 'arena'
    this.currentScreen = 'boot';
    this.returnAfterCustomize = 'menu';
    this.customizeFaceZoom = false;

    this.roomState = null;
    this.selfId = null;
    this.latestSnapshot = null;
    this.briefingTimer = 0;
    this.briefingLastSec = -1;
    this.roundNextTimer = 0;

    // Input state
    this.keysDown = new Set();
    this.mouseAttackHeld = false;
    this.windowFocused = typeof document.hasFocus === 'function' ? document.hasFocus() : true;
    this.queuedJump = false;
    this.queuedShove = false;
    this.queuedDash = false;
    this.queuedTaunt = false;
    this.queuedInteract = false;
    this.rebindingAction = null;
    this.pendingGameSelection = null;
    this.currentGameType = 'stable_footing';

    // Drag-to-rotate avatar preview
    this.draggingPreview = false;
    this.lastMouseX = 0;

    // FPS tracking
    this.fpsFrames = 0;
    this.fpsAccum = 0;
    this.lastFrameTime = performance.now();

    this.initArchiveGrid();
    this.bindUIEvents();
    this.bindInputEvents();
    this.bindNetworkEvents();
    this.syncSettingsToSystem(settingsStore.get());
    settingsStore.subscribe((s) => this.syncSettingsToSystem(s));

    this.fetchLanInfo();
    // Apply saved or URL-provided or Electron-default cloud multiplayer server URL
    // When opened directly on localhost/127.0.0.1 in a browser, prefer the local server the user launched
    // so a stale remote cloud URL in localStorage does not hijack the session to an outdated server.
    const urlParams = new URLSearchParams(location.search);
    const paramServer = urlParams.get('sunucu');
    const isLocalBrowser =
      !window.desktopConfig?.isDesktop && ['localhost', '127.0.0.1'].includes(location.hostname);
    const initialServer =
      paramServer !== null
        ? paramServer
        : isLocalBrowser
        ? ''
        : settingsStore.get().serverUrl || window.desktopConfig?.defaultServerUrl || '';
    if (paramServer) {
      settingsStore.update({ serverUrl: paramServer });
    }
    netClient.setServerUrl(initialServer, true);
    this.runBootSequence();
    this.startLoop();

    // Load original Blender-authored 3D character kit and rebuild live preview rig once ready
    loadCharacterKit().then(() => {
      const s = settingsStore.get();
      this.lobbyScene.rebuildPreviewRig(s.avatar, s.playerName);
      if (this.roomState) {
        this.lobbyScene.syncLobbyMembers(this.roomState.members, this.selfId);
      }
    });
  }

  // ==================== BOOT SEQUENCE ====================
  runBootSequence() {
    const logEl = $('#boot-log');
    const lines = [
      'TESİS-09 MERKEZİ KONTROL ÜNİTESİ BAŞLATILIYOR...',
      'DONANIM DENETİMİ: PS1/CRT DİTHERING MOTORU .......... [TAMAM]',
      'SES MODÜLÜ: ENDÜSTRİYEL SENTETİZÖR .................. [TAMAM]',
      'ÇOK OYUNCULU AĞ: 5 ÖZNELİ KABİN PROTOKOLÜ ........... [HAZIR]',
      'SİMÜLASYON #01: SAĞLAM BASMA YÜKLENDİ ............... [AKTİF]',
      'UYARI: DENEY SIRASINDA OLUŞACAK KAYIPLAR TESİS SORUMLULUĞUNDA DEĞİLDİR.',
    ];

    let idx = 0;
    let dismissed = false;
    const finishBoot = () => {
      if (dismissed) return;
      dismissed = true;
      audioEngine.unlock();
      audioEngine.playUiClick();
      this.showScreen('menu');

      // Auto-open join modal if ?oda=XXXX link was clicked by a friend!
      const params = new URLSearchParams(location.search);
      const roomCode = params.get('oda');
      if (roomCode) {
        $('#join-code-input').value = roomCode.toUpperCase();
        this.openModal('#modal-online');
        this.toast(`DAVET KODU ALGILANDI: ${roomCode.toUpperCase()}`);
      }
    };

    const timer = setInterval(() => {
      if (dismissed) {
        clearInterval(timer);
        return;
      }
      if (idx < lines.length) {
        logEl.textContent += (idx > 0 ? '\n' : '') + '> ' + lines[idx];
        idx++;
      } else {
        clearInterval(timer);
        setTimeout(finishBoot, 700);
      }
    }, 260);

    $('#screen-boot').addEventListener('click', finishBoot, { once: true });
    window.addEventListener('keydown', finishBoot, { once: true });
  }

  // ==================== SCREEN & MODAL MANAGEMENT ====================
  showScreen(name) {
    this.currentScreen = name;
    $$('.screen').forEach((el) => el.classList.remove('active'));
    const target = $(`#screen-${name}`);
    if (target) target.classList.add('active');

    if (name === 'menu') {
      this.activeSceneKey = 'lobby';
      this.lobbyScene.setMode('menu');
      this.lobbyScene.updatePreviewAvatar(settingsStore.get().avatar, settingsStore.get().playerName);
    } else if (name === 'customize') {
      this.activeSceneKey = 'lobby';
      this.customizeFaceZoom = false;
      $('#btn-avatar-zoom').textContent = 'KAMERA: YÜZ YAKINLAŞTIR';
      this.lobbyScene.setMode('customize');
      this.lobbyScene.updatePreviewAvatar(settingsStore.get().avatar, settingsStore.get().playerName);
      this.refreshCustomizeUI();
    } else if (name === 'lobby') {
      this.activeSceneKey = 'lobby';
      this.lobbyScene.setMode('lobby');
    } else if (name === 'briefing' || name === 'hud' || name === 'round-end') {
      this.activeSceneKey = 'arena';
    } else if (name === 'match-end') {
      this.activeSceneKey = 'lobby';
      this.lobbyScene.setMode('podium');
    }
    this.updateCursorVisibility();
  }

  updateCursorVisibility() {
    const hasOpenModal = $$('.modal').some((m) => !m.classList.contains('hidden'));
    const shouldHide = this.currentScreen === 'hud' && !hasOpenModal && this.windowFocused;
    document.body.classList.toggle('hide-cursor', shouldHide);
  }

  openModal(selector) {
    this.closeAllModals();
    const el = $(selector);
    if (el) el.classList.remove('hidden');
    if (selector === '#modal-settings') {
      this.populateSettingsUI();
    }
    if (selector === '#modal-online') {
      $('#online-name-input').value = settingsStore.get().playerName;
      $('#server-url-input').value = netClient.serverUrlRaw || '';
      $('#online-server-status').textContent = netClient.connected
        ? `BAĞLI · ${netClient.getDisplayHost()}`
        : `BAĞLANIYOR · ${netClient.getDisplayHost()}`;
      this.fetchLanInfo();
    }
    this.updateCursorVisibility();
  }

  closeAllModals() {
    this.rebindingAction = null;
    $$('.modal').forEach((m) => m.classList.add('hidden'));
    this.updateCursorVisibility();
  }

  toast(message, isError = false) {
    const box = $('#toast-container');
    const item = document.createElement('div');
    item.className = `toast${isError ? ' error' : ''}`;
    item.textContent = message;
    box.appendChild(item);
    if (isError) audioEngine.playUiError();
    setTimeout(() => item.remove(), 3400);
  }

  // ==================== SETTINGS SYNC ====================
  syncSettingsToSystem(s) {
    this.ps1Renderer.applySettings(s);
    audioEngine.applyVolumes(s);
    this.arenaScene.cameraMode = s.cameraMode;
    this.arenaScene.goreLevel = s.goreLevel;

    $('#ui-crt-overlay').classList.toggle('crt-off', !s.crtEnabled);
    $('#fps-badge').classList.toggle('hidden', !s.showFps);
    $('#menu-player-name').textContent = s.playerName;

    // Update HUD & briefing keybind badges
    const kb = s.keybinds;
    $('#hud-key-jump').textContent = formatKeyCode(kb.jump);
    $('#hud-key-shove').textContent = formatKeyCode(kb.shove);
    $('#hud-key-dash').textContent = formatKeyCode(kb.dash);
    $('#hud-key-taunt').textContent = formatKeyCode(kb.taunt);
    $('#bk-jump').textContent = formatKeyCode(kb.jump);
    $('#bk-shove').textContent = `${formatKeyCode(kb.shove)} / TIK`;
    $('#bk-dash').textContent = formatKeyCode(kb.dash);
    $('#bk-move').textContent = `${formatKeyCode(kb.up)}${formatKeyCode(kb.left)}${formatKeyCode(kb.down)}${formatKeyCode(kb.right)}`;

    this.lobbyScene.updatePreviewAvatar(s.avatar, s.playerName);
  }

  populateSettingsUI() {
    const s = settingsStore.get();
    $('#set-resolution').value = s.resolution;
    $('#set-crtEnabled').checked = s.crtEnabled;
    $('#set-scanlineIntensity').value = s.scanlineIntensity;
    $('#lbl-scanline').textContent = `${Math.round(s.scanlineIntensity * 100)}%`;
    $('#set-curvature').value = s.curvature;
    $('#lbl-curvature').textContent = `${Math.round((s.curvature / 0.7) * 100)}%`;
    $('#set-ditherEnabled').checked = s.ditherEnabled;
    $('#set-colorDepth').value = String(s.colorDepth);
    $('#set-vertexSnap').checked = s.vertexSnap;
    $('#set-grainIntensity').value = s.grainIntensity;
    $('#lbl-grain').textContent = `${Math.round((s.grainIntensity / 0.8) * 100)}%`;
    $('#set-screenShake').checked = s.screenShake;
    $('#set-showFps').checked = s.showFps;

    $('#set-masterVolume').value = s.masterVolume;
    $('#lbl-masterVolume').textContent = `${Math.round(s.masterVolume * 100)}%`;
    $('#set-musicVolume').value = s.musicVolume;
    $('#lbl-musicVolume').textContent = `${Math.round(s.musicVolume * 100)}%`;
    $('#set-sfxVolume').value = s.sfxVolume;
    $('#lbl-sfxVolume').textContent = `${Math.round(s.sfxVolume * 100)}%`;
    $('#set-uiVolume').value = s.uiVolume;
    $('#lbl-uiVolume').textContent = `${Math.round(s.uiVolume * 100)}%`;

    $('#set-playerName').value = s.playerName;
    $('#set-cameraMode').value = s.cameraMode;
    $('#set-goreLevel').value = s.goreLevel;

    this.renderKeybindsList();
  }

  renderKeybindsList() {
    const list = $('#keybinds-list');
    list.innerHTML = '';
    const kb = settingsStore.get().keybinds;
    for (const [action, label] of Object.entries(KEYBIND_LABELS)) {
      const row = document.createElement('div');
      row.className = 'kb-row';
      const btn = document.createElement('button');
      btn.className = `kb-btn${this.rebindingAction === action ? ' listening' : ''}`;
      btn.textContent = this.rebindingAction === action ? 'TUŞA BASIN...' : formatKeyCode(kb[action]);
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        this.rebindingAction = action;
        this.renderKeybindsList();
      });
      const span = document.createElement('span');
      span.textContent = label;
      row.append(span, btn);
      list.appendChild(row);
    }
  }

  initArchiveGrid() {
    const grid = $('#archive-grid');
    grid.innerHTML = '';
    for (const sim of SIMULATION_ARCHIVE) {
      const card = document.createElement('div');
      card.className = `archive-item ${sim.active ? 'active-sim' : 'locked'}`;
      card.innerHTML = `
        <div class="arch-num">SİMÜLASYON #${sim.id}</div>
        <div class="arch-title">${sim.name}</div>
        <div class="hint">${sim.desc}</div>
        <div class="arch-status">${sim.active ? '● AKTİF — PROTOTİPTE OYNANABİLİR' : '■ KİLİTLİ — PROTOTİP DIŞI'}</div>
      `;
      grid.appendChild(card);
    }
  }

  refreshCustomizeUI() {
    const s = settingsStore.get();
    $('#custom-name-input').value = s.playerName;
    $('#val-avatar-head').textContent = AVATAR_CATALOG.heads[s.avatar.head] || AVATAR_CATALOG.heads[0];
    $('#val-avatar-expression').textContent = AVATAR_CATALOG.expressions[s.avatar.expression] || AVATAR_CATALOG.expressions[0];
    $('#val-avatar-suitColor').textContent = (AVATAR_CATALOG.suitColors[s.avatar.suitColor] || AVATAR_CATALOG.suitColors[0]).name;
    $('#val-avatar-outfit').textContent = AVATAR_CATALOG.outfits[s.avatar.outfit] || AVATAR_CATALOG.outfits[0];
    $('#val-avatar-visorColor').textContent = (AVATAR_CATALOG.visorColors[s.avatar.visorColor] || AVATAR_CATALOG.visorColors[0]).name;
  }

  async fetchLanInfo() {
    try {
      const base = netClient.getHttpBase();
      const res = await fetch(`${base}/api/network-info`);
      const data = await res.json();
      const el = $('#lan-addresses-list');
      if (netClient.resolved.isRemote) {
        el.innerHTML = `<div><strong>Bulut Sunucu:</strong> ${this.escapeHtml(base)}</div><div class="dim">Arkadaşların aynı adrese bağlanıp 6 haneli oda kodunu girerek katılabilir.</div>`;
      } else if (data.lanAddresses && data.lanAddresses.length > 0) {
        el.innerHTML = data.lanAddresses
          .map((item) => `<div>http://${item.address}:${data.port} <span class="dim">(${item.name})</span></div>`)
          .join('');
      } else {
        el.textContent = `http://localhost:${data.port}`;
      }
    } catch {
      $('#lan-addresses-list').textContent = netClient.getHttpBase();
    }
  }

  // ==================== UI EVENT BINDING ====================
  bindUIEvents() {
    // Global hover/click SFX + audio unlock on buttons
    document.addEventListener('pointerdown', () => audioEngine.unlock(), { passive: true });
    document.addEventListener('mouseover', (e) => {
      if (e.target.closest('button')) audioEngine.playUiHover();
    });

    // Main Menu buttons
    $$('[data-action]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        const act = btn.dataset.action;
        if (act === 'open-online') this.openModal('#modal-online');
        else if (act === 'quick-solo') this.quickSoloLaunch();
        else if (act === 'open-customize') {
          this.returnAfterCustomize = 'menu';
          this.showScreen('customize');
        } else if (act === 'open-archive') this.openModal('#modal-archive');
        else if (act === 'open-settings') this.openModal('#modal-settings');
        else if (act === 'open-guide') this.openModal('#modal-guide');
      });
    });

    // Modal close buttons
    $$('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        this.closeAllModals();
      });
    });

    // Online Server Switcher + Create / Join Room
    $('#btn-server-connect').addEventListener('click', () => {
      audioEngine.playUiClick();
      const url = $('#server-url-input').value.trim();
      settingsStore.update({ serverUrl: url });
      netClient.setServerUrl(url, true);
      this.toast(url ? `SUNUCUYA BAĞLANILIYOR: ${url}` : 'YEREL SUNUCUYA GEÇİLDİ.');
      this.fetchLanInfo();
    });

    $('#btn-server-local').addEventListener('click', () => {
      audioEngine.playUiClick();
      $('#server-url-input').value = '';
      settingsStore.update({ serverUrl: '' });
      netClient.setServerUrl('', true);
      this.toast('YEREL SUNUCU SEÇİLDİ.');
      this.fetchLanInfo();
    });

    $('#btn-create-room').addEventListener('click', () => {
      audioEngine.playUiClick();
      const name = $('#online-name-input').value.trim() || settingsStore.get().playerName;
      settingsStore.update({ playerName: name });
      const mode = $('#online-mode-select').value;
      netClient.send({
        type: 'create_room',
        name,
        mode,
        avatar: settingsStore.get().avatar,
      });
      this.closeAllModals();
    });

    $('#btn-join-room').addEventListener('click', () => {
      audioEngine.playUiClick();
      const name = $('#online-name-input').value.trim() || settingsStore.get().playerName;
      settingsStore.update({ playerName: name });
      const code = $('#join-code-input').value.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
      if (code.length !== 6) {
        this.toast('LÜTFEN 6 HANELİ ODA KODU GİRİN (ÖR. 7K4M9P).', true);
        return;
      }
      netClient.send({
        type: 'join_room',
        code,
        name,
        avatar: settingsStore.get().avatar,
      });
      this.closeAllModals();
    });

    // Customize Studio steppers
    $$('[data-avatar-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        const key = btn.dataset.avatarStep;
        const dir = Number(btn.dataset.dir);
        const limits = {
          head: AVATAR_CATALOG.heads.length,
          expression: AVATAR_CATALOG.expressions.length,
          suitColor: AVATAR_CATALOG.suitColors.length,
          outfit: AVATAR_CATALOG.outfits.length,
          visorColor: AVATAR_CATALOG.visorColors.length,
        };
        const cur = settingsStore.get().avatar[key] ?? 0;
        const next = (cur + dir + limits[key]) % limits[key];
        settingsStore.updateAvatar({ [key]: next });
        this.refreshCustomizeUI();
      });
    });

    $('#btn-avatar-zoom').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.customizeFaceZoom = !this.customizeFaceZoom;
      this.lobbyScene.setMode(this.customizeFaceZoom ? 'customize_face' : 'customize');
      $('#btn-avatar-zoom').textContent = this.customizeFaceZoom ? 'KAMERA: TAM BOY' : 'KAMERA: YÜZ YAKINLAŞTIR';
    });

    $('#btn-avatar-random').addEventListener('click', () => {
      audioEngine.playUiClick();
      settingsStore.updateAvatar({
        head: Math.floor(Math.random() * AVATAR_CATALOG.heads.length),
        expression: Math.floor(Math.random() * AVATAR_CATALOG.expressions.length),
        suitColor: Math.floor(Math.random() * AVATAR_CATALOG.suitColors.length),
        outfit: Math.floor(Math.random() * AVATAR_CATALOG.outfits.length),
        visorColor: Math.floor(Math.random() * AVATAR_CATALOG.visorColors.length),
      });
      this.refreshCustomizeUI();
    });

    $('#btn-customize-done').addEventListener('click', () => {
      audioEngine.playUiClick();
      const name = $('#custom-name-input').value.trim() || 'ÖZNE-01';
      settingsStore.update({ playerName: name });
      if (this.roomState) {
        netClient.send({ type: 'update_profile', name, avatar: settingsStore.get().avatar });
      }
      this.showScreen(this.returnAfterCustomize);
    });

    // 3D Avatar drag rotation on canvas
    this.canvas.addEventListener('pointerdown', (e) => {
      if (this.currentScreen === 'customize') {
        this.draggingPreview = true;
        this.lastMouseX = e.clientX;
      }
    });
    window.addEventListener('pointermove', (e) => {
      if (this.draggingPreview && this.currentScreen === 'customize') {
        this.lobbyScene.rotatePreview(e.clientX - this.lastMouseX);
        this.lastMouseX = e.clientX;
      }
    });
    window.addEventListener('pointerup', () => {
      this.draggingPreview = false;
    });

    // Lobby buttons
    $('#btn-copy-code').addEventListener('click', () => {
      if (!this.roomState) return;
      audioEngine.playUiClick();
      navigator.clipboard?.writeText(this.roomState.code).catch(() => {});
      this.toast(`ODA KODU KOPYALANDI: ${this.roomState.code}`);
    });

    $('#btn-copy-link').addEventListener('click', () => {
      if (!this.roomState) return;
      audioEngine.playUiClick();
      const base = netClient.resolved.isRemote ? netClient.getHttpBase() : location.origin;
      const inviteUrl = `${base}/?oda=${encodeURIComponent(this.roomState.code)}`;
      navigator.clipboard?.writeText(inviteUrl).catch(() => {});
      this.toast('5 KİŞİLİK DAVET BAĞLANTISI KOPYALANDI!');
    });

    $('#btn-lobby-avatar').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.returnAfterCustomize = 'lobby';
      this.showScreen('customize');
    });

    $('#btn-lobby-settings').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.openModal('#modal-settings');
    });

    $('#btn-leave-lobby').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'leave_room' });
      this.roomState = null;
      this.showScreen('menu');
    });

    $$('#lobby-mode-tabs .seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.isHost()) return;
        audioEngine.playUiClick();
        netClient.send({ type: 'update_rules', mode: btn.dataset.mode });
      });
    });

    $('#lobby-game-select').addEventListener('change', (e) => {
      if (!this.isHost()) return;
      audioEngine.playUiClick();
      this.pendingGameSelection = e.target.value;
      netClient.send({ type: 'update_rules', gameSelection: e.target.value });
    });

    const pushCustomRules = () => {
      if (!this.isHost()) return;
      netClient.send({
        type: 'update_rules',
        mode: 'custom',
        rules: {
          totalRounds: Number($('#rule-rounds').value),
          difficulty: $('#rule-difficulty').value,
          tileThreshold: Number($('#rule-threshold').value),
          shovePower: Number($('#rule-shove').value),
        },
      });
    };
    ['#rule-rounds', '#rule-difficulty', '#rule-threshold', '#rule-shove'].forEach((id) => {
      $(id).addEventListener('change', pushCustomRules);
    });

    $('#btn-add-bot').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'add_bot' });
    });

    $('#btn-remove-bot').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'remove_bot' });
    });

    $('#btn-toggle-ready').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'toggle_ready' });
    });

    $('#btn-start-match').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'start_match' });
    });

    $('#chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = $('#chat-input');
      const text = input.value.trim();
      if (!text) return;
      netClient.send({ type: 'chat', text });
      input.value = '';
    });

    // Match End buttons
    $('#btn-play-again').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'play_again' });
    });

    $('#btn-return-lobby').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'return_to_lobby' });
    });

    $('#btn-match-leave').addEventListener('click', () => {
      audioEngine.playUiClick();
      netClient.send({ type: 'leave_room' });
      this.roomState = null;
      this.showScreen('menu');
    });

    // Pause menu buttons
    $('#btn-pause-resume').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.closeAllModals();
    });
    $('#btn-pause-settings').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.openModal('#modal-settings');
    });
    $('#btn-pause-lobby').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.closeAllModals();
      netClient.send({ type: 'return_to_lobby' });
    });
    $('#btn-pause-quit').addEventListener('click', () => {
      audioEngine.playUiClick();
      this.closeAllModals();
      netClient.send({ type: 'leave_room' });
      this.roomState = null;
      this.showScreen('menu');
    });

    // Settings Tabs & Live Controls
    $$('.settings-tabs .tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        $$('.settings-tabs .tab-btn').forEach((b) => b.classList.remove('active'));
        $$('.tab-pane').forEach((p) => p.classList.remove('active'));
        btn.classList.add('active');
        $(`#tab-${btn.dataset.tab}`).classList.add('active');
      });
    });

    $('#set-resolution').addEventListener('change', (e) => settingsStore.update({ resolution: e.target.value }));
    $('#set-crtEnabled').addEventListener('change', (e) => settingsStore.update({ crtEnabled: e.target.checked }));
    $('#set-scanlineIntensity').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#lbl-scanline').textContent = `${Math.round(v * 100)}%`;
      settingsStore.update({ scanlineIntensity: v });
    });
    $('#set-curvature').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#lbl-curvature').textContent = `${Math.round((v / 0.7) * 100)}%`;
      settingsStore.update({ curvature: v });
    });
    $('#set-ditherEnabled').addEventListener('change', (e) => settingsStore.update({ ditherEnabled: e.target.checked }));
    $('#set-colorDepth').addEventListener('change', (e) => settingsStore.update({ colorDepth: Number(e.target.value) }));
    $('#set-vertexSnap').addEventListener('change', (e) => settingsStore.update({ vertexSnap: e.target.checked }));
    $('#set-grainIntensity').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      $('#lbl-grain').textContent = `${Math.round((v / 0.8) * 100)}%`;
      settingsStore.update({ grainIntensity: v });
    });
    $('#set-screenShake').addEventListener('change', (e) => settingsStore.update({ screenShake: e.target.checked }));
    $('#set-showFps').addEventListener('change', (e) => settingsStore.update({ showFps: e.target.checked }));

    $('#btn-fullscreen').addEventListener('click', () => {
      audioEngine.playUiClick();
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen?.().catch(() => {});
      } else {
        document.exitFullscreen?.().catch(() => {});
      }
    });

    const bindVol = (id, key, lblId) => {
      $(id).addEventListener('input', (e) => {
        const v = Number(e.target.value);
        $(lblId).textContent = `${Math.round(v * 100)}%`;
        settingsStore.update({ [key]: v });
      });
    };
    bindVol('#set-masterVolume', 'masterVolume', '#lbl-masterVolume');
    bindVol('#set-musicVolume', 'musicVolume', '#lbl-musicVolume');
    bindVol('#set-sfxVolume', 'sfxVolume', '#lbl-sfxVolume');
    bindVol('#set-uiVolume', 'uiVolume', '#lbl-uiVolume');

    $('#set-playerName').addEventListener('change', (e) => {
      const name = e.target.value.trim() || 'ÖZNE-01';
      settingsStore.update({ playerName: name });
      if (this.roomState) {
        netClient.send({ type: 'update_profile', name, avatar: settingsStore.get().avatar });
      }
    });
    $('#set-cameraMode').addEventListener('change', (e) => settingsStore.update({ cameraMode: e.target.value }));
    $('#set-goreLevel').addEventListener('change', (e) => settingsStore.update({ goreLevel: e.target.value }));

    $('#btn-reset-settings').addEventListener('click', () => {
      audioEngine.playUiClick();
      settingsStore.reset();
      this.populateSettingsUI();
      this.toast('TÜM AYARLAR VARSAYILANA SIFIRLANDI.');
    });
  }

  quickSoloLaunch() {
    if (!netClient.connected) {
      this.toast('SUNUCU BAĞLANTISI BEKLENİYOR...', true);
      return;
    }
    const s = settingsStore.get();
    netClient.send({
      type: 'create_room',
      name: s.playerName,
      mode: 'original',
      avatar: s.avatar,
      initialBots: 4, // Instant full 5-subject room (1 Human + 4 AI Bots)
    });
  }

  // ==================== KEYBOARD & MOUSE GAMEPLAY INPUT ====================
  bindInputEvents() {
    window.addEventListener('keydown', (e) => {
      // Handle live key rebinding in Settings
      if (this.rebindingAction) {
        e.preventDefault();
        if (e.code !== 'Escape') {
          settingsStore.updateKeybind(this.rebindingAction, e.code);
          audioEngine.playUiClick();
        }
        this.rebindingAction = null;
        this.renderKeybindsList();
        return;
      }

      // ESC toggles modals or in-game pause menu
      if (e.code === 'Escape') {
        const openModal = $$('.modal').find((m) => !m.classList.contains('hidden'));
        if (openModal) {
          this.closeAllModals();
        } else if (this.currentScreen === 'hud' || this.currentScreen === 'briefing') {
          this.openModal('#modal-pause');
        } else if (this.currentScreen === 'customize') {
          this.showScreen(this.returnAfterCustomize);
        }
        return;
      }

      // Ignore game keys while typing in chat or input fields
      if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) {
        return;
      }

      const kb = settingsStore.get().keybinds;
      this.keysDown.add(e.code);

      if (this.currentScreen === 'hud') {
        const selfDead = this.isSelfEliminated();
        if (selfDead) {
          if (e.code === kb.left || e.code === 'ArrowLeft') {
            this.arenaScene.mazeOverviewCam = false;
            this.arenaScene.cycleSpectate(-1);
          } else if (e.code === kb.right || e.code === 'ArrowRight') {
            this.arenaScene.mazeOverviewCam = false;
            this.arenaScene.cycleSpectate(1);
          } else if (e.code === 'KeyV' && this.currentGameType === 'maze_survival') {
            this.arenaScene.toggleMazeCameraMode();
          }
          return;
        }

        if (e.code === kb.jump) {
          e.preventDefault();
          if (!e.repeat) this.queuedJump = true;
        } else if (e.code === kb.shove) {
          e.preventDefault();
          if (!e.repeat) this.queuedShove = true;
        } else if (e.code === kb.dash || e.code === 'ShiftRight') {
          e.preventDefault();
          if (!e.repeat) this.queuedDash = true;
        } else if (e.code === kb.taunt) {
          if (!e.repeat) {
            if (this.currentGameType === 'maze_survival') this.queuedInteract = true;
            else this.queuedTaunt = true;
          }
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.keysDown.clear();
      this.mouseAttackHeld = false;
      this.windowFocused = false;
      this.updateCursorVisibility();
    });

    window.addEventListener('focus', () => {
      this.windowFocused = true;
      this.updateCursorVisibility();
    });

    document.addEventListener('visibilitychange', () => {
      this.windowFocused = !document.hidden && (typeof document.hasFocus === 'function' ? document.hasFocus() : true);
      this.updateCursorVisibility();
    });

    // Mouse buttons during gameplay: Left Click = Attack/Shove (supports hold for auto-gun!), Right Click = Dash!
    this.canvas.addEventListener('mousedown', (e) => {
      if (this.currentScreen !== 'hud' || this.isSelfEliminated()) return;
      if (e.button === 0) {
        this.queuedShove = true;
        this.mouseAttackHeld = true;
      }
      if (e.button === 2) this.queuedDash = true;
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouseAttackHeld = false;
    });
    this.canvas.addEventListener('contextmenu', (e) => {
      if (this.currentScreen === 'hud') e.preventDefault();
    });
  }

  isSelfEliminated() {
    if (!this.latestSnapshot || !this.selfId) return false;
    const me = this.latestSnapshot.players?.find((p) => p.id === this.selfId);
    return me ? !me.alive || !!me.spectating : false;
  }

  sendGameplayInput() {
    if (this.currentScreen !== 'hud' || !this.roomState || this.roomState.phase !== 'playing') return;
    if (document.activeElement && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)) return;

    const kb = settingsStore.get().keybinds;
    let mx = 0;
    let mz = 0;
    if (this.keysDown.has(kb.left) || this.keysDown.has('ArrowLeft')) mx -= 1;
    if (this.keysDown.has(kb.right) || this.keysDown.has('ArrowRight')) mx += 1;
    if (this.keysDown.has(kb.up) || this.keysDown.has('ArrowUp')) mz -= 1;
    if (this.keysDown.has(kb.down) || this.keysDown.has('ArrowDown')) mz += 1;

    const attackHeld = this.mouseAttackHeld || this.keysDown.has(kb.shove);

    netClient.send({
      type: 'input',
      moveX: mx,
      moveZ: mz,
      jump: this.queuedJump,
      shove: this.queuedShove,
      attackHeld,
      dash: this.queuedDash,
      taunt: this.queuedTaunt,
      interact: this.queuedInteract,
    });

    this.queuedJump = false;
    this.queuedShove = false;
    this.queuedDash = false;
    this.queuedTaunt = false;
    this.queuedInteract = false;
  }

  // ==================== NETWORK EVENTS ====================
  bindNetworkEvents() {
    netClient.on('status', ({ connected, waking, host, message }) => {
      $('#conn-dot').className = `dot ${connected ? 'online' : 'offline'}`;
      $('#conn-text').textContent = connected
        ? `SUNUCU: BAĞLI (${host || netClient.getDisplayHost()})`
        : waking
        ? message || 'BULUT SUNUCUSU UYANDIRILIYOR...'
        : 'BAĞLANTI KOPTU — YENİDEN BAĞLANILIYOR...';
      const modalBadge = $('#online-server-status');
      if (modalBadge) {
        modalBadge.textContent = connected
          ? `BAĞLI · ${host || netClient.getDisplayHost()}`
          : waking
          ? 'UYANDIRILIYOR...'
          : 'BAĞLI DEĞİL';
      }
      if (!connected) {
        $('#ping-text').textContent = '-- ms';
      }
    });

    netClient.on('session_resumed', ({ selfId, code }) => {
      this.selfId = selfId;
      this.toast(`OTURUM GERİ YÜKLENDİ — ODA ${code} YENİDEN BAĞLANDI!`);
      if (this.currentScreen === 'menu' || this.currentScreen === 'boot') {
        this.showScreen('lobby');
      }
    });

    netClient.on('ping', (ms) => {
      $('#ping-text').textContent = `${ms} ms`;
    });

    netClient.on('welcome', ({ clientId }) => {
      this.selfId = clientId;
    });

    netClient.on('error', ({ message }) => {
      this.toast(message, true);
    });

    netClient.on('kicked', ({ message }) => {
      this.toast(message, true);
      this.roomState = null;
      this.showScreen('menu');
    });

    netClient.on('room_joined', ({ selfId }) => {
      this.selfId = selfId;
      this.showScreen('lobby');
    });

    netClient.on('room_state', ({ room }) => {
      this.roomState = room;
      this.lobbyScene.syncLobbyMembers(room.members, this.selfId);
      this.renderLobbyUI(room);

      if (room.phase === 'lobby' && this.currentScreen !== 'customize' && this.currentScreen !== 'lobby') {
        this.closeAllModals();
        this.showScreen('lobby');
      }
    });

    netClient.on('chat_message', ({ entry }) => {
      this.appendChatEntry(entry);
    });

    netClient.on('sim_init', (msg) => {
      this.closeAllModals();
      this.currentGameType = msg.gameType || msg.snapshot?.gameType || 'stable_footing';
      const meta = GAME_META[this.currentGameType] || GAME_META.stable_footing;
      this.latestSnapshot = msg.snapshot;
      this.arenaScene.resetRound(msg.participants, this.selfId, msg.snapshot, this.currentGameType);
      this.briefingTimer = msg.briefingDuration;
      this.briefingLastSec = Math.ceil(msg.briefingDuration);

      $('#briefing-proto-tag').textContent = meta.proto;
      $('#briefing-title').textContent = meta.title;
      $('#briefing-desc').innerHTML = meta.desc;
      $('#hud-sim-name').textContent = meta.hudTitle;
      $('#briefing-round-label').textContent = `TUR ${msg.round} / ${msg.totalRounds}`;
      $('#hud-round').textContent = `TUR ${msg.round}/${msg.totalRounds}`;
      $('#hud-killfeed').innerHTML = '';
      $('#hud-threshold-banner').classList.add('hidden');
      $('#hud-interact-prompt')?.classList.add('hidden');
      $('#hud-weapon-panel')?.classList.toggle('hidden', this.currentGameType !== 'weapon_rain');
      this.renderVitals(msg.participants, msg.snapshot);
      this.showScreen('briefing');
    });

    netClient.on('sim_start', () => {
      audioEngine.playCountdownBeep(true);
      this.ps1Renderer.triggerShake(0.28);
      this.showScreen('hud');
    });

    netClient.on('sim_state', ({ snapshot }) => {
      this.latestSnapshot = snapshot;
      this.arenaScene.applySnapshot(snapshot, false);
      this.updateHud(snapshot);
    });

    netClient.on('sim_event', ({ event }) => {
      this.arenaScene.handleSimEvent(event);

      if (event.type === 'tiles_warn') {
        audioEngine.playTileWarn();
      } else if (event.type === 'tiles_drop') {
        audioEngine.playTileDrop();
        this.ps1Renderer.triggerShake(0.14);
      } else if (event.type === 'shove_swing') {
        if (!event.hit) audioEngine.playShove(false);
      } else if (event.type === 'shove_hit') {
        audioEngine.playShove(true);
        if (event.victimId === this.selfId || event.attackerId === this.selfId) {
          this.ps1Renderer.triggerShake(0.42);
          this.ps1Renderer.triggerGlitch(0.45);
        }
      } else if (event.type === 'dash') {
        audioEngine.playDash();
      } else if (event.type === 'jump') {
        audioEngine.playJump();
      } else if (event.type === 'land') {
        audioEngine.playLand();
      } else if (event.type === 'taunt') {
        audioEngine.playTaunt();
      } else if (event.type === 'bomb_tick') {
        audioEngine.playBombTick(event.urgency || 0);
      } else if (event.type === 'bomb_assigned') {
        audioEngine.playBombPass();
        this.pushSystemFeed(`[BOMBA] ${event.holderName} BOMBAYI ALDI (${event.fuse.toFixed(1)}s)`);
      } else if (event.type === 'bomb_pass') {
        audioEngine.playBombPass();
        this.pushSystemFeed(`[AKTARIM] ${event.fromName} ► ${event.toName}`);
        if (event.toId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.45);
          this.ps1Renderer.triggerShake(0.25);
        }
      } else if (event.type === 'bomb_explode') {
        audioEngine.playBombExplode();
        this.ps1Renderer.triggerShake(0.75);
        this.ps1Renderer.triggerGlitch(0.8);
        this.ps1Renderer.triggerDangerFlash(0.85);
      } else if (event.type === 'player_falling') {
        audioEngine.playFalling();
        if (event.id === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.95);
          this.ps1Renderer.triggerGlitch(0.85);
          this.ps1Renderer.triggerShake(0.5);
        }
      } else if (event.type === 'eliminated') {
        audioEngine.playElimination();
        this.ps1Renderer.triggerGlitch(0.4);
        this.pushKillFeed(event);
      } else if (event.type === 'threshold_reached') {
        audioEngine.playCountdownBeep(true);
        this.toast('HEDEF KARO EŞİĞİNE ULAŞILDI! SON DİRENİŞ BAŞLADI!');
      } else if (event.type === 'item_pickup') {
        audioEngine.playPickup();
        const names = { sword: 'KILIÇ', gun: 'OTOMATİK SİLAH', shield: 'KALKAN' };
        this.pushSystemFeed(`[EKİPMAN] ${event.playerName} ► ${names[event.itemType] || event.itemType}`);
      } else if (event.type === 'sword_swing') {
        audioEngine.playSwordSwing();
      } else if (event.type === 'sword_hit') {
        audioEngine.playSwordHit();
        if (event.victimId === this.selfId || event.attackerId === this.selfId) {
          this.ps1Renderer.triggerShake(0.32);
        }
        if (event.victimId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.45);
        }
      } else if (event.type === 'gun_fire') {
        audioEngine.playGunFire();
        if (event.id === this.selfId) this.ps1Renderer.triggerShake(0.16);
      } else if (event.type === 'bullet_hit') {
        audioEngine.playShove(true);
        if (event.victimId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.6);
          this.ps1Renderer.triggerShake(0.35);
        }
      } else if (event.type === 'shield_block') {
        audioEngine.playShieldBlock();
        if (event.victimId === this.selfId) this.ps1Renderer.triggerShake(0.22);
      } else if (event.type === 'shield_break') {
        audioEngine.playShieldBreak();
        this.pushSystemFeed(`[KIRILDI] ${event.playerName} KALKANI KIRILDI!`);
        if (event.playerId === this.selfId) {
          this.ps1Renderer.triggerShake(0.45);
          this.ps1Renderer.triggerGlitch(0.4);
        }
      } else if (event.type === 'player_died') {
        audioEngine.playElimination();
        this.pushSystemFeed(
          event.killerName
            ? `[ÖLDÜ] ${event.victimName} ◄ ${event.killerName} (${event.livesLeft} CAN KALDI)`
            : `[ÖLDÜ] ${event.victimName} (${event.livesLeft} CAN KALDI)`
        );
      } else if (event.type === 'player_respawned') {
        audioEngine.playRespawn();
      } else if (event.type === 'weapon_depleted') {
        audioEngine.playWeaponEmpty();
        const label = event.weapon === 'gun' ? 'MERMİSİ BİTTİ' : 'KILIÇ HAKKI BİTTİ';
        this.pushSystemFeed(`[TÜKENDİ] ${event.playerName} ${label}!`);
      } else if (event.type === 'blade_launch') {
        audioEngine.playBladeLaunch();
        this.ps1Renderer.triggerShake(0.16);
      } else if (event.type === 'blade_bounce') {
        audioEngine.playBladeBounce();
      } else if (event.type === 'blade_kill') {
        audioEngine.playBladeKill();
        this.ps1Renderer.triggerShake(0.42);
        if (event.victimId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.8);
          this.ps1Renderer.triggerGlitch(0.65);
        }
      } else if (event.type === 'button_pressed') {
        audioEngine.playButtonPress();
        audioEngine.playFireworkBurst();
        this.ps1Renderer.triggerShake(0.28);
        this.toast(`${event.playerName} MERKEZ DÜĞMEYE BASARAK KAÇTI! (${event.zombieCount}/${event.maxZombies} ZOMBİ)`);
        this.pushSystemFeed(`[DÜĞME] ${event.playerName} #${event.pressOrder} — HAVAİ FİŞEK FIRLADI!`);
      } else if (event.type === 'zombie_spawn') {
        audioEngine.playZombieSpawn();
        this.pushSystemFeed(`[ZOMBİ] YENİ ZOMBİ DOĞDU! (${event.zombieCount}/4)`);
      } else if (event.type === 'player_caught') {
        audioEngine.playZombieCatch();
        this.ps1Renderer.triggerShake(0.45);
        if (event.victimId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.9);
          this.ps1Renderer.triggerGlitch(0.75);
        }
      } else if (event.type === 'laser_warn') {
        audioEngine.playLaserWarn();
      } else if (event.type === 'laser_fire') {
        audioEngine.playLaserFire();
        this.ps1Renderer.triggerShake(0.14);
      } else if (event.type === 'laser_kill') {
        audioEngine.playLaserKill();
        this.ps1Renderer.triggerShake(0.42);
        if (event.victimId === this.selfId) {
          this.ps1Renderer.triggerDangerFlash(0.85);
          this.ps1Renderer.triggerGlitch(0.7);
        }
      } else if (event.type === 'laser_tier_up') {
        audioEngine.playTierUp();
        this.toast(`LAZER SEVİYESİ ${event.tier}! HIZ ×${Number(event.speedMult || 1).toFixed(2)}`);
        this.pushSystemFeed(`[SEVİYE ${event.tier}] LAZER HIZI ×${Number(event.speedMult || 1).toFixed(2)} — YENİ DESENLER!`);
      }
    });

    netClient.on('round_end', (msg) => {
      audioEngine.playRoundWin();
      this.roundNextTimer = msg.nextRoundIn || 5.5;
      this.renderRoundEnd(msg);
      this.showScreen('round-end');
    });

    netClient.on('match_end', (msg) => {
      audioEngine.playRoundWin();
      this.renderMatchEnd(msg);
      this.showScreen('match-end');
    });
  }

  isHost() {
    return !!(this.roomState && this.roomState.hostId === this.selfId);
  }

  // ==================== LOBBY & MATCH UI RENDERERS ====================
  renderLobbyUI(room) {
    const isHost = room.hostId === this.selfId;
    $('#lobby-room-code').textContent = room.code;
    $('#lobby-player-count').textContent = `${room.members.length} / ${room.maxPlayers} ÖZNE`;

    // Host-only visibility
    $$('.host-only').forEach((el) => el.classList.toggle('hidden', !isHost));

    const gameSel = $('#lobby-game-select');
    if (gameSel) {
      if (this.pendingGameSelection && room.gameSelection !== this.pendingGameSelection) {
        this.toast('BAĞLI SUNUCU BU MODU DESTEKLEMİYOR (ESKİ SÜRÜM). ÇEVRİMİÇİ OYNA → YEREL SEÇİN.', true);
      }
      this.pendingGameSelection = null;
      gameSel.value = room.gameSelection || 'rotation';
      gameSel.disabled = !isHost;
    }

    // Mode tabs
    $$('#lobby-mode-tabs .seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.mode === room.mode);
      b.disabled = !isHost;
    });

    // Custom rules editor visible only to Host in Custom mode
    $('#custom-rules-box').classList.toggle('hidden', !(isHost && room.mode === 'custom'));
    $('#rule-rounds').value = String(room.rules.totalRounds);
    $('#rule-difficulty').value = room.rules.difficulty;
    $('#rule-threshold').value = String(room.rules.tileThreshold);
    $('#rule-shove').value = String(room.rules.shovePower);

    const diffLabel = room.rules.difficulty === 'brutal' ? 'ACIMASIZ' : 'NORMAL';
    const threshLabel = room.rules.tileThreshold === 0 ? 'SON KİŞİYE KADAR' : `${room.rules.tileThreshold} KARO EŞİĞİ`;
    $('#lobby-rules-summary').textContent = `${room.rules.totalRounds} TUR · ${diffLabel} ZORLUK · ${threshLabel} · İTME ×${room.rules.shovePower}`;

    // Ready button state for non-hosts
    const me = room.members.find((m) => m.id === this.selfId);
    const readyBtn = $('#btn-toggle-ready');
    readyBtn.classList.toggle('hidden', isHost);
    if (me) {
      readyBtn.textContent = me.ready ? '✓ HAZIRIM' : 'HAZIR OL';
      readyBtn.classList.toggle('primary', !me.ready);
    }

    // 5 Subject Slots Strip
    const grid = $('#lobby-slots-grid');
    grid.innerHTML = '';
    const bySlot = new Map(room.members.map((m) => [m.slot, m]));
    for (let slot = 0; slot < 5; slot++) {
      const m = bySlot.get(slot);
      const card = document.createElement('div');
      if (!m) {
        card.className = 'slot-card empty';
        card.innerHTML = `
          <div class="slot-head"><span>KABİN 0${slot + 1}</span><span>BOŞ</span></div>
          <div class="slot-name dim">ÖZNE BEKLENİYOR...</div>
          <div class="slot-status dim">---</div>
        `;
      } else {
        card.className = `slot-card${m.ready ? ' ready' : ''}${m.id === this.selfId ? ' self' : ''}`;
        const tag = m.isHost ? 'YÖNETİCİ' : m.isBot ? 'YAPAY ÖZNE' : 'ARKADAŞ';
        const kickHtml =
          isHost && m.id !== this.selfId
            ? `<button class="slot-kick" data-kick-id="${m.id}" title="Çıkar">×</button>`
            : '';
        const statusClass = m.disconnected ? 'wait' : m.ready ? 'ready' : 'wait';
        const statusText = m.disconnected
          ? `◌ KOPTU (${m.reconnectRemaining || 0}s)`
          : m.ready
          ? '● HAZIR'
          : '◌ BEKLİYOR';
        card.innerHTML = `
          <div class="slot-head"><span>KABİN 0${slot + 1} · ${tag}</span>${kickHtml}</div>
          <div class="slot-name">${this.escapeHtml(m.name)}</div>
          <div class="slot-status ${statusClass}">${statusText}</div>
        `;
      }
      grid.appendChild(card);
    }

    $$('[data-kick-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        audioEngine.playUiClick();
        netClient.send({ type: 'kick_member', targetId: btn.dataset.kickId });
      });
    });

    // Render chat log if empty
    const chatBox = $('#chat-messages');
    if (chatBox.children.length === 0 && room.chat) {
      room.chat.forEach((entry) => this.appendChatEntry(entry));
    }
  }

  appendChatEntry(entry) {
    const box = $('#chat-messages');
    const div = document.createElement('div');
    div.className = `chat-msg${entry.system ? ' sys' : ''}`;
    if (entry.system) {
      div.textContent = `[SİSTEM] ${entry.text}`;
    } else {
      div.innerHTML = `<span class="sender">${this.escapeHtml(entry.sender)}:</span> ${this.escapeHtml(entry.text)}`;
    }
    box.appendChild(div);
    box.scrollTop = box.scrollHeight;
  }

  renderVitals(participants, snap) {
    const container = $('#hud-vitals');
    container.innerHTML = '';
    const map = new Map((snap?.players || []).map((p) => [p.id, p]));
    for (const p of participants || []) {
      const ps = map.get(p.id);
      const alive = ps ? ps.alive : true;
      const row = document.createElement('div');
      row.className = `vital-row${alive ? '' : ' dead'}${p.id === this.selfId ? ' self' : ''}`;
      row.dataset.pid = p.id;
      row.innerHTML = `
        <span>${this.escapeHtml(p.name)}</span>
        <span class="vital-state">${alive ? 'AKTİF' : 'ELENDİ'}</span>
      `;
      container.appendChild(row);
    }
  }

  updateHud(snap) {
    const mins = String(Math.floor(snap.elapsed / 60)).padStart(2, '0');
    const secs = String(Math.floor(snap.elapsed % 60)).padStart(2, '0');
    $('#hud-timer').textContent = `${mins}:${secs}`;

    const threshBanner = $('#hud-threshold-banner');
    const weaponPanel = $('#hud-weapon-panel');
    const shoveLbl = $('#hud-lbl-shove');
    const gameType = snap.gameType || this.currentGameType;

    if (weaponPanel) {
      weaponPanel.classList.toggle('hidden', gameType !== 'weapon_rain');
    }

    if (gameType === 'weapon_rain') {
      const aliveCount = (snap.players || []).filter((p) => (p.lives ?? 1) > 0).length;
      $('#hud-tiles').textContent = `SONRAKİ DÜŞÜŞ: ${(snap.nextDropIn ?? 0).toFixed(1)}s · KALAN: ${aliveCount}/${(snap.players || []).length}`;
      threshBanner.classList.add('hidden');
    } else if (gameType === 'maze_survival') {
      const left = Math.ceil(snap.timeLeft ?? 0);
      const lm = String(Math.floor(left / 60)).padStart(2, '0');
      const ls = String(left % 60).padStart(2, '0');
      $('#hud-tiles').textContent = `SÜRE: ${lm}:${ls} · HAYATTA: ${snap.activeCount ?? 0} · ZOMBİ: ${snap.zombieCount ?? 0}/${snap.maxZombies ?? 4}`;
      threshBanner.classList.add('hidden');
    } else if (gameType === 'laser_arena') {
      const left = Math.ceil(snap.timeLeft ?? 0);
      const lm = String(Math.floor(left / 60)).padStart(2, '0');
      const ls = String(left % 60).padStart(2, '0');
      $('#hud-tiles').textContent = `SVY ${snap.tier ?? 1} (×${Number(snap.speedMult ?? 1).toFixed(1)}) · ${lm}:${ls} · ${snap.aliveCount ?? 0}/${snap.totalCount ?? 0}`;
      if ((snap.aliveCount ?? 0) === 2 && (snap.totalCount ?? 0) > 2) {
        threshBanner.classList.remove('hidden');
        threshBanner.innerHTML = `2 ÖZNE KALDI! SÜRE SONUNDA BİTER: <span>${lm}:${ls}</span>`;
      } else {
        threshBanner.classList.add('hidden');
      }
    } else if (gameType === 'deadly_ricochet') {
      $('#hud-tiles').textContent = `BIÇAK: ${snap.bladeCount ?? 0}/${snap.maxBlades ?? 6} · KALAN: ${snap.timeLeft ?? 0}s`;
      threshBanner.classList.add('hidden');
    } else if (gameType === 'moving_platforms') {
      $('#hud-tiles').textContent = `PLATFORM: %${snap.scalePct ?? 100} · KALAN: ${snap.timeLeft ?? 0}s`;
      threshBanner.classList.add('hidden');
    } else if (gameType === 'hot_bomb') {
      if (snap.bombHolderName) {
        $('#hud-tiles').textContent = `BOMBA: ${snap.bombHolderName} (${snap.bombFuse}s)`;
      } else {
        $('#hud-tiles').textContent = 'YENİ BOMBA HAZIRLANIYOR...';
      }
      if (snap.bombHolderId === this.selfId) {
        threshBanner.classList.remove('hidden');
        threshBanner.innerHTML = `BOMBA SENDE! TEMAS EDEREK AKTAR! <span>${snap.bombFuse}s</span>`;
      } else {
        threshBanner.classList.add('hidden');
      }
    } else {
      const targetText = snap.tileThreshold === 0 ? 'SON KİŞİ' : `HEDEF: ${snap.tileThreshold}`;
      $('#hud-tiles').textContent = `KARO: ${snap.solidTiles} (${targetText})`;
      if (snap.thresholdReached) {
        threshBanner.classList.remove('hidden');
        threshBanner.innerHTML = `SON DİRENİŞ! HAYATTA KAL: <span id="hud-hold-time">${snap.finalHoldTimer.toFixed(1)}</span>s`;
      } else {
        threshBanner.classList.add('hidden');
      }
    }

    // Update vitals list
    for (const ps of snap.players || []) {
      const row = $(`#hud-vitals .vital-row[data-pid="${ps.id}"]`);
      if (row) {
        const isOut =
          gameType === 'weapon_rain'
            ? (ps.lives ?? 0) <= 0
            : gameType === 'maze_survival'
            ? !!ps.caught
            : !ps.alive;
        row.classList.toggle('dead', isOut);
        const st = row.querySelector('.vital-state');
        if (st) {
          const kills = ps.eliminations > 0 ? ` [${ps.eliminations}×]` : '';
          if (gameType === 'maze_survival') {
            if (ps.pressedButton) st.textContent = `DÜĞME #${ps.pressOrder}`;
            else if (ps.caught) st.textContent = 'YAKALANDI';
            else st.textContent = 'LABİRENTTE';
          } else if (gameType === 'weapon_rain') {
            if ((ps.lives ?? 0) <= 0) {
              st.textContent = `ELENDİ${kills}`;
            } else if (ps.respawning) {
              st.textContent = `DOĞUYOR (${(ps.respawnTimer ?? 0).toFixed(1)}s)`;
            } else {
              const hpPct = Math.round(((ps.hp ?? 0) / Math.max(1, ps.maxHp ?? 42)) * 100);
              const eq =
                ps.equipment === 'sword'
                  ? ` ⚔${ps.swordUses ?? 0}`
                  : ps.equipment === 'gun'
                  ? ` 🔫${ps.gunAmmo ?? 0}`
                  : ps.equipment === 'shield'
                  ? ` 🛡${ps.shieldHp}`
                  : '';
              st.textContent = `♥${ps.lives} %${hpPct}${eq}${kills}`;
            }
          } else {
            const bombTag = ps.hasBomb && ps.alive ? ' 💣' : '';
            st.textContent = ps.alive ? `AKTİF${kills}${bombTag}` : `ELENDİ${kills}`;
          }
        }
      }
    }

    // Update self cooldown bars & spectator banner
    const me = snap.players?.find((p) => p.id === this.selfId);
    if (me) {
      const setBar = (id, cd, maxCd) => {
        const el = $(id);
        if (!el) return;
        const pct = Math.max(0, Math.min(100, (1 - cd / maxCd) * 100));
        el.style.width = `${pct}%`;
        el.classList.toggle('cooling', cd > 0.02);
      };
      setBar('#bar-jump', me.grounded ? 0 : 1, 1);
      if (gameType === 'weapon_rain') {
        if (me.equipment === 'gun') {
          if (shoveLbl) shoveLbl.textContent = 'ATEŞ';
          setBar('#bar-shove', me.fireCd || 0, 1.0);
        } else if (me.equipment === 'sword') {
          if (shoveLbl) shoveLbl.textContent = 'KILIÇ';
          setBar('#bar-shove', me.attackCd || 0, 0.55);
        } else if (me.equipment === 'shield') {
          if (shoveLbl) shoveLbl.textContent = 'KALKAN';
          setBar('#bar-shove', me.shoveCd || 0, 0.75);
        } else {
          if (shoveLbl) shoveLbl.textContent = 'İTME';
          setBar('#bar-shove', me.shoveCd || 0, 1.15);
        }

        // Update Weapon Rain status panel
        const hpPct = Math.max(0, Math.min(100, Math.round(((me.hp ?? 0) / Math.max(1, me.maxHp ?? 42)) * 100)));
        const hpFill = $('#wh-hp-fill');
        $('#wh-hp-label').textContent = `CAN: %${hpPct}`;
        $('#wh-lives').textContent = '♥ '.repeat(Math.max(0, me.lives ?? 0)).trim() || '---';
        hpFill.style.width = `${hpPct}%`;
        hpFill.classList.toggle('mid', hpPct <= 55 && hpPct > 28);
        hpFill.classList.toggle('low', hpPct <= 28);

        const badge = $('#wh-equip-badge');
        const eqLabels = { sword: 'KILIÇ', gun: 'OTOMATİK SİLAH', shield: 'KALKAN' };
        badge.className = `wh-equip-badge ${me.equipment || 'none'}`;
        badge.textContent = eqLabels[me.equipment] || 'EKİPMAN YOK';

        const shieldRow = $('#wh-shield-row');
        const durLabel = $('#wh-dur-label');
        const pipsWrap = $('#wh-shield-pips');
        const durText = $('#wh-shield-text');
        if (me.equipment === 'shield' || me.equipment === 'gun' || me.equipment === 'sword') {
          shieldRow.classList.remove('hidden');
          const cur =
            me.equipment === 'shield' ? me.shieldHp || 0 : me.equipment === 'gun' ? me.gunAmmo || 0 : me.swordUses || 0;
          const max =
            me.equipment === 'shield'
              ? me.shieldMaxHp || 5
              : me.equipment === 'gun'
              ? me.gunMaxAmmo || 5
              : me.swordMaxUses || 7;
          if (durLabel) {
            durLabel.textContent =
              me.equipment === 'shield' ? 'KALKAN:' : me.equipment === 'gun' ? 'MERMİ:' : 'KILIÇ HAKKI:';
          }
          if (pipsWrap) {
            if (pipsWrap.children.length !== max) {
              pipsWrap.innerHTML = Array.from({ length: max }, () => '<span class="pip"></span>').join('');
            }
            Array.from(pipsWrap.children).forEach((pip, idx) => {
              pip.className = `pip${idx < cur ? ` active ${me.equipment}` : ''}`;
            });
          }
          if (durText) {
            durText.className = `wh-shield-text ${me.equipment}`;
            durText.textContent = `${cur}/${max}`;
          }
        } else {
          shieldRow.classList.add('hidden');
        }

        const cdRow = $('#wh-cd-row');
        const cdFill = $('#wh-cd-fill');
        if (me.equipment === 'gun') {
          cdRow.classList.remove('hidden');
          $('#wh-cd-label').textContent = 'ATEŞ (1/SN):';
          const pct = Math.max(0, Math.min(100, (1 - (me.fireCd || 0) / 1.0) * 100));
          cdFill.style.width = `${pct}%`;
          cdFill.classList.toggle('ready', (me.fireCd || 0) <= 0.02);
        } else if (me.equipment === 'sword') {
          cdRow.classList.remove('hidden');
          $('#wh-cd-label').textContent = 'SALDIRI:';
          const pct = Math.max(0, Math.min(100, (1 - (me.attackCd || 0) / 0.55) * 100));
          cdFill.style.width = `${pct}%`;
          cdFill.classList.toggle('ready', (me.attackCd || 0) <= 0.02);
        } else {
          cdRow.classList.add('hidden');
        }
      } else {
        if (shoveLbl) shoveLbl.textContent = 'İTME';
        setBar('#bar-shove', me.shoveCd || 0, 1.25);
      }
      setBar('#bar-dash', me.dashCd || 0, 2.35);
      setBar('#bar-taunt', me.tauntTimer > 0 ? 1 : 0, 1);

      const interactPrompt = $('#hud-interact-prompt');
      if (interactPrompt) {
        interactPrompt.classList.toggle('hidden', !(gameType === 'maze_survival' && me.inMaze && me.nearButton));
      }

      const specBar = $('#hud-spectate-bar');
      if (gameType === 'maze_survival' && me.spectating) {
        specBar.classList.remove('hidden');
        const tag = me.pressedButton
          ? '<span style="color:var(--green)">DÜĞMEYE BASTIN</span>'
          : '<span class="danger-text">YAKALANDIN</span>';
        const viewLabel = this.arenaScene.mazeOverviewCam
          ? 'KUŞ BAKIŞI (TÜM LABİRENT)'
          : `TAKİP: ${this.escapeHtml(this.arenaScene.getSpectateName() || '---')}`;
        specBar.innerHTML = `${tag} · <strong>${viewLabel}</strong> · <span class="dim">[V] KUŞ BAKIŞI · [A / D] OYUNCU</span>`;
      } else if (gameType === 'weapon_rain' && me.respawning) {
        specBar.classList.remove('hidden');
        specBar.innerHTML = `<span class="amber">YENİDEN DOĞUYOR...</span> <strong>${(me.respawnTimer ?? 0).toFixed(1)}s</strong> · <span class="dim">KALAN CAN: ${me.lives}</span>`;
      } else if (!me.alive) {
        specBar.classList.remove('hidden');
        specBar.innerHTML = `<span class="danger-text">ELENDİNİZ</span> · İZLENEN ÖZNE: <strong id="spectate-name">${this.escapeHtml(this.arenaScene.getSpectateName() || '---')}</strong> <span class="dim">([A / D] KAMERA DEĞİŞTİR)</span>`;
      } else {
        specBar.classList.add('hidden');
      }
    }
  }

  pushSystemFeed(text) {
    const feed = $('#hud-killfeed');
    const div = document.createElement('div');
    div.className = 'kf-entry';
    div.style.borderLeftColor = 'var(--amber)';
    div.style.color = '#ffe29c';
    div.textContent = text;
    feed.prepend(div);
    setTimeout(() => div.remove(), 4500);
  }

  pushKillFeed(ev) {
    const feed = $('#hud-killfeed');
    const div = document.createElement('div');
    div.className = 'kf-entry';
    if (ev.bombKill) {
      div.textContent = ev.killerName
        ? `[PATLADI] ${ev.victimName} ◄ ${ev.killerName} BOMBAYI VERDİ`
        : `[PATLADI] ${ev.victimName} BOMBA İLE ELENDİ`;
    } else if (ev.cause === 'sword') {
      div.textContent = `[KILIÇ] ${ev.victimName} ◄ ${ev.killerName || '?'} KESTİ`;
    } else if (ev.cause === 'gun') {
      div.textContent = `[SİLAH] ${ev.victimName} ◄ ${ev.killerName || '?'} VURDU`;
    } else if (ev.cause === 'shield_bash') {
      div.textContent = `[KALKAN] ${ev.victimName} ◄ ${ev.killerName || '?'} ÇARPTI`;
    } else if (ev.cause === 'sawblade') {
      div.textContent = ev.killerName
        ? `[BIÇAK] ${ev.victimName} ◄ ${ev.killerName} BIÇAĞA İTTİ`
        : `[BIÇAK] ${ev.victimName} TESTERE İLE ELENDİ`;
    } else if (ev.cause === 'zombie') {
      div.textContent = `[ZOMBİ] ${ev.victimName} YAKALANDI!`;
    } else if (ev.cause === 'laser') {
      div.textContent = ev.killerName
        ? `[LAZER] ${ev.victimName} ◄ ${ev.killerName} LAZERE İTTİ`
        : `[LAZER] ${ev.victimName} LAZERLE ELENDİ`;
    } else {
      div.textContent = ev.killerName
        ? `[ELENDİ] ${ev.victimName} ◄ ${ev.killerName} İTTİ`
        : `[ELENDİ] ${ev.victimName} BOŞLUĞA DÜŞTÜ`;
    }
    feed.prepend(div);
    setTimeout(() => div.remove(), 5500);
  }

  renderRoundEnd(msg) {
    $('#round-end-label').textContent = `TUR ${msg.round} / ${msg.totalRounds}`;
    const reasonMap = {
      LAST_SURVIVOR: 'SON HAYATTA KALAN ÖZNE BELİRLENDİ',
      DRAW: 'BERABERLİK — SON ÖZNELER AYNI ANDA ELENDİ',
      THRESHOLD_SURVIVED: 'KARO EŞİĞİ TAMAMLANDI — HAYATTA KALANLAR KAZANDI',
      TIME_SURVIVED: 'SÜRE DOLDU — HAYATTA KALANLAR KAZANDI',
      ZOMBIES_WIN: 'TÜM ÖZNELER YAKALANDI — ZOMBİLER KAZANDI!',
      NO_BUTTON_PRESSED: '90 SANİYE DOLDU — HİÇ KİMSE DÜĞMEYE ULAŞAMADI',
      ALL_ESCAPED: 'TÜM ÖZNELER DÜĞMEYE ULAŞTI!',
      ALL_ELIMINATED: 'TÜM ÖZNELER İMHA EDİLDİ',
    };
    $('#round-end-headline').textContent = reasonMap[msg.result.reason] || 'TUR TAMAMLANDI';

    const scoreMap = new Map(msg.scoreboard.map((s) => [s.id, s.score]));
    const tbody = $('#round-end-tbody');
    tbody.innerHTML = '';
    for (const s of msg.result.standings) {
      const tr = document.createElement('tr');
      if (s.alive) tr.className = 'winner-row';
      const statusHtml =
        s.status === 'escaped'
          ? `<span style="color:var(--green)">DÜĞME #${s.pressOrder}</span>`
          : s.status === 'caught'
          ? '<span class="danger-text">YAKALANDI</span>'
          : s.alive
          ? '<span style="color:var(--green)">HAYATTA</span>'
          : '<span class="danger-text">ELENDİ</span>';
      tr.innerHTML = `
        <td><strong>${this.escapeHtml(s.name)}</strong>${s.isBot ? ' <span class="dim">[BOT]</span>' : ''}</td>
        <td>${statusHtml}</td>
        <td>${s.eliminations}</td>
        <td>${s.survivedTime}s</td>
        <td>+${s.roundPoints}</td>
        <td><strong>${scoreMap.get(s.id) || 0}</strong></td>
      `;
      tbody.appendChild(tr);
    }
  }

  renderMatchEnd(msg) {
    const board = msg.scoreboard || [];
    const champ = board[0];
    $('#match-winner-title').textContent = champ
      ? `HAYATTA KALAN ŞAMPİYON: ${champ.name}`
      : 'DENEY SONLANDIRILDI';

    if (champ) {
      this.lobbyScene.updatePreviewAvatar(champ.avatar, champ.name);
    }

    const tbody = $('#match-end-tbody');
    tbody.innerHTML = '';
    board.forEach((entry, idx) => {
      const tr = document.createElement('tr');
      if (idx === 0) tr.className = 'winner-row';
      tr.innerHTML = `
        <td>#${idx + 1}</td>
        <td><strong>${this.escapeHtml(entry.name)}</strong>${entry.isBot ? ' <span class="dim">[BOT]</span>' : ''}</td>
        <td><strong>${entry.score} PUAN</strong></td>
      `;
      tbody.appendChild(tr);
    });

    const isHost = this.isHost();
    $$('#screen-match-end .host-only').forEach((el) => el.classList.toggle('hidden', !isHost));
    $('#match-wait-host').classList.toggle('hidden', isHost);
  }

  escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // ==================== MAIN ANIMATION & RENDER LOOP ====================
  startLoop() {
    // Fixed 30Hz input transmission when actively playing
    setInterval(() => this.sendGameplayInput(), 1000 / 30);

    // Live camera timestamp clock in main menu
    setInterval(() => {
      const d = new Date();
      $('#live-clock').textContent = d.toTimeString().slice(0, 8);
    }, 1000);

    const tick = (now) => {
      requestAnimationFrame(tick);
      const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
      this.lastFrameTime = now;
      const elapsed = now * 0.001;

      // Update briefing countdown display & ticks
      if (this.currentScreen === 'briefing' && this.briefingTimer > 0) {
        this.briefingTimer = Math.max(0, this.briefingTimer - dt);
        const sec = Math.ceil(this.briefingTimer);
        if (sec !== this.briefingLastSec && sec > 0) {
          this.briefingLastSec = sec;
          if (sec <= 3) audioEngine.playCountdownBeep(false);
        }
        $('#briefing-countdown').textContent = sec > 0 ? String(sec) : 'BAŞLA!';
      }

      if (this.currentScreen === 'round-end' && this.roundNextTimer > 0) {
        this.roundNextTimer = Math.max(0, this.roundNextTimer - dt);
        $('#round-next-timer').textContent = String(Math.ceil(this.roundNextTimer));
      }

      // FPS badge update
      this.fpsFrames++;
      this.fpsAccum += dt;
      if (this.fpsAccum >= 0.4) {
        const fps = Math.round(this.fpsFrames / this.fpsAccum);
        const res = RESOLUTION_MAP[settingsStore.get().resolution]?.label || '';
        $('#fps-badge').textContent = `FPS: ${fps} // ${this.ps1Renderer.targetWidth}×${this.ps1Renderer.targetHeight} (${res.split(' ')[0]})`;
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      const aspect = this.ps1Renderer.getAspect();
      if (this.activeSceneKey === 'arena') {
        this.arenaScene.update(dt, elapsed, aspect);
        this.ps1Renderer.render(this.arenaScene.scene, this.arenaScene.camera, dt, elapsed);
      } else {
        this.lobbyScene.update(dt, elapsed, aspect);
        this.ps1Renderer.render(this.lobbyScene.scene, this.lobbyScene.camera, dt, elapsed);
      }
    };

    requestAnimationFrame(tick);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  new MakinePartisiApp();
});
