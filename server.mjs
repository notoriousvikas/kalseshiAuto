import http from "node:http";
import crypto from "node:crypto";
import next from "next";
import { Server } from "socket.io";

const dev = process.argv.includes("--dev");
const hostname = "0.0.0.0";
const port = parseInt(process.env.PORT || "3000", 10);

const app = next({ dev, hostname, port });
const handle = app.getRequestHandler();

// ─── Shared Authoritative South City Hub World Geometry (matches src/game/competitive/roadGraph.ts 1:1) ───
const ROAD_COORDS = [-112, -56, 0, 56, 112];
const HUB_ROAD_HALF_W = 7.25; // Slight tolerance for network float precision
const MAX_SPEED_MS = 38.0; // Generous ceiling above 128 km/h nitro (35.5 m/s) for legitimate physics
const DISCONNECT_GRACE_MS = 25000;
const COUNTDOWN_MS = 3200;
const SHOWDOWN_DURATION_MS = 180000;
const DASH_RACE_TIMEOUT_MS = 240000;
const PICKUP_RADIUS = 3.6;
const SAFE_PICKUP_SPEED_MS = 7.2;
const SNATCH_RADIUS = 4.4;
const SNATCH_DURATION_SEC = 1.5;
const PROTECTION_SEC = 5.0;
const DELIVER_RADIUS = 5.8;
const RESPAWN_DELAY_SEC = 2.6;
const DASH_CP_RADIUS = 8.5;
const METRO_PILLAR_Z = [-136, -92, -48, 48, 92, 136];

const SPAWN_SLOTS = [
  { pos: [3.4, 0.08, -14.2], yaw: Math.PI },
  { pos: [-3.4, 0.08, -14.2], yaw: Math.PI },
  { pos: [-3.4, 0.08, -9.8], yaw: Math.PI },
  { pos: [3.4, 0.08, -6.2], yaw: Math.PI },
  { pos: [-3.4, 0.08, -5.8], yaw: Math.PI },
  { pos: [-3.4, 0.08, -18.4], yaw: Math.PI },
  { pos: [3.4, 0.08, -18.4], yaw: Math.PI },
  { pos: [3.4, 0.08, -22.6], yaw: Math.PI },
];

const SHOWDOWN_STOPS = [
  { id: "cp-north", label: "Connaught Avenue", pos: [3.5, 0.1, -56] },
  { id: "sadar", label: "Chandni Chowk Corner", pos: [-56, 0.1, -56] },
  { id: "du-north", label: "DU North Campus", pos: [56, 0.1, -56] },
  { id: "ring-nw", label: "Ring Road NW", pos: [-56, 0.1, -112] },
  { id: "ring-ne", label: "Kashmere Gate", pos: [56, 0.1, -112] },
  { id: "karol", label: "Karol Bagh Turn", pos: [-112, 0.1, -56] },
  { id: "rajouri", label: "Rajouri Market", pos: [-112, 0.1, 56] },
  { id: "shanti", label: "Shanti Nagar", pos: [-56, 0.1, 56] },
  { id: "india-gate", label: "India Gate Lawn", pos: [3.5, 0.1, 56] },
  { id: "station", label: "Railway Junction", pos: [56, 0.1, 56] },
  { id: "east-ring", label: "East Ring Road", pos: [112, 0.1, -56] },
  { id: "south-east", label: "SE Metro Crossing", pos: [112, 0.1, 56] },
];

const DASH_CHECKPOINTS = [
  { id: 1, label: "Connaught Avenue", pos: [3.5, 0.15, -56] },
  { id: 2, label: "Ring Road North", pos: [3.5, 0.15, -112] },
  { id: 3, label: "Kashmere Gate", pos: [56, 0.15, -112] },
  { id: 4, label: "East Ring Crossing", pos: [112, 0.15, -112] },
  { id: 5, label: "SE Metro Crossing", pos: [112, 0.15, 56] },
  { id: 6, label: "Railway Junction", pos: [56, 0.15, 56] },
  { id: 7, label: "India Gate Lawn", pos: [3.5, 0.15, 56] },
  { id: 8, label: "Finish: Central Chowk", pos: [3.5, 0.15, -5.8] },
];

const PASSENGER_NAMES = ["Aarav", "Neha", "Rohan", "Kavya", "Manoj", "Ananya", "Suresh", "Pooja"];
const PASSENGER_CHARS = ["vikram", "priya", "raju", "babu"];
const VALID_MODES = new Set([
  "free_roam",
  "sawaari_challenge",
  "kalesh_race",
  "passenger_showdown",
  "dash_race",
]);
const VALID_CHARS = new Set(["priya", "vikram", "raju", "babu"]);
const RIVAL_COLORS = ["#16A34A", "#DC2626", "#0284C7", "#DB2777", "#7C3AED", "#EA580C", "#0D9488", "#EAB308"];

function isValidHex(s) {
  return typeof s === "string" && /^#[0-9a-fA-F]{6}$/.test(s);
}

