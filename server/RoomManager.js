// 5-Player Internet Room & Match Orchestration Manager
// Features: 6-digit room codes, 25s session-token reconnect grace period, host transfer, 3 minigames + rotation.

const crypto = require('crypto');
const { StableFootingSim } = require('./StableFootingSim');
const { MovingPlatformsSim } = require('./MovingPlatformsSim');
const { HotBombSim } = require('./HotBombSim');
const { WeaponRainSim } = require('./WeaponRainSim');
const { DeadlyRicochetSim } = require('./DeadlyRicochetSim');
const { MazeSurvivalSim } = require('./MazeSurvivalSim');
const { LaserArenaSim } = require('./LaserArenaSim');

const MINIGAME_ROTATION = ['stable_footing', 'moving_platforms', 'hot_bomb', 'weapon_rain', 'deadly_ricochet', 'maze_survival', 'laser_arena'];
const VALID_SELECTIONS = ['rotation', 'stable_footing', 'moving_platforms', 'hot_bomb', 'weapon_rain', 'deadly_ricochet', 'maze_survival', 'laser_arena'];

const MAX_PLAYERS = 5;
const RECONNECT_GRACE_SECONDS = 25;
const BOT_NAMES = ['DENEY-B01', 'DENEY-B02', 'DENEY-B03', 'DENEY-B04', 'DENEY-B05'];
const DEFAULT_SUIT_COLORS = [0, 1, 2, 3, 4];

// 6-character unambiguous uppercase alphanumeric room code (e.g. 7K4M9P)
function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function normalizeRoomCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function generateToken() {
  return crypto.randomBytes(12).toString('hex');
}

function sanitizeAvatar(raw, slotIndex) {
  const a = raw && typeof raw === 'object' ? raw : {};
  const outfitVal = a.outfit !== undefined ? a.outfit : a.gear;
  return {
    head: Math.max(0, Math.min(10, Number(a.head ?? (slotIndex % 11)) | 0)),
    suitColor: Math.max(0, Math.min(5, Number(a.suitColor ?? DEFAULT_SUIT_COLORS[slotIndex % 5]) | 0)),
    outfit: Math.max(0, Math.min(4, Number(outfitVal ?? (slotIndex % 5)) | 0)),
    expression: Math.max(0, Math.min(5, Number(a.expression ?? (slotIndex % 6)) | 0)),
    visorColor: Math.max(0, Math.min(4, Number(a.visorColor ?? (slotIndex % 5)) | 0)),
  };
}

function sanitizeName(raw, fallback) {
  const str = String(raw || '').trim().slice(0, 16);
  return str.length > 0 ? str : fallback;
}

class RoomManager {
  constructor() {
    this.rooms = new Map();
    this.clientToRoom = new Map(); // clientId -> roomCode
    this.sessions = new Map(); // sessionToken -> { clientId, roomCode }
    this.nextClientId = 1;
    this.nextBotId = 1;
    this.startedAt = Date.now();
    this.connectedSockets = new Set();

    // Fixed 30Hz authoritative tick loop across all active rooms
    this.tickInterval = setInterval(() => this.tickAll(1 / 30), 1000 / 30);
  }

  shutdown() {
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
  }

