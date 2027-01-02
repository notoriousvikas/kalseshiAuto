"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import {
  CuboidCollider,
  RapierRigidBody,
  RigidBody,
  useBeforePhysicsStep,
  useRapier,
} from "@react-three/rapier";
import * as THREE from "three";
import { AutoRickshawModel } from "@/game/vehicles/AutoRickshawModel";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { VEHICLE_BASE_STATS } from "@/game/config/constants";
import { enforceVehicleRoadBoundary } from "@/game/physics/roadBoundaries";
import { filletPathWaypoints } from "@/game/world/osm/roadSpline";
import { useGameStore } from "@/stores/useGameStore";
import { memeAudioEngine } from "@/game/audio/memeAudioEngine";
import { soundEngine } from "@/game/audio/soundEngine";
import { useMultiplayerStore } from "@/multiplayer/socketClient";
import type { CharacterId } from "@/game/characters/characterCatalog";
import {
  BotBehaviorState,
  COMPETITIVE_BOTS,
  COUNTDOWN_SECONDS,
  CompetitiveSnapshot,
  CompetitorSnapshot,
  DASH_RACE_TIMEOUT_SEC,
  PassengerStatus,
  SHOWDOWN_DURATION_SEC,
  SHOWDOWN_PROTECTION_SEC,
  SHOWDOWN_RESPAWN_DELAY_SEC,
  SHOWDOWN_SAFE_PICKUP_SPEED_MS,
  SHOWDOWN_SNATCH_DURATION_SEC,
  SnatchSnapshot,
  canBoardPassenger,
  canSnatchAttempt,
  competitiveRef,
} from "./matchTypes";
import {
  ArenaGraph,
  CompetitiveArenaId,
  getArenaMeta,
  getCachedArenaGraph,
  loadArenaGraph,
} from "./arenas";

interface CompetitiveAutosProps {
  playerRbRef: React.MutableRefObject<RapierRigidBody | null>;
}

const FIXED_DT = 1 / 60;
const MAX_BOT_SPEED_MS = VEHICLE_BASE_STATS.maxSpeedKmh / 3.6; // Exact parity with player stock auto
const SHOWDOWN_PASSENGER_NAMES = [
  "Aarav", "Neha", "Rohan", "Kavya", "Manoj", "Ananya", "Suresh", "Pooja",
];
const SHOWDOWN_PASSENGER_CHARS: CharacterId[] = ["vikram", "priya", "raju", "babu"];
const DASH_CP_RADIUS = 8.0;
const SHOWDOWN_DELIVER_RADIUS = 5.5;

const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, "YXZ");
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _vel = new THREE.Vector3();
const _upQ = new THREE.Quaternion();
const _upE = new THREE.Euler();

function wrapAngle(a: number): number {
  return ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t;
}