function isHubExclusion(x, z) {
  // Shanti Vatika public park interior ([-46.8..-9.2, 9.2..46.8])
  if (x > -46.8 && x < -9.2 && z > 9.2 && z < 46.8) return true;
  // Central fountain planter
  if (Math.hypot(x, z) < 4.4) return true;
  // Metro pillars
  if (Math.abs(x) < 1.15) {
    for (const pz of METRO_PILLAR_Z) {
      if (Math.hypot(x, z - pz) < 1.15) return true;
    }
  }
  return false;
}

const HUB_BLOCK_CENTERS = [-84, -28, 28, 84];
const HUB_BLOCK_HALF = 21.0;
const HUB_BLOCK_CORNER_RADIUS = 5.5;

function isInsideRoundedHubBlock(x, z) {
  const inner = HUB_BLOCK_HALF - HUB_BLOCK_CORNER_RADIUS;
  for (const bx of HUB_BLOCK_CENTERS) {
    if (Math.abs(x - bx) > HUB_BLOCK_HALF) continue;
    for (const bz of HUB_BLOCK_CENTERS) {
      if (Math.abs(z - bz) > HUB_BLOCK_HALF) continue;
      const qx = Math.abs(x - bx) - inner;
      const qz = Math.abs(z - bz) - inner;
      const d = Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - HUB_BLOCK_CORNER_RADIUS;
      if (d < -0.35) return true; // Match client rounded block fillet with minor network float tolerance
    }
  }
  return false;
}

function isOnHubRoad(x, z) {
  if (isHubExclusion(x, z)) return false;
  if (isInsideRoundedHubBlock(x, z)) return false;
  if (Math.abs(x) <= 8.0 && z <= -155 && z >= -184) return true;
  if (Math.abs(x - 112) <= 8.5 && z >= 155 && z <= 184) return true;
  // Smooth rounded intersection aprons inside the 5x5 grid
  if (Math.abs(x) <= 105 && Math.abs(z) <= 105) return true;
  // Smooth outer ring road straight spans (±148) & quadrant corners (±122, ±122, r=26m)
  if ((Math.abs(Math.abs(x) - 148) <= HUB_ROAD_HALF_W && Math.abs(z) <= 123) ||
      (Math.abs(Math.abs(z) - 148) <= HUB_ROAD_HALF_W && Math.abs(x) <= 123)) {
    return true;
  }
  if (Math.abs(x) > 122 && Math.abs(z) > 122) {
    const cx = x > 0 ? 122 : -122;
    const cz = z > 0 ? 122 : -122;
    if (Math.abs(Math.hypot(x - cx, z - cz) - 26) <= HUB_ROAD_HALF_W) return true;
  }
  for (const rc of ROAD_COORDS) {
    if (Math.abs(x - rc) <= HUB_ROAD_HALF_W && Math.abs(z) <= 163) return true;
    if (Math.abs(z - rc) <= HUB_ROAD_HALF_W && Math.abs(x) <= 163) return true;
  }
  return false;
}

function computeRouteRemaining(x, z, cpIdx) {
  const n = DASH_CHECKPOINTS.length;
  if (cpIdx >= n) return 0;
  let total = Math.hypot(DASH_CHECKPOINTS[cpIdx].pos[0] - x, DASH_CHECKPOINTS[cpIdx].pos[2] - z);
  for (let i = cpIdx; i < n - 1; i++) {
    const a = DASH_CHECKPOINTS[i].pos;
    const b = DASH_CHECKPOINTS[i + 1].pos;
    total += Math.hypot(b[0] - a[0], b[2] - a[2]);
  }
  return total;
}

function generateCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

function pickDropoffIndex(pickupIdx) {
  const p = SHOWDOWN_STOPS[pickupIdx].pos;
  const cands = [];
  for (let i = 0; i < SHOWDOWN_STOPS.length; i++) {
    if (i === pickupIdx) continue;
    const q = SHOWDOWN_STOPS[i].pos;
    if (Math.hypot(q[0] - p[0], q[2] - p[2]) >= 95) cands.push(i);
  }
  return cands.length > 0 ? cands[Math.floor(Math.random() * cands.length)] : (pickupIdx + 3) % SHOWDOWN_STOPS.length;
}

function createShowdownState(now) {
  const pickupIdx = 0;
  const dropoffIdx = pickDropoffIndex(pickupIdx);
  const a = SHOWDOWN_STOPS[pickupIdx].pos;
  const b = SHOWDOWN_STOPS[dropoffIdx].pos;
  const fare = Math.round(140 + Math.hypot(b[0] - a[0], b[2] - a[2]) * 1.45);
  return {
    passengerStatus: "waiting",
    passengerName: PASSENGER_NAMES[Math.floor(Math.random() * PASSENGER_NAMES.length)],
    passengerCharId: PASSENGER_CHARS[Math.floor(Math.random() * PASSENGER_CHARS.length)],
    passengerFare: fare,
    pickupIdx,
    dropoffIdx,
    carrierId: null,
    protectionRemaining: 0,
    snatchAttackerId: null,
    snatchProgress: 0,
    respawnTimer: 0,
    eventMessage: "Race to the shared passenger!",
    eventUntil: now + 3500,
  };
}

