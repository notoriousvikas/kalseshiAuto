"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider, RapierRigidBody, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getPbrTextures } from "@/game/world/pbrTextures";
import { registerOsmRoadDataset } from "@/game/physics/roadBoundaries";
import { buildRoadCenterlines, buildSmoothRoadRibbon } from "./roadSpline";
import { RealisticFoliage } from "@/game/world/RealisticFoliage";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { GlbVehicleMesh, GlbVehicleType, VEHICLE_SPECS } from "@/game/vehicles/GlbVehicleMesh";
import { CharacterId } from "@/game/characters/characterCatalog";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { useGameStore } from "@/stores/useGameStore";
import { useDistrictOsmData } from "./districtLoader";
import { getActiveDistrictLabel, updateHysteresisSet } from "./worldManifest";
import type { OsmBuilding, OsmBuildingStyle, OsmRoad } from "./types";
import type { TimeOfDay, WeatherMode } from "@/types/game";

export interface OuterDistrictConfig {
  id: "karol-bagh" | "rajouri-garden" | "hauz-khas";
  label: string;
  hindiTitle: string;
  subtitle: string;
  center: [number, number];
  archPos: [number, number];
  archYaw: number;
  groundColor: string;
  parkSeed: number;
  bannerBg: string;
  bannerFg: string;
  ruinsPos?: [number, number];
  trafficRoadCenter: [number, number];
  trafficYaw: number;
}

const STYLE_COLORS: Partial<Record<OsmBuildingStyle, string>> = {
  kb_commercial: "#CBD5E1",
  kb_market: "#E2B488",
  rg_mall: "#BBD0E4",
  rg_colony: "#DDD2C2",
  hk_ruins: "#9F917A",
  hk_cafe: "#E2C3A4",
};

const ACTIVE_VISUAL_RADIUS = 640;
const COLLIDER_ENTER_RADIUS = 280;
const COLLIDER_EXIT_RADIUS = 320;

function makeSignTex(title: string, sub: string, bg: string, fg: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(title, 256, 48, 472);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 21px sans-serif";
  ctx.fillText(sub, 256, 92, 472);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createOrganicTurf(seedInit: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#3E6D32";
  ctx.fillRect(0, 0, 256, 256);
  let seed = seedInit;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 48; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 18 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rand() > 0.45 ? "rgba(96,148,66,0.24)" : "rgba(38,68,26,0.24)");
    g.addColorStop(1, "rgba(62,109,50,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

function buildRoadRibbon(pts: [number, number][], width: number, y: number): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const hw = width / 2;
  const pos: number[] = [];
  const norm: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const vNorm: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[Math.min(pts.length - 1, i + 1)];
    const dx = p1[0] - p0[0];
    const dz = p1[1] - p0[1];
    const l = Math.hypot(dx, dz) || 1;
    vNorm.push([-dz / l, dx / l]);
  }
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    if (i > 0) dist += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
    const [nx, nz] = vNorm[i];
    pos.push(px - nx * hw, y, pz - nz * hw, px + nx * hw, y, pz + nz * hw);
    norm.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, dist / 14, 1, dist / 14);
    if (i < pts.length - 1) {
      const b = i * 2;
      idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  return g;
}

function buildCenterlines(roads: OsmRoad[]): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const norm: number[] = [];
  const idx: number[] = [];
  let vc = 0;
  for (const r of roads) {
    if (r.width < 9.0 || r.pts.length < 2) continue;
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const seg = Math.hypot(bx - ax, bz - az);
      if (seg < 0.8) continue;
      const dx = (bx - ax) / seg;
      const dz = (bz - az) / seg;
      const nx = -dz;
      const nz = dx;
      let s = 0;
      while (s < seg) {
        const mod = (acc + s) % 6.6;
        const rem = Math.min(seg - s, mod < 3.2 ? 3.2 - mod : 6.6 - mod);
        if (mod < 3.2 && rem > 0.4) {
          const x0 = ax + dx * s;
          const z0 = az + dz * s;
          const x1 = ax + dx * (s + rem);
          const z1 = az + dz * (s + rem);
          pos.push(
            x0 - nx * 0.14, 0.032, z0 - nz * 0.14,
            x0 + nx * 0.14, 0.032, z0 + nz * 0.14,
            x1 - nx * 0.14, 0.032, z1 - nz * 0.14,
            x1 + nx * 0.14, 0.032, z1 + nz * 0.14
          );
          norm.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          idx.push(vc, vc + 1, vc + 2, vc + 1, vc + 3, vc + 2);
          vc += 4;
        }
        s += Math.max(0.2, rem);
      }
      acc += seg;
    }
  }
  if (vc === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
  g.setIndex(idx);
  return g;
}

