"use client";

import React, { useEffect, useState } from "react";
import { useGameStore } from "@/stores/useGameStore";
import { aiDebugSnapshotRef } from "@/game/ai/trafficState";

export const AiDebugOverlay: React.FC = () => {
  const aiDebugOpen = useGameStore((s) => s.aiDebugOpen);
  const toggleAiDebug = useGameStore((s) => s.toggleAiDebug);
  const [snap, setSnap] = useState(aiDebugSnapshotRef.current);

  useEffect(() => {
    if (!aiDebugOpen) return;
    const id = setInterval(() => setSnap({ ...aiDebugSnapshotRef.current }), 250);
    return () => clearInterval(id);
  }, [aiDebugOpen]);

  if (!aiDebugOpen) return null;

  const phaseColor = snap.phase.includes("AMBER")
    ? "text-amber-300"
    : snap.nsGreen
    ? "text-emerald-400"
    : "text-sky-300";

  return (
    <div className="fixed right-4 top-44 z-30 w-80 bg-slate-950/90 border border-emerald-400/60 rounded-2xl p-3 text-[11px] font-mono text-slate-200 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 mb-2">
        <span className="font-bold text-emerald-400">AI TRAFFIC DEBUG [F3]</span>
        <button onClick={toggleAiDebug} className="text-slate-400 hover:text-white">
          ✕
        </button>
      </div>
      <div className="grid grid-cols-2 gap-1 mb-2 text-[10px]">
        <span>Vehicles: {snap.vehicleCount}</span>
        <span>Pedestrians: {snap.pedestrianCount}</span>
        <span>Cows: {snap.cowCount}</span>
        <span className={snap.stuckCount > 0 ? "text-red-400" : "text-emerald-400"}>
          Stuck: {snap.stuckCount}
        </span>
        <span className={`col-span-2 ${phaseColor}`}>Signal: {snap.phase}</span>
      </div>
      <div className="space-y-1 max-h-44 overflow-y-auto border-t border-white/10 pt-1.5">
        {snap.vehicles.map((v) => (
          <div key={v.id} className="flex justify-between text-[10px] gap-1">
            <span className="text-amber-300 shrink-0">{v.id}</span>
            <span className="truncate">{v.state}</span>
            <span className="text-slate-400 shrink-0">
              {v.reason !== "NONE" ? v.reason : `${v.speed}km/h`}
            </span>
          </div>
        ))}
        {snap.pedestrians.map((p) => (
          <div key={p.id} className="flex justify-between text-[10px] text-sky-300 gap-1">
            <span className="shrink-0">{p.id}</span>
            <span className="truncate">{p.state}</span>
            <span className="text-slate-400 shrink-0">{p.reason}</span>
          </div>
        ))}
      </div>
    </div>
  );
};