  getStats() {
    let totalHumans = 0;
    let activeMatches = 0;
    for (const room of this.rooms.values()) {
      if (room.phase !== 'lobby') activeMatches++;
      for (const m of room.members.values()) {
        if (!m.isBot && !m.disconnected) totalHumans++;
      }
    }
    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAt) / 1000),
      connectedClients: this.connectedSockets.size,
      activeRooms: this.rooms.size,
      activeMatches,
      playersInRooms: totalHumans,
      maxPlayersPerRoom: MAX_PLAYERS,
    };
  }

  registerClient(ws) {
    const clientId = `P${this.nextClientId++}`;
    const sessionToken = generateToken();
    ws._clientId = clientId;
    ws._sessionToken = sessionToken;
    this.connectedSockets.add(ws);
    this.send(ws, {
      type: 'welcome',
      clientId,
      sessionToken,
      maxPlayers: MAX_PLAYERS,
      reconnectGraceSeconds: RECONNECT_GRACE_SECONDS,
    });
    return clientId;
  }

  send(ws, payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload));
    }
  }

  broadcast(room, payload) {
    const raw = JSON.stringify(payload);
    for (const member of room.members.values()) {
      if (!member.isBot && !member.disconnected && member.ws && member.ws.readyState === 1) {
        member.ws.send(raw);
      }
    }
  }

  resumeSession(ws, msg) {
    const token = String(msg.sessionToken || '').trim();
    if (!token) {
      this.send(ws, { type: 'resume_failed', reason: 'NO_TOKEN' });
      return;
    }
    const record = this.sessions.get(token);
    if (!record) {
      this.send(ws, { type: 'resume_failed', reason: 'EXPIRED' });
      return;
    }
    const room = this.rooms.get(record.roomCode);
    if (!room) {
      this.sessions.delete(token);
      this.send(ws, { type: 'resume_failed', reason: 'ROOM_CLOSED' });
      return;
    }
    const member = room.members.get(record.clientId);
    if (!member) {
      this.sessions.delete(token);
      this.send(ws, { type: 'resume_failed', reason: 'NOT_IN_ROOM' });
      return;
    }

    // Rebind new WebSocket cleanly to existing member identity & slot
    if (member.ws && member.ws !== ws && member.ws.readyState === 1) {
      try {
        member.ws.close(4001, 'Replaced by resumed session');
      } catch {
        // ignore
      }
    }

    ws._clientId = member.id;
    ws._sessionToken = token;
    member.ws = ws;
    member.disconnected = false;
    member.disconnectTimer = 0;

    this.pushSystemChat(room, `${member.name} YENİDEN BAĞLANDI.`);
    this.send(ws, {
      type: 'session_resumed',
      code: room.code,
      selfId: member.id,
      sessionToken: token,
      phase: room.phase,
    });
    this.broadcastRoomState(room);

    // If match is actively running or in briefing, immediately resync live 3D arena state!
    if ((room.phase === 'briefing' || room.phase === 'playing') && room.sim) {
      const participants = [...room.members.values()]
        .sort((a, b) => a.slot - b.slot)
        .map((p) => ({
          id: p.id,
          slot: p.slot,
          name: p.name,
          isBot: p.isBot,
          avatar: p.avatar,
        }));
      this.send(ws, {
        type: 'sim_init',
        gameType: room.sim.gameType,
        round: room.currentRound,
        totalRounds: room.rules.totalRounds,
        briefingDuration: room.phase === 'briefing' ? Math.max(0.2, room.phaseTimer) : 0,
        snapshot: room.sim.getSnapshot(true),
        participants,
      });
      if (room.phase === 'playing') {
        this.send(ws, { type: 'sim_start', round: room.currentRound });
      }
    } else if (room.phase === 'match_end' && room.lastRoundResult) {
      this.send(ws, {
        type: 'match_end',
        round: room.currentRound,
        totalRounds: room.rules.totalRounds,
        result: room.lastRoundResult,
        scoreboard: this.buildScoreboard(room),
      });
    }
  }

  createRoom(ws, msg) {
    this.leaveCurrentRoom(ws, true);

    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const mode = ['original', 'custom', 'arcade'].includes(msg.mode) ? msg.mode : 'original';
    const room = {
      code,
      hostId: ws._clientId,
      phase: 'lobby', // lobby | briefing | playing | round_end | match_end
      mode,
      gameSelection: VALID_SELECTIONS.includes(msg.gameSelection) ? msg.gameSelection : 'rotation',
      rules: {
        totalRounds: 3,
        difficulty: mode === 'arcade' ? 'brutal' : 'normal',
        tileThreshold: mode === 'arcade' ? 7 : 9,
        shovePower: mode === 'arcade' ? 1.15 : 1.0,
        skipBriefing: mode === 'arcade',
      },
      currentRound: 0,
      phaseTimer: 0,
      members: new Map(),
      scores: new Map(),
      sim: null,
      chat: [],
      lastRoundResult: null,
    };

    const slot = 0;
    const member = {
      id: ws._clientId,
      ws,
      sessionToken: ws._sessionToken,
      slot,
      name: sanitizeName(msg.name, `ÖZNE-0${slot + 1}`),
      avatar: sanitizeAvatar(msg.avatar, slot),
      ready: true,
      isBot: false,
      disconnected: false,
      disconnectTimer: 0,
      joinedAt: Date.now(),
    };
    room.members.set(member.id, member);
    room.scores.set(member.id, 0);

    this.rooms.set(code, room);
    this.clientToRoom.set(member.id, code);
    this.sessions.set(member.sessionToken, { clientId: member.id, roomCode: code });

    const requestedBots = Math.max(0, Math.min(MAX_PLAYERS - 1, Number(msg.initialBots || 0) | 0));
    for (let i = 0; i < requestedBots; i++) {
      this.addBotInternal(room);
    }

    this.pushSystemChat(room, `ODA ${code} OLUŞTURULDU (6 HANELİ KOD). EN FAZLA 5 DENEY ÖZNESİ.`);
    this.send(ws, {
      type: 'room_joined',
      code,
      selfId: member.id,
      sessionToken: member.sessionToken,
    });
    this.broadcastRoomState(room);
  }

  joinRoom(ws, msg) {
    this.leaveCurrentRoom(ws, true);

    const code = normalizeRoomCode(msg.code);
    if (code.length !== 6) {
      this.send(ws, { type: 'error', message: 'ODA KODU 6 HANELİ OLMALIDIR (ÖR. 7K4M9P).' });
      return;
    }

    const room = this.rooms.get(code);
    if (!room) {
      this.send(ws, { type: 'error', message: `ODA BULUNAMADI: ${code}` });
      return;
    }
    if (room.phase !== 'lobby') {
      this.send(ws, { type: 'error', message: 'SİMÜLASYON DEVAM EDİYOR. LÜTFEN TURUN BİTMESİNİ BEKLEYİN.' });
      return;
    }

    // Evict one bot if full of bots so a human friend can always join!
    if (room.members.size >= MAX_PLAYERS) {
      const botToReplace = [...room.members.values()].reverse().find((m) => m.isBot);
      if (botToReplace) {
        room.members.delete(botToReplace.id);
        room.scores.delete(botToReplace.id);
        this.pushSystemChat(room, `YAPAY ÖZNE ${botToReplace.name} YENİ OYUNCU İÇİN ÇIKARILDI.`);
      } else {
        this.send(ws, { type: 'error', message: 'ODA DOLU (5/5 DENEY ÖZNESİ).' });
        return;
      }
    }

    const slot = this.findFreeSlot(room);
    const member = {
      id: ws._clientId,
      ws,
      sessionToken: ws._sessionToken,
      slot,
      name: sanitizeName(msg.name, `ÖZNE-0${slot + 1}`),
      avatar: sanitizeAvatar(msg.avatar, slot),
      ready: false,
      isBot: false,
      disconnected: false,
      disconnectTimer: 0,
      joinedAt: Date.now(),
    };
    room.members.set(member.id, member);
    room.scores.set(member.id, 0);
    this.clientToRoom.set(member.id, code);
    this.sessions.set(member.sessionToken, { clientId: member.id, roomCode: code });

    this.pushSystemChat(room, `${member.name} DENEY ODASINA BAĞLANDI.`);
    this.send(ws, {
      type: 'room_joined',
      code,
      selfId: member.id,
      sessionToken: member.sessionToken,
    });
    this.broadcastRoomState(room);
  }

  findFreeSlot(room) {
    const used = new Set([...room.members.values()].map((m) => m.slot));
    for (let i = 0; i < MAX_PLAYERS; i++) {
      if (!used.has(i)) return i;
    }
    return room.members.size;
  }

  addBotInternal(room) {
    if (room.members.size >= MAX_PLAYERS) return false;
    const slot = this.findFreeSlot(room);
    const botId = `BOT${this.nextBotId++}`;
    const botPresets = [
      { head: 1, suitColor: 0, outfit: 0, expression: 0, visorColor: 0 },
      { head: 5, suitColor: 1, outfit: 4, expression: 2, visorColor: 1 },
      { head: 3, suitColor: 2, outfit: 2, expression: 1, visorColor: 3 },
      { head: 2, suitColor: 3, outfit: 3, expression: 3, visorColor: 2 },
      { head: 6, suitColor: 4, outfit: 1, expression: 4, visorColor: 4 },
    ];
    const preset = botPresets[slot % botPresets.length];
    const member = {
      id: botId,
      ws: null,
      sessionToken: null,
      slot,
      name: BOT_NAMES[slot] || `DENEY-B0${slot + 1}`,
      avatar: sanitizeAvatar(preset, slot),
      ready: true,
      isBot: true,
      disconnected: false,
      disconnectTimer: 0,
      joinedAt: Date.now(),
    };
    room.members.set(botId, member);
    room.scores.set(botId, 0);
    return member;
  }

  handleMessage(ws, msg) {
    if (!msg || typeof msg.type !== 'string') return;
    const clientId = ws._clientId;

    if (msg.type === 'ping') {
      this.send(ws, { type: 'pong', t: msg.t });
      return;
    }
    if (msg.type === 'resume_session') {
      this.resumeSession(ws, msg);
      return;
    }
    if (msg.type === 'create_room') {
      this.createRoom(ws, msg);
      return;
    }
    if (msg.type === 'join_room') {
      this.joinRoom(ws, msg);
      return;
    }
    if (msg.type === 'leave_room') {
      this.leaveCurrentRoom(ws, true);
      this.send(ws, { type: 'room_left' });
      return;
    }

    const code = this.clientToRoom.get(clientId);
    const room = code ? this.rooms.get(code) : null;
    if (!room) return;

    const member = room.members.get(clientId);
    if (!member) return;

    switch (msg.type) {
      case 'update_profile': {
        member.name = sanitizeName(msg.name, member.name);
        member.avatar = sanitizeAvatar(msg.avatar, member.slot);
        this.broadcastRoomState(room);
        break;
      }
      case 'toggle_ready': {
        if (room.phase !== 'lobby') return;
        member.ready = typeof msg.ready === 'boolean' ? msg.ready : !member.ready;
        this.broadcastRoomState(room);
        break;
      }
      case 'chat': {
        const text = String(msg.text || '').trim().slice(0, 140);
        if (!text) return;
        const entry = {
          id: Date.now() + Math.random(),
          sender: member.name,
          slot: member.slot,
          text,
          system: false,
        };
        room.chat.push(entry);
        if (room.chat.length > 40) room.chat.shift();
        this.broadcast(room, { type: 'chat_message', entry });
        break;
      }
      case 'add_bot': {
        if (room.hostId !== clientId || room.phase !== 'lobby') return;
        const bot = this.addBotInternal(room);
        if (bot) {
          this.pushSystemChat(room, `YAPAY ÖZNE ${bot.name} KABİNE YERLEŞTİRİLDİ.`);
          this.broadcastRoomState(room);
        }
        break;
      }
      case 'remove_bot': {
        if (room.hostId !== clientId || room.phase !== 'lobby') return;
        const target = msg.botId
          ? room.members.get(msg.botId)
          : [...room.members.values()].reverse().find((m) => m.isBot);
        if (target && target.isBot) {
          room.members.delete(target.id);
          room.scores.delete(target.id);
          this.pushSystemChat(room, `YAPAY ÖZNE ${target.name} DEVRE DIŞI BIRAKILDI.`);
          this.broadcastRoomState(room);
        }
        break;
      }
      case 'kick_member': {
        if (room.hostId !== clientId || room.phase !== 'lobby') return;
        if (msg.targetId === clientId) return;
        const target = room.members.get(msg.targetId);
        if (!target) return;
        if (target.isBot) {
          room.members.delete(target.id);
          room.scores.delete(target.id);
          this.broadcastRoomState(room);
        } else {
          if (target.ws) {
            this.send(target.ws, { type: 'kicked', message: 'ODA YÖNETİCİSİ TARAFINDAN ÇIKARILDINIZ.' });
          }
          this.evictMemberFromRoom(room, target.id, 'ODA YÖNETİCİSİ TARAFINDAN ÇIKARILDI.');
        }
        break;
      }
      case 'update_rules': {
        if (room.hostId !== clientId || room.phase !== 'lobby') return;
        if (VALID_SELECTIONS.includes(msg.gameSelection)) {
          room.gameSelection = msg.gameSelection;
        }
        if (['original', 'custom', 'arcade'].includes(msg.mode)) {
          room.mode = msg.mode;
          if (msg.mode === 'original') {
            room.rules = { totalRounds: 3, difficulty: 'normal', tileThreshold: 9, shovePower: 1.0, skipBriefing: false };
          } else if (msg.mode === 'arcade') {
            room.rules = { totalRounds: 3, difficulty: 'brutal', tileThreshold: 7, shovePower: 1.15, skipBriefing: true };
          }
        }
        if (msg.rules && typeof msg.rules === 'object') {
          if (msg.rules.totalRounds !== undefined) {
            room.rules.totalRounds = Math.max(1, Math.min(7, Number(msg.rules.totalRounds) | 0));
          }
          if (msg.rules.difficulty === 'normal' || msg.rules.difficulty === 'brutal') {
            room.rules.difficulty = msg.rules.difficulty;
          }
          if (msg.rules.tileThreshold !== undefined) {
            room.rules.tileThreshold = Math.max(0, Math.min(18, Number(msg.rules.tileThreshold) | 0));
          }
          if (msg.rules.shovePower !== undefined) {
            room.rules.shovePower = Math.max(0.6, Math.min(1.8, Number(msg.rules.shovePower)));
          }
          if (msg.rules.skipBriefing !== undefined) {
            room.rules.skipBriefing = !!msg.rules.skipBriefing;
          }
        }
        this.broadcastRoomState(room);
        break;
      }
      case 'start_match': {
        if (room.hostId !== clientId || room.phase !== 'lobby') return;
        if (room.members.size < 2) {
          this.send(ws, {
            type: 'error',
            message: 'EN AZ 2 ÖZNE GEREKLİ. TEK BAŞINA TEST İÇİN "+ BOT EKLE" KULLANIN.',
          });
          return;
        }
        const unready = [...room.members.values()].filter(
          (m) => !m.isBot && !m.ready && m.id !== room.hostId && !m.disconnected
        );
        if (unready.length > 0) {
          this.send(ws, {
            type: 'error',
            message: `HAZIR OLMAYAN ÖZNELER VAR: ${unready.map((u) => u.name).join(', ')}`,
          });
          return;
        }
        this.startMatch(room);
        break;
      }
      case 'return_to_lobby': {
        if (room.hostId !== clientId) return;
        this.resetRoomToLobby(room);
        break;
      }
      case 'play_again': {
        if (room.hostId !== clientId) return;
        if (room.phase === 'match_end') {
          this.startMatch(room);
        }
        break;
      }
      case 'input': {
        if (room.phase === 'playing' && room.sim) {
          room.sim.setInput(clientId, msg);
        }
        break;
      }
      default:
        break;
    }
  }

  startMatch(room) {
    room.currentRound = 0;
    room.lastRoundResult = null;
    for (const id of room.members.keys()) {
      room.scores.set(id, 0);
    }
    this.startNextRound(room);
  }

  startNextRound(room) {
    room.currentRound += 1;
    const participants = [...room.members.values()].sort((a, b) => a.slot - b.slot);
    const gameType =
      room.gameSelection === 'rotation'
        ? MINIGAME_ROTATION[(room.currentRound - 1) % MINIGAME_ROTATION.length]
        : room.gameSelection;

    const onEv = (ev) => this.handleSimEvent(room, ev);
    if (gameType === 'moving_platforms') {
      room.sim = new MovingPlatformsSim(participants, room.rules, onEv);
    } else if (gameType === 'hot_bomb') {
      room.sim = new HotBombSim(participants, room.rules, onEv);
    } else if (gameType === 'weapon_rain') {
      room.sim = new WeaponRainSim(participants, room.rules, onEv);
    } else if (gameType === 'deadly_ricochet') {
      room.sim = new DeadlyRicochetSim(participants, room.rules, onEv);
    } else if (gameType === 'maze_survival') {
      room.sim = new MazeSurvivalSim(participants, room.rules, onEv);
    } else if (gameType === 'laser_arena') {
      room.sim = new LaserArenaSim(participants, room.rules, onEv);
    } else {
      room.sim = new StableFootingSim(participants, room.rules, onEv);
    }

    if (room.rules.skipBriefing) {
      room.phase = 'briefing';
      room.phaseTimer = 2.6;
    } else {
      room.phase = 'briefing';
      room.phaseTimer = room.currentRound === 1 ? 5.2 : 3.4;
    }

    this.broadcastRoomState(room);
    this.broadcast(room, {
      type: 'sim_init',
      gameType,
      round: room.currentRound,
      totalRounds: room.rules.totalRounds,
      briefingDuration: room.phaseTimer,
      snapshot: room.sim.getSnapshot(true),
      participants: participants.map((p) => ({
        id: p.id,
        slot: p.slot,
        name: p.name,
        isBot: p.isBot,
        avatar: p.avatar,
      })),
    });
  }

  handleSimEvent(room, ev) {
    if (ev.type === 'round_end') {
      room.lastRoundResult = ev.result;
      for (const s of ev.result.standings) {
        room.scores.set(s.id, (room.scores.get(s.id) || 0) + s.roundPoints);
      }

      const scoreboard = this.buildScoreboard(room);
      if (room.currentRound >= room.rules.totalRounds) {
        room.phase = 'match_end';
        room.phaseTimer = 0;
        this.broadcast(room, {
          type: 'match_end',
          round: room.currentRound,
          totalRounds: room.rules.totalRounds,
          result: ev.result,
          scoreboard,
        });
      } else {
        room.phase = 'round_end';
        room.phaseTimer = 5.8;
        this.broadcast(room, {
          type: 'round_end',
          round: room.currentRound,
          totalRounds: room.rules.totalRounds,
          nextRoundIn: room.phaseTimer,
          result: ev.result,
          scoreboard,
        });
      }
      this.broadcastRoomState(room);
      return;
    }

    this.broadcast(room, { type: 'sim_event', event: ev });
  }

  buildScoreboard(room) {
    return [...room.members.values()]
      .map((m) => ({
        id: m.id,
        slot: m.slot,
        name: m.name,
        isBot: m.isBot,
        avatar: m.avatar,
        score: room.scores.get(m.id) || 0,
      }))
      .sort((a, b) => b.score - a.score);
  }

  resetRoomToLobby(room) {
    room.phase = 'lobby';
    room.sim = null;
    room.currentRound = 0;
    room.phaseTimer = 0;
    for (const m of room.members.values()) {
      m.ready = m.isBot || m.id === room.hostId;
    }
    this.broadcastRoomState(room);
  }

  tickAll(dt) {
    for (const room of [...this.rooms.values()]) {
      // Tick reconnect grace countdowns for disconnected human players
      let stateChanged = false;
      for (const m of [...room.members.values()]) {
        if (!m.isBot && m.disconnected) {
          const prevSec = Math.ceil(m.disconnectTimer);
          m.disconnectTimer -= dt;
          if (m.disconnectTimer <= 0) {
            this.evictMemberFromRoom(room, m.id, 'YENİDEN BAĞLANMA SÜRESİ DOLDU.');
            if (!this.rooms.has(room.code)) break;
          } else if (Math.ceil(m.disconnectTimer) !== prevSec) {
            stateChanged = true;
          }
        }
      }
      if (!this.rooms.has(room.code)) continue;
      if (stateChanged && room.phase === 'lobby') {
        this.broadcastRoomState(room);
      }

      if (room.phase === 'briefing') {
        room.phaseTimer -= dt;
        if (room.phaseTimer <= 0) {
          room.phase = 'playing';
          this.broadcast(room, { type: 'sim_start', round: room.currentRound });
          this.broadcastRoomState(room);
        }
      } else if (room.phase === 'playing' && room.sim) {
        room.sim.step(dt);
        this.broadcast(room, { type: 'sim_state', snapshot: room.sim.getSnapshot() });
      } else if (room.phase === 'round_end') {
        room.phaseTimer -= dt;
        if (room.phaseTimer <= 0) {
          this.startNextRound(room);
        }
      }
    }
  }

  pushSystemChat(room, text) {
    const entry = {
      id: Date.now() + Math.random(),
      sender: 'SİSTEM',
      slot: -1,
      text,
      system: true,
    };
    room.chat.push(entry);
    if (room.chat.length > 40) room.chat.shift();
    this.broadcast(room, { type: 'chat_message', entry });
  }

  broadcastRoomState(room) {
    const members = [...room.members.values()]
      .sort((a, b) => a.slot - b.slot)
      .map((m) => ({
        id: m.id,
        slot: m.slot,
        name: m.name,
        avatar: m.avatar,
        ready: m.ready,
        isBot: m.isBot,
        isHost: m.id === room.hostId,
        disconnected: !!m.disconnected,
        reconnectRemaining: m.disconnected ? Math.ceil(Math.max(0, m.disconnectTimer)) : 0,
        score: room.scores.get(m.id) || 0,
      }));

    this.broadcast(room, {
      type: 'room_state',
      room: {
        code: room.code,
        hostId: room.hostId,
        phase: room.phase,
        mode: room.mode,
        gameSelection: room.gameSelection,
        rules: room.rules,
        currentRound: room.currentRound,
        maxPlayers: MAX_PLAYERS,
        members,
        chat: room.chat.slice(-20),
      },
    });
  }

  evictMemberFromRoom(room, memberId, reasonText) {
    const departing = room.members.get(memberId);
    if (!departing) return;

    this.clientToRoom.delete(memberId);
    if (departing.sessionToken) this.sessions.delete(departing.sessionToken);

    room.members.delete(memberId);
    room.scores.delete(memberId);

    if (room.sim && room.sim.players && room.sim.players.has(memberId)) {
      const sp = room.sim.players.get(memberId);
      if (sp.alive && typeof room.sim.eliminatePlayer === 'function') {
        room.sim.eliminatePlayer(sp);
      } else if (sp.alive) {
        sp.alive = false;
      }
    }

    const humansLeft = [...room.members.values()].filter((m) => !m.isBot);
    if (humansLeft.length === 0) {
      this.rooms.delete(room.code);
      return;
    }

    if (room.hostId === memberId) {
      const onlineHuman = humansLeft.find((h) => !h.disconnected) || humansLeft[0];
      room.hostId = onlineHuman.id;
      onlineHuman.ready = true;
      this.pushSystemChat(room, `${onlineHuman.name} YENİ ODA YÖNETİCİSİ ATANDI.`);
    }

    if (reasonText) {
      this.pushSystemChat(room, `${departing.name} ${reasonText}`);
    }
    this.broadcastRoomState(room);
  }

  leaveCurrentRoom(ws, immediate = true) {
    const clientId = ws._clientId;
    const code = this.clientToRoom.get(clientId);
    if (!code) return;

    const room = this.rooms.get(code);
    if (!room) {
      this.clientToRoom.delete(clientId);
      return;
    }

    const member = room.members.get(clientId);
    if (!member) {
      this.clientToRoom.delete(clientId);
      return;
    }

    if (immediate) {
      this.evictMemberFromRoom(room, clientId, 'ODADAN AYRILDI.');
      return;
    }

    // Unexpected network drop -> keep slot & session alive for RECONNECT_GRACE_SECONDS!
    member.disconnected = true;
    member.disconnectTimer = RECONNECT_GRACE_SECONDS;
    member.ws = null;

    // Clear movement inputs so disconnected character stops safely in place
    if (room.sim && room.sim.players && room.sim.players.has(clientId)) {
      const sp = room.sim.players.get(clientId);
      sp.input.moveX = 0;
      sp.input.moveZ = 0;
      sp.input.jump = false;
      sp.input.shove = false;
      sp.input.dash = false;
    }

    // If host disconnected and another online human exists in lobby, notify everyone
    this.pushSystemChat(
      room,
      `${member.name} BAĞLANTISI KOPTU (${RECONNECT_GRACE_SECONDS}s YENİDEN BAĞLANMA BEKLENİYOR).`
    );
    this.broadcastRoomState(room);
  }

  handleDisconnect(ws) {
    this.connectedSockets.delete(ws);
    // Only mark disconnected if this ws is still the active socket for that member
    const code = this.clientToRoom.get(ws._clientId);
    const room = code ? this.rooms.get(code) : null;
    const member = room ? room.members.get(ws._clientId) : null;
    if (member && member.ws && member.ws !== ws) {
      return; // Already replaced by a resumed session!
    }
    this.leaveCurrentRoom(ws, false);
  }
}

module.exports = { RoomManager, RECONNECT_GRACE_SECONDS, generateRoomCode, normalizeRoomCode };
