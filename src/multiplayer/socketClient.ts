"use client";

import { io, Socket } from "socket.io-client";
import { create } from "zustand";
import { useGameStore } from "@/stores/useGameStore";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import { soundEngine } from "@/game/audio/soundEngine";
import type { CharacterId } from "@/game/characters/characterCatalog";

export type MultiplayerMode =
  | "free_roam"
  | "sawaari_challenge"
  | "kalesh_race"
  | "passenger_showdown"
  | "dash_race";

export type MultiplayerPhase = "lobby" | "countdown" | "playing" | "summary";

export interface MultiplayerPlayer {
  id: string;
  name: string;
  bodyColor: string;
  roofColor: string;
  charId: CharacterId;
  ready: boolean;
  connected: boolean;
  slotIdx: number;
  earnings: number;
  deliveries: number;
  snatches: number;
  cpIdx: number;
  finishTimeSec: number | null;
  position: [number, number, number];
  rotationY: number;
  speedKmh: number;
  steerAngle: number;
  isBraking: boolean;
  isHonking: boolean;
  wheelSpin: number;
  passengerCharId: CharacterId | null;
}

export interface MultiplayerStanding {
  id: string;
  name: string;
  bodyColor: string;
  earnings: number;
  deliveries: number;
  snatches: number;
  cpIdx: number;
  routeRemaining?: number;
  finishTimeSec: number | null;
  connected: boolean;
}

export interface MultiplayerShowdownState {
  passengerStatus: "waiting" | "onboard" | "delivered";
  passengerName: string;
  passengerCharId: CharacterId;
  passengerFare: number;
  pickupPos: [number, number, number];
  pickupLabel: string;
  dropoffPos: [number, number, number];
  dropoffLabel: string;
  carrierId: string | null;
  carrierName: string | null;
  protectionRemaining: number;
  snatch: {
    attackerId: string;
    attackerName: string;
    targetId: string;
    targetName: string;
    progress: number;
  } | null;
  eventMessage: string | null;
}

export interface MultiplayerCheckpoint {
  id: number;
  label: string;
  pos: [number, number, number];
}

export interface MultiplayerMatchState {
  phase: MultiplayerPhase;
  mode: MultiplayerMode;
  serverTime: number;
  countdownRemaining: number;
  timeRemaining: number;
  elapsed: number;
  showdown: MultiplayerShowdownState | null;
  checkpoints: MultiplayerCheckpoint[];
  standings: MultiplayerStanding[];
}

export interface MultiplayerRoom {
  code: string;
  hostId: string;
  mode: MultiplayerMode;
  phase: MultiplayerPhase;
  maxPlayers: number;
  players: MultiplayerPlayer[];
  match: MultiplayerMatchState;
  serverTime: number;
}

export interface PlayerDelta {
  id: string;
  seq: number;
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  spd: number;
  st: number;
  br: number;
  hn: number;
  ws: number;
  bc: string;
  rc: string;
  ch: CharacterId;
  pc: CharacterId | null;
  col: number;
  er: number;
  cp: number;
}

export interface RemoteSnapshot {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  vx: number;
  vz: number;
  spd: number;
  st: number;
  br: number;
  hn: number;
  ws: number;
  col: number;
}

export interface RemotePlayerBuffer {
  id: string;
  name: string;
  connected: boolean;
  lastSeq: number;
  snaps: RemoteSnapshot[];
  bc: string;
  rc: string;
  ch: CharacterId;
  pc: CharacterId | null;
  er: number;
  cp: number;
  lastHornAt: number;
  visX: number;
  visY: number;
  visZ: number;
  visYaw: number;
  visSpd: number;
  visSteer: number;
  visBrake: boolean;
  visHorn: boolean;
  visWheelSpin: number;
}

// High-frequency mutable network state — NEVER triggers React re-renders per packet!
export const mpNetRef = {
  playerId: null as string | null,
  roomCode: null as string | null,
  remoteBuffers: new Map<string, RemotePlayerBuffer>(),
  localLive: {
    x: 0,
    y: 0.08,
    z: -10,
    yaw: Math.PI,
    vx: 0,
    vz: 0,
    steer: 0,
    brake: false,
    horn: false,
    wheelSpin: 0,
    colliding: false,
    passengerCharId: null as CharacterId | null,
  },
  matchState: null as MultiplayerMatchState | null,
  countdownActive: false,
  mySpawnSlot: null as { pos: [number, number, number]; yaw: number } | null,
  pendingSpawn: null as { pos: [number, number, number]; yaw: number; runId: number } | null,
  reconcileTarget: null as { x: number; y: number; z: number; yaw: number; reason: string } | null,
  serverOffsetMs: 0,
  seq: 0,
  pingMs: null as number | null,
  eventToast: null as { message: string; until: number } | null,
  lastSummary: null as MultiplayerMatchState | null,
};

