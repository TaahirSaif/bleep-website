// WebSocket at /api/live. Sends one small message each time the index moves. It ignores anything sent to it.
import { WebSocketServer } from 'ws';

const MAX_CLIENTS = 1000, MAX_PER_VISITOR = 20;

export function attachLive(server, { head, allow = () => true, ip = (req) => req.socket.remoteAddress }, everyMs = 1000) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 }), visitors = new Map();
  let last = '';
  server.on('upgrade', (req, socket, header) => {
    const refuse = (line) => socket.end(`HTTP/1.1 ${line}\r\nConnection: close\r\n\r\n`);
    if (new URL(req.url, 'http://x').pathname !== '/api/live') return refuse('404 Not Found');
    const who = ip(req);
    if (!allow(req)) return refuse('403 Forbidden');
    if (wss.clients.size >= MAX_CLIENTS || (visitors.get(who) || 0) >= MAX_PER_VISITOR) return refuse('429 Too Many Requests');
    wss.handleUpgrade(req, socket, header, (ws) => {
      visitors.set(who, (visitors.get(who) || 0) + 1);
      ws.alive = true; ws.on('pong', () => { ws.alive = true; }); ws.on('error', () => ws.terminate());
      ws.on('close', () => { const n = visitors.get(who) - 1; n > 0 ? visitors.set(who, n) : visitors.delete(who); });
      if (last) ws.send(last);
    });
  });
  const poll = setInterval(async () => {
    if (!wss.clients.size) { last = ''; return; }
    try { const now = JSON.stringify(await head()); if (now !== last) { last = now; for (const ws of wss.clients) if (ws.readyState === 1) ws.send(now); } } catch { /* the database is away for a moment */ }
  }, everyMs);
  const ping = setInterval(() => { for (const ws of wss.clients) { if (!ws.alive) ws.terminate(); else { ws.alive = false; ws.ping(); } } }, 30_000);
  poll.unref(); ping.unref();
  return () => { clearInterval(poll); clearInterval(ping); for (const ws of wss.clients) ws.terminate(); };
}
