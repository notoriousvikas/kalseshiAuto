"use client";

import React, { useMemo, useState } from "react";
import { X, MapPin, Navigation, Compass, LocateFixed } from "lucide-react";
import { useGameStore } from "@/stores/useGameStore";
import { CITY_HALF_SIZE, FAST_TRAVEL_POINTS, ROAD_COORDS } from "@/game/config/constants";
import { LANDMARK_STOPS, RACE_CHECKPOINTS } from "@/game/config/platforms";
import { getArenaMeta, getCachedArenaGraph } from "@/game/competitive/arenas";
import { findOsmRoute, useCpOsmData } from "@/game/world/osm/cpMapData";
import { findIndiaGateRoute, useIndiaGateOsmData } from "@/game/world/osm/indiaGateMapData";
import { findOldDelhiRoute, useOldDelhiOsmData } from "@/game/world/osm/oldDelhiMapData";
import { useDistrictOsmData } from "@/game/world/osm/districtLoader";
import { soundEngine } from "@/game/audio/soundEngine";
import { mpNetRef, useMultiplayerStore } from "@/multiplayer/socketClient";

export const CityMapModal: React.FC = () => {
  const activeModal = useGameStore((s) => s.activeModal);
  const setActiveModal = useGameStore((s) => s.setActiveModal);
  const requestTeleport = useGameStore((s) => s.requestTeleport);
  const telemetry = useGameStore((s) => s.telemetry);
  const activeRide = useGameStore((s) => s.activeRide);
  const mode = useGameStore((s) => s.mode);
  const compSnap = useGameStore((s) => s.competitiveSnapshot);
  const isCompetitive = mode === "passenger_showdown" || mode === "dash_race";
  const activeArena = isCompetitive ? getCachedArenaGraph(compSnap.arenaId) : null;
  const activeArenaMeta = isCompetitive ? getArenaMeta(compSnap.arenaId) : null;
  const raceCheckpointIndex = useGameStore((s) => s.raceCheckpointIndex);
  const discoveredLandmarks = useGameStore((s) => s.discoveredLandmarks);
  const osmData = useCpOsmData();
  const igData = useIndiaGateOsmData();
  const odData = useOldDelhiOsmData();
  const mpRoom = useMultiplayerStore((s) => s.room);
  const mpMatch = useMultiplayerStore((s) => s.match);
  const mpPlayerId = useMultiplayerStore((s) => s.playerId);
  const kbData = useDistrictOsmData("karol-bagh");
  const rgData = useDistrictOsmData("rajouri-garden");
  const hkData = useDistrictOsmData("hauz-khas");
  const [mapView, setMapView] = useState<"all" | "cp" | "ig" | "od" | "kb" | "rg" | "hk">("cp");
  const [selectedGoal, setSelectedGoal] = useState<{ label: string; x: number; z: number } | null>(
    null
  );

  const playerX = telemetry.position[0];
  const playerZ = telemetry.position[2];
  const headingDeg = (-telemetry.rotationY * 180) / Math.PI + 180;

  let activeTarget: { label: string; x: number; z: number } | null = selectedGoal;
  if (mpRoom && mpMatch && mpRoom.mode === "passenger_showdown" && mpMatch.showdown) {
    if (mpMatch.showdown.passengerStatus === "waiting") {
      activeTarget = { label: `Pickup: ${mpMatch.showdown.passengerName}`, x: mpMatch.showdown.pickupPos[0], z: mpMatch.showdown.pickupPos[2] };
    } else if (mpMatch.showdown.passengerStatus === "onboard") {
      activeTarget = { label: `Drop-off: ${mpMatch.showdown.dropoffLabel}`, x: mpMatch.showdown.dropoffPos[0], z: mpMatch.showdown.dropoffPos[2] };
    }
  } else if (mpRoom && mpMatch && mpRoom.mode === "dash_race" && mpMatch.checkpoints.length) {
    const me = mpRoom.players.find((p) => p.id === mpPlayerId);
    const cp = mpMatch.checkpoints[Math.min(mpMatch.checkpoints.length - 1, me?.cpIdx ?? 0)];
    activeTarget = { label: `CP ${cp.id}: ${cp.label}`, x: cp.pos[0], z: cp.pos[2] };
  } else if (mode === "passenger_showdown" && compSnap.active) {
    if (compSnap.passengerStatus === "waiting") {
      activeTarget = { label: `Pickup: ${compSnap.passengerName}`, x: compSnap.pickupPos[0], z: compSnap.pickupPos[2] };
    } else if (compSnap.passengerStatus === "onboard") {
      activeTarget = { label: `Drop-off: ${compSnap.dropoffLabel}`, x: compSnap.dropoffPos[0], z: compSnap.dropoffPos[2] };
    }
  } else if (mode === "dash_race" && compSnap.active) {
    activeTarget = { label: `CP ${compSnap.playerNextCp + 1}: ${compSnap.nextCpLabel}`, x: compSnap.nextCpPos[0], z: compSnap.nextCpPos[2] };
  } else if (mode === "kalesh_race") {
    const cp = RACE_CHECKPOINTS[Math.min(5, raceCheckpointIndex)];
    activeTarget = { label: cp.label, x: cp.pos[0], z: cp.pos[2] };
  } else if (activeRide && !selectedGoal) {
    const pos = activeRide.status === "to_pickup" ? activeRide.pickupPos : activeRide.dropoffPos;
    activeTarget = {
      label: activeRide.status === "to_pickup" ? `Pickup: ${activeRide.passengerName}` : "Drop-off",
      x: pos[0],
      z: pos[2],
    };
  }

  // Real directed A* route along OSM Connaught Place, India Gate, or Old Delhi road graph
  const osmRoute = useMemo(() => {
    if (!activeTarget) return null;
    if (odData && (playerZ < -2300 || activeTarget.z < -2300)) {
      const s: [number, number] = playerZ < -2300 ? [playerX, playerZ] : [1116, -2640];
      const g: [number, number] = activeTarget.z < -2300 ? [activeTarget.x, activeTarget.z] : [1116, -2640];
      return findOldDelhiRoute(s, g);
    }
    if (igData && (playerZ > 650 || activeTarget.z > 650)) {
      const s: [number, number] = playerZ > 650 ? [playerX, playerZ] : [509.55, 1609.13];
      const g: [number, number] = activeTarget.z > 650 ? [activeTarget.x, activeTarget.z] : [509.55, 1609.13];
      return findIndiaGateRoute(s, g);
    }
    if (!osmData) return null;
    if (playerZ > -160 && activeTarget.z > -160) return null;
    const startPt: [number, number] = playerZ < -180 ? [playerX, playerZ] : [0, -220];
    const goalPt: [number, number] = activeTarget.z < -180 ? [activeTarget.x, activeTarget.z] : [0, -220];
    return findOsmRoute(startPt, goalPt);
  }, [osmData, igData, odData, activeTarget, playerX, playerZ]);

  if (activeModal !== "map") return null;

  const distMeters = activeTarget
    ? Math.round(Math.hypot(activeTarget.x - playerX, activeTarget.z - playerZ))
    : 0;
  const etaSeconds = activeTarget ? Math.max(2, Math.round(distMeters / 16)) : 0;

  // Dynamic zoomable metric SVG viewBox (auto-frames active competitive arena!)
  const [VB_X, VB_Y, VB_W, VB_H] =
    isCompetitive && activeArenaMeta && mapView === "cp"
      ? activeArenaMeta.mapViewBox
      : mapView === "kb"
      ? [-3340, -3260, 1090, 1090]
      : mapView === "rg"
      ? [-10100, -2090, 1120, 1090]
      : mapView === "hk"
      ? [-2360, 8180, 1020, 1050]
      : mapView === "od"
      ? [480, -3790, 1380, 1340]
      : mapView === "ig"
      ? [430, 1060, 1140, 1140]
      : mapView === "all"
      ? [-10350, -4120, 12550, 13900]
      : [-610, -1085, 1245, 1295];

  const routePtsStr = osmRoute ? osmRoute.map(([x, z]) => `${x},${z}`).join(" ") : null;

  return (
    <div className="fixed inset-0 z-40 bg-rickshaw-dark/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-rickshaw-navy border-2 border-rickshaw-teal rounded-3xl p-5 shadow-2xl text-white flex flex-col gap-3 max-h-[92vh]">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Compass className="w-6 h-6 text-rickshaw-yellow" />
            <div>
              <h2 className="font-display text-2xl text-rickshaw-yellow">
                DELHI LIVE MAP — 7 DISTRICTS (OSM)
              </h2>
              <p className="text-xs text-slate-400">
                Discovered {discoveredLandmarks.length}/{LANDMARK_STOPS.length} Landmarks
                {osmData &&
                  ` • ${(osmData.meta.counts.roads + (igData?.meta.counts.roads ?? 0) + (odData?.meta.counts.roads ?? 0) + (kbData?.meta.counts.roads ?? 0) + (rgData?.meta.counts.roads ?? 0) + (hkData?.meta.counts.roads ?? 0))} real OSM roads • ${(osmData.meta.counts.buildings + (igData?.meta.counts.buildings ?? 0) + (odData?.meta.counts.buildings ?? 0) + (kbData?.meta.counts.buildings ?? 0) + (rgData?.meta.counts.buildings ?? 0) + (hkData?.meta.counts.buildings ?? 0))} footprints`}
                {activeTarget && ` • ${activeTarget.label}: ${distMeters}m (ETA ~${etaSeconds}s)`}
              </p>
            </div>
          </div>
          <button
            onClick={() => {
              soundEngine.playMenuClick();
              setActiveModal("none");
            }}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/20"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Fast Travel Strip + District View Zoom Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[10px] font-bold uppercase text-slate-400 flex items-center gap-1 mr-1">
              <LocateFixed className="w-3.5 h-3.5 text-rickshaw-teal" /> Jump:
            </span>
            {FAST_TRAVEL_POINTS.map((fp) => (
              <button
                key={fp.id}
                onClick={() => {
                  soundEngine.playMenuClick();
                  setMapView(
                    fp.pos[0] < -6500
                      ? "rg"
                      : fp.pos[0] < -1800 && fp.pos[2] < -1500
                      ? "kb"
                      : fp.pos[2] > 6500
                      ? "hk"
                      : fp.pos[2] < -2300
                      ? "od"
                      : fp.pos[2] > 650
                      ? "ig"
                      : "cp"
                  );
                  requestTeleport(fp.pos, fp.yaw);
                }}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-slate-800 hover:bg-rickshaw-teal hover:text-rickshaw-navy border border-white/15 transition-colors"
              >
                {fp.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1 bg-slate-900/90 p-0.5 rounded-lg border border-white/15">
            {([
              ["all", "All Delhi"],
              ["cp", "CP"],
              ["ig", "India Gate"],
              ["od", "Old Delhi"],
              ["kb", "Karol Bagh"],
              ["rg", "Rajouri"],
              ["hk", "Hauz Khas"],
            ] as const).map(([id, lbl]) => (
              <button
                key={id}
                onClick={() => {
                  soundEngine.playMenuClick();
                  setMapView(id);
                }}
                className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                  mapView === id ? "bg-rickshaw-yellow text-slate-950" : "text-slate-300 hover:text-white"
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Unified Metric SVG Map */}
        <div className="relative flex-1 min-h-[340px] bg-slate-950 rounded-2xl border border-white/15 overflow-hidden">
          <svg
            viewBox={`${VB_X} ${VB_Y} ${VB_W} ${VB_H}`}
            className="w-full h-full max-h-[62vh] mx-auto"
          >
            {/* Existing South Starter City Block */}
            <rect
              x={-CITY_HALF_SIZE}
              y={-CITY_HALF_SIZE}
              width={CITY_HALF_SIZE * 2}
              height={CITY_HALF_SIZE * 2}
              fill="#1E293B"
              stroke="#38BDF8"
              strokeWidth="4"
            />
            {ROAD_COORDS.map((rc) => (
              <React.Fragment key={rc}>
                <line
                  x1={rc}
                  y1={-CITY_HALF_SIZE}
                  x2={rc}
                  y2={CITY_HALF_SIZE}
                  stroke="#475569"
                  strokeWidth="12"
                />
                <line
                  x1={-CITY_HALF_SIZE}
                  y1={rc}
                  x2={CITY_HALF_SIZE}
                  y2={rc}
                  stroke="#475569"
                  strokeWidth="12"
                />
              </React.Fragment>
            ))}
            <text
              x={0}
              y={145}
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="26"
              fontWeight="bold"
            >
              SOUTH CITY HUB
            </text>

            {/* Phase 8 Outer Delhi Districts (Karol Bagh, Rajouri Garden, Hauz Khas) — hidden when zoomed into South City Hub competitive match */}
            {!(isCompetitive && compSnap.arenaId === "south_hub" && mapView === "cp") && ([
              { ds: kbData, col: "#F59E0B", lbl: "Karol Bagh", x: -2794, z: -2710 },
              { ds: rgData, col: "#38BDF8", lbl: "Rajouri Garden", x: -9537, z: -1544 },
              { ds: hkData, col: "#22C55E", lbl: "Hauz Khas", x: -1897, z: 8701 },
            ]).map(({ ds, col, lbl, x, z }) => (
              <React.Fragment key={lbl}>
                <line x1={12} y1={-580} x2={x} y2={z} stroke={col} strokeWidth={mapView === "all" ? 40 : 6} strokeDasharray={mapView === "all" ? "160 120" : undefined} opacity="0.55" />
                {ds?.parks.map((pk) => (
                  <polygon key={pk.id} points={pk.pts.map(([px, pz]) => `${px},${pz}`).join(" ")} fill="#166534" opacity="0.9" />
                ))}
                {ds?.buildings.map((b) => (
                  <polygon key={b.id} points={b.pts.map(([dx, dz]) => `${b.cx + dx},${b.cz + dz}`).join(" ")} fill={col} opacity="0.48" />
                ))}
                {ds?.roads.map((r) => (
                  <polyline key={r.id} points={r.pts.map(([px, pz]) => `${px},${pz}`).join(" ")} fill="none" stroke={r.highway === "primary" || r.highway === "secondary" ? "#F8FAFC" : "#64748B"} strokeWidth={Math.max(3, r.width * 0.85)} strokeLinecap="round" />
                ))}
                <g
                  className="cursor-pointer"
                  onClick={() => {
                    soundEngine.playMenuClick();
                    setSelectedGoal({ label: lbl, x, z });
                  }}
                >
                  <circle cx={x} cy={z} r={mapView === "all" ? 210 : 18} fill={selectedGoal?.label === lbl ? "#FACC15" : col} stroke="#FFFFFF" strokeWidth={mapView === "all" ? 30 : 4} />
                  <text x={x} y={z - (mapView === "all" ? 280 : 28)} textAnchor="middle" fill={col} fontSize={mapView === "all" ? 340 : 28} fontWeight="bold">
                    {lbl}
                  </text>
                </g>
              </React.Fragment>
            ))}

            {/* Janpath Connector Portal + India Gate Expressway + CP → Old Delhi Arterial */}
            <line x1={0} y1={-180} x2={0} y2={-222} stroke="#FACC15" strokeWidth="18" />
            <line x1={112} y1={180} x2={509.55} y2={1609.13} stroke="#F97316" strokeWidth="18" strokeLinecap="round" />
            <line x1={12} y1={-1046} x2={1116} y2={-2640} stroke="#EF4444" strokeWidth="18" strokeLinecap="round" />

            {/* Real OSM Old Delhi (Chandni Chowk / Red Fort / Jama Masjid) */}
            {odData?.parks.map((pk) => (
              <polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.9" />
            ))}
            {odData?.buildings.map((b) => (
              <polygon key={b.id} points={b.pts.map(([dx, dz]) => `${b.cx + dx},${b.cz + dz}`).join(" ")} fill="#B45309" opacity="0.7" />
            ))}
            {odData?.roads.map((r) => (
              <polyline
                key={r.id}
                points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                fill="none"
                stroke={r.name === "Chandni Chowk" ? "#FACC15" : r.name === "Netaji Subhash Marg" ? "#EF4444" : "#64748B"}
                strokeWidth={Math.max(3, r.width * 0.85)}
                strokeLinecap="round"
              />
            ))}
            {odData?.metroGates.map((mg) => (
              <circle key={mg.id} cx={mg.x} cy={mg.z} r="10" fill="#A855F7" stroke="#0F172A" strokeWidth="3" />
            ))}
            {[
              { id: "od-rf-pin", name: "Red Fort", x: 1718, z: -3156 },
              { id: "od-jm-pin", name: "Jama Masjid", x: 1357, z: -2568 },
              { id: "od-cc-pin", name: "Chandni Chowk", x: 1438, z: -3167 },
            ].map((lm) => (
              <g key={lm.id} className="cursor-pointer" onClick={() => { soundEngine.playMenuClick(); setSelectedGoal({ label: lm.name, x: lm.x, z: lm.z }); }}>
                <circle cx={lm.x} cy={lm.z} r={mapView === "all" ? 30 : 18} fill="#EF4444" stroke="#FFFFFF" strokeWidth="4" />
                <text x={lm.x} y={lm.z - 26} textAnchor="middle" fill="#FCA5A5" fontSize={mapView === "all" ? 42 : 26} fontWeight="bold">
                  {lm.name}
                </text>
              </g>
            ))}

            {/* Real OSM India Gate & Central Vista Parks, Water Canals, Buildings & Roads */}
            {igData?.parks.map((pk) => (
              <polygon key={pk.id} points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#166534" opacity="0.92" />
            ))}
            {igData?.waters?.map((wt) => (
              <polygon key={wt.id} points={wt.pts.map(([x, z]) => `${x},${z}`).join(" ")} fill="#0284C7" opacity="0.88" />
            ))}
            {igData?.buildings.map((b) => (
              <polygon
                key={b.id}
                points={b.pts.map(([dx, dz]) => `${b.cx + dx},${b.cz + dz}`).join(" ")}
                fill="#A16207"
                opacity="0.72"
              />
            ))}
            {igData?.roads.map((r) => (
              <polyline
                key={r.id}
                points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                fill="none"
                stroke={
                  r.roundabout
                    ? "#F97316"
                    : r.name === "Kartavya Path"
                    ? "#FACC15"
                    : r.highway === "primary" || r.highway === "secondary"
                    ? "#E2E8F0"
                    : "#64748B"
                }
                strokeWidth={Math.max(4, r.width * 0.9)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}
            {igData?.landmarks.map((lm) => (
              <g
                key={lm.id}
                className="cursor-pointer"
                onClick={() => {
                  soundEngine.playMenuClick();
                  setSelectedGoal({ label: lm.name, x: lm.x, z: lm.z });
                }}
              >
                <circle
                  cx={lm.x}
                  cy={lm.z}
                  r={mapView === "all" ? 28 : 18}
                  fill={selectedGoal?.label === lm.name ? "#FACC15" : "#F97316"}
                  stroke="#FFFFFF"
                  strokeWidth="4"
                />
                <text x={lm.x} y={lm.z - 26} textAnchor="middle" fill="#FDE68A" fontSize={mapView === "all" ? 38 : 26} fontWeight="bold">
                  {lm.name.split(" (")[0]}
                </text>
              </g>
            ))}

            {/* Real OSM Connaught Place Parks */}
            {osmData?.parks.map((pk) => (
              <polygon
                key={pk.id}
                points={pk.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                fill="#166534"
                opacity="0.92"
              />
            ))}

            {/* Real OSM Building Footprints */}
            {osmData?.buildings.map((b) => (
              <polygon
                key={b.id}
                points={b.pts.map(([dx, dz]) => `${b.cx + dx},${b.cz + dz}`).join(" ")}
                fill={b.heightSource === "osm" ? "#94A3B8" : "#475569"}
                opacity="0.72"
              />
            ))}

            {/* Real OSM Curved Road Network */}
            {osmData?.roads.map((r) => (
              <polyline
                key={r.id}
                points={r.pts.map(([x, z]) => `${x},${z}`).join(" ")}
                fill="none"
                stroke={
                  r.name === "Inner Circle" || r.name === "Outer Circle"
                    ? "#FACC15"
                    : r.name === "Middle Circle"
                    ? "#FB923C"
                    : r.highway === "secondary"
                    ? "#E2E8F0"
                    : "#64748B"
                }
                strokeWidth={Math.max(4, r.width * 0.9)}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            ))}

            {/* Real OSM Rajiv Chowk & Barakhamba Metro Gates */}
            {osmData?.metroGates.map((mg) => (
              <circle
                key={mg.id}
                cx={mg.x}
                cy={mg.z}
                r="10"
                fill="#38BDF8"
                stroke="#0F172A"
                strokeWidth="3"
              />
            ))}

            {/* Real A* Road-Graph Route Line (or straight line inside South City) */}
            {routePtsStr && (
              <polyline
                points={routePtsStr}
                fill="none"
                stroke="#22D3EE"
                strokeWidth="12"
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray="22 14"
              />
            )}
            {activeTarget && !routePtsStr && (
              <line
                x1={playerX}
                y1={playerZ}
                x2={activeTarget.x}
                y2={activeTarget.z}
                stroke="#FACC15"
                strokeWidth="8"
                strokeDasharray="18 14"
              />
            )}

            {/* Clickable OSM CP Landmarks for Route Planning */}
            {osmData?.landmarks.map((lm) => (
              <g
                key={lm.id}
                className="cursor-pointer"
                onClick={() => {
                  soundEngine.playMenuClick();
                  setSelectedGoal({ label: lm.name, x: lm.x, z: lm.z });
                }}
              >
                <circle
                  cx={lm.x}
                  cy={lm.z}
                  r="16"
                  fill={selectedGoal?.label === lm.name ? "#F97316" : "#0EA5E9"}
                  stroke="#FFFFFF"
                  strokeWidth="4"
                />
                <text
                  x={lm.x}
                  y={lm.z - 22}
                  textAnchor="middle"
                  fill="#F8FAFC"
                  fontSize="24"
                  fontWeight="bold"
                >
                  {lm.name.split(" (")[0]}
                </text>
              </g>
            ))}

            {/* South City Landmarks (hidden during competitive modes to keep map clutter-free) */}
            {!isCompetitive && LANDMARK_STOPS.slice(0, 6).map((stop) => {
              const unlocked = discoveredLandmarks.includes(stop.id);
              return (
                <circle
                  key={stop.id}
                  cx={stop.pos[0]}
                  cy={stop.pos[2]}
                  r="10"
                  fill={unlocked ? "#14B8A6" : "#64748B"}
                  stroke="#FFFFFF"
                  strokeWidth="3"
                />
              );
            })}

            {/* Target Pin */}
            {activeTarget && (
              <circle
                cx={activeTarget.x}
                cy={activeTarget.z}
                r={isCompetitive ? 10 : 20}
                fill="none"
                stroke="#FB923C"
                strokeWidth={isCompetitive ? 3.5 : 6}
              />
            )}

            {/* Competitive Dash Race Checkpoints + Circuit Line */}
            {mode === "dash_race" && compSnap.active && activeArena && (() => {
              const s = activeArenaMeta && activeArenaMeta.id !== "south_hub" ? 2.1 : 1.0;
              return (
                <>
                  <polyline
                    points={activeArena.checkpoints.map((c) => `${c.pos[0]},${c.pos[2]}`).join(" ")}
                    fill="none"
                    stroke="#F97316"
                    strokeWidth={3.2 * s}
                    strokeDasharray={`${7 * s} ${5 * s}`}
                    opacity="0.72"
                  />
                  {activeArena.checkpoints.map((cp, i) => (
                    <g key={cp.id}>
                      <circle
                        cx={cp.pos[0]}
                        cy={cp.pos[2]}
                        r={(i === compSnap.playerNextCp ? 9 : 6.5) * s}
                        fill={i < compSnap.playerNextCp ? "#10B981" : i === compSnap.playerNextCp ? "#F97316" : "#64748B"}
                        stroke="#FFFFFF"
                        strokeWidth={2 * s}
                      />
                      <text x={cp.pos[0]} y={cp.pos[2] + 3 * s} textAnchor="middle" fill="#0F172A" fontSize={8 * s} fontWeight="bold">
                        {cp.id}
                      </text>
                    </g>
                  ))}
                </>
              );
            })()}

            {/* Connected Multiplayer Remote Auto Markers */}
            {mpRoom && Array.from(mpNetRef.remoteBuffers.values()).map((rb) => {
              const isCarrier = mpRoom.mode === "passenger_showdown" && mpMatch?.showdown?.passengerStatus === "onboard" && mpMatch.showdown.carrierId === rb.id;
              return (
                <g key={rb.id} transform={`translate(${rb.visX}, ${rb.visZ})`}>
                  <circle
                    r={isCarrier ? 10 : 7}
                    fill={rb.bc}
                    stroke={isCarrier ? "#FACC15" : "#FFFFFF"}
                    strokeWidth={isCarrier ? 3 : 2}
                  />
                  <text y={-12} textAnchor="middle" fill={rb.bc} fontSize={12} fontWeight="bold">
                    {rb.name}{isCarrier ? " ★" : ""}
                  </text>
                </g>
              );
            })}

            {/* Competitive 4 AI Rival Markers (Single-Player only) */}
            {!mpRoom && isCompetitive && compSnap.active && compSnap.competitors.filter((c) => !c.isPlayer).map((c) => {
              const isCarrier = mode === "passenger_showdown" && compSnap.passengerStatus === "onboard" && compSnap.carrierId === c.id;
              const s = activeArenaMeta && activeArenaMeta.id !== "south_hub" ? 2.2 : 1.0;
              return (
                <g key={c.id} transform={`translate(${c.x}, ${c.z})`}>
                  <circle
                    r={(isCarrier ? 9 : 6.5) * s}
                    fill={c.accentHex}
                    stroke={isCarrier ? "#FACC15" : "#FFFFFF"}
                    strokeWidth={(isCarrier ? 3 : 2) * s}
                  />
                  <text y={-11 * s} textAnchor="middle" fill={c.accentHex} fontSize={11 * s} fontWeight="bold">
                    {c.name}{isCarrier ? " ★" : ""}
                  </text>
                </g>
              );
            })}

            {/* Player Auto-Rickshaw Arrow */}
            <g transform={`translate(${playerX}, ${playerZ}) rotate(${headingDeg})`}>
              <polygon
                points={isCompetitive && compSnap.arenaId === "south_hub" ? "0,-11 7,9 0,4 -7,9" : "0,-28 18,22 0,10 -18,22"}
                fill="#FACC15"
                stroke="#0F172A"
                strokeWidth={isCompetitive && compSnap.arenaId === "south_hub" ? 2.5 : 5}
              />
            </g>

            {/* True North Compass Indicator */}
            <g transform="translate(445, -990)">
              <circle r="38" fill="#0F172A" stroke="#38BDF8" strokeWidth="4" />
              <text x="0" y="10" textAnchor="middle" fill="#FACC15" fontSize="34" fontWeight="bold">
                N
              </text>
            </g>

            {/* Planned Real-OSM Expansion Corridor Direction Labels (pushed cleanly into dark margin) */}
            <text x="12" y="-1055" textAnchor="middle" fill="#94A3B8" fontSize="22" fontWeight="bold">
              ↑ TO OLD DELHI
            </text>
            <text x="-592" y="-580" textAnchor="start" fill="#94A3B8" fontSize="20" fontWeight="bold">
              ← KAROL BAGH
            </text>
            <text x="615" y="-325" textAnchor="end" fill="#94A3B8" fontSize="20" fontWeight="bold">
              ITO / EAST DELHI ↘
            </text>
          </svg>

          {selectedGoal && (
            <button
              onClick={() => setSelectedGoal(null)}
              className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-900/90 border border-white/20 text-[11px] font-bold text-slate-200 flex items-center gap-1"
            >
              <MapPin className="w-3.5 h-3.5 text-rickshaw-orange" /> Clear Route: {selectedGoal.label}
            </button>
          )}
        </div>

        {/* Footer Legend & ODbL Attribution */}
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <div className="flex items-center gap-3">
            <span className="flex items-center gap-1">
              <Navigation className="w-3 h-3 text-rickshaw-yellow fill-rickshaw-yellow" /> You
            </span>
            <span className="flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-400 inline-block" /> Metro Gates
            </span>
            <span className="text-rickshaw-yellow">● Inner/Outer Circle</span>
            <span className="text-orange-400">● Middle Circle</span>
            <span className="text-cyan-300">╌ A* Route (click blue dots)</span>
          </div>
          <a
            href="https://www.openstreetmap.org/copyright"
            target="_blank"
            rel="noreferrer"
            className="text-slate-300 underline hover:text-rickshaw-yellow"
          >
            © OpenStreetMap contributors (ODbL 1.0)
          </a>
        </div>
      </div>
    </div>
  );
};
