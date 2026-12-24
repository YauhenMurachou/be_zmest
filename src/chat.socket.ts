import { Server } from 'node:http';
import { Express } from 'express';
import { VerifyClientCallbackSync, WebSocket, WebSocketServer } from 'ws';
import {
  ChatMessage,
  chatHistoryLimit,
  consumeChatTicket,
  getChatHistory,
  subscribeToChat,
} from './services/chat.service';

const startStream = (socket: WebSocket): void => {
  const deadline = setTimeout(() => socket.close(1008), 10_000);
  socket.on('error', () => socket.terminate());
  socket.once('close', () => clearTimeout(deadline));

  socket.once('message', async (data, binary) => {
    const expiresAt = binary ? undefined : consumeChatTicket(data.toString());
    if (!expiresAt || expiresAt <= Date.now()) {
      socket.close(1008);
      return;
    }

    // Subscribe before reading the snapshot so a concurrent send cannot get lost.
    let pending: ChatMessage[] | undefined = [];
    const unsubscribe = subscribeToChat(message => {
      if (pending) {
        pending.push(message);
      } else if (socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: 'message', message }));
      }
    });
    const expiry = setTimeout(
      () => socket.close(1008),
      Math.min(expiresAt - Date.now(), 2_147_483_647),
    );
    socket.once('close', () => {
      unsubscribe();
      clearTimeout(expiry);
    });
    socket.on('message', () => socket.close(1008));

    try {
      const history = await getChatHistory();
      if (socket.readyState !== WebSocket.OPEN) {
        return;
      }

      const byId = new Map([...history, ...pending].map(message => [message.id, message]));
      const messages = [...byId.values()].sort((a, b) => a.id - b.id).slice(-chatHistoryLimit);
      socket.send(JSON.stringify({ type: 'history', messages }));
      pending = undefined;
      clearTimeout(deadline);
    } catch {
      socket.close(1011);
    }
  });
};

export const attachChatSocket = (server: Server, app: Express): void => {
  const trustProxy: (ip: string, index: number) => boolean = app.get('trust proxy fn');
  const verifyClient: VerifyClientCallbackSync = ({ origin, secure, req }) => {
    const frontend = process.env.FRONTEND_URL;
    if (frontend && frontend !== '*' && origin !== frontend) {
      return false;
    }
    if (process.env.NODE_ENV !== 'production' || secure) {
      return true;
    }
    // Upgrade requests bypass Express middleware. Apply the same proxy trust boundary.
    const ip = req.socket.remoteAddress;
    return !!ip && trustProxy(ip, 0) && req.headers['x-forwarded-proto'] === 'https';
  };
  const sockets = new WebSocketServer({
    server,
    path: '/api/chat',
    maxPayload: 128,
    verifyClient,
  });
  const awaitingPong = new Set<WebSocket>();
  sockets.on('connection', socket => {
    socket.on('pong', () => awaitingPong.delete(socket));
    socket.once('close', () => awaitingPong.delete(socket));
    startStream(socket);
  });
  const heartbeat = setInterval(() => {
    for (const socket of sockets.clients) {
      if (awaitingPong.has(socket)) {
        socket.terminate();
      } else if (socket.readyState === WebSocket.OPEN) {
        awaitingPong.add(socket);
        socket.ping();
      }
    }
  }, 25_000).unref();
  server.once('close', () => clearInterval(heartbeat));
};
