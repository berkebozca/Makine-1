// MAKİNE PARTİSİ — Authoritative Internet (WAN) + Local Multiplayer Server
const http = require('http');
const os = require('os');
const path = require('path');
const express = require('express');
const { WebSocketServer } = require('ws');
const { RoomManager } = require('./RoomManager');

function getLanAddresses() {
  const nets = os.networkInterfaces();
  const list = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        list.push({ name, address: net.address });
      }
    }
  }
  return list;
}

function createGameServer(options = {}) {
  const host = options.host || process.env.HOST || '0.0.0.0';
  const port = Number(options.port ?? process.env.PORT ?? 3000);
  const corsOrigin = options.corsOrigin || process.env.CORS_ORIGIN || '*';
  const silent = !!options.silent;

  const app = express();

  // CORS headers so Electron desktop clients & external web clients can query /health and /api/*
  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', corsOrigin);
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  const publicDir = path.join(__dirname, '..', 'public');
  const threeBuildDir = path.join(__dirname, '..', 'node_modules', 'three', 'build');
  const threeJsmDir = path.join(__dirname, '..', 'node_modules', 'three', 'examples', 'jsm');

  app.use('/vendor/three', express.static(threeBuildDir));
  app.use('/vendor/three-jsm', express.static(threeJsmDir));
  app.use(express.static(publicDir));

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server });
  const roomManager = new RoomManager();

  // Cloud health check endpoint (Render, Fly.io, Railway, Docker)
  app.get('/health', (_req, res) => {
    res.status(200).json({ ok: true, service: 'makine-partisi', ...roomManager.getStats() });
  });

  app.get('/api/status', (_req, res) => {
    res.json({ ok: true, ...roomManager.getStats() });
  });

  app.get('/api/network-info', (_req, res) => {
    const addr = server.address();
    res.json({
      port: typeof addr === 'object' && addr ? addr.port : port,
      lanAddresses: getLanAddresses(),
    });
  });

  // WebSocket reverse-proxy keepalive heartbeat (20s) to prevent Render/Fly/Cloudflare idle drops
  const heartbeatInterval = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws._isAlive === false) {
        try {
          ws.terminate();
        } catch {
          // ignore
        }
        continue;
      }
      ws._isAlive = false;
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
  }, 20000);

  wss.on('connection', (ws) => {
    ws._isAlive = true;
    ws.on('pong', () => {
      ws._isAlive = true;
    });

    roomManager.registerClient(ws);

    ws.on('message', (raw) => {
      ws._isAlive = true;
      try {
        const msg = JSON.parse(raw.toString());
        roomManager.handleMessage(ws, msg);
      } catch {
        // Ignore malformed payloads
      }
    });

    ws.on('close', () => {
      roomManager.handleDisconnect(ws);
    });
  });

  function close() {
    clearInterval(heartbeatInterval);
    roomManager.shutdown();
    return new Promise((resolve) => {
      wss.close(() => server.close(() => resolve()));
    });
  }

  function listen() {
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        const addr = server.address();
        const actualPort = typeof addr === 'object' && addr ? addr.port : port;
        if (!silent) {
          console.log('\n=======================================================');
          console.log('  MAKİNE PARTİSİ // 5 KİŞİLİK MULTIPLAYER SUNUCU AKTİF');
          console.log('=======================================================');
          console.log(`  Yerel Adres  : http://localhost:${actualPort}`);
          console.log(`  Sağlık Testi : http://localhost:${actualPort}/health`);
          const lans = getLanAddresses();
          if (lans.length > 0) {
            console.log('  Ağ (LAN/VPN) Adresleri:');
            for (const item of lans) {
              console.log(`    -> http://${item.address}:${actualPort}  (${item.name})`);
            }
          }
          console.log('=======================================================\n');
        }
        resolve({ port: actualPort, server, wss, roomManager, close });
      });
    });
  }

  return { app, server, wss, roomManager, listen, close };
}

if (require.main === module) {
  const instance = createGameServer();
  instance.listen().catch((err) => {
    console.error('Sunucu başlatılamadı:', err);
    process.exit(1);
  });
}

module.exports = { createGameServer, getLanAddresses };
