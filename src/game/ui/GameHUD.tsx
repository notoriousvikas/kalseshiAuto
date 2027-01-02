"use client";

import React, { useEffect, useMemo, useState } from "react";
import { perfStatsRef } from "@/game/optimization/PerfMonitor";
import { getCityLayout } from "@/game/world/cityGenerator";
import { useCpOsmData } from "@/game/world/osm/cpMapData";
import { useIndiaGateOsmData } from "@/game/world/osm/indiaGateMapData";
import { useOldDelhiOsmData } from "@/game/world/osm/oldDelhiMapData";
import { useDistrictOsmData } from "@/game/world/osm/districtLoader";
import {
  Camera,
  Flame,
  IndianRupee,
  Pause,
  Volume2,
  MapPin,
  Clock,
  Sun,
  Sunset,
  Moon,
  CloudRain,
} from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { CITY_HALF_SIZE, DISTRICTS } from "@/game/config/constants";
import { RACE_CHECKPOINTS } from "@/game/config/platforms";
import { soundEngine } from "@/game/audio/soundEngine";
import { useMultiplayerStore, mpNetRef } from "@/multiplayer/socketClient";
import { findRoadPath } from "@/game/competitive/roadGraph";

export const GameHUD: React.FC = () => {
  const telemetry = useGameStore((s) => s.telemetry);
  const money = useGameStore((s) => s.money);
  const mode = useGameStore((s) => s.mode);
  const timeRemaining = useGameStore((s) => s.timeRemaining);
  const showMinimap = useGameStore((s) => s.settings.showMinimap);
  const cameraMode = useGameStore((s) => s.cameraMode);
  const activeRide = useGameStore((s) => s.activeRide);
  const isOnFoot = useGameStore((s) => s.isOnFoot);
  const footPosition = useGameStore((s) => s.footPosition);
  const footNotice = useGameStore((s) => s.footNotice);
  const onFootStamina = useGameStore((s) => s.onFootStamina);
  const isCrouching = useGameStore((s) => s.isCrouching);
  const raceCheckpointIndex = useGameStore((s) => s.raceCheckpointIndex);
  const racePosition = useGameStore((s) => s.racePosition);
  const raceElapsed = useGameStore((s) => s.raceElapsed);
  const ridesCompleted = useGameStore((s) => s.ridesCompleted);
  const compSnap = useGameStore((s) => s.competitiveSnapshot);
  const isCompetitive = mode === "passenger_showdown" || mode === "dash_race";
  const damage = useGameStore((s) => s.damage);
  const timeOfDay = useGameStore((s) => s.settings.timeOfDay);
  const weather = useGameStore((s) => s.settings.weather);
  const updateSettings = useGameStore((s) => s.updateSettings);
  const pauseGame = useGameStore((s) => s.pauseGame);
  const cycleCamera = useGameStore((s) => s.cycleCamera);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const mpRoom = useMultiplayerStore((s) => s.room);
  const mpPlayerId = useMultiplayerStore((s) => s.playerId);
  const mpMatch = useMultiplayerStore((s) => s.match);
  const osmData = useCpOsmData();
  const igData = useIndiaGateOsmData();
  const odData = useOldDelhiOsmData();
  const kbData = useDistrictOsmData("karol-bagh");
  const rgData = useDistrictOsmData("rajouri-garden");
  const hkData = useDistrictOsmData("hauz-khas");

  const [perf, setPerf] = useState(perfStatsRef.current);
  useEffect(() => {
    const id = setInterval(() => setPerf({ ...perfStatsRef.current }), 1000);
    return () => clearInterval(id);
  }, []);

  const districtInfo = DISTRICTS[telemetry.district];

  const formatTime = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  const distToAuto = Math.hypot(
    footPosition[0] - telemetry.position[0],
    footPosition[2] - telemetry.position[2]
  );

  const cityLayout = useMemo(() => getCityLayout(), []);
  const nearChaiStall = useMemo(() => {
    if (!isOnFoot) return false;
    return cityLayout.props.some(
      (p) =>
        (p.kind === "chai_stall" || p.kind === "food_cart") &&
        Math.hypot(p.x - footPosition[0], p.z - footPosition[2]) <= 4.5
    );
  }, [isOnFoot, cityLayout.props, footPosition]);

  // Compass cardinal direction from heading
  const compassDirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  const rawDeg = (((-telemetry.rotationY * 180) / Math.PI) % 360 + 360) % 360;
  const cardinal = compassDirs[Math.round(rawDeg / 45) % 8];

  const objectiveLabel = activeRide
    ? activeRide.status === "to_pickup"
      ? `Pickup ${activeRide.passengerName} (${Math.round(
          Math.hypot(
            activeRide.pickupPos[0] - (isOnFoot ? footPosition[0] : telemetry.position[0]),
            activeRide.pickupPos[2] - (isOnFoot ? footPosition[2] : telemetry.position[2])
          )
        )}m)`
      : `Dropoff ${activeRide.passengerName} (${Math.round(
          Math.hypot(
            activeRide.dropoffPos[0] - (isOnFoot ? footPosition[0] : telemetry.position[0]),
            activeRide.dropoffPos[2] - (isOnFoot ? footPosition[2] : telemetry.position[2])
          )
        )}m)`
    : mode === "kalesh_race"
    ? `Checkpoint ${Math.min(6, raceCheckpointIndex + 1)}/6`
    : "Explore Delhi or Accept Sawaari";

  // Minimap player dot coordinates (0..100%)
  const activePlayerX = isOnFoot ? footPosition[0] : telemetry.position[0];
  const activePlayerZ = isOnFoot ? footPosition[2] : telemetry.position[2];
  const mapX = ((activePlayerX + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
  const mapZ = ((activePlayerZ + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
  const headingDeg = (-telemetry.rotationY * 180) / Math.PI + 180;

  // Resolve current active objective target for A* minimap routing & turn-by-turn guidance
  let navTargetPos: [number, number, number] | null = null;
  if (mpRoom && mpMatch && mpRoom.mode === "passenger_showdown" && mpMatch.showdown) {
    if (mpMatch.showdown.passengerStatus === "waiting") navTargetPos = mpMatch.showdown.pickupPos;
    else if (mpMatch.showdown.passengerStatus === "onboard") navTargetPos = mpMatch.showdown.dropoffPos;
  } else if (mpRoom && mpMatch && mpRoom.mode === "dash_race" && mpMatch.checkpoints.length) {
    const me = mpRoom.players.find((p) => p.id === mpPlayerId);
    navTargetPos = mpMatch.checkpoints[Math.min(mpMatch.checkpoints.length - 1, me?.cpIdx ?? 0)].pos;
  } else if (mode === "passenger_showdown" && compSnap.active) {
    if (compSnap.passengerStatus === "waiting") navTargetPos = compSnap.pickupPos;
    else if (compSnap.passengerStatus === "onboard") navTargetPos = compSnap.dropoffPos;
  } else if (mode === "dash_race" && compSnap.active) {
    navTargetPos = compSnap.nextCpPos;
  } else if (mode === "kalesh_race") {
    navTargetPos = RACE_CHECKPOINTS[Math.min(5, raceCheckpointIndex)].pos;
  } else if (activeRide) {
    navTargetPos = activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
  }

  const inHubNav = Math.abs(activePlayerX) <= 170 && Math.abs(activePlayerZ) <= 170;
  const hubRoutePts = useMemo(() => {
    if (!navTargetPos || !inHubNav || Math.abs(navTargetPos[0]) > 170 || Math.abs(navTargetPos[2]) > 170) {
      return null;
    }
    return findRoadPath(activePlayerX, activePlayerZ, navTargetPos[0], navTargetPos[2]);
  }, [
    inHubNav,
    navTargetPos?.[0],
    navTargetPos?.[2],
    Math.round(activePlayerX / 6),
    Math.round(activePlayerZ / 6),
  ]);

  let turnHint: string | null = null;
  if (navTargetPos && !isOnFoot) {
    const dist = Math.hypot(navTargetPos[0] - activePlayerX, navTargetPos[2] - activePlayerZ);
    if (dist < 18) {
      turnHint = "● Destination ahead";
    } else {
      const nextPt = hubRoutePts && hubRoutePts.length > 0 ? hubRoutePts[0] : [navTargetPos[0], navTargetPos[2]];
      const desiredYaw = Math.atan2(nextPt[0] - activePlayerX, nextPt[1] - activePlayerZ);
      const diff = ((desiredYaw - telemetry.rotationY + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      if (Math.abs(diff) < 0.45) turnHint = `↑ Straight • ${Math.round(dist)}m`;
      else if (Math.abs(diff) > 2.35) turnHint = `↻ U-turn • ${Math.round(dist)}m`;
      else if (diff > 0) turnHint = `← Turn left • ${Math.round(dist)}m`;
      else turnHint = `→ Turn right • ${Math.round(dist)}m`;
    }
  }

  const camLabel =
    cameraMode === "close_chase"
      ? "CLOSE"
      : cameraMode === "wide_chase"
      ? "WIDE"
      : cameraMode === "first_person"
      ? "CAB"
      : cameraMode === "front_view"
      ? "FRONT"
      : "CHASE";

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6 select-none">
      {/* Top Bar */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Center: Compact Compass & Objective Strip (shown only during active solo ride or old race!) */}
        {!isCompetitive && (activeRide || mode !== "free_roam") && (
          <div className="hidden lg:flex fixed top-4 left-1/2 -translate-x-1/2 z-10 items-center gap-2.5 bg-rickshaw-navy/80 border border-white/15 px-4 py-1.5 rounded-full backdrop-blur-md shadow-lg">
            <span className="font-display text-xs text-rickshaw-yellow w-6 text-center">
              {cardinal}
            </span>
            <span className="w-px h-3.5 bg-white/20" />
            <span className="text-[11px] font-bold text-slate-200 tracking-wide">
              {objectiveLabel}
            </span>
          </div>
        )}
        {/* Top-Left: District + Money + Mode Timer */}
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <div className="bg-rickshaw-navy/85 border-2 border-rickshaw-yellow/70 px-3.5 py-2 rounded-xl backdrop-blur-md flex items-center gap-2 shadow-lg">
              <IndianRupee className="w-4 h-4 text-rickshaw-yellow" />
              <span className="font-display text-lg text-white">
                {money.toLocaleString()}
              </span>
            </div>

            {mode === "sawaari_challenge" && (
              <div className="bg-rickshaw-orange/90 border-2 border-rickshaw-navy px-3.5 py-2 rounded-xl flex items-center gap-2 shadow-lg">
                <Clock className="w-4 h-4 text-rickshaw-navy" />
                <span className="font-display text-lg text-rickshaw-navy">
                  {formatTime(timeRemaining)}
                </span>
                <span className="text-[11px] font-extrabold text-rickshaw-navy/85 border-l border-rickshaw-navy/30 pl-2">
                  {ridesCompleted}/3 Goal
                </span>
              </div>
            )}

            {mode === "kalesh_race" && (
              <div className="bg-rickshaw-yellow/95 border-2 border-rickshaw-navy px-3.5 py-2 rounded-xl flex items-center gap-3 shadow-lg text-rickshaw-navy">
                <span className="font-display text-lg">POS {racePosition}/4</span>
                <span className="text-xs font-extrabold">
                  CP {Math.min(6, raceCheckpointIndex + 1)}/6 • {formatTime(raceElapsed)}
                </span>
              </div>
            )}
          </div>

          <div className="bg-rickshaw-navy/80 border border-white/15 px-3 py-1.5 rounded-xl backdrop-blur-md inline-flex items-center gap-2 w-fit">
            <MapPin className="w-4 h-4 text-rickshaw-teal" />
            <span className="text-xs font-bold text-white">{districtInfo.name}</span>
            <span className="text-[11px] text-rickshaw-yellow font-semibold">
              {districtInfo.hindiTag}
            </span>
          </div>

          {/* Minimal Vehicle Health Strip (surface & FPS/DC moved to F4 Dev Telemetry!) */}
          <div className="flex items-center gap-2">
            <div className="bg-rickshaw-navy/75 border border-white/15 px-2.5 py-1 rounded-lg backdrop-blur-md flex items-center gap-2">
              <span className="text-[10px] font-bold uppercase text-slate-400">HP</span>
              <div className="w-16 h-1.5 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className={`h-full ${
                    damage.health > 60
                      ? "bg-emerald-400"
                      : damage.health > 30
                      ? "bg-amber-400"
                      : "bg-red-500"
                  }`}
                  style={{ width: `${damage.health}%` }}
                />
              </div>
            </div>
            {telemetry.isDrifting && (
              <span className="bg-rickshaw-orange text-rickshaw-navy px-2 py-0.5 rounded-lg font-display text-[10px] animate-pulse">
                DRIFT!
              </span>
            )}
          </div>

          {/* Live Multiplayer Room Leaderboard */}
          {mpRoom && (
            <div className="bg-rickshaw-navy/85 border border-rickshaw-teal/60 rounded-xl px-3 py-2 backdrop-blur-md w-fit min-w-[185px]">
              <div className="flex items-center justify-between text-[10px] font-extrabold text-rickshaw-teal mb-1">
                <span>ROOM {mpRoom.code}</span>
                <span>{mpRoom.players.length}/{mpRoom.maxPlayers}</span>
              </div>
              {(mpMatch?.standings ?? [...mpRoom.players].sort((a, b) => b.earnings - a.earnings))
                .slice(0, 5)
                .map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between gap-2 text-[10px] text-white">
                    <span className="flex items-center gap-1.5 truncate max-w-[120px]">
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: p.bodyColor }}
                      />
                      <span className="truncate">
                        {idx + 1}. {p.name}{p.id === mpPlayerId ? "*" : ""}
                      </span>
                    </span>
                    <span className="text-rickshaw-yellow font-mono shrink-0">
                      {mpRoom.mode === "dash_race"
                        ? p.finishTimeSec !== null
                          ? `${p.finishTimeSec.toFixed(1)}s`
                          : `CP${p.cpIdx}/8`
                        : `₹${p.earnings}`}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* Top-Right: Minimap + Camera & Pause Controls */}
        <div className="flex items-start gap-3">
          {showMinimap && (
            <div className="flex flex-col items-end gap-1.5">
              <button
                onClick={() => {
                  soundEngine.playMenuClick();
                  setActiveModal("map");
                }}
                className="pointer-events-auto relative w-28 h-28 sm:w-32 sm:h-32 rounded-2xl bg-rickshaw-navy/90 border-2 border-rickshaw-teal/70 hover:border-rickshaw-yellow overflow-hidden shadow-xl backdrop-blur-md transition-colors"
                title="Open Full Delhi Map (M)"
              >
              {activePlayerX < -6500 && rgData ? (
                <svg viewBox={`${activePlayerX - 280} ${activePlayerZ - 280} 560 560`} className="absolute inset-0 w-full h-full">
                  {rgData.parks.map((pk) => (<polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />))}
                  {rgData.roads.map((r) => (<polyline key={r.id} points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="none" stroke={r.highway === "primary" || r.highway === "secondary" ? "#38BDF8" : "#64748B"} strokeWidth={Math.max(4, r.width * 0.9)} strokeLinecap="round" />))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="16" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="16" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="18" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="11" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}><polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" /></g>
                </svg>
              ) : activePlayerX < -1800 && activePlayerZ < -1500 && kbData ? (
                <svg viewBox={`${activePlayerX - 280} ${activePlayerZ - 280} 560 560`} className="absolute inset-0 w-full h-full">
                  {kbData.parks.map((pk) => (<polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />))}
                  {kbData.roads.map((r) => (<polyline key={r.id} points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="none" stroke={r.highway === "primary" || r.highway === "secondary" ? "#F59E0B" : "#64748B"} strokeWidth={Math.max(4, r.width * 0.9)} strokeLinecap="round" />))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="16" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="16" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="18" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="11" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}><polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" /></g>
                </svg>
              ) : activePlayerZ > 6500 && hkData ? (
                <svg viewBox={`${activePlayerX - 280} ${activePlayerZ - 280} 560 560`} className="absolute inset-0 w-full h-full">
                  {hkData.parks.map((pk) => (<polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />))}
                  {hkData.roads.map((r) => (<polyline key={r.id} points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="none" stroke={r.highway === "primary" || r.highway === "secondary" ? "#22C55E" : "#64748B"} strokeWidth={Math.max(4, r.width * 0.9)} strokeLinecap="round" />))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="16" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="16" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="18" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="11" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}><polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" /></g>
                </svg>
              ) : activePlayerZ < -2300 && odData ? (
                /* Real OpenStreetMap Old Delhi Minimap */
                <svg
                  viewBox={`${activePlayerX - 280} ${activePlayerZ - 280} 560 560`}
                  className="absolute inset-0 w-full h-full"
                >
                  {odData.parks.map((pk) => (
                    <polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />
                  ))}
                  {odData.roads.map((r) => (
                    <polyline
                      key={r.id}
                      points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                      fill="none"
                      stroke={r.name === "Chandni Chowk" ? "#FACC15" : r.name === "Netaji Subhash Marg" ? "#EF4444" : "#64748B"}
                      strokeWidth={Math.max(4, r.width * 0.9)}
                      strokeLinecap="round"
                    />
                  ))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="16" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="16" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="18" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="11" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}>
                    <polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" />
                  </g>
                </svg>
              ) : (activePlayerZ > 650 || activePlayerX > 380) && igData ? (
                /* Real OpenStreetMap India Gate & Central Vista Minimap */
                <svg
                  viewBox={`${activePlayerX - 280} ${activePlayerZ - 280} 560 560`}
                  className="absolute inset-0 w-full h-full"
                >
                  {igData.parks.map((pk) => (
                    <polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />
                  ))}
                  {igData.waters?.map((wt) => (
                    <polygon key={wt.id} points={wt.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#0284C7" opacity="0.9" />
                  ))}
                  {igData.roads.map((r) => (
                    <polyline
                      key={r.id}
                      points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                      fill="none"
                      stroke={r.roundabout ? "#F97316" : r.name === "Kartavya Path" ? "#FACC15" : "#64748B"}
                      strokeWidth={Math.max(4, r.width * 0.9)}
                      strokeLinecap="round"
                    />
                  ))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="16" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="16" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="18" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="11" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}>
                    <polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" />
                  </g>
                </svg>
              ) : activePlayerZ < -180 && osmData ? (
                /* Real Circular OpenStreetMap Connaught Place Minimap zoomed on player */
                <svg
                  viewBox={`${activePlayerX - 240} ${activePlayerZ - 240} 480 480`}
                  className="absolute inset-0 w-full h-full"
                >
                  {osmData.parks.map((pk) => (
                    <polygon
                      key={pk.id}
                      points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                      fill="#14532D"
                    />
                  ))}
                  {osmData.roads.map((r) => (
                    <polyline
                      key={r.id}
                      points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                      fill="none"
                      stroke={
                        r.name === "Inner Circle" || r.name === "Outer Circle"
                          ? "#FACC15"
                          : r.name === "Middle Circle"
                          ? "#FB923C"
                          : "#64748B"
                      }
                      strokeWidth={Math.max(4, r.width * 0.9)}
                      strokeLinecap="round"
                    />
                  ))}
                  {isCompetitive && compSnap.active && (
                    <>
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "waiting" && <circle cx={compSnap.pickupPos[0]} cy={compSnap.pickupPos[2]} r="14" fill="#FACC15" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && <circle cx={compSnap.dropoffPos[0]} cy={compSnap.dropoffPos[2]} r="14" fill="#10B981" stroke="#0F172A" strokeWidth="3" />}
                      {mode === "dash_race" && <circle cx={compSnap.nextCpPos[0]} cy={compSnap.nextCpPos[2]} r="16" fill="#F97316" stroke="#FFFFFF" strokeWidth="3" />}
                      {compSnap.competitors.filter((c) => !c.isPlayer).map((c) => <circle key={c.id} cx={c.x} cy={c.z} r="10" fill={c.accentHex} stroke="#FFFFFF" strokeWidth="2.5" />)}
                    </>
                  )}
                  <g transform={`translate(${activePlayerX}, ${activePlayerZ}) rotate(${headingDeg})`}>
                    <polygon points="0,-24 14,16 0,8 -14,16" fill="#FACC15" stroke="#0F172A" strokeWidth="4" />
                  </g>
                </svg>
              ) : (
                <>
                  {/* Grid road lines (South City Hub) */}
                  <div className="absolute inset-0 opacity-35">
                    {[19, 34, 50, 66, 81].map((pct) => (
                      <React.Fragment key={pct}>
                        <div
                          className="absolute top-0 bottom-0 w-[2px] bg-slate-400"
                          style={{ left: `${pct}%` }}
                        />
                        <div
                          className="absolute left-0 right-0 h-[2px] bg-slate-400"
                          style={{ top: `${pct}%` }}
                        />
                      </React.Fragment>
                    ))}
                  </div>
                  {/* Real Road-Network A* Route Polyline on South City Hub Minimap */}
                  {hubRoutePts && hubRoutePts.length > 0 && (
                    <svg
                      viewBox={`${-CITY_HALF_SIZE} ${-CITY_HALF_SIZE} ${CITY_HALF_SIZE * 2} ${CITY_HALF_SIZE * 2}`}
                      className="absolute inset-0 w-full h-full pointer-events-none"
                    >
                      <polyline
                        points={`${activePlayerX},${activePlayerZ} ${hubRoutePts.map(([px, pz]) => `${px},${pz}`).join(" ")}`}
                        fill="none"
                        stroke="#22D3EE"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeDasharray="10 7"
                        opacity="0.9"
                      />
                    </svg>
                  )}
                  {/* Active Ride, Race Checkpoint, or Competitive / MP Showdown/Dash Target Dot */}
                  {(activeRide || mode === "kalesh_race" || (isCompetitive && compSnap.active) || (mpRoom && mpMatch)) && (() => {
                    let tPos: [number, number, number] | null = null;
                    let cls = "bg-rickshaw-yellow";
                    if (mpRoom && mpMatch && mpRoom.mode === "passenger_showdown" && mpMatch.showdown) {
                      if (mpMatch.showdown.passengerStatus === "waiting") {
                        tPos = mpMatch.showdown.pickupPos;
                        cls = "bg-rickshaw-yellow";
                      } else if (mpMatch.showdown.passengerStatus === "onboard") {
                        tPos = mpMatch.showdown.dropoffPos;
                        cls = "bg-emerald-400";
                      }
                    } else if (mpRoom && mpMatch && mpRoom.mode === "dash_race" && mpMatch.checkpoints.length) {
                      const me = mpRoom.players.find((p) => p.id === mpPlayerId);
                      const cp = mpMatch.checkpoints[Math.min(mpMatch.checkpoints.length - 1, me?.cpIdx ?? 0)];
                      tPos = cp.pos;
                      cls = "bg-rickshaw-orange";
                    } else if (mode === "passenger_showdown" && compSnap.active) {
                      if (compSnap.passengerStatus === "waiting") {
                        tPos = compSnap.pickupPos;
                        cls = "bg-rickshaw-yellow";
                      } else if (compSnap.passengerStatus === "onboard") {
                        tPos = compSnap.dropoffPos;
                        cls = "bg-emerald-400";
                      }
                    } else if (mode === "dash_race" && compSnap.active) {
                      tPos = compSnap.nextCpPos;
                      cls = "bg-rickshaw-orange";
                    } else if (mode === "kalesh_race") {
                      tPos = RACE_CHECKPOINTS[Math.min(5, raceCheckpointIndex)].pos;
                      cls = "bg-rickshaw-yellow";
                    } else if (activeRide) {
                      tPos = activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
                      cls = activeRide.status === "to_pickup" ? "bg-rickshaw-orange" : "bg-emerald-400";
                    }
                    if (!tPos) return null;
                    const tx = ((tPos[0] + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    const tz = ((tPos[2] + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    return (
                      <div
                        className={`absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full animate-ping ${cls}`}
                        style={{
                          left: `${Math.min(95, Math.max(5, tx))}%`,
                          top: `${Math.min(95, Math.max(5, tz))}%`,
                        }}
                      />
                    );
                  })()}
                  {/* Real Connected Remote Multiplayer Pins (live buffered positions!) */}
                  {mpRoom && Array.from(mpNetRef.remoteBuffers.values()).map((rb) => {
                    const rx = ((rb.visX + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    const rz = ((rb.visZ + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    const isCarrier = mpRoom.mode === "passenger_showdown" && mpMatch?.showdown?.passengerStatus === "onboard" && mpMatch.showdown.carrierId === rb.id;
                    return (
                      <div
                        key={rb.id}
                        className={`absolute rounded-full border ${isCarrier ? "w-3 h-3 -ml-1.5 -mt-1.5 border-rickshaw-yellow ring-1 ring-rickshaw-yellow" : "w-2.5 h-2.5 -ml-1.5 -mt-1.5 border-white"}`}
                        style={{
                          backgroundColor: rb.bc,
                          left: `${Math.min(96, Math.max(4, rx))}%`,
                          top: `${Math.min(96, Math.max(4, rz))}%`,
                        }}
                        title={rb.name}
                      />
                    );
                  })}
                  {/* 4 AI Competitor Live Pins on Minimap (Single-Player only) */}
                  {!mpRoom && isCompetitive && compSnap.active && compSnap.competitors.filter((c) => !c.isPlayer).map((c) => {
                    const cx = ((c.x + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    const cz = ((c.z + CITY_HALF_SIZE) / (CITY_HALF_SIZE * 2)) * 100;
                    const isCarrier = mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && compSnap.carrierId === c.id;
                    return (
                      <div
                        key={c.id}
                        className={`absolute rounded-full border ${isCarrier ? "w-3 h-3 -ml-1.5 -mt-1.5 border-rickshaw-yellow ring-1 ring-rickshaw-yellow" : "w-2 h-2 -ml-1 -mt-1 border-white/80"}`}
                        style={{
                          backgroundColor: c.accentHex,
                          left: `${Math.min(96, Math.max(4, cx))}%`,
                          top: `${Math.min(96, Math.max(4, cz))}%`,
                        }}
                        title={c.name}
                      />
                    );
                  })}
                  {/* Player Indicator (arrow when driving, dot when on foot) */}
                  {isOnFoot ? (
                    <div
                      className="absolute w-3 h-3 -ml-1.5 -mt-1.5 rounded-full bg-emerald-400 border-2 border-white shadow"
                      style={{
                        left: `${Math.min(96, Math.max(4, mapX))}%`,
                        top: `${Math.min(96, Math.max(4, mapZ))}%`,
                      }}
                    />
                  ) : (
                    <div
                      className="absolute w-3.5 h-3.5 -ml-1.5 -mt-1.5 transition-transform duration-75"
                      style={{
                        left: `${Math.min(96, Math.max(4, mapX))}%`,
                        top: `${Math.min(96, Math.max(4, mapZ))}%`,
                        transform: `rotate(${headingDeg}deg)`,
                      }}
                    >
                      <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-b-[12px] border-b-rickshaw-yellow drop-shadow" />
                    </div>
                  )}
                </>
              )}
              <span className="absolute bottom-1 right-1.5 text-[9px] font-bold text-rickshaw-teal uppercase">
                MAP [M]
              </span>
            </button>
              {turnHint && (
                <div className="px-2.5 py-1 rounded-lg bg-slate-950/90 border border-cyan-400/50 text-[10px] font-bold text-cyan-200 shadow-lg whitespace-nowrap">
                  {turnHint}
                </div>
              )}
            </div>
          )}

          <div className="pointer-events-auto flex flex-col gap-2">
            <button
              onClick={() => {
                soundEngine.playMenuClick();
                pauseGame();
              }}
              className="p-2.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/20 text-white shadow-lg backdrop-blur-md transition-colors"
              title="Menu / Settings / Controls (Esc)"
            >
              <Pause className="w-5 h-5 text-rickshaw-yellow" />
            </button>
            <button
              onClick={() => {
                soundEngine.playMenuClick();
                cycleCamera();
              }}
              className="px-2 py-1.5 rounded-xl bg-rickshaw-navy/90 hover:bg-slate-800 border border-white/20 text-white shadow-lg backdrop-blur-md transition-colors flex flex-col items-center gap-0.5"
              title="Cycle Camera Mode (C)"
            >
              <Camera className="w-3.5 h-3.5 text-rickshaw-teal" />
              <span className="text-[8px] font-extrabold text-slate-300 tracking-wider">{camLabel}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Contextual Interaction Prompt only (Chai stall, entering auto on foot, or active notice) */}
      {(footNotice || nearChaiStall || (isOnFoot && distToAuto <= 4.8)) && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 pointer-events-none">
          <div className="bg-rickshaw-navy/90 border border-rickshaw-teal/70 px-4 py-1.5 rounded-xl text-xs font-bold text-white shadow-lg">
            {footNotice
              ? footNotice
              : nearChaiStall
              ? "Press [E] Cutting Chai (₹20) • +25 HP & Stamina"
              : "Press [F] to Enter Auto-Rickshaw"}
          </div>
        </div>
      )}

      {/* Bottom Bar: Arcade Speedometer / On-Foot Stamina (Controls legend moved to Pause/Settings!) */}
      <div className="flex items-end justify-end gap-4">

        {/* Arcade Speedometer + Gear + Nitro / On-Foot Stamina */}
        <div className="ml-auto flex items-end gap-3">
          {telemetry.isHonking && (
            <div className="bg-rickshaw-yellow text-rickshaw-navy px-3 py-1.5 rounded-xl font-display text-sm flex items-center gap-1.5 animate-bounce shadow-lg">
              <Volume2 className="w-4 h-4" />
              PEEP!
            </div>
          )}

          {isOnFoot ? (
            <div className="bg-rickshaw-navy/90 border-2 border-emerald-400/70 rounded-2xl px-4 py-3 backdrop-blur-md shadow-2xl min-w-[190px]">
              <div className="flex items-center justify-between gap-4 mb-1.5">
                <span className="font-display text-base text-white tracking-wide">
                  ON FOOT
                </span>
                {isCrouching && (
                  <span className="text-[10px] font-extrabold uppercase bg-sky-500/20 border border-sky-400/40 text-sky-300 px-2 py-0.5 rounded-full">
                    CROUCH
                  </span>
                )}
              </div>
              <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider mb-1">
                <span className="text-emerald-400">Stamina</span>
                <span className="text-slate-300">{onFootStamina}%</span>
              </div>
              <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-all duration-75"
                  style={{ width: `${onFootStamina}%` }}
                />
              </div>
            </div>
          ) : (
            <div className="bg-rickshaw-navy/90 border-2 border-rickshaw-yellow/70 rounded-2xl px-4 py-3 backdrop-blur-md shadow-2xl min-w-[190px]">
              <div className="flex items-baseline justify-between gap-4">
                <div className="flex items-baseline gap-1">
                  <span className="font-display text-4xl text-white tabular-nums">
                    {telemetry.speedKmh}
                  </span>
                  <span className="text-xs font-bold text-rickshaw-teal">KM/H</span>
                </div>
                <div className="w-9 h-9 rounded-lg bg-rickshaw-orange text-rickshaw-navy font-display text-xl flex items-center justify-center shadow">
                  {telemetry.gear}
                </div>
              </div>

              {/* Nitro Bar */}
              <div className="mt-2.5">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-wider mb-1">
                  <span className="flex items-center gap-1 text-sky-400">
                    <Flame className="w-3 h-3" /> Nitro
                  </span>
                  <span className="text-slate-300">{telemetry.nitro}%</span>
                </div>
                <div className="w-full h-2.5 bg-slate-800 rounded-full overflow-hidden border border-white/10">
                  <div
                    className={`h-full transition-all duration-75 ${
                      telemetry.isNitroActive
                        ? "bg-gradient-to-r from-sky-400 to-rickshaw-orange"
                        : "bg-sky-400"
                    }`}
                    style={{ width: `${telemetry.nitro}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
