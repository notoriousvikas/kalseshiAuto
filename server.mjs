import http from "node:http";
import next from "next";
import { Server } from "socket.io";

const dev = process.argv.includes("--dev");
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

/** @type {Map<string, { code: string; mode: string; maxPlayers: number; players: Map<string, any> }>} */
const rooms = new Map();

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

function serializeRoom(room) {
  return {
    code: room.code,
    mode: room.mode,
    maxPlayers: room.maxPlayers,
    players: Array.from(room.players.values()),
  };
}

app.prepare().then(() => {
  const httpServer = http.createServer((req, res) => {
    if (req.url === "/healthz" || req.url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
      return;
    }
    handle(req, res);
  });

  const corsOrigin = process.env.CORS_ORIGIN || "*";
  const io = new Server(httpServer, {
    cors: { origin: corsOrigin },
  });

  io.on("connection", (socket) => {
    let currentRoomCode = null;

    const leaveCurrentRoom = () => {
      if (!currentRoomCode) return;
      const room = rooms.get(currentRoomCode);
      if (room) {
        room.players.delete(socket.id);
        socket.leave(currentRoomCode);
        if (room.players.size === 0) {
          rooms.delete(currentRoomCode);
        } else {
          io.to(currentRoomCode).emit("room:update", serializeRoom(room));
        }
      }
      currentRoomCode = null;
    };

    socket.on("room:create", ({ playerName, mode, bodyColor }) => {
      leaveCurrentRoom();
      let code = generateCode();
      while (rooms.has(code)) code = generateCode();

      const room = {
        code,
        mode: mode || "free_roam",
        maxPlayers: 8,
        players: new Map(),
      };
      room.players.set(socket.id, {
        id: socket.id,
        name: (playerName || "Babu Bhaiya").slice(0, 20),
        position: [3.2, 0.55, -10],
        rotationY: Math.PI,
        speedKmh: 0,
        earnings: 0,
        bodyColor: bodyColor || "#0E8A3E",
      });
      rooms.set(code, room);
      currentRoomCode = code;
      socket.join(code);
      socket.emit("room:joined", serializeRoom(room));
    });

    socket.on("room:join", ({ code, playerName, bodyColor }) => {
      const normalized = (code || "").trim().toUpperCase();
      const room = rooms.get(normalized);
      if (!room) {
        socket.emit("room:error", { message: "Room not found. Check the 6-character code." });
        return;
      }
      if (room.players.size >= room.maxPlayers) {
        socket.emit("room:error", { message: "Room is full (max 8 players)." });
        return;
      }
      leaveCurrentRoom();
      room.players.set(socket.id, {
        id: socket.id,
        name: (playerName || "Sawaari Driver").slice(0, 20),
        position: [3.2, 0.55, -10],
        rotationY: Math.PI,
        speedKmh: 0,
        earnings: 0,
        bodyColor: bodyColor || "#0E8A3E",
      });
      currentRoomCode = normalized;
      socket.join(normalized);
      socket.emit("room:joined", serializeRoom(room));
      io.to(normalized).emit("room:update", serializeRoom(room));
    });

    socket.on("room:leave", () => {
      leaveCurrentRoom();
      socket.emit("room:left");
    });

    socket.on("player:update", (payload) => {
      if (!currentRoomCode || !payload) return;
      const room = rooms.get(currentRoomCode);
      if (!room) return;
      const player = room.players.get(socket.id);
      if (!player) return;

      player.position = payload.position;
      player.rotationY = payload.rotationY;
      player.speedKmh = payload.speedKmh;
      player.earnings = payload.earnings;
      if (payload.bodyColor) player.bodyColor = payload.bodyColor;

      socket.to(currentRoomCode).emit("room:update", serializeRoom(room));
    });

    socket.on("disconnect", () => {
      leaveCurrentRoom();
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`> Auto Kalesh + Socket.IO ready on http://${hostname}:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    io.close(() => {
      httpServer.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
});