function makeNameplateTexture(label: string, accentHex: string, sub?: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.clearRect(0, 0, 256, 80);
  ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.roundRect(14, 10, 228, 60, 18);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 28px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(label, 128, sub ? 32 : 40);

  if (sub) {
    ctx.fillStyle = accentHex;
    ctx.font = "bold 16px sans-serif";
    ctx.fillText(sub, 128, 56);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

interface BotRuntime {
  id: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  speedMs: number;
  steerAngle: number;
  state: BotBehaviorState;
  waypoints: [number, number][];
  wpIdx: number;
  lastTargetKey: string;
  replanTimer: number;
  stuckTimer: number;
  recoverTimer: number;
  recoverDir: number;
  earnings: number;
  deliveries: number;
  snatches: number;
  cpIdx: number;
  finishTimeSec: number | null;
}

interface MatchRuntime {
  mode: "passenger_showdown" | "dash_race";
  countdown: number;
  elapsed: number;
  timeRemaining: number;
  matchFinished: boolean;
  passengerStatus: PassengerStatus;
  passengerName: string;
  passengerFare: number;
  passengerCharId: CharacterId;
  pickupIdx: number;
  dropoffIdx: number;
  respawnTimer: number;
  carrierId: string | null;
  protectionRemaining: number;
  snatchAttackerId: string | null;
  snatchProgress: number;
  snatchBlockedByWall: boolean;
  eventMessage: string | null;
  eventTimer: number;
  playerEarnings: number;
  playerDeliveries: number;
  playerSnatches: number;
  playerCpIdx: number;
  playerFinishTimeSec: number | null;
  bots: BotRuntime[];
}

function pickDropoffIndex(arena: ArenaGraph, pickupIdx: number): number {
  const pickup = arena.stops[pickupIdx]?.pos ?? [0, 0.1, 0];
  const candidates: number[] = [];
  for (let i = 0; i < arena.stops.length; i++) {
    if (i === pickupIdx) continue;
    const p = arena.stops[i].pos;
    if (Math.hypot(p[0] - pickup[0], p[2] - pickup[2]) >= 95) {
      candidates.push(i);
    }
  }
  if (candidates.length === 0) return (pickupIdx + 1) % Math.max(1, arena.stops.length);
  return candidates[Math.floor(Math.random() * candidates.length)];
}

function createInitialMatch(
  mode: "passenger_showdown" | "dash_race",
  arena: ArenaGraph,
  durationSec: number
): MatchRuntime {
  const pickupIdx = 0;
  const dropoffIdx = pickDropoffIndex(arena, pickupIdx);
  const pPos = arena.stops[pickupIdx].pos;
  const dPos = arena.stops[dropoffIdx].pos;
  const dist = Math.hypot(dPos[0] - pPos[0], dPos[2] - pPos[2]);
  const passengerFare = Math.round(140 + dist * 1.45);

  return {
    mode,
    countdown: COUNTDOWN_SECONDS,
    elapsed: 0,
    timeRemaining: mode === "passenger_showdown" ? durationSec : DASH_RACE_TIMEOUT_SEC,
    matchFinished: false,
    passengerStatus: "waiting",
    passengerName: SHOWDOWN_PASSENGER_NAMES[Math.floor(Math.random() * SHOWDOWN_PASSENGER_NAMES.length)],
    passengerFare,
    passengerCharId: SHOWDOWN_PASSENGER_CHARS[Math.floor(Math.random() * SHOWDOWN_PASSENGER_CHARS.length)],
    pickupIdx,
    dropoffIdx,
    respawnTimer: 0,
    carrierId: null,
    protectionRemaining: 0,
    snatchAttackerId: null,
    snatchProgress: 0,
    snatchBlockedByWall: false,
    eventMessage: mode === "passenger_showdown" ? "Race to the shared passenger!" : null,
    eventTimer: 3.0,
    playerEarnings: 0,
    playerDeliveries: 0,
    playerSnatches: 0,
    playerCpIdx: 0,
    playerFinishTimeSec: null,
    bots: COMPETITIVE_BOTS.map((bp, i) => {
      const slot = arena.spawnGrid[i + 1] ?? arena.spawnGrid[0];
      return {
        id: bp.id,
        x: slot.pos[0],
        y: slot.pos[1],
        z: slot.pos[2],
        yaw: slot.yaw,
        speedMs: 0,
        steerAngle: 0,
        state: "countdown" as BotBehaviorState,
        waypoints: [],
        wpIdx: 0,
        lastTargetKey: "",
        replanTimer: 0.12 + i * 0.22,
        stuckTimer: 0,
        recoverTimer: 0,
        recoverDir: i % 2 === 0 ? 1 : -1,
        earnings: 0,
        deliveries: 0,
        snatches: 0,
        cpIdx: 0,
        finishTimeSec: null,
      };
    }),
  };
}

export const CompetitiveAutos: React.FC<CompetitiveAutosProps> = ({ playerRbRef }) => {
  const mode = useGameStore((s) => s.mode);
  const screen = useGameStore((s) => s.screen);
  const runId = useGameStore((s) => s.runId);
  const arenaId = useGameStore((s) => s.settings.competitiveArena ?? "south_hub");
  const durationSec = useGameStore((s) => s.settings.competitiveDurationSec ?? SHOWDOWN_DURATION_SEC);
  const inMpRoom = useMultiplayerStore((s) => s.room !== null);
  const isActive = !inMpRoom && (mode === "passenger_showdown" || mode === "dash_race");

  if (!isActive) {
    return null;
  }

  return (
    <CompetitiveAutosInner
      key={`${mode}-${arenaId}-${durationSec}-${runId}`}
      mode={mode}
      screen={screen}
      arenaId={arenaId}
      durationSec={durationSec}
      playerRbRef={playerRbRef}
    />
  );
};

interface InnerProps {
  mode: "passenger_showdown" | "dash_race";
  screen: string;
  arenaId: CompetitiveArenaId;
  durationSec: number;
  playerRbRef: React.MutableRefObject<RapierRigidBody | null>;
}

const CompetitiveAutosInner: React.FC<InnerProps> = ({ mode, screen, arenaId, durationSec, playerRbRef }) => {
  const { world, rapier } = useRapier();
  const arenaMeta = getArenaMeta(arenaId);
  const initialCached = getCachedArenaGraph(arenaId);
  const [arena, setArena] = useState<ArenaGraph>(() => initialCached);
  const arenaReady = arena.id === arenaId;
  const arenaRef = useRef<ArenaGraph>(arena);
  arenaRef.current = arena;
  const arenaReadyRef = useRef(arenaReady);
  arenaReadyRef.current = arenaReady;

  const botRbRefs = useRef<(RapierRigidBody | null)[]>([null, null, null, null]);
  const botGroupRefs = useRef<(THREE.Group | null)[]>([null, null, null, null]);
  const botSpriteRefs = useRef<(THREE.Sprite | null)[]>([null, null, null, null]);
  const botWheelSpins = useRef([
    { current: 0 }, { current: 0 }, { current: 0 }, { current: 0 },
  ]);
  const botSteerRefs = useRef([
    { current: 0 }, { current: 0 }, { current: 0 }, { current: 0 },
  ]);
  const botBrakeRefs = useRef([
    { current: false }, { current: false }, { current: false }, { current: false },
  ]);
  const botVisualPos = useRef<THREE.Vector3[]>(
    COMPETITIVE_BOTS.map((_, i) => new THREE.Vector3(...(initialCached.spawnGrid[i + 1] ?? initialCached.spawnGrid[0]).pos))
  );
  const botVisualYaw = useRef<number[]>(
    COMPETITIVE_BOTS.map((_, i) => (initialCached.spawnGrid[i + 1] ?? initialCached.spawnGrid[0]).yaw)
  );

  const matchRef = useRef<MatchRuntime>(createInitialMatch(mode, initialCached, durationSec));
  const feelerRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const losRayRef = useRef<InstanceType<typeof rapier.Ray> | null>(null);
  const lastSyncRef = useRef(0);
  const lastCountdownIntRef = useRef(4);

  const pickupBeaconRef = useRef<THREE.Group>(null);
  const dropoffBeaconRef = useRef<THREE.Group>(null);
  const carrierCrownRef = useRef<THREE.Group>(null);
  const cpGateRef = useRef<THREE.Group>(null);
  const passengerNpcRef = useRef<THREE.Group>(null);

  const snapState = useGameStore((s) => s.competitiveSnapshot);
  const setCompetitiveSnapshot = useGameStore((s) => s.setCompetitiveSnapshot);

  // Load selected OSM arena asynchronously if not yet cached, then reposition all 5 autos cleanly
  useEffect(() => {
    if (arenaId === "south_hub") return;
    if (getCachedArenaGraph(arenaId).id === arenaId) return;
    let alive = true;
    competitiveRef.countdownActive = true;
    loadArenaGraph(arenaId)
      .then((loaded) => {
        if (!alive) return;
        setArena(loaded);
        arenaRef.current = loaded;
        arenaReadyRef.current = true;
        matchRef.current = createInitialMatch(mode, loaded, durationSec);
        competitiveRef.pendingPlayerSpawn = loaded.spawnGrid[0];
        for (let i = 0; i < 4; i++) {
          const slot = loaded.spawnGrid[i + 1] ?? loaded.spawnGrid[0];
          const rb = botRbRefs.current[i];
          if (rb && rb.isValid()) {
            rb.setTranslation({ x: slot.pos[0], y: slot.pos[1] + 0.08, z: slot.pos[2] }, true);
            rb.setLinvel({ x: 0, y: 0, z: 0 }, true);
            rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
            _upE.set(0, slot.yaw, 0);
            _upQ.setFromEuler(_upE);
            rb.setRotation({ x: _upQ.x, y: _upQ.y, z: _upQ.z, w: _upQ.w }, true);
          }
          botVisualPos.current[i].set(...slot.pos);
          botVisualYaw.current[i] = slot.yaw;
        }
      })
      .catch((err) => {
        console.warn("Failed to load competitive OSM arena:", arenaId, err);
      });
    return () => {
      alive = false;
    };
  }, [arenaId, mode, durationSec]);

  const nameplateTextures = useMemo(
    () =>
      COMPETITIVE_BOTS.map((bp) =>
        makeNameplateTexture(bp.name, bp.accentHex, bp.style.toUpperCase())
      ),
    []
  );

  useEffect(() => {
    return () => {
      competitiveRef.countdownActive = false;
      nameplateTextures.forEach((t) => t?.dispose());
      if (typeof window !== "undefined") {
        delete (window as unknown as Record<string, unknown>).__AUTO_KALESH_COMP__;
      }
    };
  }, [nameplateTextures]);

  const setEvent = (msg: string, dur = 3.2) => {
    matchRef.current.eventMessage = msg;
    matchRef.current.eventTimer = dur;
  };

  const getCompetitorPos = (id: string) => {
    if (id === "player") {
      const p = competitiveRef.playerLive;
      return {
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        speedMs: p.speedMs,
        name: useGameStore.getState().customization.name || "You",
        rb: playerRbRef.current,
      };
    }
    const idx = COMPETITIVE_BOTS.findIndex((b) => b.id === id);
    if (idx === -1) return null;
    const br = matchRef.current.bots[idx];
    return {
      x: br.x,
      y: br.y,
      z: br.z,
      yaw: br.yaw,
      speedMs: br.speedMs,
      name: COMPETITIVE_BOTS[idx].name,
      rb: botRbRefs.current[idx],
    };
  };

  const buildSnapshot = (): CompetitiveSnapshot => {
    const m = matchRef.current;
    const a = arenaRef.current;
    const st = useGameStore.getState();
    const pLive = competitiveRef.playerLive;

    const list: CompetitorSnapshot[] = [
      {
        id: "player",
        name: st.customization.name || "You",
        accentHex: "#FACC15",
        isPlayer: true,
        state: m.countdown > 0 ? "countdown" : m.carrierId === "player" ? "deliver" : mode === "dash_race" ? "race" : "seek_pickup",
        x: pLive.x,
        z: pLive.z,
        yaw: pLive.yaw,
        speedKmh: Math.round(pLive.speedMs * 3.6),
        earnings: m.playerEarnings,
        deliveries: m.playerDeliveries,
        snatches: m.playerSnatches,
        cpIdx: m.playerCpIdx,
        routeRemaining: a.computeRouteRemaining(pLive.x, pLive.z, m.playerCpIdx),
        finishTimeSec: m.playerFinishTimeSec,
      },
      ...COMPETITIVE_BOTS.map((bp, i) => {
        const b = m.bots[i];
        return {
          id: bp.id,
          name: bp.name,
          accentHex: bp.accentHex,
          isPlayer: false,
          style: bp.style,
          state: b.state,
          x: b.x,
          z: b.z,
          yaw: b.yaw,
          speedKmh: Math.round(b.speedMs * 3.6),
          earnings: b.earnings,
          deliveries: b.deliveries,
          snatches: b.snatches,
          cpIdx: b.cpIdx,
          routeRemaining: a.computeRouteRemaining(b.x, b.z, b.cpIdx),
          finishTimeSec: b.finishTimeSec,
        };
      }),
    ];

    if (mode === "passenger_showdown") {
      list.sort((x, y) => {
        if (y.earnings !== x.earnings) return y.earnings - x.earnings;
        if (y.deliveries !== x.deliveries) return y.deliveries - x.deliveries;
        return y.snatches - x.snatches;
      });
    } else {
      list.sort((x, y) => {
        if (x.finishTimeSec !== null && y.finishTimeSec !== null) return x.finishTimeSec - y.finishTimeSec;
        if (x.finishTimeSec !== null) return -1;
        if (y.finishTimeSec !== null) return 1;
        if (y.cpIdx !== x.cpIdx) return y.cpIdx - x.cpIdx;
        return x.routeRemaining - y.routeRemaining;
      });
    }

    const playerRank = Math.max(1, list.findIndex((c) => c.isPlayer) + 1);
    const carrierInfo = m.carrierId ? getCompetitorPos(m.carrierId) : null;
    const snatch: SnatchSnapshot | null = m.snatchAttackerId && m.carrierId
      ? {
          attackerId: m.snatchAttackerId,
          attackerName: getCompetitorPos(m.snatchAttackerId)?.name ?? "Rival",
          targetId: m.carrierId,
          targetName: carrierInfo?.name ?? "Carrier",
          progress: Math.min(1, Math.max(0, m.snatchProgress)),
          blockedByWall: m.snatchBlockedByWall,
        }
      : null;

    const pStop = a.stops[m.pickupIdx] ?? a.stops[0];
    const dStop = a.stops[m.dropoffIdx] ?? a.stops[0];
    const nextCpObj = a.checkpoints[Math.min(a.checkpoints.length - 1, m.playerCpIdx)] ?? a.checkpoints[0];

    return {
      active: true,
      mode,
      arenaId,
      arenaLabel: arenaMeta.label,
      arenaLoading: !arenaReadyRef.current,
      countdown: Math.max(0, m.countdown),
      timeRemaining: Math.max(0, m.timeRemaining),
      elapsed: m.elapsed,
      passengerStatus: m.passengerStatus,
      passengerName: m.passengerName,
      passengerFare: m.passengerFare,
      passengerCharId: m.passengerCharId,
      pickupPos: pStop.pos,
      pickupLabel: pStop.label,
      dropoffPos: dStop.pos,
      dropoffLabel: dStop.label,
      carrierId: m.carrierId,
      carrierName: carrierInfo?.name ?? null,
      protectionRemaining: Math.max(0, m.protectionRemaining),
      snatch,
      eventMessage: m.eventMessage,
      competitors: list,
      pickupRadius: st.settings.pickupRadius ?? 3.0,
      snatchRadius: st.settings.snatchRadius ?? 4.0,
      totalCheckpoints: a.checkpoints.length,
      playerRank,
      playerNextCp: m.playerCpIdx,
      nextCpLabel: nextCpObj.label,
      nextCpPos: nextCpObj.pos,
      playerDistToFinish: Math.round(a.computeRouteRemaining(pLive.x, pLive.z, m.playerCpIdx)),
      matchFinished: m.matchFinished,
    };
  };

  const concludeMatch = (reason: "showdown_end" | "dash_finish" | "dash_timeout") => {
    const m = matchRef.current;
    if (m.matchFinished) return;
    m.matchFinished = true;
    competitiveRef.countdownActive = false;
    const snap = buildSnapshot();
    competitiveRef.snapshot = snap;
    setCompetitiveSnapshot(snap);

    const store = useGameStore.getState();
    const prizeMap = mode === "dash_race" ? [800, 500, 300, 150, 75] : [400, 200, 100, 0, 0];
    const prize = reason === "dash_timeout" ? 0 : prizeMap[Math.min(4, Math.max(0, snap.playerRank - 1))];
    if (prize > 0) store.addMoney(prize);

    const finalScore = mode === "passenger_showdown" ? m.playerEarnings + prize : prize;
    memeAudioEngine.trigger(snap.playerRank === 1 ? "victory" : "dropoff");
    if (finalScore > 0 && typeof fetch !== "undefined") {
      fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerName: store.customization.name,
          autoName: store.customization.name,
          mode,
          score: finalScore,
          ridesCompleted: mode === "passenger_showdown" ? m.playerDeliveries : snap.playerRank,
        }),
      }).catch(() => {});
    }

    useGameStore.setState({
      racePosition: snap.playerRank,
      racePrize: prize,
      raceElapsed: m.elapsed,
      failureReason: reason,
      screen: "summary",
    });
  };

  useEffect(() => {
    const snap = buildSnapshot();
    competitiveRef.snapshot = snap;
    setCompetitiveSnapshot(snap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const hasWallBetween = (
    aX: number, aY: number, aZ: number, aRb: RapierRigidBody | null,
    bX: number, bY: number, bZ: number, bRb: RapierRigidBody | null
  ): boolean => {
    const dx = bX - aX;
    const dy = bY - aY;
    const dz = bZ - aZ;
    const dist = Math.hypot(dx, dy, dz);
    if (dist < 0.4) return false;

    if (!losRayRef.current) {
      losRayRef.current = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    }
    const r = losRayRef.current;
    r.origin.x = aX;
    r.origin.y = aY + 0.85;
    r.origin.z = aZ;
    r.dir.x = dx / dist;
    r.dir.y = dy / dist;
    r.dir.z = dz / dist;

    const aHandle = aRb && aRb.isValid() ? aRb.handle : -1;
    const bHandle = bRb && bRb.isValid() ? bRb.handle : -1;
    const hit = world.castRay(
      r,
      dist - 0.55,
      true,
      undefined,
      undefined,
      undefined,
      undefined,
      (col) => {
        const pHandle = col.parent()?.handle;
        return pHandle !== aHandle && pHandle !== bHandle;
      }
    );
    return hit !== null && hit.timeOfImpact > 0.25 && hit.timeOfImpact < dist - 0.55;
  };

  useBeforePhysicsStep(() => {
    const m = matchRef.current;
    const a = arenaRef.current;
    const store = useGameStore.getState();

    // Hold all autos cleanly while paused, finished, OR loading an OSM arena JSON
    if (store.screen !== "playing" || m.matchFinished || !arenaReadyRef.current) {
      for (let i = 0; i < 4; i++) {
        const rb = botRbRefs.current[i];
        if (rb && rb.isValid()) {
          rb.setLinvel({ x: 0, y: Math.min(0, rb.linvel().y), z: 0 }, true);
          rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      }
      return;
    }

    const dt = FIXED_DT;
    const pickupRadius = store.settings.pickupRadius ?? 3.0;
    const snatchRadius = store.settings.snatchRadius ?? 4.0;

    if (m.eventTimer > 0) {
      m.eventTimer = Math.max(0, m.eventTimer - dt);
      if (m.eventTimer === 0) m.eventMessage = null;
    }

    for (let i = 0; i < 4; i++) {
      const rb = botRbRefs.current[i];
      if (!rb || !rb.isValid()) continue;
      const tr = rb.translation();
      const rt = rb.rotation();
      const lv = rb.linvel();
      _q.set(rt.x, rt.y, rt.z, rt.w);
      _e.setFromQuaternion(_q, "YXZ");
      const b = m.bots[i];
      b.x = tr.x;
      b.y = tr.y;
      b.z = tr.z;
      b.yaw = _e.y;
      b.speedMs = Math.hypot(lv.x, lv.z);
    }

    if (m.countdown > 0) {
      m.countdown = Math.max(0, m.countdown - dt);
      competitiveRef.countdownActive = m.countdown > 0;
      const cInt = Math.ceil(m.countdown);
      if (cInt !== lastCountdownIntRef.current) {
        lastCountdownIntRef.current = cInt;
        if (cInt > 0 && cInt <= 3) soundEngine.playMenuClick();
        else if (cInt === 0) soundEngine.playInteract();
      }
      for (let i = 0; i < 4; i++) {
        const rb = botRbRefs.current[i];
        if (rb && rb.isValid()) {
          rb.setLinvel({ x: 0, y: Math.min(0, rb.linvel().y), z: 0 }, true);
          rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
        m.bots[i].state = "countdown";
      }
      return;
    }

    competitiveRef.countdownActive = false;
    m.elapsed += dt;
    m.timeRemaining = Math.max(0, m.timeRemaining - dt);
    const pLive = competitiveRef.playerLive;

    if (mode === "passenger_showdown") {
      if (m.passengerStatus === "waiting") {
        const pStop = (a.stops[m.pickupIdx] ?? a.stops[0]).pos;
        let bestId: string | null = null;
        let bestName = "";
        let bestDist = Infinity;

        const candidates = [
          { id: "player", name: store.customization.name || "You", x: pLive.x, z: pLive.z, speedMs: pLive.speedMs },
          ...COMPETITIVE_BOTS.map((bp, i) => ({
            id: bp.id,
            name: bp.name,
            x: m.bots[i].x,
            z: m.bots[i].z,
            speedMs: m.bots[i].speedMs,
          })),
        ];

        for (const c of candidates) {
          const d = Math.hypot(c.x - pStop[0], c.z - pStop[2]);
          if (
            canBoardPassenger({
              passengerStatus: m.passengerStatus,
              distMeters: d,
              speedMs: c.speedMs,
              pickupRadius,
              safeSpeedMs: SHOWDOWN_SAFE_PICKUP_SPEED_MS,
            }) &&
            d < bestDist
          ) {
            bestDist = d;
            bestId = c.id;
            bestName = c.name;
          }
        }

        if (bestId) {
          m.passengerStatus = "onboard";
          m.carrierId = bestId;
          m.protectionRemaining = SHOWDOWN_PROTECTION_SEC;
          m.snatchAttackerId = null;
          m.snatchProgress = 0;
          m.snatchBlockedByWall = false;
          const dropLabel = (a.stops[m.dropoffIdx] ?? a.stops[0]).label;
          if (bestId === "player") {
            soundEngine.playInteract();
            memeAudioEngine.trigger("pickup");
            setEvent(`You picked up ${m.passengerName}! Drop at ${dropLabel}`);
          } else {
            setEvent(`${bestName} picked up ${m.passengerName}! Chase & snatch!`);
          }
        }
      } else if (m.passengerStatus === "onboard" && m.carrierId) {
        if (m.protectionRemaining > 0) {
          m.protectionRemaining = Math.max(0, m.protectionRemaining - dt);
        }

        const carrier = getCompetitorPos(m.carrierId);
        const dropStop = a.stops[m.dropoffIdx] ?? a.stops[0];

        if (carrier) {
          const distToDrop = Math.hypot(carrier.x - dropStop.pos[0], carrier.z - dropStop.pos[2]);
          if (distToDrop <= SHOWDOWN_DELIVER_RADIUS) {
            m.passengerStatus = "delivered";
            m.snatchAttackerId = null;
            m.snatchProgress = 0;
            m.snatchBlockedByWall = false;
            m.respawnTimer = SHOWDOWN_RESPAWN_DELAY_SEC;

            const fare = m.passengerFare;
            if (m.carrierId === "player") {
              m.playerEarnings += fare;
              m.playerDeliveries += 1;
              store.addMoney(fare);
              memeAudioEngine.playCashRegister();
              memeAudioEngine.trigger("dropoff");
              setEvent(`Delivered ${m.passengerName}! +₹${fare}`);
            } else {
              const bi = COMPETITIVE_BOTS.findIndex((b) => b.id === m.carrierId);
              if (bi >= 0) {
                m.bots[bi].earnings += fare;
                m.bots[bi].deliveries += 1;
              }
              setEvent(`${carrier.name} delivered ${m.passengerName} (+₹${fare})`);
            }
            m.carrierId = null;
          } else if (m.protectionRemaining <= 0) {
            const attackerCandidates = [
              { id: "player", name: store.customization.name || "You", x: pLive.x, y: pLive.y, z: pLive.z, rb: playerRbRef.current },
              ...COMPETITIVE_BOTS.map((bp, i) => ({
                id: bp.id,
                name: bp.name,
                x: m.bots[i].x,
                y: m.bots[i].y,
                z: m.bots[i].z,
                rb: botRbRefs.current[i],
              })),
            ].filter((c) => c.id !== m.carrierId);

            let chosen: typeof attackerCandidates[number] | null = null;
            let chosenBlocked = false;
            let minValidDist = Infinity;

            for (const att of attackerCandidates) {
              const dist = Math.hypot(att.x - carrier.x, att.z - carrier.z);
              const dy = att.y - carrier.y;
              if (dist > snatchRadius || Math.abs(dy) > 1.5) continue;
              const blocked = hasWallBetween(att.x, att.y, att.z, att.rb, carrier.x, carrier.y, carrier.z, carrier.rb);
              if (
                canSnatchAttempt({
                  passengerStatus: m.passengerStatus,
                  carrierId: m.carrierId,
                  attackerId: att.id,
                  protectionRemaining: m.protectionRemaining,
                  distMeters: dist,
                  deltaY: dy,
                  snatchRadius,
                  losBlocked: blocked,
                })
              ) {
                if (att.id === m.snatchAttackerId) {
                  chosen = att;
                  chosenBlocked = false;
                  break;
                }
                if (dist < minValidDist) {
                  minValidDist = dist;
                  chosen = att;
                  chosenBlocked = false;
                }
              } else if (blocked && !chosen) {
                chosen = att;
                chosenBlocked = true;
              }
            }

            if (chosen) {
              if (chosenBlocked) {
                m.snatchAttackerId = chosen.id;
                m.snatchBlockedByWall = true;
                m.snatchProgress = Math.max(0, m.snatchProgress - dt * 1.4);
              } else {
                if (m.snatchAttackerId !== chosen.id) {
                  m.snatchAttackerId = chosen.id;
                  m.snatchProgress = 0;
                }
                m.snatchBlockedByWall = false;
                m.snatchProgress += dt / SHOWDOWN_SNATCH_DURATION_SEC;

                if (m.snatchProgress >= 1.0) {
                  const prevCarrierId = m.carrierId;
                  m.carrierId = chosen.id;
                  m.protectionRemaining = SHOWDOWN_PROTECTION_SEC;
                  m.snatchAttackerId = null;
                  m.snatchProgress = 0;
                  m.snatchBlockedByWall = false;

                  if (chosen.id === "player") {
                    m.playerSnatches += 1;
                    soundEngine.playInteract();
                    memeAudioEngine.trigger("pickup");
                    setEvent("You snatched the passenger!");
                  } else {
                    const bi = COMPETITIVE_BOTS.findIndex((b) => b.id === chosen!.id);
                    if (bi >= 0) m.bots[bi].snatches += 1;
                    if (prevCarrierId === "player") memeAudioEngine.trigger("collision");
                    setEvent(`Passenger stolen by ${chosen.name}!`);
                  }
                }
              }
            } else {
              m.snatchAttackerId = null;
              m.snatchProgress = 0;
              m.snatchBlockedByWall = false;
            }
          } else {
            m.snatchAttackerId = null;
            m.snatchProgress = 0;
            m.snatchBlockedByWall = false;
          }
        }
      } else if (m.passengerStatus === "delivered" || m.passengerStatus === "spawning") {
        m.respawnTimer -= dt;
        if (m.respawnTimer <= 0) {
          const prevPick = m.pickupIdx;
          let nextPick = Math.floor(Math.random() * a.stops.length);
          if (nextPick === prevPick && a.stops.length > 1) nextPick = (prevPick + 3) % a.stops.length;
          const nextDrop = pickDropoffIndex(a, nextPick);
          const d = Math.hypot(
            a.stops[nextDrop].pos[0] - a.stops[nextPick].pos[0],
            a.stops[nextDrop].pos[2] - a.stops[nextPick].pos[2]
          );
          m.pickupIdx = nextPick;
          m.dropoffIdx = nextDrop;
          m.passengerName = SHOWDOWN_PASSENGER_NAMES[Math.floor(Math.random() * SHOWDOWN_PASSENGER_NAMES.length)];
          m.passengerCharId = SHOWDOWN_PASSENGER_CHARS[Math.floor(Math.random() * SHOWDOWN_PASSENGER_CHARS.length)];
          m.passengerFare = Math.round(140 + d * 1.45);
          m.passengerStatus = "waiting";
          m.carrierId = null;
          soundEngine.playMenuClick();
          setEvent(`New passenger waiting at ${a.stops[nextPick].label} (₹${m.passengerFare})!`);
        }
      }

      if (m.timeRemaining <= 0) {
        concludeMatch("showdown_end");
        return;
      }
    } else {
      const totalCps = a.checkpoints.length;
      if (m.playerFinishTimeSec === null && m.playerCpIdx < totalCps) {
        const cp = a.checkpoints[m.playerCpIdx];
        if (Math.hypot(pLive.x - cp.pos[0], pLive.z - cp.pos[2]) <= DASH_CP_RADIUS) {
          m.playerCpIdx += 1;
          if (m.playerCpIdx >= totalCps) {
            m.playerFinishTimeSec = m.elapsed;
            memeAudioEngine.playCashRegister();
            concludeMatch("dash_finish");
            return;
          } else {
            soundEngine.playInteract();
            setEvent(`Checkpoint ${m.playerCpIdx}/${totalCps} cleared!`, 1.8);
          }
        }
      }

      for (let i = 0; i < 4; i++) {
        const b = m.bots[i];
        if (b.finishTimeSec === null && b.cpIdx < totalCps) {
          const cp = a.checkpoints[b.cpIdx];
          if (Math.hypot(b.x - cp.pos[0], b.z - cp.pos[2]) <= DASH_CP_RADIUS) {
            b.cpIdx += 1;
            b.replanTimer = 0;
            if (b.cpIdx >= totalCps) {
              b.finishTimeSec = m.elapsed;
              setEvent(`${COMPETITIVE_BOTS[i].name} finished the race!`, 2.5);
            }
          }
        }
      }

      if (m.timeRemaining <= 0) {
        concludeMatch("dash_timeout");
        return;
      }
    }

    // Staggered AI steering & Rapier physics driving for all 4 bots
    if (!feelerRayRef.current) {
      feelerRayRef.current = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 1 });
    }
    const feeler = feelerRayRef.current;

    for (let i = 0; i < 4; i++) {
      const bp = COMPETITIVE_BOTS[i];
      const b = m.bots[i];
      const rb = botRbRefs.current[i];
      if (!rb || !rb.isValid()) continue;

      if (mode === "dash_race" && b.finishTimeSec !== null) {
        rb.setLinvel({ x: rb.linvel().x * 0.94, y: Math.min(0, rb.linvel().y), z: rb.linvel().z * 0.94 }, true);
        rb.setAngvel({ x: 0, y: 0, z: 0 }, true);
        botBrakeRefs.current[i].current = true;
        continue;
      }

      let goalX = a.stops[0].pos[0];
      let goalZ = a.stops[0].pos[2];
      let targetKey = "";
      let slowForPickup = false;
      let directChase = false;
      let avoidPos: [number, number] | null = null;

      if (mode === "dash_race") {
        const cp = a.checkpoints[Math.min(a.checkpoints.length - 1, b.cpIdx)];
        goalX = cp.pos[0];
        goalZ = cp.pos[2];
        targetKey = `cp-${b.cpIdx}`;
        b.state = b.recoverTimer > 0 ? "recover" : "race";
      } else if (m.passengerStatus === "waiting") {
        const pStop = (a.stops[m.pickupIdx] ?? a.stops[0]).pos;
        goalX = pStop[0];
        goalZ = pStop[2];
        targetKey = `pick-${m.pickupIdx}`;
        slowForPickup = Math.hypot(goalX - b.x, goalZ - b.z) < 13.5;
        b.state = b.recoverTimer > 0 ? "recover" : "seek_pickup";
      } else if (m.passengerStatus === "onboard" && m.carrierId === bp.id) {
        const dStop = (a.stops[m.dropoffIdx] ?? a.stops[0]).pos;
        goalX = dStop[0];
        goalZ = dStop[2];
        let nearestDist = Infinity;
        let nX = 0;
        let nZ = 0;
        const others = [
          { id: "player", x: pLive.x, z: pLive.z },
          ...COMPETITIVE_BOTS.map((ob, j) => ({ id: ob.id, x: m.bots[j].x, z: m.bots[j].z })),
        ];
        for (const o of others) {
          if (o.id === bp.id) continue;
          const d = Math.hypot(o.x - b.x, o.z - b.z);
          if (d < nearestDist) {
            nearestDist = d;
            nX = o.x;
            nZ = o.z;
          }
        }
        if (nearestDist < 26 && bp.evadeBias > 0.35) {
          avoidPos = [nX, nZ];
          targetKey = `def-${m.dropoffIdx}`;
          b.state = b.recoverTimer > 0 ? "recover" : "defend";
        } else {
          targetKey = `del-${m.dropoffIdx}`;
          b.state = b.recoverTimer > 0 ? "recover" : "deliver";
        }
      } else if (m.passengerStatus === "onboard" && m.carrierId) {
        const carrier = getCompetitorPos(m.carrierId);
        if (carrier) {
          const distToCarrier = Math.hypot(carrier.x - b.x, carrier.z - b.z);
          const wantsDirectSnatch =
            distToCarrier < 20 * (0.65 + bp.snatchEagerness * 0.45) &&
            m.protectionRemaining <= 0.85;
          if (wantsDirectSnatch) {
            goalX = carrier.x;
            goalZ = carrier.z;
            directChase = true;
            b.state = b.recoverTimer > 0 ? "recover" : "snatch";
            targetKey = `snatch-${m.carrierId}`;
          } else {
            const lead = Math.min(24, Math.max(4, carrier.speedMs * 1.9));
            goalX = THREE.MathUtils.clamp(carrier.x + Math.sin(carrier.yaw) * lead, a.bounds.minX, a.bounds.maxX);
            goalZ = THREE.MathUtils.clamp(carrier.z + Math.cos(carrier.yaw) * lead, a.bounds.minZ, a.bounds.maxZ);
            b.state = b.recoverTimer > 0 ? "recover" : "intercept";
            targetKey = `int-${m.carrierId}`;
          }
        }
      } else {
        const centerStop = a.stops[0].pos;
        goalX = centerStop[0] + (i - 1.5) * 6;
        goalZ = centerStop[2];
        targetKey = "wait";
        b.state = b.recoverTimer > 0 ? "recover" : "seek_pickup";
      }

      b.replanTimer -= dt;
      if (
        !directChase &&
        (b.waypoints.length === 0 || b.lastTargetKey !== targetKey || b.replanTimer <= 0)
      ) {
        b.lastTargetKey = targetKey;
        b.replanTimer = 0.95 + bp.reactionSec;
        b.waypoints = filletPathWaypoints(a.findPath(b.x, b.z, goalX, goalZ, avoidPos), 5.2);
        b.wpIdx = 0;
      }

      let steerTargetX = goalX;
      let steerTargetZ = goalZ;
      if (!directChase && b.waypoints.length > 0) {
        while (
          b.wpIdx < b.waypoints.length - 1 &&
          Math.hypot(b.waypoints[b.wpIdx][0] - b.x, b.waypoints[b.wpIdx][1] - b.z) < 7.5
        ) {
          b.wpIdx += 1;
        }
        steerTargetX = b.waypoints[b.wpIdx][0];
        steerTargetZ = b.waypoints[b.wpIdx][1];
      }

      _fwd.set(Math.sin(b.yaw), 0, Math.cos(b.yaw));
      _right.set(Math.cos(b.yaw), 0, -Math.sin(b.yaw));
      const lv = rb.linvel();
      _vel.set(lv.x, 0, lv.z);
      const fwdSpd = _vel.dot(_fwd);
      const latSpd = _vel.dot(_right);

      const botHandle = rb.handle;
      const castFeeler = (angOffset: number, maxDist: number): number => {
        const ang = b.yaw + angOffset;
        feeler.origin.x = b.x + Math.sin(ang) * 1.15;
        feeler.origin.y = Math.max(0.45, b.y + 0.45);
        feeler.origin.z = b.z + Math.cos(ang) * 1.15;
        feeler.dir.x = Math.sin(ang);
        feeler.dir.y = 0;
        feeler.dir.z = Math.cos(ang);
        const hit = world.castRay(feeler, maxDist, true, undefined, undefined, undefined, rb);
        if (hit && hit.collider.parent()?.handle !== botHandle) return hit.timeOfImpact;
        return maxDist;
      };

      const dCenter = castFeeler(0, 7.0);
      const dLeft = castFeeler(0.56, 5.2);
      const dRight = castFeeler(-0.56, 5.2);

      if (b.recoverTimer > 0) {
        b.recoverTimer = Math.max(0, b.recoverTimer - dt);
        b.state = "recover";
        if (b.recoverTimer === 0) b.replanTimer = 0;
      } else if (b.speedMs < 1.15 && (!slowForPickup || Math.hypot(goalX - b.x, goalZ - b.z) > pickupRadius)) {
        b.stuckTimer += dt;
        if (b.stuckTimer > 1.25 || dCenter < 1.65) {
          b.stuckTimer = 0;
          b.recoverTimer = 0.9;
          b.recoverDir = dLeft > dRight ? 1 : -1;
          b.state = "recover";
        }
      } else {
        b.stuckTimer = Math.max(0, b.stuckTimer - dt * 2);
      }

      const actualMass = Math.max(1, rb.mass());
      let steerCmd = 0;
      let targetAccel = 0;
      let braking = false;

      if (b.recoverTimer > 0) {
        steerCmd = -b.recoverDir * 0.95;
        if (fwdSpd > -5.5) targetAccel = -VEHICLE_BASE_STATS.reverseForce * 0.9;
        braking = fwdSpd > 0.4;
      } else {
        const desiredYaw = Math.atan2(steerTargetX - b.x, steerTargetZ - b.z);
        let angErr = wrapAngle(desiredYaw - b.yaw);

        if (!directChase || Math.hypot(goalX - b.x, goalZ - b.z) > 5.0) {
          if (dLeft < 4.2 && dLeft < dRight) angErr -= (4.2 - dLeft) * 0.35;
          else if (dRight < 4.2 && dRight < dLeft) angErr += (4.2 - dRight) * 0.35;
        }

        steerCmd = THREE.MathUtils.clamp(angErr * 1.45, -1, 1);

        let desiredSpdMs = MAX_BOT_SPEED_MS;
        // Lookahead braking for upcoming curved corners (prevents overshooting & sidewalk scraping!)
        let upcomingBend = 0;
        if (!directChase && b.wpIdx + 1 < b.waypoints.length) {
          const nextWp = b.waypoints[b.wpIdx + 1];
          const nextYaw = Math.atan2(nextWp[0] - steerTargetX, nextWp[1] - steerTargetZ);
          upcomingBend = Math.abs(wrapAngle(nextYaw - desiredYaw));
        }
        if (Math.abs(angErr) > 0.36 || upcomingBend > 0.45) desiredSpdMs *= bp.cornerCaution;
        if (slowForPickup) {
          const dPick = Math.hypot(goalX - b.x, goalZ - b.z);
          desiredSpdMs = Math.min(
            desiredSpdMs,
            dPick < pickupRadius + 1.0
              ? SHOWDOWN_SAFE_PICKUP_SPEED_MS * 0.65
              : THREE.MathUtils.lerp(5.2, MAX_BOT_SPEED_MS * 0.85, Math.min(1, dPick / 14))
          );
        }
        if (directChase) {
          const dGoal = Math.hypot(goalX - b.x, goalZ - b.z);
          if (dGoal < snatchRadius * 0.8) {
            desiredSpdMs = Math.min(
              desiredSpdMs,
              Math.max(4.0, (getCompetitorPos(m.carrierId ?? "")?.speedMs ?? 5) + 0.5)
            );
          }
        }
        if (dCenter < 3.4 && !directChase) {
          desiredSpdMs = Math.min(desiredSpdMs, Math.max(1.5, (dCenter - 1.5) * 4.5));
        }

        const aeroDrag = 0.011 * fwdSpd * Math.abs(fwdSpd);
        if (fwdSpd < desiredSpdMs - 0.5) {
          targetAccel = VEHICLE_BASE_STATS.engineForce * 0.92 - aeroDrag;
        } else if (fwdSpd > desiredSpdMs + 1.6) {
          targetAccel = -VEHICLE_BASE_STATS.brakeForce * 0.72 - aeroDrag;
          braking = true;
        } else {
          targetAccel = -fwdSpd * 0.8 - aeroDrag;
        }
      }

      const deltaFwd = THREE.MathUtils.clamp(targetAccel * dt, -28 * dt, Math.max(0.1, MAX_BOT_SPEED_MS - fwdSpd));
      const deltaLat = -latSpd * Math.min(1, 11.2 * dt);
      rb.applyImpulse(
        {
          x: (_fwd.x * deltaFwd + _right.x * deltaLat) * actualMass,
          y: 0,
          z: (_fwd.z * deltaFwd + _right.z * deltaLat) * actualMass,
        },
        true
      );

      b.steerAngle = THREE.MathUtils.lerp(b.steerAngle, steerCmd, Math.min(1, dt * 6.8));
      const WHEELBASE_M = 1.81;
      const frontWheelRad = b.steerAngle * 0.56;
      const kinYaw = (fwdSpd / WHEELBASE_M) * Math.tan(frontWheelRad);
      const targetYawRate = THREE.MathUtils.clamp(kinYaw, -VEHICLE_BASE_STATS.turnSpeed, VEHICLE_BASE_STATS.turnSpeed);
      const nextYawRate = THREE.MathUtils.lerp(rb.angvel().y, targetYawRate, Math.min(1, dt * 9.0));
      rb.setAngvel({ x: 0, y: nextYawRate, z: 0 }, true);

      if (b.y < 0.25 && lv.y > 0.05 && lv.y < 0.85) {
        rb.setLinvel({ x: lv.x, y: 0, z: lv.z }, true);
      }

      // Enforce identical full-footprint road boundaries on all 4 AI competitors (zero off-road shortcuts!)
      const bLv = rb.linvel();
      const bPos = rb.translation();
      const bRes = enforceVehicleRoadBoundary(bPos.x, bPos.z, b.yaw, bLv.x, bLv.z, dt);
      if (bRes.hitCurb) {
        rb.setLinvel({ x: bRes.vx, y: Math.min(0, bLv.y), z: bRes.vz }, true);
        if (bRes.correctedX !== bPos.x || bRes.correctedZ !== bPos.z) {
          rb.setTranslation({ x: bRes.correctedX, y: bPos.y, z: bRes.correctedZ }, true);
        }
      }

      botWheelSpins.current[i].current += (fwdSpd * dt) / 0.242;
      botSteerRefs.current[i].current = b.steerAngle;
      botBrakeRefs.current[i].current = braking;
    }
  });

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05);
    const t = state.clock.elapsedTime;
    const m = matchRef.current;

    for (let i = 0; i < 4; i++) {
      const rb = botRbRefs.current[i];
      const grp = botGroupRefs.current[i];
      if (!rb || !rb.isValid() || !grp) continue;
      const p = rb.translation();
      const r = rb.rotation();
      _q.set(r.x, r.y, r.z, r.w);
      _e.setFromQuaternion(_q, "YXZ");

      const vp = botVisualPos.current[i];
      const alpha = 1 - Math.exp(-32 * dt);
      vp.x = THREE.MathUtils.lerp(vp.x, p.x, alpha);
      vp.y = THREE.MathUtils.lerp(vp.y, Math.max(0, p.y), alpha);
      vp.z = THREE.MathUtils.lerp(vp.z, p.z, alpha);
      botVisualYaw.current[i] = lerpAngle(botVisualYaw.current[i], _e.y, alpha);

      grp.position.copy(vp);
      grp.rotation.set(0, botVisualYaw.current[i], 0);
      const sp = botSpriteRefs.current[i];
      if (sp) {
        const dx = vp.x - state.camera.position.x;
        const dy = vp.y + 2.05 - state.camera.position.y;
        const dz = vp.z - state.camera.position.z;
        sp.visible = dx * dx + dy * dy + dz * dz > 42; // Hide nameplate if bot is right on the chase camera lens!
      }
    }

    if (pickupBeaconRef.current) {
      pickupBeaconRef.current.visible = mode === "passenger_showdown" && m.passengerStatus === "waiting";
      pickupBeaconRef.current.rotation.y = t * 1.6;
      const s = 1 + Math.sin(t * 4) * 0.06;
      pickupBeaconRef.current.scale.set(s, 1, s);
    }
    if (passengerNpcRef.current) {
      passengerNpcRef.current.visible = mode === "passenger_showdown" && m.passengerStatus === "waiting";
    }
    if (dropoffBeaconRef.current) {
      dropoffBeaconRef.current.visible = mode === "passenger_showdown" && m.passengerStatus === "onboard";
      dropoffBeaconRef.current.rotation.y = -t * 1.8;
    }
    if (carrierCrownRef.current) {
      const showCrown = mode === "passenger_showdown" && m.passengerStatus === "onboard" && Boolean(m.carrierId);
      carrierCrownRef.current.visible = showCrown;
      if (showCrown && m.carrierId) {
        if (m.carrierId === "player") {
          const p = competitiveRef.playerLive;
          carrierCrownRef.current.position.set(p.x, p.y + 2.55 + Math.sin(t * 5) * 0.14, p.z);
        } else {
          const bi = COMPETITIVE_BOTS.findIndex((b) => b.id === m.carrierId);
          if (bi >= 0) {
            const vp = botVisualPos.current[bi];
            carrierCrownRef.current.position.set(vp.x, vp.y + 2.55 + Math.sin(t * 5) * 0.14, vp.z);
          }
        }
        carrierCrownRef.current.rotation.y = t * 2.6;
      }
    }
    if (cpGateRef.current) {
      cpGateRef.current.visible = mode === "dash_race" && m.playerCpIdx < arenaRef.current.checkpoints.length;
      cpGateRef.current.rotation.y = t * 1.1;
    }

    if (screen === "playing" && t - lastSyncRef.current > 0.2) {
      lastSyncRef.current = t;
      const snap = buildSnapshot();
      competitiveRef.snapshot = snap;
      setCompetitiveSnapshot(snap);
      if (typeof window !== "undefined") {
        (window as unknown as Record<string, unknown>).__AUTO_KALESH_COMP__ = {
          arenaId: snap.arenaId,
          arenaLabel: snap.arenaLabel,
          mode: snap.mode,
          elapsed: snap.elapsed,
          timeRemaining: snap.timeRemaining,
          countdown: snap.countdown,
          passengerStatus: snap.passengerStatus,
          carrierId: snap.carrierId,
          carrierName: snap.carrierName,
          protectionRemaining: snap.protectionRemaining,
          snatch: snap.snatch,
          pickupPos: snap.pickupPos,
          dropoffPos: snap.dropoffPos,
          nextCpPos: snap.nextCpPos,
          playerNextCp: snap.playerNextCp,
          totalCheckpoints: snap.totalCheckpoints,
          playerRank: snap.playerRank,
          competitors: snap.competitors,
          eventMessage: snap.eventMessage,
          checkpointsCount: arenaRef.current.checkpoints.length,
          stopsCount: arenaRef.current.stops.length,
        };
      }
    }
  });

  const pStop = arena.stops[matchRef.current.pickupIdx] ?? arena.stops[0];
  const dStop = arena.stops[matchRef.current.dropoffIdx] ?? arena.stops[0];
  const activeCp = arena.checkpoints[Math.min(arena.checkpoints.length - 1, snapState.playerNextCp)] ?? arena.checkpoints[0];

  return (
    <>
      {COMPETITIVE_BOTS.map((bp, i) => {
        const slot = arena.spawnGrid[i + 1] ?? arena.spawnGrid[0];
        const isCarrying =
          mode === "passenger_showdown" &&
          snapState.passengerStatus === "onboard" &&
          snapState.carrierId === bp.id;
        return (
          <React.Fragment key={bp.id}>
            <RigidBody
              ref={(el) => {
                botRbRefs.current[i] = el;
              }}
              position={slot.pos}
              rotation={[0, slot.yaw, 0]}
              colliders={false}
              ccd
              linearDamping={0.18}
              angularDamping={3.6}
              enabledRotations={[false, true, false]}
              name={bp.id}
            >
              <CuboidCollider
                args={[0.66, 0.45, 1.24]}
                position={[0, 0.45, -0.06]}
                mass={VEHICLE_BASE_STATS.mass}
                friction={0.0}
                frictionCombineRule={rapier.CoefficientCombineRule.Min}
                restitution={0.04}
              />
            </RigidBody>

            <group
              ref={(el) => {
                botGroupRefs.current[i] = el;
              }}
              position={slot.pos}
              rotation={[0, slot.yaw, 0]}
            >
              <AutoRickshawModel
                customization={bp.customization}
                steerAngleRef={botSteerRefs.current[i]}
                wheelSpinRef={botWheelSpins.current[i]}
                isBrakingRef={botBrakeRefs.current[i]}
                castShadow={false}
                driverCharacterId={bp.driverCharId}
                passengerCharacterId={isCarrying ? snapState.passengerCharId : null}
              />
              {nameplateTextures[i] && (
                <sprite
                  ref={(el) => {
                    botSpriteRefs.current[i] = el;
                  }}
                  position={[0, 2.05, 0]}
                  scale={[1.85, 0.58, 1]}
                >
                  <spriteMaterial map={nameplateTextures[i]} transparent depthTest={false} />
                </sprite>
              )}
            </group>
          </React.Fragment>
        );
      })}

      {mode === "passenger_showdown" && (
        <>
          <group ref={pickupBeaconRef} position={[pStop.pos[0], 0.08, pStop.pos[2]]}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[Math.max(1.2, snapState.pickupRadius - 0.35), snapState.pickupRadius, 32]} />
              <meshBasicMaterial color="#FACC15" transparent opacity={0.92} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 4.2, 0]}>
              <cylinderGeometry args={[0.14, 0.65, 8.4, 16, 1, true]} />
              <meshBasicMaterial color="#FACC15" transparent opacity={0.22} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          </group>

          <group ref={passengerNpcRef} position={[pStop.pos[0] + 1.8, 0.02, pStop.pos[2]]}>
            <RiggedCharacter
              mode="idle"
              characterId={snapState.passengerCharId}
              castShadow={false}
            />
          </group>

          <group ref={dropoffBeaconRef} position={[dStop.pos[0], 0.08, dStop.pos[2]]} visible={false}>
            <mesh rotation={[-Math.PI / 2, 0, 0]}>
              <ringGeometry args={[4.4, 5.2, 32]} />
              <meshBasicMaterial color="#10B981" transparent opacity={0.92} side={THREE.DoubleSide} />
            </mesh>
            <mesh position={[0, 5.5, 0]}>
              <cylinderGeometry args={[0.2, 1.1, 11.0, 16, 1, true]} />
              <meshBasicMaterial color="#10B981" transparent opacity={0.24} side={THREE.DoubleSide} depthWrite={false} />
            </mesh>
          </group>

          <group ref={carrierCrownRef} visible={false}>
            <mesh>
              <octahedronGeometry args={[0.38, 0]} />
              <meshStandardMaterial
                color="#FACC15"
                emissive="#F59E0B"
                emissiveIntensity={1.6}
                roughness={0.2}
                metalness={0.6}
              />
            </mesh>
          </group>
        </>
      )}

      {mode === "dash_race" && (
        <group ref={cpGateRef} position={[activeCp.pos[0], 0.12, activeCp.pos[2]]}>
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[5.8, 6.9, 32]} />
            <meshBasicMaterial color="#F97316" transparent opacity={0.92} side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0, 5.0, 0]}>
            <cylinderGeometry args={[0.3, 1.6, 10.0, 16, 1, true]} />
            <meshBasicMaterial color="#F97316" transparent opacity={0.2} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        </group>
      )}
    </>
  );
};