function buildPolygonGeo(pts: [number, number][], y: number): THREE.BufferGeometry | null {
  if (pts.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) shape.lineTo(pts[i][0], -pts[i][1]);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 30, pos.getZ(i) / 30);
  uv.needsUpdate = true;
  return geo;
}

function buildBuildingGeo(b: OsmBuilding): THREE.BufferGeometry | null {
  if (b.pts.length < 3) return null;
  try {
    const shape = new THREE.Shape();
    shape.moveTo(b.pts[0][0], -b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) shape.lineTo(b.pts[i][0], -b.pts[i][1]);
    shape.closePath();
    const raw = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
    raw.rotateX(-Math.PI / 2);
    raw.translate(b.cx, 0, b.cz);
    const geo = raw.index ? raw.toNonIndexed() : raw;
    if (geo !== raw) raw.dispose();
    geo.computeVertexNormals();
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(norm.getY(i)) > 0.7) {
        uvs[i * 2] = pos.getX(i) / 14;
        uvs[i * 2 + 1] = pos.getZ(i) / 14;
      } else {
        const h = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? pos.getZ(i) : pos.getX(i);
        uvs[i * 2] = h / 10;
        uvs[i * 2 + 1] = pos.getY(i) / 10;
      }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  } catch {
    return null;
  }
}

export const OUTER_DISTRICTS: OuterDistrictConfig[] = [
  {
    id: "karol-bagh",
    label: "Karol Bagh",
    hindiTitle: "KAROL BAGH • करोल बाग",
    subtitle: "AJMAL KHAN RD • ELECTRONICS MARKET",
    center: [-2794.22, -2709.54],
    archPos: [-2794.22, -2719.54],
    archYaw: 0,
    groundColor: "#7F7870",
    parkSeed: 51109,
    bannerBg: "#78350F",
    bannerFg: "#FACC15",
    trafficRoadCenter: [-2794.22, -2709.54],
    trafficYaw: Math.PI,
  },
  {
    id: "rajouri-garden",
    label: "Rajouri Garden",
    hindiTitle: "RAJOURI GARDEN • राजौरी गार्डन",
    subtitle: "WEST DELHI • METRO & RING ROAD",
    center: [-9536.72, -1544.36],
    // Open road centerline (minB = 84m clear!) aligned with spawn [-9400.2, -1433.9], yaw: 0.29
    archPos: [-9392.2, -1407.1],
    archYaw: 0.29,
    groundColor: "#7D8084",
    parkSeed: 62211,
    bannerBg: "#1E3A8A",
    bannerFg: "#FACC15",
    trafficRoadCenter: [-9400.2, -1433.9],
    trafficYaw: 0.29,
  },
  {
    id: "hauz-khas",
    label: "Hauz Khas",
    hindiTitle: "HAUZ KHAS • हौज़ खास",
    subtitle: "DEER PARK • HERITAGE VILLAGE & CAFES",
    center: [-1896.79, 8701.04],
    // Open north-facing corridor completely clear of NW building corner [-1740, 8644]
    archPos: [-1750.0, 8612.0],
    archYaw: 0,
    groundColor: "#778262",
    parkSeed: 73315,
    bannerBg: "#14532D",
    bannerFg: "#FDE68A",
    ruinsPos: [-1750.0, 8570.0],
    trafficRoadCenter: [-1750.0, 8640.0],
    trafficYaw: Math.PI,
  },
];

const LOCAL_TRAFFIC: Array<{ kind: GlbVehicleType; driver: CharacterId; helmet?: string | null; s0: number; dir: 1 | -1; speed: number }> = [
  { kind: "auto", driver: "babu", s0: -18, dir: 1, speed: 6.8 },
  { kind: "scooter", driver: "priya", helmet: "#991B1B", s0: 26, dir: -1, speed: 8.4 },
  { kind: "erickshaw", driver: "raju", s0: -52, dir: 1, speed: 5.4 },
];

const _dummy = new THREE.Object3D();
const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