/** @type {Map<string, any>} */
const rooms = new Map();
/** @type {Map<string, { code: string; playerId: string }>} */
const socketToMember = new Map();

function serializePlayerLobby(p) {
  return {
    id: p.id,
    name: p.name,
    bodyColor: p.bodyColor,
    roofColor: p.roofColor,
    charId: p.charId,
    ready: p.ready,
    connected: p.connected,
    slotIdx: p.slotIdx,
    earnings: p.earnings,
    deliveries: p.deliveries,
    snatches: p.snatches,
    cpIdx: p.cpIdx,
    finishTimeSec: p.finishTimeSec,
    position: p.position,
    rotationY: p.rotationY,
    speedKmh: Math.round(Math.hypot(p.vx, p.vz) * 3.6),
    steerAngle: p.steerAngle,
    isBraking: p.isBraking,
    isHonking: p.isHonking,
    wheelSpin: p.wheelSpin,
    passengerCharId: p.passengerCharId,
  };
}

function serializeMatchState(room, now) {
  const sd = room.showdown;
  const players = Array.from(room.players.values());
  let standings = [];
  if (room.mode === "passenger_showdown") {
    standings = players
      .map((p) => ({
        id: p.id,
        name: p.name,
        bodyColor: p.bodyColor,
        earnings: p.earnings,
        deliveries: p.deliveries,
        snatches: p.snatches,
        cpIdx: p.cpIdx,
        finishTimeSec: null,
        connected: p.connected,
      }))
      .sort((a, b) => b.earnings - a.earnings || b.deliveries - a.deliveries || b.snatches - a.snatches);
  } else {
    standings = players
      .map((p) => ({
        id: p.id,
        name: p.name,
        bodyColor: p.bodyColor,
        earnings: p.earnings,
        deliveries: p.deliveries,
        snatches: p.snatches,
        cpIdx: p.cpIdx,
        routeRemaining: Math.round(computeRouteRemaining(p.position[0], p.position[2], p.cpIdx)),
        finishTimeSec: p.finishTimeSec,
        connected: p.connected,
      }))
      .sort((a, b) => {
        if (a.finishTimeSec !== null && b.finishTimeSec !== null) return a.finishTimeSec - b.finishTimeSec;
        if (a.finishTimeSec !== null) return -1;
        if (b.finishTimeSec !== null) return 1;
        if (b.cpIdx !== a.cpIdx) return b.cpIdx - a.cpIdx;
        return a.routeRemaining - b.routeRemaining;
      });
  }

  return {
    phase: room.phase,
    mode: room.mode,
    serverTime: now,
    countdownRemaining: room.phase === "countdown" ? Math.max(0, (room.countdownEndsAt - now) / 1000) : 0,
    timeRemaining:
      room.phase === "playing" && room.matchEndsAt > 0
        ? Math.max(0, (room.matchEndsAt - now) / 1000)
        : 0,
    elapsed: room.matchStartedAt > 0 && room.phase !== "lobby" && room.phase !== "countdown"
      ? Math.max(0, (now - room.matchStartedAt) / 1000)
      : 0,
    showdown: sd
      ? {
          passengerStatus: sd.passengerStatus,
          passengerName: sd.passengerName,
          passengerCharId: sd.passengerCharId,
          passengerFare: sd.passengerFare,
          pickupPos: SHOWDOWN_STOPS[sd.pickupIdx].pos,
          pickupLabel: SHOWDOWN_STOPS[sd.pickupIdx].label,
          dropoffPos: SHOWDOWN_STOPS[sd.dropoffIdx].pos,
          dropoffLabel: SHOWDOWN_STOPS[sd.dropoffIdx].label,
          carrierId: sd.carrierId,
          carrierName: sd.carrierId ? room.players.get(sd.carrierId)?.name ?? null : null,
          protectionRemaining: Math.max(0, sd.protectionRemaining),
          snatch:
            sd.snatchAttackerId && sd.carrierId
              ? {
                  attackerId: sd.snatchAttackerId,
                  attackerName: room.players.get(sd.snatchAttackerId)?.name ?? "Rival",
                  targetId: sd.carrierId,
                  targetName: room.players.get(sd.carrierId)?.name ?? "Carrier",
                  progress: Math.min(1, Math.max(0, sd.snatchProgress)),
                }
              : null,
          eventMessage: now < sd.eventUntil ? sd.eventMessage : null,
        }
      : null,
    checkpoints: DASH_CHECKPOINTS,
    standings,
  };
}

function serializeRoom(room, now = Date.now()) {
  return {
    code: room.code,
    hostId: room.hostId,
    mode: room.mode,
    phase: room.phase,
    maxPlayers: room.maxPlayers,
    players: Array.from(room.players.values()).map(serializePlayerLobby),
    match: serializeMatchState(room, now),
    serverTime: now,
  };
}

