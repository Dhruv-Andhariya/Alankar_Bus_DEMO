import type { Server as HttpServer } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';

interface ClientMeta {
  ws: WebSocket;
  tripId: string | null;
}

const rooms = new Map<string, Set<WebSocket>>();
const clients = new Map<WebSocket, ClientMeta>();

let wss: WebSocketServer | null = null;

export function initWebSocketServer(server: HttpServer) {
  if (wss) return wss;

  wss = new WebSocketServer({ server, path: '/ws/seats' });

  wss.on('connection', (ws) => {
    clients.set(ws, { ws, tripId: null });

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as { type?: string; tripId?: string };
        if (msg.type === 'join' && typeof msg.tripId === 'string' && msg.tripId.length > 0) {
          const meta = clients.get(ws);
          if (meta?.tripId && meta.tripId !== msg.tripId) {
            rooms.get(meta.tripId)?.delete(ws);
          }
          if (meta) meta.tripId = msg.tripId;
          let set = rooms.get(msg.tripId);
          if (!set) {
            set = new Set();
            rooms.set(msg.tripId, set);
          }
          set.add(ws);
          ws.send(JSON.stringify({ type: 'joined', tripId: msg.tripId }));
        } else if (msg.type === 'ping') {
          ws.send(JSON.stringify({ type: 'pong', ts: Date.now() }));
        }
      } catch {
        // Ignore malformed client messages
      }
    });

    ws.on('close', () => {
      const meta = clients.get(ws);
      if (meta?.tripId) {
        const set = rooms.get(meta.tripId);
        if (set) {
          set.delete(ws);
          if (set.size === 0) rooms.delete(meta.tripId);
        }
      }
      clients.delete(ws);
    });
  });

  return wss;
}

export function broadcastTripUpdate(
  tripId: string,
  event: {
    type: 'seat:locked' | 'seat:released' | 'seat:booked' | 'trip:updated';
    seatIds?: string[];
    expiresAt?: string | null;
    sessionKeyHash?: string;
    ts?: number;
  },
) {
  const set = rooms.get(tripId);
  if (!set || set.size === 0) return;

  const payload = JSON.stringify({
    ...event,
    tripId,
    ts: event.ts ?? Date.now(),
  });

  for (const ws of set) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}
