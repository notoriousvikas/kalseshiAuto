"use client";

import React, { useEffect, useState } from "react";
import { useGameStore } from "@/stores/useGameStore";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { aiDebugSnapshotRef } from "@/game/ai/trafficState";
import { mpNetRef, useMultiplayerStore } from "@/multiplayer/socketClient";

export const DevTelemetryOverlay: React.FC = () => {
  const open = useGameStore((s) => s.devTelemetryOpen);
  const showColliders = useGameStore((s) => s.showColliderWireframes);
  const toggleOpen = useGameStore((s) => s.toggleDevTelemetry);
  const toggleColliders = useGameStore((s) => s.toggleColliderWireframes);
  const [snap, setSnap] = useState(devTelemetryRef.current);

  useEffect(() => {
    if (!open) return;
    const id = setInterval(() => setSnap({ ...devTelemetryRef.current }), 250);
    return () => clearInterval(id);
  }, [open]);

  if (!open) return null;

  const fmt = (n: number) => n.toFixed(2);
  const aiSnap = aiDebugSnapshotRef.current;
  const mpRoom = useMultiplayerStore.getState().room;
  const mpPing = mpNetRef.pingMs;

  return (
    <div className="fixed right-20 top-44 z-30 w-80 bg-slate-950/90 border border-sky-400/60 rounded-2xl p-3 text-[11px] font-mono text-slate-200 shadow-2xl backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-white/10 pb-1.5 mb-2">
        <span className="font-bold text-sky-400">DEV TELEMETRY [F4]</span>
        <button
          onClick={toggleOpen}
          className="text-slate-400 hover:text-white px-1"
          aria-label="Close dev telemetry"
        >
          ✕
        </button>
      </div>

      <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[10px]">
        <span>FPS: <strong className="text-white">{snap.fps}</strong> (avg {snap.avgFps} / min {snap.minFps})</span>
        <span>Frame: <strong className="text-white">{snap.frameTimeMs.toFixed(1)} ms</strong></span>
        <span>Draw Calls: <strong className="text-amber-300">{snap.calls}</strong></span>
        <span>Triangles: <strong className="text-amber-300">{snap.triangles.toLocaleString()}</strong></span>
        <span>Geoms: <strong className="text-slate-200">{snap.geometries}</strong></span>
        <span>Textures: <strong className="text-slate-200">{snap.textures}</strong></span>
        <span>Heap: <strong className="text-emerald-300">{snap.heapMb !== null ? `${snap.heapMb.toFixed(1)} MB` : "N/A"}</strong></span>
        <span>Preset: <strong className="text-sky-300">{snap.graphicsPreset === "auto" ? `auto→${snap.effectivePreset}` : snap.graphicsPreset}</strong></span>
        <span className="col-span-2">Res: <strong className="text-slate-300">{snap.resolution || "—"}</strong></span>
        <span>Traffic: <strong className="text-white">{aiSnap.vehicleCount}</strong></span>
        <span>NPCs/Cows: <strong className="text-white">{aiSnap.pedestrianCount}/{aiSnap.cowCount}</strong></span>
        <span className="col-span-2">Stream: <strong className="text-cyan-300">{snap.activeDistrict}</strong> ({snap.streamedChunks}/{snap.totalChunks} ch, {snap.activeColliderChunks} col)</span>
        <span>Mode: <strong className="text-emerald-400">{snap.playerMode}</strong></span>
        <span>Speed: <strong className="text-white">{snap.vehicleSpeedKmh.toFixed(1)} km/h</strong></span>
        <span>Heading: <strong className="text-white">{snap.vehicleHeadingDeg.toFixed(0)}°</strong></span>
        <span>Gear: <strong className="text-amber-300">{snap.vehicleGear}</strong></span>
        <span>Slip: <strong className="text-white">{snap.vehicleSlipDeg.toFixed(1)}°</strong></span>
        <span>Lat G: <strong className="text-white">{snap.vehicleLatG.toFixed(2)}g</strong></span>
        <span className="col-span-2">Assets: <strong className={snap.failedAssets.length > 0 ? "text-red-400" : "text-emerald-400"}>{snap.loadedAssets}/{snap.totalAssets} ({snap.failedAssets.length} err)</strong></span>
        {mpRoom && (
          <span className="col-span-2">MP: <strong className="text-emerald-400">{mpRoom.code}</strong> ({mpRoom.players.length}p, {mpPing !== null ? `${mpPing}ms` : "—"})</span>
        )}
      </div>

      <div className="mt-2 pt-1.5 border-t border-white/10 space-y-1 text-[10px]">
        <div>Player XYZ: <span className="text-slate-300">{fmt(snap.playerPos[0])}, {fmt(snap.playerPos[1])}, {fmt(snap.playerPos[2])}</span></div>
        <div>Camera XYZ: <span className="text-slate-300">{fmt(snap.cameraPos[0])}, {fmt(snap.cameraPos[1])}, {fmt(snap.cameraPos[2])}</span></div>
        <div>
          Ground Ray:{" "}
          {snap.playerMode === "DRIVING" ? (
            <span className={snap.vehicleGroundedWheels > 0 ? "text-emerald-400" : "text-red-400"}>
              {snap.vehicleGroundedWheels}/3 wheels ({snap.vehicleGroundDist.toFixed(2)}m)
            </span>
          ) : (
            <span className={snap.footGrounded ? "text-emerald-400" : "text-red-400"}>
              {snap.footGrounded ? "GROUNDED" : "AIRBORNE"} ({snap.footGroundDist.toFixed(2)}m)
            </span>
          )}
        </div>
      </div>

      <div className="mt-2 pt-1.5 border-t border-white/10 flex items-center justify-between text-[10px]">
        <span>Collider Wireframes</span>
        <button
          onClick={toggleColliders}
          className={`px-2 py-0.5 rounded font-bold ${
            showColliders
              ? "bg-sky-400 text-slate-950"
              : "bg-slate-800 text-slate-300 border border-white/15"
          }`}
        >
          {showColliders ? "ON" : "OFF"}
        </button>
      </div>

      {snap.failedAssets.length > 0 && (
        <div className="mt-2 pt-1.5 border-t border-red-500/30 text-[10px] text-red-300 max-h-16 overflow-y-auto">
          {snap.failedAssets.map((url, idx) => (
            <div key={idx} className="truncate">404/ERR: {url}</div>
          ))}
        </div>
      )}
    </div>
  );
};
