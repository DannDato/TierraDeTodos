import { getAdminAccess } from '../middlewares/adminAccess.js';
import { WebSocket, WebSocketServer } from 'ws';
import { verifyToken } from '../middlewares/verifyToken.js';

const subscriptions = new Map();
const reportSubscribers = new Set();
const policeTypes = new Set(['REPORTE', 'REPORTE_ROBO']);

function send(socket, event) {
  if (socket.readyState === WebSocket.OPEN) socket.send(event, () => {});
}

export function notifyTicketChanged(ticket) {
  const peers = new Set(subscriptions.get(Number(ticket.userId)));
  for (const socket of reportSubscribers) {
    if (socket.reportAccess === 'all' || policeTypes.has(ticket.typeKey)) peers.add(socket);
  }
  for (const socket of peers) send(socket, 'tickets-changed');
}

export function notifyInboxChanged(userIds) {
  for (const userId of userIds) {
    for (const socket of subscriptions.get(Number(userId)) ?? []) send(socket, 'notifications-changed');
  }
}

export function notifyTicketReply(userId, ticketId) {
  const event = JSON.stringify({ type: 'ticket-reply', ticketId });
  for (const socket of subscriptions.get(Number(userId)) ?? []) send(socket, event);
}

export function notifyTicketRead(userId) {
  for (const socket of subscriptions.get(Number(userId)) ?? []) send(socket, 'tickets-read');
}

function isAllowedOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  if (origin === process.env.FRONTEND_URL) return true;
  if (!URL.canParse(origin)) return false;
  const address = new URL(origin);
  return ['http:', 'https:'].includes(address.protocol) && address.host === request.headers.host;
}

export function notifyLauncherSession(userId) {
  for (const socket of subscriptions.get(Number(userId)) ?? []) {
    if (socket.browserClient) {
      reportSubscribers.delete(socket);
      if (socket.readyState === WebSocket.OPEN) socket.close(4000, 'Session changed');
    } else {
      send(socket, 'refresh');
    }
  }
}

export function notifyRevokedSessions(userId, sessionIds) {
  const selected = sessionIds && new Set(sessionIds.map(Number));
  for (const socket of subscriptions.get(Number(userId)) ?? []) {
    if (selected && !selected.has(socket.sessionId)) continue;
    reportSubscribers.delete(socket);
    if (socket.readyState === WebSocket.OPEN) socket.close(4001, 'Session revoked');
  }
}

export function attachLauncherSessions(server, path) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 4096 });

  server.on('upgrade', (request, socket, head) => {
    if (request.url !== path || !isAllowedOrigin(request)) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      return;
    }
    sockets.handleUpgrade(request, socket, head, connection => sockets.emit('connection', connection, request));
  });

  sockets.on('connection', (socket, upgradeRequest) => {
    socket.browserClient = Boolean(upgradeRequest.headers.origin);
    let userId;
    let expiry;
    const deadline = setTimeout(() => socket.terminate(), 5000);
    socket.isAlive = true;
    socket.on('pong', () => { socket.isAlive = true; });
    socket.on('error', () => socket.terminate());
    socket.on('close', () => {
      clearTimeout(deadline);
      clearTimeout(expiry);
      reportSubscribers.delete(socket);
      const peers = subscriptions.get(userId);
      peers?.delete(socket);
      if (peers?.size === 0) subscriptions.delete(userId);
    });

    socket.once('message', (message, binary) => {
      if (binary) return socket.close(1008);
      const token = message.toString();
      if (!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) return socket.close(1008);
      const request = { headers: { authorization: 'Bearer ' + token }, logAction: () => {} };
      const response = { status: () => ({ json: () => socket.close(4001, 'Session invalid') }) };

      void verifyToken(request, response, () => {
        if (socket.readyState !== WebSocket.OPEN) return;
        clearTimeout(deadline);
        userId = Number(request.user.id);
        socket.sessionId = Number(request.session.id);
        const peers = subscriptions.get(userId) ?? new Set();
        peers.add(socket);
        subscriptions.set(userId, peers);
        const permissions = request.user.permissions;
        if (getAdminAccess(request.user).routes.reports && (permissions.includes('tickets.view') || permissions.includes('tickets.manage'))) {
          socket.reportAccess = 'all';
        } else if (getAdminAccess(request.user).routes.reports && permissions.includes('tickets.police')) {
          socket.reportAccess = 'police';
        }
        if (socket.browserClient && socket.reportAccess) reportSubscribers.add(socket);
        const remaining = new Date(request.session.expiresAt).getTime() - Date.now();
        expiry = setTimeout(() => socket.close(4001, 'Session expired'), Math.min(Math.max(remaining, 0), 2_147_483_647));
        socket.send('ready', () => {});
      });
    });
  });

  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (!socket.isAlive) {
        socket.terminate();
        continue;
      }
      socket.isAlive = false;
      socket.ping(() => {});
    }
  }, 25_000);
  heartbeat.unref();
  server.on('close', () => clearInterval(heartbeat));
}