function assignNextSlot(room) {
  const used = new Set();
  for (const p of room.players.values()) used.add(p.slotIdx);
  for (let i = 0; i < SPAWN_SLOTS.length; i++) {
    if (!used.has(i)) return i;
  }
  return room.players.size % SPAWN_SLOTS.length;
}

function promoteHostIfNeeded(room) {
  if (room.players.has(room.hostId) && room.players.get(room.hostId).connected) return;
  for (const p of room.players.values()) {
    if (p.connected) {
      room.hostId = p.id;
      return;
    }
  }
  const first = room.players.values().next().value;
  if (first) room.hostId = first.id;
}

function emitEvent(io, room, message, durMs = 3000) {
  const now = Date.now();
  if (room.showdown) {
    room.showdown.eventMessage = message;
    room.showdown.eventUntil = now + durMs;
  }
  io.to(room.code).emit("match:event", { message, serverTime: now });
}

function startMatch(io, room) {
  const now = Date.now();
  room.phase = "countdown";
  room.countdownEndsAt = now + COUNTDOWN_MS;
  room.matchStartedAt = now + COUNTDOWN_MS;
  room.matchEndsAt =
    room.mode === "passenger_showdown"
      ? room.matchStartedAt + SHOWDOWN_DURATION_MS
      : room.mode === "dash_race"
      ? room.matchStartedAt + DASH_RACE_TIMEOUT_MS
      : 0;

  let slotIdx = 0;
  for (const p of room.players.values()) {
    const slot = SPAWN_SLOTS[slotIdx % SPAWN_SLOTS.length];
    p.slotIdx = slotIdx++;
    p.position = [...slot.pos];
    p.rotationY = slot.yaw;
    p.vx = 0;
    p.vz = 0;
    p.steerAngle = 0;
    p.isBraking = false;
    p.isHonking = false;
    p.earnings = 0;
    p.deliveries = 0;
    p.snatches = 0;
    p.cpIdx = 0;
    p.finishTimeSec = null;
    p.passengerCharId = null;
    p.colliding = false;
    p.dirty = true;
    p.lastMoveAt = now;
  }

  room.showdown = room.mode === "passenger_showdown" ? createShowdownState(now) : null;
  io.to(room.code).emit("match:start", serializeRoom(room, now));
}

