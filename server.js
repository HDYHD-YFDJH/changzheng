import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import crypto from 'node:crypto';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.PORT || 8080);
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const rooms = new Map();
const MAX_MESSAGE = 1_000_000;
const id = () => crypto.randomBytes(6).toString('hex');
const cleanCode = v => String(v || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
const send = (ws, data) => { if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const fail = (ws, code, message) => send(ws, { type: 'error', code, message });
const roomOf = ws => ws.roomCode ? rooms.get(ws.roomCode) : null;
const leave = ws => {
  const room = roomOf(ws);
  if (!room) return;
  if (ws.role === 'host') {
    for (const guest of room.clients.values()) send(guest.ws, { type: 'host-left' });
    rooms.delete(room.code);
  } else {
    room.clients.delete(ws.clientId);
    send(room.host, { type: 'client-left', clientId: ws.clientId });
  }
  ws.roomCode = null;
};
const turnConfig = () => ({
  ident: process.env.XIRSYS_IDENT || '',
  secret: process.env.XIRSYS_SECRET || '',
  channel: process.env.XIRSYS_CHANNEL || 'touchstream'
});
const getTurnCredentials = async () => {
  const cfg = turnConfig();
  if (!cfg.ident || !cfg.secret) throw new Error('Xirsys credentials are not configured');
  const auth = Buffer.from(cfg.ident + ':' + cfg.secret).toString('base64');
  const endpoint = 'https://global.xirsys.net/_turn/' + encodeURIComponent(cfg.channel) + '?webrtc=1&expire=21600';
  const response = await fetch(endpoint, {
    method: 'PUT',
    headers: { authorization: 'Basic ' + auth, 'content-type': 'application/json' },
    body: '{}'
  });
  const data = await response.json();
  if (!response.ok || data?.s !== 'ok' || !Array.isArray(data?.v?.iceServers)) {
    throw new Error('Xirsys credential request failed');
  }
  return data.v.iceServers;
};
const server = http.createServer(async (req, res) => {
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  if (req.method === 'GET' && (pathname === '/' || pathname === '/touch-stream.html')) {
    const file = pathname === '/' ? path.join(ROOT, 'touch-stream.html') : path.join(ROOT, 'touch-stream.html');
    if (fs.existsSync(file)) {
      res.writeHead(200, {'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store'});
      fs.createReadStream(file).pipe(res);
      return;
    }
  }
  if (req.method === 'GET' && req.url?.split('?')[0] === '/turn-credentials') {
    res.setHeader('access-control-allow-origin', 'https://hdyhd-yfdjh.github.io');
    res.setHeader('cache-control', 'no-store');
    try {
      const iceServers = await getTurnCredentials();
      res.writeHead(200, {'content-type': 'application/json'});
      res.end(JSON.stringify({iceServers}));
    } catch (error) {
      res.writeHead(503, {'content-type': 'application/json'});
      res.end(JSON.stringify({error: 'turn_unavailable'}));
    }
    return;
  }
  if (req.method === 'GET' && req.url?.split('?')[0] === '/lan-info') {
    const addresses = [];
    for (const entries of Object.values(os.networkInterfaces())) {
      for (const item of entries || []) {
        if (item.family === 'IPv4' && !item.internal) addresses.push(item.address);
      }
    }
    res.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'});
    res.end(JSON.stringify({addresses}));
    return;
  }
  if (req.method === 'GET' && req.url?.split('?')[0] === '/health') {
    res.writeHead(200, {'content-type': 'application/json', 'cache-control': 'no-store'});
    res.end(JSON.stringify({ok: true, rooms: rooms.size}));
    return;
  }
  res.writeHead(404, {'content-type': 'text/plain'});
  res.end('Touch Stream signaling server');
});
const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE });
server.on('upgrade', (req, socket, head) => {
  if ((req.url || '').split('?')[0] !== '/ws') { socket.destroy(); return; }
  wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
});
wss.on('connection', ws => {
  ws.isAlive = true; ws.role = null; ws.roomCode = null; ws.clientId = null;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', raw => {
    if (raw.length > MAX_MESSAGE) return fail(ws, 'too_large', 'message too large');
    let m; try { m = JSON.parse(raw.toString()); } catch { return fail(ws, 'bad_json', 'invalid JSON'); }
    if (!m || typeof m.type !== 'string') return fail(ws, 'bad_message', 'type required');
    if (m.type === 'create') {
      if (ws.role || ws.roomCode) return fail(ws, 'already_joined', 'already in a room');
      const code = cleanCode(m.code);
      if (code.length < 4) return fail(ws, 'bad_code', 'room code must be 4-12 letters/numbers');
      if (rooms.has(code)) return fail(ws, 'taken', 'room code already exists');
      ws.role = 'host'; ws.roomCode = code;
      rooms.set(code, {code, host: ws, clients: new Map()});
      return send(ws, {type: 'created', code});
    }
    if (m.type === 'join') {
      if (ws.role || ws.roomCode) return fail(ws, 'already_joined', 'already in a room');
      const code = cleanCode(m.code); const room = rooms.get(code);
      if (!room) return fail(ws, 'not_found', 'room not found');
      ws.role = 'guest'; ws.roomCode = code; ws.clientId = id();
      // Joining by a valid room code is the authorization step.  Accept the
      // guest immediately so the host does not need to approve a request.
      room.clients.set(ws.clientId, {ws, accepted: true});
      send(ws, {type: 'accepted', clientId: ws.clientId});
      return send(room.host, {type: 'join-request', clientId: ws.clientId});
    }
    const room = roomOf(ws);
    if (!room) return fail(ws, 'not_joined', 'join or create a room first');
    if (m.type === 'accept' || m.type === 'reject') {
      if (ws.role !== 'host') return fail(ws, 'forbidden', 'host only');
      const clientId = String(m.clientId || ''); const guest = room.clients.get(clientId);
      if (!guest) return fail(ws, 'not_found', 'client not found');
      if (m.type === 'accept') { guest.accepted = true; send(guest.ws, {type: 'accepted', clientId}); }
      else { send(guest.ws, {type: 'rejected'}); room.clients.delete(clientId); }
      return;
    }
    if (m.type === 'signal') {
      const data = m.data;
      if (ws.role === 'host') {
        const guest = room.clients.get(String(m.to || ''));
        if (!guest || !guest.accepted) return fail(ws, 'not_allowed', 'client not accepted');
        return send(guest.ws, {type: 'signal', from: 'host', data});
      }
      if (ws.role === 'guest' && m.to === 'host') return send(room.host, {type: 'signal', from: ws.clientId, data});
      return fail(ws, 'bad_target', 'invalid signaling target');
    }
    if (m.type === 'leave') { leave(ws); return ws.close(1000, 'left'); }
    fail(ws, 'unknown_type', 'unknown message type');
  });
  ws.on('close', () => leave(ws));
  ws.on('error', () => leave(ws));
});
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); }
}, 25_000);
server.on('close', () => clearInterval(heartbeat));
server.listen(PORT, '0.0.0.0', () => console.log(`Touch Stream signaling listening on ${PORT}`));
