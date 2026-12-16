import { Server } from "socket.io";

import { getSafeUserById } from "../services/auth.service.js";
import { verifyAccessToken } from "../utils/jwt.js";
import { authorizeSession } from '../services/authSession.service.js';

let socketServer = null;

function privateUserRoom(userId) {
  return `user:${userId}`;
}

function handshakeToken(socket) {
  const authToken = socket.handshake.auth?.token;

  if (typeof authToken === "string" && authToken.trim()) {
    return authToken.trim();
  }

  const authorization = socket.handshake.headers.authorization;
  const [scheme, token] = typeof authorization === "string"
    ? authorization.split(" ")
    : [];

  return scheme === "Bearer" && token ? token : null;
}

export function initializeSocketServer(httpServer) {
  socketServer = new Server(httpServer, {
    path: "/socket.io",
    serveClient: false,
    connectionStateRecovery: {
      maxDisconnectionDuration: 2 * 60 * 1000,
      skipMiddlewares: false
    }
  });

  socketServer.use(async (socket, next) => {
    try {
      const token = handshakeToken(socket);

      if (!token) {
        return next(new Error("Authentication failed."));
      }

      const payload = verifyAccessToken(token);
      const user = await getSafeUserById(payload.sub);

      if (!user || user.status !== "ACTIVE") {
        return next(new Error("Authentication failed."));
      }

      const sessionId = await authorizeSession(token, payload, socket.handshake.headers['user-agent']);
      if (!sessionId) return next(new Error('Authentication failed.'));
      socket.data.session_id = sessionId;
      socket.data.user = {
        user_id: user.user_id,
        role: user.role
      };
      socket.data.auth_expires_at = payload.exp * 1000;

      return next();
    } catch (error) {
      return next(new Error("Authentication failed."));
    }
  });

  socketServer.on("connection", (socket) => {
    socket.join(privateUserRoom(socket.data.user.user_id));
    socket.join(`session:${socket.data.session_id}`);
    if (socket.data.user.role === 'RESIDENT') socket.join('resident:assistant');
    if (['ADMIN', 'GUARD'].includes(socket.data.user.role)) socket.join('staff:profiles');
    if (['ADMIN', 'SUPER_ADMIN'].includes(socket.data.user.role)) socket.join(`accounts:profiles:${socket.data.user.role}`);

    const sessionLifetime = Math.max(0, socket.data.auth_expires_at - Date.now());
    const expiryTimer = setTimeout(() => socket.disconnect(true), sessionLifetime);

    socket.once("disconnect", () => clearTimeout(expiryTimer));
  });

  return socketServer;
}

export function emitToUser(userId, eventName, payload, excludedSessionId = null) {
  if (!socketServer || !userId || !eventName) {
    return false;
  }

  const room = socketServer.to(privateUserRoom(userId));
  (excludedSessionId ? room.except(`session:${excludedSessionId}`) : room).emit(eventName, payload);
  return true;
}

export function emitProfilePhotoChanged(profile) {
  const rooms = [];
  if (['ADMIN', 'GUARD'].includes(profile.role)) rooms.push('staff:profiles');
  if (['RESIDENT', 'GUARD'].includes(profile.role)) rooms.push('accounts:profiles:ADMIN');
  if (profile.role === 'ADMIN') rooms.push('accounts:profiles:SUPER_ADMIN');
  if (rooms.length) socketServer?.to(rooms).emit('profile:photo-changed', {
    user_id: profile.user_id, profile_photo_updated_at: profile.profile_photo_updated_at
  });
}

export function emitResidentAssistantChanged(enabled) {
  socketServer?.to('resident:assistant').emit('assistant:availability-changed', { enabled });
}

export function disconnectAuthSessions(userId, sessionId = null) {
  const room = sessionId ? `session:${sessionId}` : privateUserRoom(userId);
  socketServer?.to(room).emit('auth:revoked', {});
  socketServer?.in(room).disconnectSockets(true);
}