export const OsmOuterDistrict: React.FC<{
  config: OuterDistrictConfig;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  castShadows: boolean;
}> = ({ config, timeOfDay, weather, castShadows }) => {
  const data = useDistrictOsmData(config.id);
  useEffect(() => {
    if (data) registerOsmRoadDataset(config.id, data);
  }, [data, config.id]);
  const textures = useMemo(() => getPbrTextures(), []);
  const dTex = useMemo(() => {
    const mk = (src: THREE.CanvasTexture | null) => {
      if (!src) return null;
      const c = src.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(1, 1);
      c.needsUpdate = true;
      return c;
    };
    return {
      asphalt: mk(textures?.asphaltMap ?? null),
      facade: mk(textures?.facadeMap ?? null),
      facadeEm: mk(textures?.facadeEmissiveMap ?? null),
      turf: createOrganicTurf(config.parkSeed),
      banner: makeSignTex(config.hindiTitle, config.subtitle, config.bannerBg, config.bannerFg),
    };
  }, [textures, config.hindiTitle, config.subtitle, config.bannerBg, config.bannerFg, config.parkSeed]);
  useEffect(() => () => Object.values(dTex).forEach((t) => t?.dispose()), [dTex]);

  const isNight = timeOfDay === "night";
  const isRain = weather === "rain";
  const [streamCenter, setStreamCenter] = useState<[number, number]>([0, -10]);
  const activeCollidersRef = useRef<Set<string>>(new Set());
  const [colliderKeys, setColliderKeys] = useState<string[]>([]);
  const tankRef = useRef<THREE.InstancedMesh>(null);
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const sRef = useRef<number[]>(LOCAL_TRAFFIC.map((t) => t.s0));

  const dist = Math.hypot(streamCenter[0] - config.center[0], streamCenter[1] - config.center[1]);
  const showDetail = dist < 960;

  // Clear stale Rapier WASM body pointers immediately whenever district detail unmounts
  useEffect(() => {
    if (!showDetail) {
      rbRefs.current = [];
    }
    return () => {
      rbRefs.current = [];
    };
  }, [showDetail]);

  useFrame((_, delta) => {
    const p = devTelemetryRef.current.playerPos;
    if (Math.hypot(p[0] - streamCenter[0], p[2] - streamCenter[1]) > 88) {
      setStreamCenter([Math.round(p[0] / 80) * 80, Math.round(p[2] / 80) * 80]);
      return;
    }
    if (!showDetail || useGameStore.getState().screen === "paused") return;
    if (Math.hypot(p[0] - config.center[0], p[2] - config.center[1]) > 820) return;
    const dt = Math.min(delta, 0.05);
    const fx = Math.sin(config.trafficYaw);
    const fz = Math.cos(config.trafficYaw);
    const rx = Math.cos(config.trafficYaw);
    const rz = -Math.sin(config.trafficYaw);
    for (let i = 0; i < LOCAL_TRAFFIC.length; i++) {
      const a = LOCAL_TRAFFIC[i];
      let ns = sRef.current[i] + a.dir * a.speed * dt;
      if (ns > 75) ns = -75;
      if (ns < -75) ns = 75;
      sRef.current[i] = ns;
      const lat = a.dir > 0 ? 3.2 : -3.2;
      const wx = config.trafficRoadCenter[0] + fx * ns + rx * lat;
      const wz = config.trafficRoadCenter[1] + fz * ns + rz * lat;
      const wyaw = a.dir > 0 ? config.trafficYaw : config.trafficYaw + Math.PI;
      const rb = rbRefs.current[i];
      if (rb) {
        try {
          if (typeof rb.isValid === "function" && !rb.isValid()) continue;
          rb.setNextKinematicTranslation({ x: wx, y: 0, z: wz });
          _e.set(0, wyaw, 0);
          _q.setFromEuler(_e);
          rb.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
        } catch {
          rbRefs.current[i] = null;
        }
      }
    }
  });

  const roadGeos = useMemo(() => {
    if (!data) return null;
    const buckets: Record<"major" | "minor", THREE.BufferGeometry[]> = { major: [], minor: [] };
    for (let ri = 0; ri < data.roads.length; ri++) {
      const r = data.roads[ri] as OsmRoad;
      const layer =
        r.highway === "primary" || r.highway === "secondary" || r.highway === "trunk"
          ? "major"
          : "minor";
      const micro = (ri % 12) * 0.0014;
      const g = buildSmoothRoadRibbon(r.pts, r.width, (layer === "major" ? 0.028 : 0.017) + micro * 0.6);
      if (g) buckets[layer].push(g);
    }
    const major = buckets.major.length ? mergeGeometries(buckets.major, false) : null;
    const minor = buckets.minor.length ? mergeGeometries(buckets.minor, false) : null;
    const stripes = buildRoadCenterlines(data.roads as OsmRoad[], 9.0, 0.056, 0.052);
    [...buckets.major, ...buckets.minor].forEach((g) => g.dispose());
    return { major, minor, stripes };
  }, [data]);

  const parkGeo = useMemo(() => {
    if (!data) return null;
    const geos = data.parks.map((pk) => buildPolygonGeo(pk.pts, 0.044)).filter(Boolean) as THREE.BufferGeometry[];
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    geos.forEach((g) => g.dispose());
    return merged;
  }, [data]);

  const tankCoords = useMemo(() => {
    if (!data) return [];
    return data.buildings.slice(0, 90).map((b) => ({ x: b.cx, y: b.height + 0.65, z: b.cz }));
  }, [data]);

  useEffect(() => {
    if (!showDetail || !tankRef.current || tankCoords.length === 0) return;
    tankCoords.forEach((tc, i) => {
      _dummy.position.set(tc.x, tc.y, tc.z);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(1, 1, 1);
      _dummy.updateMatrix();
      tankRef.current!.setMatrixAt(i, _dummy.matrix);
    });
    tankRef.current.instanceMatrix.needsUpdate = true;
  }, [showDetail, tankCoords]);

  const chunkBundles = useMemo(() => {
    if (!data) return [];
    const byChunk = new Map<string, OsmBuilding[]>();
    for (const b of data.buildings) {
      const arr = byChunk.get(b.chunk);
      if (arr) arr.push(b);
      else byChunk.set(b.chunk, [b]);
    }
    const out: Array<{ key: string; cx: number; cz: number; byStyle: Partial<Record<OsmBuildingStyle, THREE.BufferGeometry>> }> = [];
    for (const [key, list] of byChunk.entries()) {
      const [ix, iz] = key.split("_").map(Number);
      const sg: Record<string, THREE.BufferGeometry[]> = {};
      for (const b of list) {
        const g = buildBuildingGeo(b);
        if (!g) continue;
        if (!sg[b.style]) sg[b.style] = [];
        sg[b.style].push(g);
      }
      const byStyle: Partial<Record<OsmBuildingStyle, THREE.BufferGeometry>> = {};
      for (const [st, arr] of Object.entries(sg)) {
        if (arr.length) {
          byStyle[st as OsmBuildingStyle] = mergeGeometries(arr, false) ?? undefined;
          arr.forEach((x) => x.dispose());
        }
      }
      out.push({ key, cx: (ix + 0.5) * data.meta.chunkSizeMeters, cz: (iz + 0.5) * data.meta.chunkSizeMeters, byStyle });
    }
    return out;
  }, [data]);

  useEffect(() => {
    return () => {
      roadGeos?.major?.dispose();
      roadGeos?.minor?.dispose();
      roadGeos?.stripes?.dispose();
      parkGeo?.dispose();
      chunkBundles.forEach((cb) => Object.values(cb.byStyle).forEach((g) => g?.dispose()));
    };
  }, [roadGeos, parkGeo, chunkBundles]);

  useEffect(() => {
    if (!showDetail || chunkBundles.length === 0) return;
    const changed = updateHysteresisSet(
      activeCollidersRef.current,
      chunkBundles,
      streamCenter[0],
      streamCenter[1],
      COLLIDER_ENTER_RADIUS,
      COLLIDER_EXIT_RADIUS
    );
    if (changed) setColliderKeys(Array.from(activeCollidersRef.current));
  }, [showDetail, chunkBundles, streamCenter]);

  const activeColliderSet = useMemo(() => new Set(colliderKeys), [colliderKeys]);
  const visibleBundles = useMemo(
    () => (showDetail ? chunkBundles.filter((cb) => Math.hypot(cb.cx - streamCenter[0], cb.cz - streamCenter[1]) <= ACTIVE_VISUAL_RADIUS) : []),
    [showDetail, chunkBundles, streamCenter]
  );

  useEffect(() => {
    if (!data || !showDetail || dist > 650) return;
    const dt = devTelemetryRef.current;
    dt.activeDistrict = getActiveDistrictLabel(streamCenter[0], streamCenter[1]);
    dt.loadedDistricts = 7;
    dt.streamedChunks = visibleBundles.length;
    dt.totalChunks = chunkBundles.length;
    dt.activeColliderChunks = colliderKeys.length;
  }, [data, showDetail, dist, streamCenter, visibleBundles.length, chunkBundles.length, colliderKeys.length]);

  const districtTrees = useMemo(
    () => [
      { x: config.archPos[0] - 18, z: config.archPos[1] - 12, scale: 1.0, species: "neem_tree" as const, rotY: 0.4 },
      { x: config.archPos[0] + 18, z: config.archPos[1] + 12, scale: 1.04, species: "peepal_tree" as const, rotY: 1.9 },
      { x: config.center[0] - 32, z: config.center[1] + 24, scale: 0.96, species: "banyan_tree" as const, rotY: 2.7 },
      { x: config.center[0] + 34, z: config.center[1] + 22, scale: 1.0, species: "neem_tree" as const, rotY: 1.1 },
    ],
    [config.archPos, config.center]
  );

  if (!data) return null;

  return (
    <group>
      {/* Solid Ground Slab (always active so fast-travel spawn never falls through!) */}
      <RigidBody type="fixed" friction={1.0} restitution={0.04} colliders={false}>
        <CylinderCollider args={[0.5, 560]} position={[config.center[0], -0.5, config.center[1]]} />
      </RigidBody>

      {showDetail && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[config.center[0], -0.025, config.center[1]]} receiveShadow>
            <circleGeometry args={[540, 48]} />
            <meshStandardMaterial color={config.groundColor} roughness={0.94} />
          </mesh>

          {roadGeos?.major && (
            <mesh geometry={roadGeos.major} receiveShadow>
              <meshStandardMaterial map={dTex.asphalt} color="#3F4652" roughness={isRain ? 0.2 : 0.9} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.minor && (
            <mesh geometry={roadGeos.minor} receiveShadow>
              <meshStandardMaterial color="#4D535C" roughness={0.92} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.stripes && (
            <mesh geometry={roadGeos.stripes}>
              <meshBasicMaterial color="#EAB308" polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} side={THREE.DoubleSide} />
            </mesh>
          )}
          {parkGeo && (
            <mesh geometry={parkGeo} receiveShadow>
              <meshStandardMaterial map={dTex.turf} roughness={0.95} side={THREE.DoubleSide} />
            </mesh>
          )}

          {/* District Welcome Arch Gantry (centered cleanly on open real-OSM avenue!) */}
          <group position={[config.archPos[0], 0, config.archPos[1]]} rotation={[0, config.archYaw, 0]}>
            <RigidBody type="fixed" colliders={false}>
              <CuboidCollider args={[0.55, 3.2, 0.65]} position={[-8.8, 3.2, 0]} />
              <CuboidCollider args={[0.55, 3.2, 0.65]} position={[8.8, 3.2, 0]} />
              <mesh position={[-8.8, 3.2, 0]}>
                <boxGeometry args={[1.0, 6.4, 1.2]} />
                <meshStandardMaterial color={config.bannerBg} roughness={0.55} />
              </mesh>
              <mesh position={[8.8, 3.2, 0]}>
                <boxGeometry args={[1.0, 6.4, 1.2]} />
                <meshStandardMaterial color={config.bannerBg} roughness={0.55} />
              </mesh>
            </RigidBody>
            <mesh position={[0, 6.5, 0]}>
              <boxGeometry args={[18.8, 2.1, 1.4]} />
              <meshStandardMaterial color={config.bannerBg} roughness={0.5} />
            </mesh>
            {dTex.banner && (
              <>
                <mesh position={[0, 6.5, 0.75]}>
                  <planeGeometry args={[16.2, 1.8]} />
                  <meshBasicMaterial map={dTex.banner} />
                </mesh>
                <mesh position={[0, 6.5, -0.75]} rotation={[0, Math.PI, 0]}>
                  <planeGeometry args={[16.2, 1.8]} />
                  <meshBasicMaterial map={dTex.banner} />
                </mesh>
              </>
            )}
            {isNight && <pointLight position={[0, 5.2, 0]} color="#FDE68A" intensity={24} distance={42} />}
          </group>

          {/* Optional Hauz Khas Medieval Fort & Reflecting Tank Landmark (visible directly through arch!) */}
          {config.ruinsPos && (
            <group position={[config.ruinsPos[0], 0, config.ruinsPos[1]]} rotation={[0, config.archYaw, 0]}>
              <RigidBody type="fixed" colliders={false}>
                <CuboidCollider args={[12, 4.5, 7]} position={[0, 4.5, 0]} />
                <mesh position={[0, 4.2, 0]}>
                  <boxGeometry args={[24, 8.4, 12]} />
                  <meshStandardMaterial color="#8B7D6B" roughness={0.92} />
                </mesh>
                {[-8, 0, 8].map((rx) => (
                  <mesh key={rx} position={[rx, 10.0, 0]}>
                    <sphereGeometry args={[rx === 0 ? 3.8 : 2.6, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
                    <meshStandardMaterial color="#A39582" roughness={0.88} />
                  </mesh>
                ))}
              </RigidBody>
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.045, -18]}>
                <planeGeometry args={[32, 18]} />
                <meshStandardMaterial color="#1D5B79" roughness={0.14} metalness={0.45} />
              </mesh>
              {isNight && <pointLight position={[0, 9, -8]} color="#FDE68A" intensity={30} distance={48} />}
            </group>
          )}

          {/* Instanced Rooftop Sintex Water Tanks (1 draw call!) */}
          {tankCoords.length > 0 && (
            <instancedMesh ref={tankRef} args={[undefined, undefined, tankCoords.length]}>
              <cylinderGeometry args={[0.62, 0.62, 1.3, 8]} />
              <meshStandardMaterial color="#111827" roughness={0.55} />
            </instancedMesh>
          )}

          {/* Real OSM Traffic Signals */}
          {data.signals.map((s) => (
            <RigidBody key={s.id} type="fixed" colliders={false} position={[s.x, 0, s.z]}>
              <CylinderCollider args={[2.0, 0.22]} position={[0, 2.0, 0]} />
              <GlbPropMesh type="traffic_light" castShadow={false} />
            </RigidBody>
          ))}

          <RealisticFoliage
            trees={districtTrees}
            bougainvilleas={[]}
            isNight={isNight}
            graphics="medium"
            castShadows={castShadows}
          />

          {/* Chunk-Streamed Real OSM Footprints */}
          {visibleBundles.map((cb) => {
            const withCol = activeColliderSet.has(cb.key);
            const content = (Object.keys(cb.byStyle) as OsmBuildingStyle[]).map((st) => {
              const g = cb.byStyle[st];
              if (!g) return null;
              return (
                <mesh key={st} geometry={g} receiveShadow castShadow={false}>
                  <meshStandardMaterial
                    map={dTex.facade}
                    color={STYLE_COLORS[st] ?? "#D5CEC0"}
                    roughness={0.84}
                    emissive={isNight ? "#FFFFFF" : "#000000"}
                    emissiveMap={isNight ? dTex.facadeEm : null}
                    emissiveIntensity={isNight ? 0.95 : 0}
                  />
                </mesh>
              );
            });
            return withCol ? (
              <RigidBody key={cb.key} type="fixed" colliders="trimesh">
                {content}
              </RigidBody>
            ) : (
              <group key={cb.key}>{content}</group>
            );
          })}

          {/* Living Local Traffic with Visible Rigged Drivers/Riders */}
          {LOCAL_TRAFFIC.map((a, idx) => {
            const spec = VEHICLE_SPECS[a.kind];
            return (
              <RigidBody
                key={`${config.id}-tr-${idx}`}
                ref={(el) => { rbRefs.current[idx] = el; }}
                type="kinematicPosition"
                colliders={false}
                position={[config.trafficRoadCenter[0], 0, config.trafficRoadCenter[1]]}
              >
                <CuboidCollider args={[Math.max(0.32, spec.shadowW * 0.48), 0.85, Math.max(0.85, spec.shadowL * 0.48)]} position={[0, 0.85, 0]} />
                <GlbVehicleMesh type={a.kind} isNight={isNight} castShadow={false} hasDriver driverCharId={a.driver} helmetColor={a.helmet} isMoving />
              </RigidBody>
            );
          })}
        </>
      )}
    </group>
  );
};
