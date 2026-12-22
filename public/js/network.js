// Internet (WAN) + Local WebSocket Multiplayer Client
// Features: configurable cloud server URL (wss://), Render wake-up health probe, ping, & auto session reconnect.

const SESSION_KEY = 'makine_partisi_session_v1';

export function normalizeServerUrls(rawInput) {
  const trimmed = String(rawInput || '').trim();
  if (!trimmed) {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    return {
      label: location.host,
      wsUrl: `${proto}//${location.host}`,
      httpUrl: location.origin,
      isRemote: !['localhost', '127.0.0.1'].includes(location.hostname),
    };
  }

  let normalized = trimmed.replace(/\/+$/, '');
  if (!/^(https?|wss?):\/\//i.test(normalized)) {
    const isLocal = /^(localhost|127\.0\.0\.1|192\.168\.|10\.|172\.)/i.test(normalized);
    normalized = (isLocal ? 'http://' : 'https://') + normalized;
  }

  const wsUrl = normalized
    .replace(/^https:\/\//i, 'wss://')
    .replace(/^http:\/\//i, 'ws://');
  const httpUrl = normalized
    .replace(/^wss:\/\//i, 'https://')
    .replace(/^ws:\/\//i, 'http://');

  let hostLabel = normalized.replace(/^[a-z]+:\/\//i, '');
  let isRemote = !/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(hostLabel);
  return { label: hostLabel, wsUrl, httpUrl, isRemote };
}

export class NetworkClient {
  constructor() {
    this.ws = null;
    this.clientId = null;
    this.sessionToken = null;
    this.activeRoomCode = null;
    this.serverUrlRaw = '';
    this.resolved = normalizeServerUrls('');
    this.connected = false;
    this.pingMs = 0;
    this.handlers = new Map();
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.reconnectAttempt = 0;
    this.manualSwitch = false;

    this.loadSavedSession();
  }

  loadSavedSession() {
    try {
      const raw = sessionStorage.getItem(SESSION_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.sessionToken && parsed.roomCode) {
        this.sessionToken = parsed.sessionToken;
        this.activeRoomCode = parsed.roomCode;
      }
    } catch {
      // ignore
    }
  }

  saveSession(sessionToken, roomCode) {
    this.sessionToken = sessionToken || this.sessionToken;
    this.activeRoomCode = roomCode || null;
    try {
      if (this.sessionToken && this.activeRoomCode) {
        sessionStorage.setItem(
          SESSION_KEY,
          JSON.stringify({ sessionToken: this.sessionToken, roomCode: this.activeRoomCode })
        );
      } else {
        sessionStorage.removeItem(SESSION_KEY);
      }
    } catch {
      // ignore
    }
  }

  clearSession() {
    this.activeRoomCode = null;
    try {
      sessionStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
  }

  on(type, fn) {
    if (!this.handlers.has(type)) this.handlers.set(type, new Set());
    this.handlers.get(type).add(fn);
    return () => this.handlers.get(type)?.delete(fn);
  }

  emit(type, data) {
    const set = this.handlers.get(type);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(data);
      } catch (e) {
        console.error(e);
      }
    }
  }

  setServerUrl(rawUrl, reconnectNow = true) {
    const clean = String(rawUrl || '').trim();
    const changed = clean !== this.serverUrlRaw;
    this.serverUrlRaw = clean;
    this.resolved = normalizeServerUrls(clean);

    if (changed) {
      this.clearSession();
    }
    if (reconnectNow) {
      this.manualSwitch = true;
      clearTimeout(this.reconnectTimer);
      this.stopPing();
      if (this.ws) {
        try {
          this.ws.close();
        } catch {
          // ignore
        }
        this.ws = null;
      }
      this.connected = false;
      this.reconnectAttempt = 0;
      this.connect();
    }
  }

  getHttpBase() {
    return this.resolved.httpUrl;
  }

  getDisplayHost() {
    return this.resolved.label;
  }

  async connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.manualSwitch = false;
    const target = this.resolved;

    // Wake up remote cloud hosts (e.g. Render free tier) gracefully if needed
    if (target.isRemote) {
      this.emit('status', {
        connected: false,
        waking: true,
        host: target.label,
        message: `BULUT SUNUCUSUNA BAĞLANILIYOR (${target.label})...`,
      });
      try {
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        await fetch(`${target.httpUrl}/health`, { signal: ctrl.signal });
        clearTimeout(t);
      } catch {
        // Proceed to WS attempt regardless
      }
    }

    let socket;
    try {
      socket = new WebSocket(target.wsUrl);
    } catch {
      this.scheduleReconnect();
      return;
    }

    this.ws = socket;

    socket.addEventListener('open', () => {
      if (this.ws !== socket) return;
      this.connected = true;
      this.reconnectAttempt = 0;
      this.emit('status', { connected: true, waking: false, host: target.label });
      this.startPing();
    });

    socket.addEventListener('message', (ev) => {
      if (this.ws !== socket) return;
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === 'welcome') {
        this.clientId = msg.clientId;
        const previousToken = this.sessionToken;
        const previousRoom = this.activeRoomCode;
        // If we had an active room before disconnect/refresh, attempt automatic resume!
        if (previousToken && previousRoom) {
          this.send({ type: 'resume_session', sessionToken: previousToken, roomCode: previousRoom });
        } else {
          this.sessionToken = msg.sessionToken;
        }
      } else if (msg.type === 'room_joined') {
        this.clientId = msg.selfId || this.clientId;
        this.saveSession(msg.sessionToken || this.sessionToken, msg.code);
      } else if (msg.type === 'session_resumed') {
        this.clientId = msg.selfId;
        this.saveSession(msg.sessionToken, msg.code);
      } else if (msg.type === 'resume_failed' || msg.type === 'room_left' || msg.type === 'kicked') {
        this.clearSession();
      } else if (msg.type === 'pong') {
        this.pingMs = Math.max(1, Math.round(performance.now() - msg.t));
        this.emit('ping', this.pingMs);
        return;
      }

      this.emit(msg.type, msg);
    });

    socket.addEventListener('close', () => {
      if (this.ws !== socket) return;
      this.connected = false;
      this.ws = null;
      this.stopPing();
      this.emit('status', { connected: false, waking: false, host: target.label });
      if (!this.manualSwitch) {
        this.scheduleReconnect();
      }
    });

    socket.addEventListener('error', () => {
      // close event follows automatically
    });
  }

  scheduleReconnect() {
    clearTimeout(this.reconnectTimer);
    this.reconnectAttempt = Math.min(this.reconnectAttempt + 1, 5);
    const delay = Math.min(4500, 1200 * this.reconnectAttempt);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }

  startPing() {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      if (this.connected) {
        this.send({ type: 'ping', t: performance.now() });
      }
    }, 2500);
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }
}

export const netClient = new NetworkClient();
