"use client";

import React from "react";
import {
  Wifi,
  WifiOff,
  Loader2,
  Shield,
  Users,
  IndianRupee,
  Flag,
  Crosshair,
  Trophy,
} from "lucide-react";
import { useMultiplayerStore } from "@/multiplayer/socketClient";
import { useGameStore } from "@/stores/useGameStore";
import { soundEngine } from "@/game/audio/soundEngine";

export const MultiplayerHUD: React.FC = () => {
  const room = useMultiplayerStore((s) => s.room);
  const connected = useMultiplayerStore((s) => s.connected);
  const reconnecting = useMultiplayerStore((s) => s.reconnecting);
  const pingMs = useMultiplayerStore((s) => s.pingMs);
  const playerId = useMultiplayerStore((s) => s.playerId);
  const match = useMultiplayerStore((s) => s.match);
  const summary = useMultiplayerStore((s) => s.summary);
  const startMatch = useMultiplayerStore((s) => s.startMatch);
  const leaveRoom = useMultiplayerStore((s) => s.leaveRoom);
  const screen = useGameStore((s) => s.screen);
  const returnToMenu = useGameStore((s) => s.returnToMenu);

  if (!room || screen === "menu") return null;

  const isHost = room.hostId === playerId;
  const isShowdown = room.mode === "passenger_showdown" && Boolean(match?.showdown);
  const isDashRace = room.mode === "dash_race";
  const sd = match?.showdown;
  const cVal = Math.ceil(match?.countdownRemaining ?? 0);

  const formatTime = (sec: number) => {
    const clamped = Math.max(0, sec);
    const m = Math.floor(clamped / 60);
    const s = Math.floor(clamped % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const myRank = match?.standings
    ? Math.max(1, match.standings.findIndex((x) => x.id === playerId) + 1)
    : 1;
  const myRoomPlayer = room.players.find((p) => p.id === playerId);
  const totalCps = match?.checkpoints?.length ?? 8;
  const nextCpObj =
    isDashRace && match?.checkpoints && myRoomPlayer
      ? match.checkpoints[Math.min(totalCps - 1, myRoomPlayer.cpIdx)]
      : null;

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Compact Connection / Ping Indicator Pill (Top-Center-Right, never blocks gameplay) */}
      <div className="fixed bottom-4 right-56 hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/85 border border-white/15 backdrop-blur-md text-[10px] font-bold shadow-lg">
        {reconnecting ? (
          <>
            <Loader2 className="w-3 h-3 text-amber-400 animate-spin" />
            <span className="text-amber-300">RECONNECTING...</span>
          </>
        ) : connected ? (
          <>
            <Wifi className="w-3 h-3 text-emerald-400" />
            <span className="text-emerald-300">LIVE</span>
            {pingMs !== null && (
              <span className="text-slate-300 font-mono">• {pingMs}ms</span>
            )}
          </>
        ) : (
          <>
            <WifiOff className="w-3 h-3 text-red-400" />
            <span className="text-red-300">OFFLINE</span>
          </>
        )}
      </div>

      {/* Synchronized 3-2-1-GO! Countdown */}
      {match?.phase === "countdown" && (
        <div className="fixed inset-0 flex items-center justify-center bg-rickshaw-dark/35 backdrop-blur-[1px]">
          <div className="text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-rickshaw-yellow mb-2 drop-shadow">
              {room.mode.replace("_", " ")} • ROOM {room.code} • {room.players.length} PLAYERS
            </p>
            <div
              className="font-display text-8xl sm:text-9xl text-rickshaw-yellow drop-shadow-[0_8px_0_#0F172A] animate-pulse"
              style={{ WebkitTextStroke: "3px #0F172A" }}
            >
              {cVal > 0 ? cVal : "GO!"}
            </div>
          </div>
        </div>
      )}

      {/* Top-Center: Shared Authoritative Showdown / Dash Race Status Pill */}
      {(isShowdown || isDashRace) && match && match.phase !== "summary" && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[92vw]">
          {isShowdown && sd ? (
            <div className="bg-rickshaw-navy/90 border-2 border-rickshaw-yellow/80 rounded-2xl px-4 py-2 shadow-2xl backdrop-blur-md flex items-center gap-3 flex-wrap justify-center">
              <span className="font-display text-sm text-rickshaw-yellow tabular-nums">
                {formatTime(match.timeRemaining)}
              </span>
              <span className="w-px h-4 bg-white/20" />
              <span className="flex items-center gap-1.5 text-xs font-bold text-white">
                <Users className="w-3.5 h-3.5 text-rickshaw-teal" />
                {sd.passengerStatus === "waiting" && (
                  <>
                    WAITING: <span className="text-rickshaw-yellow">{sd.passengerName}</span>
                    <span className="text-slate-300 font-normal">({sd.pickupLabel})</span>
                  </>
                )}
                {sd.passengerStatus === "onboard" && (
                  <>
                    ONBOARD:{" "}
                    <span
                      className={
                        sd.carrierId === playerId ? "text-emerald-400" : "text-rickshaw-orange"
                      }
                    >
                      {sd.carrierId === playerId ? "YOU" : sd.carrierName}
                    </span>
                    <span className="text-slate-300 font-normal">→ {sd.dropoffLabel}</span>
                  </>
                )}
                {sd.passengerStatus === "delivered" && (
                  <span className="text-emerald-400">DELIVERED! Next passenger soon...</span>
                )}
              </span>
              <span className="inline-flex items-center gap-0.5 text-xs font-display text-emerald-400 bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 rounded-full">
                <IndianRupee className="w-3 h-3" />
                {sd.passengerFare}
              </span>
              {sd.passengerStatus === "onboard" && sd.protectionRemaining > 0 && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-300 bg-sky-500/20 border border-sky-400/40 px-2 py-0.5 rounded-full">
                  <Shield className="w-3 h-3" />
                  {sd.protectionRemaining.toFixed(1)}s
                </span>
              )}
            </div>
          ) : (
            <div className="bg-rickshaw-navy/90 border-2 border-rickshaw-orange/80 rounded-2xl px-4 py-2 shadow-2xl backdrop-blur-md flex items-center gap-3 flex-wrap justify-center">
              <span className="font-display text-lg text-rickshaw-yellow">
                POS {myRank}/{room.players.length}
              </span>
              <span className="w-px h-4 bg-white/20" />
              <span className="flex items-center gap-1 text-xs font-bold text-white">
                <Flag className="w-3.5 h-3.5 text-rickshaw-orange" />
                CP {Math.min(totalCps, (myRoomPlayer?.cpIdx ?? 0) + 1)}/{totalCps}
                {nextCpObj && (
                  <span className="text-slate-300 font-normal">({nextCpObj.label})</span>
                )}
              </span>
              <span className="text-xs font-mono text-slate-300">{formatTime(match.elapsed)}</span>
            </div>
          )}

          {/* Shared Snatch Progress Bar */}
          {isShowdown && sd?.snatch && (
            <div
              className={`w-72 rounded-xl px-3 py-2 border-2 backdrop-blur-md shadow-xl ${
                sd.snatch.targetId === playerId
                  ? "bg-red-950/90 border-red-500"
                  : "bg-rickshaw-navy/95 border-rickshaw-yellow"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                <span className="flex items-center gap-1 text-white">
                  <Crosshair className="w-3.5 h-3.5 text-rickshaw-yellow animate-spin" />
                  {sd.snatch.attackerId === playerId
                    ? `SNATCHING FROM ${sd.snatch.targetName.toUpperCase()}...`
                    : `${sd.snatch.attackerName.toUpperCase()} SNATCHING!`}
                </span>
                <span className="font-mono text-rickshaw-yellow">
                  {Math.round(sd.snatch.progress * 100)}%
                </span>
              </div>
              <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    sd.snatch.targetId === playerId ? "bg-red-500" : "bg-rickshaw-yellow"
                  }`}
                  style={{ width: `${Math.round(sd.snatch.progress * 100)}%` }}
                />
              </div>
            </div>
          )}

          {isShowdown && sd?.eventMessage && (
            <div className="bg-slate-950/90 border border-white/20 text-white text-xs font-bold px-3.5 py-1.5 rounded-full shadow-lg">
              {sd.eventMessage}
            </div>
          )}
        </div>
      )}

      {/* Synchronized Multiplayer Match Summary Overlay */}
      {summary && (
        <div className="fixed inset-0 z-40 pointer-events-auto bg-rickshaw-dark/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-rickshaw-navy border-2 border-rickshaw-yellow rounded-3xl p-6 text-center shadow-2xl text-white">
            <Trophy className="w-10 h-10 text-rickshaw-yellow mx-auto mb-2" />
            <h2 className="font-display text-3xl text-rickshaw-yellow mb-1">
              {summary.standings[0]?.id === playerId ? "VICTORY!" : "MATCH COMPLETE"}
            </h2>
            <p className="text-xs text-slate-300 uppercase tracking-wider mb-4">
              {summary.mode.replace("_", " ")} • ROOM {room.code}
            </p>
            <div className="space-y-1.5 text-left mb-5 max-h-56 overflow-y-auto">
              {summary.standings.map((st, idx) => (
                <div
                  key={st.id}
                  className={`flex items-center justify-between px-3 py-2 rounded-xl text-xs border ${
                    st.id === playerId
                      ? "bg-rickshaw-yellow/20 border-rickshaw-yellow/70 font-bold"
                      : "bg-slate-900/75 border-white/10"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="font-display text-sm text-rickshaw-yellow w-5">
                      #{idx + 1}
                    </span>
                    <span
                      className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                      style={{ backgroundColor: st.bodyColor }}
                    />
                    <span className="truncate">
                      {st.name}
                      {st.id === playerId ? " (You)" : ""}
                    </span>
                  </span>
                  <span className="font-mono text-emerald-400 shrink-0">
                    {summary.mode === "passenger_showdown"
                      ? `₹${st.earnings} (${st.deliveries}d/${st.snatches}s)`
                      : st.finishTimeSec !== null
                      ? `${st.finishTimeSec.toFixed(2)}s`
                      : `CP ${st.cpIdx}/${totalCps}`}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              {isHost && (
                <button
                  onClick={() => {
                    soundEngine.playMenuClick();
                    startMatch();
                  }}
                  className="flex-1 py-3 rounded-xl bg-rickshaw-yellow text-rickshaw-navy font-display text-sm"
                >
                  REMATCH
                </button>
              )}
              <button
                onClick={() => {
                  soundEngine.playMenuClick();
                  leaveRoom();
                  returnToMenu();
                }}
                className="flex-1 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-xs"
              >
                LEAVE ROOM
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
