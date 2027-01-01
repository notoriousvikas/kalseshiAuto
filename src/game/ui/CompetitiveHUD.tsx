"use client";

import React from "react";
import { Shield, Flag, Users, IndianRupee, Crosshair, AlertTriangle } from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { useMultiplayerStore } from "@/multiplayer/socketClient";

export const CompetitiveHUD: React.FC = () => {
  const mode = useGameStore((s) => s.mode);
  const snap = useGameStore((s) => s.competitiveSnapshot);
  const inMpRoom = useMultiplayerStore((s) => s.room !== null);

  if (inMpRoom || !snap.active || (mode !== "passenger_showdown" && mode !== "dash_race")) {
    return null;
  }

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const isShowdown = mode === "passenger_showdown";
  const cVal = Math.ceil(snap.countdown);

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* 3-2-1-GO! Start Countdown */}
      {snap.countdown > 0 && (
        <div className="fixed inset-0 flex items-center justify-center bg-rickshaw-dark/35 backdrop-blur-[1px]">
          <div className="text-center">
            <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-rickshaw-yellow mb-2 drop-shadow">
              {isShowdown ? "Passenger Showdown" : "Dash Race"} • {snap.arenaLabel} • 5 Autos
            </p>
            <div
              className="font-display text-8xl sm:text-9xl text-rickshaw-yellow drop-shadow-[0_8px_0_#0F172A] animate-pulse"
              style={{ WebkitTextStroke: "3px #0F172A" }}
            >
              {snap.arenaLoading ? "..." : cVal > 0 ? cVal : "GO!"}
            </div>
          </div>
        </div>
      )}

      {/* Top-Center: Status Pill (Shared Passenger OR Dash Race Progress) */}
      <div className="fixed top-4 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-[92vw]">
        {isShowdown ? (
          <div className="bg-rickshaw-navy/90 border-2 border-rickshaw-yellow/80 rounded-2xl px-4 py-2 shadow-2xl backdrop-blur-md flex items-center gap-3 flex-wrap justify-center">
            <span className="font-display text-sm text-rickshaw-yellow tabular-nums">
              {formatTime(snap.timeRemaining)}
            </span>
            <span className="w-px h-4 bg-white/20" />
            <span className="flex items-center gap-1.5 text-xs font-bold text-white">
              <Users className="w-3.5 h-3.5 text-rickshaw-teal" />
              {snap.passengerStatus === "waiting" && (
                <>
                  WAITING: <span className="text-rickshaw-yellow">{snap.passengerName}</span>
                  <span className="text-slate-300 font-normal">({snap.pickupLabel})</span>
                </>
              )}
              {snap.passengerStatus === "onboard" && (
                <>
                  ONBOARD:{" "}
                  <span className={snap.carrierId === "player" ? "text-emerald-400" : "text-rickshaw-orange"}>
                    {snap.carrierId === "player" ? "YOU" : snap.carrierName}
                  </span>
                  <span className="text-slate-300 font-normal">→ {snap.dropoffLabel}</span>
                </>
              )}
              {snap.passengerStatus === "delivered" && (
                <span className="text-emerald-400">DELIVERED! Next passenger soon...</span>
              )}
              {snap.passengerStatus === "spawning" && (
                <span className="text-slate-300">Locating passenger...</span>
              )}
            </span>
            <span className="inline-flex items-center gap-0.5 text-xs font-display text-emerald-400 bg-emerald-500/15 border border-emerald-400/40 px-2 py-0.5 rounded-full">
              <IndianRupee className="w-3 h-3" />
              {snap.passengerFare}
            </span>
            {snap.passengerStatus === "onboard" && snap.protectionRemaining > 0 && (
              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-sky-300 bg-sky-500/20 border border-sky-400/40 px-2 py-0.5 rounded-full">
                <Shield className="w-3 h-3" />
                {snap.protectionRemaining.toFixed(1)}s
              </span>
            )}
          </div>
        ) : (
          <div className="bg-rickshaw-navy/90 border-2 border-rickshaw-orange/80 rounded-2xl px-4 py-2 shadow-2xl backdrop-blur-md flex items-center gap-3 flex-wrap justify-center">
            <span className="font-display text-lg text-rickshaw-yellow">
              POS {snap.playerRank}/5
            </span>
            <span className="w-px h-4 bg-white/20" />
            <span className="flex items-center gap-1 text-xs font-bold text-white">
              <Flag className="w-3.5 h-3.5 text-rickshaw-orange" />
              CP {Math.min(snap.totalCheckpoints, snap.playerNextCp + 1)}/{snap.totalCheckpoints}
              <span className="text-slate-300 font-normal">({snap.nextCpLabel})</span>
            </span>
            <span className="text-xs font-mono text-rickshaw-teal">{snap.playerDistToFinish}m left</span>
            <span className="text-xs font-mono text-slate-300">{formatTime(snap.elapsed)}</span>
          </div>
        )}

        {/* Active Snatch Progress Bar (shown to attacker & carrier!) */}
        {isShowdown && snap.snatch && (
          <div
            className={`w-72 rounded-xl px-3 py-2 border-2 backdrop-blur-md shadow-xl ${
              snap.snatch.blockedByWall
                ? "bg-slate-900/90 border-red-400/80"
                : snap.snatch.targetId === "player"
                ? "bg-red-950/90 border-red-500"
                : "bg-rickshaw-navy/95 border-rickshaw-yellow"
            }`}
          >
            <div className="flex items-center justify-between text-[11px] font-bold mb-1">
              <span className="flex items-center gap-1 text-white">
                {snap.snatch.blockedByWall ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                ) : (
                  <Crosshair className="w-3.5 h-3.5 text-rickshaw-yellow animate-spin" />
                )}
                {snap.snatch.blockedByWall
                  ? "SNATCH BLOCKED BY WALL"
                  : snap.snatch.attackerId === "player"
                  ? `SNATCHING FROM ${snap.snatch.targetName.toUpperCase()}...`
                  : `${snap.snatch.attackerName.toUpperCase()} SNATCHING!`}
              </span>
              <span className="font-mono text-rickshaw-yellow">
                {Math.round(snap.snatch.progress * 100)}%
              </span>
            </div>
            <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-75 ${
                  snap.snatch.targetId === "player" ? "bg-red-500" : "bg-rickshaw-yellow"
                }`}
                style={{ width: `${Math.round(snap.snatch.progress * 100)}%` }}
              />
            </div>
          </div>
        )}

        {/* Match Event Banner */}
        {snap.eventMessage && (
          <div className="bg-slate-950/90 border border-white/20 text-white text-xs font-bold px-3.5 py-1.5 rounded-full shadow-lg">
            {snap.eventMessage}
          </div>
        )}
      </div>

      {/* Left Compact 5-Competitor Live Leaderboard */}
      <div className="fixed left-4 top-32 sm:top-36 w-52 bg-slate-950/90 border border-white/20 rounded-2xl p-2.5 backdrop-blur-md shadow-2xl">
        <div className="flex items-center justify-between text-[10px] font-extrabold uppercase tracking-wider text-rickshaw-teal mb-1.5 px-1">
          <span>{isShowdown ? "Showdown Ranks" : "Race Standings"}</span>
          <span>5 Autos</span>
        </div>
        <div className="space-y-1">
          {snap.competitors.map((c, idx) => {
            const isCarrier = isShowdown && snap.passengerStatus === "onboard" && snap.carrierId === c.id;
            return (
              <div
                key={c.id}
                className={`flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg text-[11px] ${
                  c.isPlayer
                    ? "bg-rickshaw-yellow/20 border border-rickshaw-yellow/55 text-white font-bold"
                    : "text-slate-200 bg-white/5"
                }`}
              >
                <span className="flex items-center gap-1.5 min-w-0">
                  <span className="font-mono text-[10px] text-slate-400 w-3">{idx + 1}</span>
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 border border-white/40"
                    style={{ backgroundColor: c.accentHex }}
                  />
                  <span className="truncate">{c.isPlayer ? "You" : c.name}</span>
                  {isCarrier && (
                    <span className="text-[9px] bg-rickshaw-yellow text-slate-950 font-extrabold px-1 rounded">
                      ★
                    </span>
                  )}
                </span>
                <span className="font-mono text-[10px] text-rickshaw-teal shrink-0">
                  {isShowdown
                    ? `₹${c.earnings}`
                    : c.finishTimeSec !== null
                    ? `${c.finishTimeSec.toFixed(1)}s`
                    : `CP${c.cpIdx}/${snap.totalCheckpoints}`}
                </span>
              </div>
            );
          })}
        </div>
        {isShowdown && (
          <p className="text-[9px] text-slate-400 mt-1.5 px-1 leading-tight">
            Slow ≤23 km/h within {snap.pickupRadius.toFixed(1)}m to pick up • Hold within{" "}
            {snap.snatchRadius.toFixed(1)}m (1.5s) to snatch
          </p>
        )}
      </div>
    </div>
  );
};