function getOrCreatePlayerId(): string {
  if (typeof window === "undefined") return "server-tmp-id";
  const key = "ak_mp_player_id";
  const existing = window.sessionStorage.getItem(key);
  if (existing && existing.length >= 8) return existing;
  const fresh =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `ak-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  window.sessionStorage.setItem(key, fresh);
  return fresh;
}

function getSavedRoomCode(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem("ak_mp_room_code");
}

function setSavedRoomCode(code: string | null) {
  if (typeof window === "undefined") return;
  if (code) window.sessionStorage.setItem("ak_mp_room_code", code);
  else window.sessionStorage.removeItem("ak_mp_room_code");
}

function seedRemoteBuffers(room: MultiplayerRoom, myId: string | null) {
  const seen = new Set<string>();
  const now = Date.now() + mpNetRef.serverOffsetMs;
  for (const p of room.players) {
    if (p.id === myId) continue;
    seen.add(p.id);
    const existing = mpNetRef.remoteBuffers.get(p.id);
    if (!existing) {
      mpNetRef.remoteBuffers.set(p.id, {
        id: p.id,
        name: p.name,
        connected: p.connected,
        lastSeq: -1,
        snaps: [
          {
            t: room.serverTime || now,
            x: p.position[0],
            y: p.position[1],
            z: p.position[2],
            yaw: p.rotationY,
            vx: 0,
            vz: 0,
            spd: p.speedKmh,
            st: p.steerAngle,
            br: p.isBraking ? 1 : 0,
            hn: p.isHonking ? 1 : 0,
            ws: p.wheelSpin,
            col: 0,
          },
        ],
        bc: p.bodyColor,
        rc: p.roofColor,
        ch: p.charId,
        pc: p.passengerCharId,
        er: p.earnings,
        cp: p.cpIdx,
        lastHornAt: 0,
        visX: p.position[0],
        visY: p.position[1],
        visZ: p.position[2],
        visYaw: p.rotationY,
        visSpd: p.speedKmh,
        visSteer: p.steerAngle,
        visBrake: p.isBraking,
        visHorn: p.isHonking,
        visWheelSpin: p.wheelSpin,
      });
    } else {
      existing.name = p.name;
      existing.connected = p.connected;
      existing.bc = p.bodyColor;
      existing.rc = p.roofColor;
      existing.ch = p.charId;
      existing.pc = p.passengerCharId;
      existing.er = p.earnings;
      existing.cp = p.cpIdx;
    }
  }
  for (const key of Array.from(mpNetRef.remoteBuffers.keys())) {
    if (!seen.has(key)) mpNetRef.remoteBuffers.delete(key);
  }
}

interface MultiplayerState {
  connected: boolean;
  reconnecting: boolean;
  pingMs: number | null;
  playerId: string | null;
  socketId: string | null;
  room: MultiplayerRoom | null;
  match: MultiplayerMatchState | null;
  summary: MultiplayerMatchState | null;
  eventMessage: string | null;
  error: string | null;
  playerName: string;
  setPlayerName: (name: string) => void;
  clearSummary: () => void;
  connect: () => Socket | null;
  createRoom: (mode: MultiplayerMode, bodyColor: string, roofColor?: string, charId?: CharacterId) => void;
  joinRoom: (code: string, bodyColor: string, roofColor?: string, charId?: CharacterId) => void;
  toggleReady: (ready: boolean) => void;
  setMode: (mode: MultiplayerMode) => void;
  startMatch: () => void;
  leaveRoom: () => void;
  emitState: (payload: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    vx: number;
    vz: number;
    st: number;
    br: number;
    hn: number;
    ws: number;
    col: number;
    bc: string;
    rc: string;
    ch: CharacterId;
    pc: CharacterId | null;
    er: number;
  }) => void;
  emitHorn: () => void;
}

let socketInstance: Socket | null = null;
let pingTimer: ReturnType<typeof setInterval> | null = null;
let lastJoinMeta: { bodyColor: string; roofColor: string; charId: CharacterId } = {
  bodyColor: "#16A34A",
  roofColor: "#FACC15",
  charId: "priya",
};
let lastMatchUiSync = 0;

function resolveSocketUrl(): string | undefined {
  const envUrl = process.env.NEXT_PUBLIC_SOCKET_URL?.trim();
  return envUrl && envUrl.length > 0 ? envUrl : undefined;
}

export const useMultiplayerStore = create<MultiplayerState>((set, get) => ({
  connected: false,
  reconnecting: false,
  pingMs: null,
  playerId: null,
  socketId: null,
  room: null,
  match: null,
  summary: null,
  eventMessage: null,
  error: null,
  playerName: "Babu Bhaiya",

  setPlayerName: (playerName) => set({ playerName }),
  clearSummary: () => {
    mpNetRef.lastSummary = null;
    set({ summary: null });
  },

  connect: () => {
    if (typeof window === "undefined") return null;
    if (socketInstance) {
      if (!socketInstance.connected) socketInstance.connect();
      return socketInstance;
    }

    const persistentId = getOrCreatePlayerId();
    mpNetRef.playerId = persistentId;
    set({ playerId: persistentId });

    const targetUrl = resolveSocketUrl();
    const s = targetUrl
      ? io(targetUrl, {
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 800,
          reconnectionDelayMax: 4000,
        })
      : io({
          transports: ["websocket", "polling"],
          reconnection: true,
          reconnectionAttempts: Infinity,
          reconnectionDelay: 800,
          reconnectionDelayMax: 4000,
        });
    socketInstance = s;

    const sendPing = () => {
      if (!s.connected) return;
      const t0 = Date.now();
      s.emit("net:ping", t0, (ack?: { serverTime: number; clientTime: number }) => {
        if (!ack) return;
        const rtt = Math.max(1, Date.now() - t0);
        const estServerNow = ack.serverTime + rtt / 2;
        mpNetRef.serverOffsetMs = estServerNow - Date.now();
        mpNetRef.pingMs = rtt;
        set({ pingMs: rtt });
      });
    };

    s.on("connect", () => {
      set({ connected: true, reconnecting: false, socketId: s.id ?? null, error: null });
      sendPing();
      if (pingTimer) clearInterval(pingTimer);
      pingTimer = setInterval(sendPing, 3000);

      // Auto-rejoin room seamlessly after transient drop
      const savedCode = mpNetRef.roomCode || getSavedRoomCode();
      if (savedCode && get().room) {
        s.emit("room:join", {
          code: savedCode,
          playerId: persistentId,
          playerName: get().playerName || "Babu Bhaiya",
          bodyColor: lastJoinMeta.bodyColor,
          roofColor: lastJoinMeta.roofColor,
          charId: lastJoinMeta.charId,
        });
      }
    });

    s.on("disconnect", () => {
      if (pingTimer) {
        clearInterval(pingTimer);
        pingTimer = null;
      }
      set({ connected: false, socketId: null, reconnecting: Boolean(get().room) });
    });

    s.on("connect_error", () => {
      set({ connected: false, reconnecting: Boolean(get().room) });
    });

    s.on(
      "room:joined",
      (payload: { playerId?: string; rejoined?: boolean; room?: MultiplayerRoom } | MultiplayerRoom) => {
        const room = "room" in payload && payload.room ? payload.room : (payload as MultiplayerRoom);
        const pid = ("playerId" in payload && payload.playerId) || persistentId;
        mpNetRef.playerId = pid;
        mpNetRef.roomCode = room.code;
        mpNetRef.serverOffsetMs = room.serverTime ? room.serverTime - Date.now() : mpNetRef.serverOffsetMs;
        mpNetRef.matchState = room.match;
        mpNetRef.countdownActive = room.phase === "countdown";
        setSavedRoomCode(room.code);
        seedRemoteBuffers(room, pid);
        set({
          playerId: pid,
          room,
          match: room.match,
          error: null,
          summary: room.phase === "summary" ? room.match : null,
        });

        // Late-joiner / reconnect during live match enters gameplay immediately at assigned slot
        const myP = room.players.find((p) => p.id === pid);
        const game = useGameStore.getState();
        if (myP) {
          mpNetRef.mySpawnSlot = { pos: [...myP.position], yaw: myP.rotationY };
        }
        if (
          myP &&
          (room.phase === "countdown" || room.phase === "playing") &&
          game.screen !== "playing"
        ) {
          game.startGame(room.mode);
          mpNetRef.pendingSpawn = {
            pos: [...myP.position],
            yaw: myP.rotationY,
            runId: useGameStore.getState().runId,
          };
        }
      }
    );

    s.on("room:update", (room: MultiplayerRoom) => {
      mpNetRef.roomCode = room.code;
      mpNetRef.matchState = room.match;
      mpNetRef.countdownActive = room.phase === "countdown";
      seedRemoteBuffers(room, mpNetRef.playerId);
      set({ room, match: room.match });
    });

    s.on("match:start", (room: MultiplayerRoom) => {
      const pid = mpNetRef.playerId;
      mpNetRef.roomCode = room.code;
      mpNetRef.serverOffsetMs = room.serverTime ? room.serverTime - Date.now() : mpNetRef.serverOffsetMs;
      mpNetRef.matchState = room.match;
      mpNetRef.countdownActive = room.phase === "countdown";
      mpNetRef.lastSummary = null;
      mpNetRef.reconcileTarget = null;
      mpNetRef.remoteBuffers.clear();
      seedRemoteBuffers(room, pid);

      const myP = room.players.find((p) => p.id === pid);
      if (myP) {
        mpNetRef.mySpawnSlot = { pos: [...myP.position], yaw: myP.rotationY };
        mpNetRef.localLive.x = myP.position[0];
        mpNetRef.localLive.y = myP.position[1];
        mpNetRef.localLive.z = myP.position[2];
        mpNetRef.localLive.yaw = myP.rotationY;
        mpNetRef.localLive.vx = 0;
        mpNetRef.localLive.vz = 0;
      }

      set({ room, match: room.match, summary: null, error: null });
      soundEngine.playInteract();
      useGameStore.getState().startGame(room.mode);
      if (myP) {
        mpNetRef.pendingSpawn = {
          pos: [...myP.position],
          yaw: myP.rotationY,
          runId: useGameStore.getState().runId,
        };
      }
    });

    s.on("match:state", (match: MultiplayerMatchState) => {
      mpNetRef.matchState = match;
      mpNetRef.countdownActive = match.phase === "countdown";
      if (match.serverTime) {
        // Gentle smoothing against jitter
        const est = match.serverTime - Date.now();
        mpNetRef.serverOffsetMs = mpNetRef.serverOffsetMs * 0.8 + est * 0.2;
      }
      const now = performance.now();
      if (now - lastMatchUiSync >= 180 || match.phase !== get().match?.phase) {
        lastMatchUiSync = now;
        const curRoom = get().room;
        set({
          match,
          room: curRoom ? { ...curRoom, phase: match.phase, match } : null,
        });
      }
    });

    s.on("match:event", (ev: { message?: string }) => {
      if (!ev?.message) return;
      mpNetRef.eventToast = { message: ev.message, until: performance.now() + 3400 };
      set({ eventMessage: ev.message });
      if (ev.message.includes("picked up") || ev.message.includes("snatched")) {
        memeAudioEngine.trigger("pickup");
      } else if (ev.message.includes("delivered")) {
        memeAudioEngine.playCashRegister();
      }
    });

    s.on("match:summary", (summary: MultiplayerMatchState) => {
      mpNetRef.matchState = summary;
      mpNetRef.lastSummary = summary;
      mpNetRef.countdownActive = false;
      const curRoom = get().room;
      set({
        match: summary,
        summary,
        room: curRoom ? { ...curRoom, phase: "summary", match: summary } : null,
      });
      memeAudioEngine.trigger("victory");
    });

    s.on("players:delta", (packet: { t: number; deltas: PlayerDelta[] }) => {
      if (!packet || !Array.isArray(packet.deltas)) return;
      const myId = mpNetRef.playerId;
      for (const d of packet.deltas) {
        if (d.id === myId) continue;
        let buf = mpNetRef.remoteBuffers.get(d.id);
        if (!buf) {
          const roomP = get().room?.players.find((p) => p.id === d.id);
          buf = {
            id: d.id,
            name: roomP?.name || "Driver",
            connected: true,
            lastSeq: -1,
            snaps: [],
            bc: d.bc,
            rc: d.rc,
            ch: d.ch,
            pc: d.pc,
            er: d.er,
            cp: d.cp,
            lastHornAt: 0,
            visX: d.x,
            visY: d.y,
            visZ: d.z,
            visYaw: d.yaw,
            visSpd: d.spd,
            visSteer: d.st,
            visBrake: Boolean(d.br),
            visHorn: Boolean(d.hn),
            visWheelSpin: d.ws,
          };
          mpNetRef.remoteBuffers.set(d.id, buf);
        }
        if (d.seq > 0 && d.seq <= buf.lastSeq) continue;
        buf.lastSeq = Math.max(buf.lastSeq, d.seq);
        buf.bc = d.bc;
        buf.rc = d.rc;
        buf.ch = d.ch;
        buf.pc = d.pc;
        buf.er = d.er;
        buf.cp = d.cp;
        buf.connected = true;
        buf.snaps.push({
          t: d.t || packet.t,
          x: d.x,
          y: d.y,
          z: d.z,
          yaw: d.yaw,
          vx: d.vx,
          vz: d.vz,
          spd: d.spd,
          st: d.st,
          br: d.br,
          hn: d.hn,
          ws: d.ws,
          col: d.col,
        });
        if (buf.snaps.length > 10) buf.snaps.splice(0, buf.snaps.length - 10);
      }
    });

    s.on("player:reconcile", (target: { x: number; y: number; z: number; yaw: number; reason: string }) => {
      mpNetRef.reconcileTarget = target;
    });

    s.on("player:horn", (ev: { id: string }) => {
      const buf = mpNetRef.remoteBuffers.get(ev?.id);
      if (buf) {
        buf.lastHornAt = performance.now();
        soundEngine.playMenuClick();
      }
    });

    s.on("player:connection", (ev: { id: string; connected: boolean }) => {
      const buf = mpNetRef.remoteBuffers.get(ev?.id);
      if (buf) buf.connected = ev.connected;
    });

    s.on("player:left", (ev: { id: string }) => {
      if (ev?.id) mpNetRef.remoteBuffers.delete(ev.id);
    });

    s.on("room:left", () => {
      mpNetRef.roomCode = null;
      mpNetRef.matchState = null;
      mpNetRef.countdownActive = false;
      mpNetRef.remoteBuffers.clear();
      mpNetRef.lastSummary = null;
      setSavedRoomCode(null);
      set({ room: null, match: null, summary: null, error: null, reconnecting: false });
    });

    s.on("room:error", (err: { message?: string }) => {
      set({ error: err?.message || "Multiplayer error" });
    });

    return s;
  },

  createRoom: (mode, bodyColor, roofColor = "#FACC15", charId = "priya") => {
    lastJoinMeta = { bodyColor, roofColor, charId };
    const s = get().connect();
    if (!s) return;
    s.emit("room:create", {
      playerId: getOrCreatePlayerId(),
      playerName: get().playerName || "Babu Bhaiya",
      mode,
      bodyColor,
      roofColor,
      charId,
    });
  },

  joinRoom: (code, bodyColor, roofColor = "#FACC15", charId = "babu") => {
    lastJoinMeta = { bodyColor, roofColor, charId };
    const s = get().connect();
    if (!s) return;
    s.emit("room:join", {
      code: code.trim().toUpperCase(),
      playerId: getOrCreatePlayerId(),
      playerName: get().playerName || "Sawaari Driver",
      bodyColor,
      roofColor,
      charId,
    });
  },

  toggleReady: (ready) => {
    if (!socketInstance?.connected || !get().room) return;
    socketInstance.emit("room:ready", { ready });
  },

  setMode: (mode) => {
    if (!socketInstance?.connected || !get().room) return;
    socketInstance.emit("room:set_mode", { mode });
  },

  startMatch: () => {
    if (!socketInstance?.connected || !get().room) return;
    socketInstance.emit("room:start");
  },

  leaveRoom: () => {
    if (socketInstance?.connected) {
      socketInstance.emit("room:leave");
    }
    mpNetRef.roomCode = null;
    mpNetRef.matchState = null;
    mpNetRef.countdownActive = false;
    mpNetRef.mySpawnSlot = null;
    mpNetRef.pendingSpawn = null;
    mpNetRef.reconcileTarget = null;
    mpNetRef.remoteBuffers.clear();
    mpNetRef.lastSummary = null;
    setSavedRoomCode(null);
    set({ room: null, match: null, summary: null, error: null, reconnecting: false });
  },

  emitState: (payload) => {
    if (!socketInstance?.connected || !mpNetRef.roomCode) return;
    mpNetRef.seq += 1;
    socketInstance.emit("player:state", {
      seq: mpNetRef.seq,
      ...payload,
    });
  },

  emitHorn: () => {
    if (!socketInstance?.connected || !mpNetRef.roomCode) return;
    socketInstance.emit("player:horn");
  },
}));