app.prepare().then(() => {
  const httpServer = http.createServer((req, res) => {
    if (req.url === "/healthz" || req.url === "/api/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, rooms: rooms.size, players: socketToMember.size }));
      return;
    }
    handle(req, res);
  });

  const rawCors = process.env.CORS_ORIGIN || "*";
  const corsOrigin =
    rawCors === "*" ? "*" : rawCors.split(",").map((s) => s.trim()).filter(Boolean);

  const io = new Server(httpServer, {
    cors: { origin: corsOrigin, credentials: corsOrigin !== "*" },
    transports: ["websocket", "polling"],
    pingInterval: 10000,
    pingTimeout: 20000,
  });

  // 20 Hz Authoritative Simulation + Delta State Broadcast Loop (decoupled from React!)
  let lastTick = Date.now();
  const tickTimer = setInterval(() => {
    const now = Date.now();
    const dt = Math.min(0.1, Math.max(0.005, (now - lastTick) / 1000));
    lastTick = now;

    for (const [code, room] of rooms) {
      // Remove players disconnected longer than grace timeout
      let lobbyChanged = false;
      for (const [pid, p] of room.players) {
        if (!p.connected && now - p.disconnectedAt > DISCONNECT_GRACE_MS) {
          if (room.showdown && room.showdown.carrierId === pid) {
            room.showdown.carrierId = null;
            room.showdown.passengerStatus = "waiting";
            room.showdown.snatchAttackerId = null;
            room.showdown.snatchProgress = 0;
          }
          room.players.delete(pid);
          io.to(code).emit("player:left", { id: pid });
          lobbyChanged = true;
        }
      }
      if (room.players.size === 0) {
        rooms.delete(code);
        continue;
      }
      if (lobbyChanged) {
        promoteHostIfNeeded(room);
        io.to(code).emit("room:update", serializeRoom(room, now));
      }

      // Countdown -> Playing transition
      if (room.phase === "countdown" && now >= room.countdownEndsAt) {
        room.phase = "playing";
        room.lastMatchBroadcast = now;
        for (const p of room.players.values()) {
          p.lastMoveAt = now;
        }
        io.to(code).emit("match:state", serializeMatchState(room, now));
        io.to(code).emit("room:update", serializeRoom(room, now));
      }

      // Broadcast compact 20 Hz deltas for moving/dirty players in THIS room only
      const deltas = [];
      for (const p of room.players.values()) {
        if (!p.dirty) continue;
        p.dirty = false;
        deltas.push({
          id: p.id,
          seq: p.lastSeq,
          t: now,
          x: Number(p.position[0].toFixed(3)),
          y: Number(p.position[1].toFixed(3)),
          z: Number(p.position[2].toFixed(3)),
          yaw: Number(p.rotationY.toFixed(4)),
          vx: Number(p.vx.toFixed(2)),
          vz: Number(p.vz.toFixed(2)),
          spd: Math.round(Math.hypot(p.vx, p.vz) * 3.6),
          st: Number(p.steerAngle.toFixed(3)),
          br: p.isBraking ? 1 : 0,
          hn: p.isHonking ? 1 : 0,
          ws: Number(p.wheelSpin.toFixed(2)),
          bc: p.bodyColor,
          rc: p.roofColor,
          ch: p.charId,
          pc: p.passengerCharId,
          col: p.colliding ? 1 : 0,
          er: p.earnings,
          cp: p.cpIdx,
        });
      }
      if (deltas.length > 0) {
        io.to(code).emit("players:delta", { t: now, deltas });
      }

      if (room.phase !== "playing") continue;

      // Authoritative Passenger Showdown Simulation
      if (room.mode === "passenger_showdown" && room.showdown) {
        const sd = room.showdown;
        const activePlayers = Array.from(room.players.values()).filter((p) => p.connected);

        if (sd.passengerStatus === "waiting") {
          const pStop = SHOWDOWN_STOPS[sd.pickupIdx].pos;
          let bestP = null;
          let bestD = Infinity;
          for (const p of activePlayers) {
            const d = Math.hypot(p.position[0] - pStop[0], p.position[2] - pStop[2]);
            const spd = Math.hypot(p.vx, p.vz);
            if (d <= PICKUP_RADIUS && spd <= SAFE_PICKUP_SPEED_MS && d < bestD) {
              bestD = d;
              bestP = p;
            }
          }
          if (bestP) {
            sd.passengerStatus = "onboard";
            sd.carrierId = bestP.id;
            sd.protectionRemaining = PROTECTION_SEC;
            sd.snatchAttackerId = null;
            sd.snatchProgress = 0;
            bestP.passengerCharId = sd.passengerCharId;
            bestP.dirty = true;
            emitEvent(io, room, `${bestP.name} picked up ${sd.passengerName}!`);
          }
        } else if (sd.passengerStatus === "onboard" && sd.carrierId) {
          if (sd.protectionRemaining > 0) {
            sd.protectionRemaining = Math.max(0, sd.protectionRemaining - dt);
          }
          const carrier = room.players.get(sd.carrierId);
          if (!carrier || !carrier.connected) {
            sd.passengerStatus = "waiting";
            sd.carrierId = null;
            sd.snatchAttackerId = null;
            sd.snatchProgress = 0;
          } else {
            const dStop = SHOWDOWN_STOPS[sd.dropoffIdx].pos;
            const dDist = Math.hypot(carrier.position[0] - dStop[0], carrier.position[2] - dStop[2]);
            if (dDist <= DELIVER_RADIUS) {
              carrier.earnings += sd.passengerFare;
              carrier.deliveries += 1;
              carrier.passengerCharId = null;
              carrier.dirty = true;
              sd.passengerStatus = "delivered";
              sd.carrierId = null;
              sd.snatchAttackerId = null;
              sd.snatchProgress = 0;
              sd.respawnTimer = RESPAWN_DELAY_SEC;
              emitEvent(io, room, `${carrier.name} delivered ${sd.passengerName} (+₹${sd.passengerFare})!`);
            } else if (sd.protectionRemaining <= 0) {
              let chosen = null;
              let minD = Infinity;
              for (const att of activePlayers) {
                if (att.id === carrier.id) continue;
                const d = Math.hypot(att.position[0] - carrier.position[0], att.position[2] - carrier.position[2]);
                if (d <= SNATCH_RADIUS && Math.abs(att.position[1] - carrier.position[1]) <= 1.5) {
                  if (att.id === sd.snatchAttackerId) {
                    chosen = att;
                    break;
                  }
                  if (d < minD) {
                    minD = d;
                    chosen = att;
                  }
                }
              }
              if (chosen) {
                if (sd.snatchAttackerId !== chosen.id) {
                  sd.snatchAttackerId = chosen.id;
                  sd.snatchProgress = 0;
                }
                sd.snatchProgress += dt / SNATCH_DURATION_SEC;
                if (sd.snatchProgress >= 1.0) {
                  carrier.passengerCharId = null;
                  carrier.dirty = true;
                  chosen.passengerCharId = sd.passengerCharId;
                  chosen.snatches += 1;
                  chosen.dirty = true;
                  sd.carrierId = chosen.id;
                  sd.protectionRemaining = PROTECTION_SEC;
                  sd.snatchAttackerId = null;
                  sd.snatchProgress = 0;
                  emitEvent(io, room, `Passenger snatched by ${chosen.name}!`);
                }
              } else {
                sd.snatchAttackerId = null;
                sd.snatchProgress = 0;
              }
            }
          }
        } else if (sd.passengerStatus === "delivered") {
          sd.respawnTimer -= dt;
          if (sd.respawnTimer <= 0) {
            let nextPick = Math.floor(Math.random() * SHOWDOWN_STOPS.length);
            if (nextPick === sd.pickupIdx) nextPick = (nextPick + 3) % SHOWDOWN_STOPS.length;
            const nextDrop = pickDropoffIndex(nextPick);
            const a = SHOWDOWN_STOPS[nextPick].pos;
            const b = SHOWDOWN_STOPS[nextDrop].pos;
            sd.pickupIdx = nextPick;
            sd.dropoffIdx = nextDrop;
            sd.passengerName = PASSENGER_NAMES[Math.floor(Math.random() * PASSENGER_NAMES.length)];
            sd.passengerCharId = PASSENGER_CHARS[Math.floor(Math.random() * PASSENGER_CHARS.length)];
            sd.passengerFare = Math.round(140 + Math.hypot(b[0] - a[0], b[2] - a[2]) * 1.45);
            sd.passengerStatus = "waiting";
            emitEvent(io, room, `New passenger at ${SHOWDOWN_STOPS[nextPick].label} (₹${sd.passengerFare})!`);
          }
        }

        if (room.matchEndsAt > 0 && now >= room.matchEndsAt) {
          room.phase = "summary";
          io.to(code).emit("match:summary", serializeMatchState(room, now));
          io.to(code).emit("room:update", serializeRoom(room, now));
          continue;
        }
      }

      // Authoritative Dash Race Ordered Checkpoint Validation
      if (room.mode === "dash_race") {
        const activePlayers = Array.from(room.players.values());
        let allFinished = activePlayers.length > 0;
        for (const p of activePlayers) {
          if (p.finishTimeSec !== null) continue;
          allFinished = false;
          if (p.connected && p.cpIdx < DASH_CHECKPOINTS.length) {
            const cp = DASH_CHECKPOINTS[p.cpIdx];
            const d = Math.hypot(p.position[0] - cp.pos[0], p.position[2] - cp.pos[2]);
            if (d <= DASH_CP_RADIUS) {
              p.cpIdx += 1;
              p.dirty = true;
              if (p.cpIdx >= DASH_CHECKPOINTS.length) {
                p.finishTimeSec = Number(((now - room.matchStartedAt) / 1000).toFixed(2));
                io.to(code).emit("match:event", {
                  message: `${p.name} finished in ${p.finishTimeSec}s!`,
                  serverTime: now,
                });
              }
            }
          }
        }
        if (allFinished || (room.matchEndsAt > 0 && now >= room.matchEndsAt)) {
          room.phase = "summary";
          io.to(code).emit("match:summary", serializeMatchState(room, now));
          io.to(code).emit("room:update", serializeRoom(room, now));
          continue;
        }
      }

      // Throttled 4 Hz authoritative match state sync (standings, timers, snatch bar, checkpoints)
      if (!room.lastMatchBroadcast || now - room.lastMatchBroadcast >= 250) {
        room.lastMatchBroadcast = now;
        io.to(code).emit("match:state", serializeMatchState(room, now));
      }
    }
  }, 50); // 20 Hz

  io.on("connection", (socket) => {
    const leaveMembership = (markDisconnectedOnly = false) => {
      const m = socketToMember.get(socket.id);
      if (!m) return;
      socketToMember.delete(socket.id);
      const room = rooms.get(m.code);
      if (!room) return;
      const p = room.players.get(m.playerId);
      if (!p || p.socketId !== socket.id) return;

      socket.leave(m.code);
      if (markDisconnectedOnly) {
        p.connected = false;
        p.disconnectedAt = Date.now();
        promoteHostIfNeeded(room);
        io.to(m.code).emit("player:connection", { id: p.id, connected: false });
        io.to(m.code).emit("room:update", serializeRoom(room));
      } else {
        if (room.showdown && room.showdown.carrierId === p.id) {
          room.showdown.carrierId = null;
          room.showdown.passengerStatus = "waiting";
          room.showdown.snatchAttackerId = null;
          room.showdown.snatchProgress = 0;
        }
        room.players.delete(m.playerId);
        io.to(m.code).emit("player:left", { id: p.id });
        if (room.players.size === 0) {
          rooms.delete(m.code);
        } else {
          promoteHostIfNeeded(room);
          io.to(m.code).emit("room:update", serializeRoom(room));
        }
      }
    };

    socket.on("net:ping", (clientTime, ack) => {
      if (typeof ack === "function") ack({ serverTime: Date.now(), clientTime });
    });

    socket.on("room:create", (payload = {}) => {
      leaveMembership(false);
      let code = generateCode();
      while (rooms.has(code)) code = generateCode();

      const playerId =
        typeof payload.playerId === "string" && payload.playerId.length >= 8
          ? payload.playerId.slice(0, 48)
          : crypto.randomUUID();
      const mode = VALID_MODES.has(payload.mode) ? payload.mode : "free_roam";
      const slot = SPAWN_SLOTS[0];
      const now = Date.now();

      const room = {
        code,
        hostId: playerId,
        mode,
        phase: "lobby",
        maxPlayers: 8,
        countdownEndsAt: 0,
        matchStartedAt: 0,
        matchEndsAt: 0,
        lastMatchBroadcast: 0,
        showdown: null,
        players: new Map(),
      };
      room.players.set(playerId, {
        id: playerId,
        socketId: socket.id,
        name: String(payload.playerName || "Babu Bhaiya").slice(0, 20),
        bodyColor: isValidHex(payload.bodyColor) ? payload.bodyColor : RIVAL_COLORS[0],
        roofColor: isValidHex(payload.roofColor) ? payload.roofColor : "#FACC15",
        charId: VALID_CHARS.has(payload.charId) ? payload.charId : "priya",
        ready: true,
        connected: true,
        disconnectedAt: 0,
        slotIdx: 0,
        position: [...slot.pos],
        rotationY: slot.yaw,
        vx: 0,
        vz: 0,
        steerAngle: 0,
        isBraking: false,
        isHonking: false,
        wheelSpin: 0,
        colliding: false,
        passengerCharId: null,
        earnings: 0,
        deliveries: 0,
        snatches: 0,
        cpIdx: 0,
        finishTimeSec: null,
        lastSeq: -1,
        lastMoveAt: now,
        dirty: false,
      });

      rooms.set(code, room);
      socketToMember.set(socket.id, { code, playerId });
      socket.join(code);
      socket.emit("room:joined", { playerId, room: serializeRoom(room, now) });
      console.log(`[MP] Room ${code} created (${mode}) by ${playerId.slice(0, 8)}`);
    });

    socket.on("room:join", (payload = {}) => {
      const normalized = String(payload.code || "").trim().toUpperCase();
      const room = rooms.get(normalized);
      if (!room) {
        socket.emit("room:error", { message: "Room not found. Check the 6-character code." });
        return;
      }

      const incomingId =
        typeof payload.playerId === "string" && payload.playerId.length >= 8
          ? payload.playerId.slice(0, 48)
          : crypto.randomUUID();
      const existing = room.players.get(incomingId);
      const now = Date.now();

      if (existing) {
        // Seamless reconnect into existing match slot!
        leaveMembership(false);
        existing.socketId = socket.id;
        existing.connected = true;
        existing.disconnectedAt = 0;
        if (payload.playerName) existing.name = String(payload.playerName).slice(0, 20);
        if (isValidHex(payload.bodyColor)) existing.bodyColor = payload.bodyColor;
        if (isValidHex(payload.roofColor)) existing.roofColor = payload.roofColor;
        if (VALID_CHARS.has(payload.charId)) existing.charId = payload.charId;
        existing.dirty = true;
        socketToMember.set(socket.id, { code: normalized, playerId: incomingId });
        socket.join(normalized);
        socket.emit("room:joined", { playerId: incomingId, rejoined: true, room: serializeRoom(room, now) });
        io.to(normalized).emit("player:connection", { id: incomingId, connected: true });
        io.to(normalized).emit("room:update", serializeRoom(room, now));
        console.log(`[MP] Player ${existing.name} (${incomingId.slice(0, 8)}) rejoined ${normalized}`);
        return;
      }

      if (room.players.size >= room.maxPlayers) {
        socket.emit("room:error", { message: "Room is full (max 8 players)." });
        return;
      }

      leaveMembership(false);
      const slotIdx = assignNextSlot(room);
      const slot = SPAWN_SLOTS[slotIdx];
      const color = isValidHex(payload.bodyColor)
        ? payload.bodyColor
        : RIVAL_COLORS[slotIdx % RIVAL_COLORS.length];

      room.players.set(incomingId, {
        id: incomingId,
        socketId: socket.id,
        name: String(payload.playerName || "Sawaari Driver").slice(0, 20),
        bodyColor: color,
        roofColor: isValidHex(payload.roofColor) ? payload.roofColor : "#FACC15",
        charId: VALID_CHARS.has(payload.charId) ? payload.charId : "babu",
        ready: false,
        connected: true,
        disconnectedAt: 0,
        slotIdx,
        position: [...slot.pos],
        rotationY: slot.yaw,
        vx: 0,
        vz: 0,
        steerAngle: 0,
        isBraking: false,
        isHonking: false,
        wheelSpin: 0,
        colliding: false,
        passengerCharId: null,
        earnings: 0,
        deliveries: 0,
        snatches: 0,
        cpIdx: 0,
        finishTimeSec: null,
        lastSeq: -1,
        lastMoveAt: now,
        dirty: true,
      });

      socketToMember.set(socket.id, { code: normalized, playerId: incomingId });
      socket.join(normalized);
      socket.emit("room:joined", { playerId: incomingId, room: serializeRoom(room, now) });
      io.to(normalized).emit("room:update", serializeRoom(room, now));
      console.log(`[MP] Player ${payload.playerName} (${incomingId.slice(0, 8)}) joined ${normalized} (slot ${slotIdx})`);
    });

    socket.on("room:ready", ({ ready } = {}) => {
      const m = socketToMember.get(socket.id);
      if (!m) return;
      const room = rooms.get(m.code);
      if (!room) return;
      const p = room.players.get(m.playerId);
      if (!p) return;
      p.ready = Boolean(ready);
      io.to(m.code).emit("room:update", serializeRoom(room));
    });

    socket.on("room:set_mode", ({ mode } = {}) => {
      const m = socketToMember.get(socket.id);
      if (!m) return;
      const room = rooms.get(m.code);
      if (!room || room.hostId !== m.playerId || !VALID_MODES.has(mode)) return;
      room.mode = mode;
      io.to(m.code).emit("room:update", serializeRoom(room));
    });

    socket.on("room:start", () => {
      const m = socketToMember.get(socket.id);
      if (!m) return;
      const room = rooms.get(m.code);
      if (!room || room.hostId !== m.playerId) return;
      startMatch(io, room);
      console.log(`[MP] Match started in room ${m.code} (${room.mode}, ${room.players.size} players)`);
    });

    socket.on("room:leave", () => {
      leaveMembership(false);
      socket.emit("room:left");
    });

    socket.on("player:state", (payload) => {
      const m = socketToMember.get(socket.id);
      if (!m || !payload) return;
      const room = rooms.get(m.code);
      if (!room) return;
      const p = room.players.get(m.playerId);
      if (!p) return;

      // Discard out-of-order / duplicate packets
      const seq = Number(payload.seq);
      if (Number.isFinite(seq) && seq <= p.lastSeq) return;

      const x = Number(payload.x);
      const y = Number(payload.y);
      const z = Number(payload.z);
      const yaw = Number(payload.yaw);
      if (![x, y, z, yaw].every(Number.isFinite)) return;

      const now = Date.now();
      const dt = Math.max(0.02, Math.min(2.0, (now - p.lastMoveAt) / 1000));
      const moveDist = Math.hypot(x - p.position[0], z - p.position[2]);

      // Anti-cheat teleport / lag-bypass validation (skips if > 180m meaning fast-travel into OSM district)
      const inHub = Math.abs(x) <= 178 && Math.abs(z) <= 178;
      const prevInHub = Math.abs(p.position[0]) <= 178 && Math.abs(p.position[2]) <= 178;
      // Reset timer / ignore stale updates in summary phase
      if (room.phase === "countdown" || room.phase === "summary") {
        return;
      }
      if (inHub && prevInHub && moveDist > MAX_SPEED_MS * dt * 2.4 + 4.5) {
        socket.emit("player:reconcile", {
          x: p.position[0],
          y: p.position[1],
          z: p.position[2],
          yaw: p.rotationY,
          reason: "speed_limit",
        });
        return;
      }
      if (inHub && room.mode !== "free_roam" && !isOnHubRoad(x, z)) {
        // Prevent exploiting lag to skip across Shanti Vatika park / blocks in competitive multiplayer
        socket.emit("player:reconcile", {
          x: p.position[0],
          y: p.position[1],
          z: p.position[2],
          yaw: p.rotationY,
          reason: "off_road",
        });
        return;
      }

      p.lastSeq = Number.isFinite(seq) ? seq : p.lastSeq + 1;
      p.lastMoveAt = now;
      p.position = [x, Math.max(-2, Math.min(20, y)), z];
      p.rotationY = yaw;
      p.vx = Number.isFinite(Number(payload.vx)) ? Math.max(-45, Math.min(45, Number(payload.vx))) : 0;
      p.vz = Number.isFinite(Number(payload.vz)) ? Math.max(-45, Math.min(45, Number(payload.vz))) : 0;
      p.steerAngle = Number.isFinite(Number(payload.st)) ? Math.max(-1.2, Math.min(1.2, Number(payload.st))) : 0;
      p.isBraking = Boolean(payload.br);
      p.isHonking = Boolean(payload.hn);
      p.wheelSpin = Number.isFinite(Number(payload.ws)) ? Number(payload.ws) : p.wheelSpin;
      p.colliding = Boolean(payload.col);
      if (isValidHex(payload.bc)) p.bodyColor = payload.bc;
      if (isValidHex(payload.rc)) p.roofColor = payload.rc;
      if (VALID_CHARS.has(payload.ch)) p.charId = payload.ch;
      if (room.mode !== "passenger_showdown") {
        p.passengerCharId = VALID_CHARS.has(payload.pc) ? payload.pc : null;
      }
      if (room.mode !== "passenger_showdown" && Number.isFinite(Number(payload.er))) {
        p.earnings = Math.max(0, Math.round(Number(payload.er)));
      }
      p.dirty = true;
    });

    socket.on("player:horn", () => {
      const m = socketToMember.get(socket.id);
      if (!m) return;
      socket.to(m.code).emit("player:horn", { id: m.playerId, t: Date.now() });
    });

    socket.on("disconnect", () => {
      leaveMembership(true);
    });
  });

  httpServer.listen(port, hostname, () => {
    console.log(`> Auto Kalesh + Socket.IO MP ready on http://${hostname}:${port}`);
  });

  const shutdown = (signal) => {
    clearInterval(tickTimer);
    console.log(`Received ${signal}, shutting down gracefully...`);
    io.close(() => {
      httpServer.close(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
});
