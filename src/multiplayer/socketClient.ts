import { io, Socket } from "socket.io-client";
import { create } from "zustand";

export interface MultiplayerPlayer {
  id: string;
  name: string;
  position: [number, number, number];
  rotationY: number;
  speedKmh: number;
  earnings: number;
  bodyColor: string;
}

export interface MultiplayerRoom {
  code: string;
  mode: "free_roam" | "sawaari_challenge" | "kalesh_race";
  maxPlayers: number;
  players: MultiplayerPlayer[];
}

interface MultiplayerState {
  connected: boolean;
  socketId: string | null;
  room: MultiplayerRoom | null;
  error: string | null;
  playerName: string;
  setPlayerName: (name: string) => void;
  connect: () => Socket | null;
  createRoom: (mode: MultiplayerRoom["mode"], bodyColor: string) => void;
  joinRoom: (code: string, bodyColor: string) => void;
  leaveRoom: () => void;
  emitUpdate: (payload: {
    position: [number, number, number];
    rotationY: number;
    speedKmh: number;
    earnings: number;
    bodyColor: string;
  }) => void;
}

let socketInstance: Socket | null = null;

export const useMultiplayerStore = create<MultiplayerState>((set, get) => ({
  connected: false,
  socketId: null,
  room: null,
  error: null,
  playerName: "Babu Bhaiya",

  setPlayerName: (playerName) => set({ playerName }),

  connect: () => {
    if (typeof window === "undefined") return null;
    if (socketInstance) {
      if (!socketInstance.connected) socketInstance.connect();
      return socketInstance;
    }

    const s = io({ transports: ["websocket", "polling"] });
    socketInstance = s;

    s.on("connect", () => {
      set({ connected: true, socketId: s.id ?? null, error: null });
    });

    s.on("disconnect", () => {
      set({ connected: false, socketId: null });
    });

    s.on("room:joined", (room: MultiplayerRoom) => {
      set({ room, error: null });
    });

    s.on("room:update", (room: MultiplayerRoom) => {
      set({ room });
    });

    s.on("room:left", () => {
      set({ room: null, error: null });
    });

    s.on("room:error", (err: { message?: string }) => {
      set({ error: err?.message || "Multiplayer error" });
    });

    return s;
  },

  createRoom: (mode, bodyColor) => {
    const s = get().connect();
    if (!s) return;
    s.emit("room:create", {
      playerName: get().playerName || "Babu Bhaiya",
      mode,
      bodyColor,
    });
  },

  joinRoom: (code, bodyColor) => {
    const s = get().connect();
    if (!s) return;
    s.emit("room:join", {
      code,
      playerName: get().playerName || "Sawaari Driver",
      bodyColor,
    });
  },

  leaveRoom: () => {
    if (socketInstance && socketInstance.connected) {
      socketInstance.emit("room:leave");
    }
    set({ room: null, error: null });
  },

  emitUpdate: (payload) => {
    if (!socketInstance || !socketInstance.connected || !get().room) return;
    socketInstance.emit("player:update", payload);
  },
}));
