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
import { INDIA_GATE_CENTER, useIndiaGateOsmData } from "./indiaGateMapData";
import { getActiveDistrictLabel, updateHysteresisSet } from "./worldManifest";
import type { OsmBuilding, OsmBuildingStyle, OsmRoad } from "./types";
import type { TimeOfDay, WeatherMode } from "@/types/game";

interface OsmIndiaGateProps {
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  castShadows: boolean;
}

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
const SANDSTONE_NORMAL_SCALE = new THREE.Vector2(0.72, 0.72);
const ACTIVE_VISUAL_RADIUS = 720;
const COLLIDER_ENTER_RADIUS = 300;
const COLLIDER_EXIT_RADIUS = 340;

const IG_ORIGIN_X = INDIA_GATE_CENTER[0];
const IG_ORIGIN_Z = INDIA_GATE_CENTER[1];
const KARTAVYA_YAW = Math.PI / 2 - 0.0587; // Align arch faces dead square along real OSM Kartavya Path

function makeBannerTex(title: string, subtitle: string, bg: string, fg: string): THREE.CanvasTexture | null {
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
  ctx.font = "bold 36px sans-serif";
  ctx.fillText(title, 256, 48, 472);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 22px sans-serif";
  ctx.fillText(subtitle, 256, 92, 472);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createVistaGrassTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#3E6D32";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 88123;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 80; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 28 + rand() * 54;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rand() > 0.45 ? "rgba(96,146,64,0.24)" : "rgba(38,70,26,0.24)");
    g.addColorStop(1, "rgba(62,109,50,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 8500; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    ctx.fillStyle = rand() > 0.5 ? "rgba(104,158,72,0.22)" : "rgba(42,74,28,0.22)";
    ctx.fillRect(x, y, 1 + rand() * 2, 2 + rand() * 3);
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
    const len = Math.hypot(dx, dz) || 1;
    vNorm.push([-dz / len, dx / len]);
  }
  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    if (i > 0) dist += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
    const [nx, nz] = vNorm[i];
    pos.push(px - nx * hw, y, pz - nz * hw, px + nx * hw, y, pz + nz * hw);
    norm.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, dist / 16, 1, dist / 16);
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
    if (r.width < 9.5 || r.pts.length < 2) continue;
    const y = r.roundabout ? 0.036 : 0.032;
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
            x0 - nx * 0.14, y, z0 - nz * 0.14,
            x0 + nx * 0.14, y, z0 + nz * 0.14,
            x1 - nx * 0.14, y, z1 - nz * 0.14,
            x1 + nx * 0.14, y, z1 + nz * 0.14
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

function buildPolygonGeo(pts: [number, number][], y: number, uvScale: number): THREE.BufferGeometry | null {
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
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / uvScale, pos.getZ(i) / uvScale);
  }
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
      const ny = Math.abs(norm.getY(i));
      if (ny > 0.7) {
        uvs[i * 2] = pos.getX(i) / 16;
        uvs[i * 2 + 1] = pos.getZ(i) / 16;
      } else {
        const h = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? pos.getZ(i) : pos.getX(i);
        uvs[i * 2] = h / 12;
        uvs[i * 2 + 1] = pos.getY(i) / 10;
      }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  } catch {
    return null;
  }
}

/** Monumental 42m Bharatpur & Red Sandstone India Gate Triumphal Arch + Amar Jawan Jyoti */
const IndiaGateMonument: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => {
  const flameRef = useRef<THREE.Mesh>(null);
  const textures = useMemo(() => getPbrTextures(), []);
  const plaqueTex = useMemo(
    () => makeBannerTex("INDIA GATE • इंडिया गेट", "1914 — 1919 • ALL INDIA WAR MEMORIAL", "#6F3E28", "#FDE68A"),
    []
  );
  useEffect(() => () => plaqueTex?.dispose(), [plaqueTex]);

  useFrame((state) => {
    if (flameRef.current) {
      const s = 0.92 + Math.sin(state.clock.elapsedTime * 7.5) * 0.14;
      flameRef.current.scale.set(s, 0.9 + Math.sin(state.clock.elapsedTime * 11) * 0.18, s);
    }
  });

  const ssMap = textures?.sandstoneMap ?? null;
  const ssNorm = textures?.sandstoneNormal ?? null;

  return (
    <group position={[IG_ORIGIN_X, 0, IG_ORIGIN_Z]} rotation={[0, KARTAVYA_YAW, 0]}>
      {/* Circular Red-Sandstone Ceremonial Forecourt */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, 0]} receiveShadow>
        <circleGeometry args={[42, 48]} />
        <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#B56C4A" roughness={0.86} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.075, 0]} receiveShadow>
        <ringGeometry args={[18, 22, 48]} />
        <meshStandardMaterial map={ssMap} color="#DCC3A1" roughness={0.82} />
      </mesh>

      {/* Solid Left & Right Sandstone Piers */}
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[4.4, 18, 4.4]} position={[-8.6, 18, 0]} />
        <CuboidCollider args={[4.4, 18, 4.4]} position={[8.6, 18, 0]} />
        {/* Sacred Amar Jawan Jyoti Plinth Collider */}
        <CuboidCollider args={[2.2, 1.3, 2.2]} position={[0, 1.3, 0]} />

        {/* Stepped Pier Bases */}
        {[-8.6, 8.6].map((px) => (
          <React.Fragment key={px}>
            <mesh position={[px, 2.4, 0]} castShadow receiveShadow>
              <boxGeometry args={[10.2, 4.8, 10.2]} />
              <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#A34F35" roughness={0.84} />
            </mesh>
            {/* Main Monumental Shafts */}
            <mesh position={[px, 16.5, 0]} castShadow receiveShadow>
              <boxGeometry args={[8.4, 24.5, 8.6]} />
              <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#DFBE95" roughness={0.8} />
            </mesh>
            {/* Recessed Vertical Side Niches */}
            <mesh position={[px * 1.18, 13.5, 0]}>
              <boxGeometry args={[4.2, 14, 4.2]} />
              <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#8F4C33" roughness={0.84} />
            </mesh>
          </React.Fragment>
        ))}

        {/* Upper Coffered Arch Bridge & Attics */}
        <mesh position={[0, 31.2, 0]} castShadow receiveShadow>
          <boxGeometry args={[26.8, 7.6, 9.0]} />
          <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#DFBE95" roughness={0.78} />
        </mesh>
        {/* Classic Arch Voussoir Frame spanning cleanly across the top (+Y) */}
        <mesh position={[0, 23.1, 0]} rotation={[Math.PI / 2, Math.PI / 2, 0]}>
          <cylinderGeometry args={[4.3, 4.3, 8.8, 24, 1, true, 0, Math.PI]} />
          <meshStandardMaterial map={ssMap} color="#9E6240" roughness={0.8} side={THREE.DoubleSide} />
        </mesh>
        {/* Deep Agra Red Cornice Band */}
        <mesh position={[0, 35.4, 0]} castShadow>
          <boxGeometry args={[28.4, 1.5, 10.4]} />
          <meshStandardMaterial map={ssMap} normalMap={ssNorm} normalScale={SANDSTONE_NORMAL_SCALE} color="#8C422B" roughness={0.8} />
        </mesh>
        {/* Stepped Attic & Eternal Flame Cupola Bowl */}
        <mesh position={[0, 38.0, 0]} castShadow>
          <boxGeometry args={[22.0, 3.8, 7.8]} />
          <meshStandardMaterial color="#D2AD7F" roughness={0.76} />
        </mesh>
        <mesh position={[0, 40.4, 0]}>
          <boxGeometry args={[17.8, 1.4, 6.2]} />
          <meshStandardMaterial color="#8C422B" roughness={0.8} />
        </mesh>
        <mesh position={[0, 41.8, 0]}>
          <cylinderGeometry args={[2.1, 1.4, 1.5, 18]} />
          <meshStandardMaterial color="#A34F35" roughness={0.76} />
        </mesh>

        {/* Carved Inscription Plaque on both West & East Attic Faces */}
        {plaqueTex && (
          <>
            <mesh position={[0, 32.0, 4.58]}>
              <planeGeometry args={[19.5, 3.8]} />
              <meshBasicMaterial map={plaqueTex} />
            </mesh>
            <mesh position={[0, 32.0, -4.58]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[19.5, 3.8]} />
              <meshBasicMaterial map={plaqueTex} />
            </mesh>
          </>
        )}

        {/* Amar Jawan Jyoti Pedestal & Flickering Eternal Flame */}
        <mesh position={[0, 0.55, 0]}>
          <boxGeometry args={[3.8, 1.1, 3.8]} />
          <meshStandardMaterial color="#1E293B" roughness={0.55} metalness={0.25} />
        </mesh>
        <mesh position={[0, 1.55, 0]}>
          <boxGeometry args={[2.0, 1.0, 2.0]} />
          <meshStandardMaterial color="#0F172A" roughness={0.48} metalness={0.35} />
        </mesh>
        {/* Helmet & Inverted Rifle Tribute */}
        <mesh position={[0, 2.55, 0]}>
          <cylinderGeometry args={[0.06, 0.08, 1.2, 8]} />
          <meshStandardMaterial color="#475569" metalness={0.85} roughness={0.25} />
        </mesh>
        <mesh ref={flameRef} position={[0, 2.38, 1.05]}>
          <coneGeometry args={[0.26, 0.72, 10]} />
          <meshBasicMaterial color="#FB923C" />
        </mesh>
      </RigidBody>

      {/* Warm Architectural Night Floodlights */}
      {isNight && (
        <>
          <pointLight position={[0, 6.5, 16]} color="#FDE68A" intensity={48} distance={75} />
          <pointLight position={[0, 6.5, -16]} color="#FDE68A" intensity={48} distance={75} />
          <pointLight position={[0, 28, 10]} color="#FED7AA" intensity={34} distance={55} />
          <pointLight position={[0, 3.2, 1.2]} color="#FB923C" intensity={18} distance={16} />
        </>
      )}
    </group>
  );
});
IndiaGateMonument.displayName = "IndiaGateMonument";

/** Iconic Sandstone Canopy Pavilion East of India Gate (aligned on Kartavya Path) */
const VistaCanopy: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => (
  <RigidBody type="fixed" colliders={false} position={[IG_ORIGIN_X + 148, 0, IG_ORIGIN_Z + 8]}>
    <CylinderCollider args={[4.5, 6.2]} position={[0, 4.5, 0]} />
    <mesh position={[0, 0.6, 0]} receiveShadow>
      <cylinderGeometry args={[7.2, 8.0, 1.2, 24]} />
      <meshStandardMaterial color="#A34F35" roughness={0.84} />
    </mesh>
    {[0, 1, 2, 3].map((k) => {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      return (
        <mesh key={k} position={[Math.cos(a) * 4.4, 6.2, Math.sin(a) * 4.4]}>
          <cylinderGeometry args={[0.45, 0.56, 10.6, 12]} />
          <meshStandardMaterial color="#D9B68B" roughness={0.78} />
        </mesh>
      );
    })}
    <mesh position={[0, 11.8, 0]}>
      <boxGeometry args={[10.8, 1.2, 10.8]} />
      <meshStandardMaterial color="#B56C4A" roughness={0.8} />
    </mesh>
    <mesh position={[0, 13.4, 0]}>
      <sphereGeometry args={[4.8, 18, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshStandardMaterial color="#D9B68B" roughness={0.76} />
    </mesh>
    {isNight && <pointLight position={[0, 7.2, 0]} color="#FDE68A" intensity={24} distance={36} />}
  </RigidBody>
));
VistaCanopy.displayName = "VistaCanopy";

const BUILDING_COLORS: Record<OsmBuildingStyle, string> = {
  cp_colonial: "#EFEADE",
  cp_modern_tower: "#CFD9E4",
  cp_commercial: "#DED4C2",
  cp_civic: "#D7CFC2",
  ig_monument: "#C97A57",
  ig_lutyens_palace: "#E6C7A3",
  ig_civic: "#D7C2A8",
  ig_lutyens: "#DFC9AE",
  od_red_fort: "#A33B2E",
  od_mosque: "#EFE6D8",
  od_bazaar: "#D69469",
  od_heritage: "#C87A55",
  kb_commercial: "#CBD5E1",
  kb_market: "#E2B488",
  rg_mall: "#BBD0E4",
  rg_colony: "#DDD2C2",
  hk_ruins: "#9F917A",
  hk_cafe: "#E2C3A4",
};

interface IgTrafficSpec {
  id: string;
  kind: GlbVehicleType;
  driver: CharacterId;
  helmet?: string | null;
  frac: number;
  speed: number;
  laneOffset: number;
}
const IG_TRAFFIC: IgTrafficSpec[] = [
  { id: "ig-auto-1", kind: "auto", driver: "babu", frac: 0.05, speed: 8.8, laneOffset: -2.2 },
  { id: "ig-bus-1", kind: "city_bus", driver: "raju", frac: 0.22, speed: 8.4, laneOffset: 2.5 },
  { id: "ig-scoot-1", kind: "scooter", driver: "priya", helmet: "#991B1B", frac: 0.38, speed: 9.8, laneOffset: 2.2 },
  { id: "ig-sedan-1", kind: "sedan", driver: "vikram", frac: 0.54, speed: 11.2, laneOffset: -2.1 },
  { id: "ig-moto-1", kind: "motorcycle", driver: "vikram", helmet: "#0F4C81", frac: 0.72, speed: 11.6, laneOffset: 2.0 },
  { id: "ig-hatch-1", kind: "hatchback", driver: "priya", frac: 0.88, speed: 10.6, laneOffset: -2.2 },
];

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

/** Real C-Hexagon roundabout AI traffic with visible drivers/riders (culled far from India Gate) */
const OsmIgTraffic: React.FC<{ loopPts: [number, number][]; isNight: boolean; active: boolean }> = ({
  loopPts,
  isNight,
  active,
}) => {
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const visRefs = useRef<(THREE.Group | null)[]>([]);

  const loop = useMemo(() => {
    if (loopPts.length < 4) return null;
    const cum = [0];
    for (let i = 1; i < loopPts.length; i++) {
      cum.push(cum[i - 1] + Math.hypot(loopPts[i][0] - loopPts[i - 1][0], loopPts[i][1] - loopPts[i - 1][1]));
    }
    return { pts: loopPts, cum, total: cum[cum.length - 1] || 1 };
  }, [loopPts]);

  const agents = useMemo(() => {
    if (!loop) return [];
    const sample = (sRaw: number, off: number) => {
      const s = ((sRaw % loop.total) + loop.total) % loop.total;
      let i = 0;
      while (i < loop.cum.length - 2 && loop.cum[i + 1] < s) i++;
      const seg = Math.max(0.01, loop.cum[i + 1] - loop.cum[i]);
      const t = (s - loop.cum[i]) / seg;
      const a = loop.pts[i];
      const b = loop.pts[i + 1];
      const dx = b[0] - a[0];
      const dz = b[1] - a[1];
      const l = Math.hypot(dx, dz) || 1;
      return { x: a[0] + dx * t - (dz / l) * off, z: a[1] + dz * t + (dx / l) * off, yaw: Math.atan2(dx, dz) };
    };
    return IG_TRAFFIC.map((sp) => {
      const s0 = sp.frac * loop.total;
      const p0 = sample(s0, sp.laneOffset);
      const spec = VEHICLE_SPECS[sp.kind];
      return { ...sp, s: s0, x: p0.x, z: p0.z, yaw: p0.yaw, hw: Math.max(0.35, spec.shadowW * 0.48), hh: sp.kind === "city_bus" ? 1.55 : 0.85, hl: Math.max(0.9, spec.shadowL * 0.48) };
    });
  }, [loop]);

  useFrame((_, delta) => {
    if (!active || !loop || agents.length === 0) return;
    if (useGameStore.getState().screen === "paused") return;
    const pp = devTelemetryRef.current.playerPos;
    const dt = Math.min(delta, 0.05);
    for (let i = 0; i < agents.length; i++) {
      const a = agents[i];
      const nextS = a.s + a.speed * dt;
      const s = ((nextS % loop.total) + loop.total) % loop.total;
      let k = 0;
      while (k < loop.cum.length - 2 && loop.cum[k + 1] < s) k++;
      const seg = Math.max(0.01, loop.cum[k + 1] - loop.cum[k]);
      const t = (s - loop.cum[k]) / seg;
      const pA = loop.pts[k];
      const pB = loop.pts[k + 1];
      const dx = pB[0] - pA[0];
      const dz = pB[1] - pA[1];
      const l = Math.hypot(dx, dz) || 1;
      const nx = pA[0] + dx * t - (dz / l) * a.laneOffset;
      const nz = pA[1] + dz * t + (dx / l) * a.laneOffset;
      const nyaw = Math.atan2(dx, dz);
      a.s = nextS;
      a.x = nx;
      a.z = nz;
      a.yaw = nyaw;
      const vis = visRefs.current[i];
      if (vis) vis.visible = Math.hypot(nx - pp[0], nz - pp[2]) < 240;
      const rb = rbRefs.current[i];
      if (rb) {
        try {
          if (typeof rb.isValid === "function" && !rb.isValid()) continue;
          rb.setNextKinematicTranslation({ x: nx, y: 0, z: nz });
          _e.set(0, nyaw, 0);
          _q.setFromEuler(_e);
          rb.setNextKinematicRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w });
        } catch {
          rbRefs.current[i] = null;
        }
      }
    }
  });

  if (!active || !loop || agents.length === 0) return null;
  return (
    <group>
      {agents.map((a, idx) => (
        <RigidBody
          key={a.id}
          ref={(el) => { rbRefs.current[idx] = el; }}
          type="kinematicPosition"
          colliders={false}
          position={[a.x, 0, a.z]}
          rotation={[0, a.yaw, 0]}
        >
          <CuboidCollider args={[a.hw, a.hh, a.hl]} position={[0, a.hh, 0]} />
          <group ref={(el) => { visRefs.current[idx] = el; }}>
            <GlbVehicleMesh type={a.kind} isNight={isNight} castShadow={false} hasDriver driverCharId={a.driver} helmetColor={a.helmet} isMoving />
          </group>
        </RigidBody>
      ))}
    </group>
  );
};

export const OsmIndiaGate: React.FC<OsmIndiaGateProps> = ({ timeOfDay, weather, castShadows }) => {
  const data = useIndiaGateOsmData();
  useEffect(() => {
    if (data) registerOsmRoadDataset("india-gate", data);
  }, [data]);
  const textures = useMemo(() => getPbrTextures(), []);
  const igTex = useMemo(() => {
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
      asphaltNormal: mk(textures?.asphaltNormal ?? null),
      asphaltWet: mk(textures?.asphaltRoughness ?? null),
      asphaltDry: mk(textures?.asphaltDryRoughness ?? null),
      facade: mk(textures?.facadeMap ?? null),
      facadeEm: mk(textures?.facadeEmissiveMap ?? null),
      lawn: createVistaGrassTex(),
      portal: makeBannerTex("INDIA GATE • इंडिया गेट", "CENTRAL VISTA EXPRESSWAY ↓", "#7C2D12", "#FDE68A"),
      warMem: makeBannerTex("PARAM YODDHA STHAL", "NATIONAL WAR MEMORIAL • इंडिया गेट", "#0F172A", "#FACC15"),
      baroda: makeBannerTex("BARODA HOUSE", "बड़ौदा हाउस • LUTYENS HERITAGE", "#451A03", "#FDE68A"),
    };
  }, [textures]);
  useEffect(() => {
    return () => {
      Object.values(igTex).forEach((t) => t?.dispose());
    };
  }, [igTex]);

  const isNight = timeOfDay === "night";
  const isRain = weather === "rain";

  const [streamCenter, setStreamCenter] = useState<[number, number]>([0, -10]);
  const activeCollidersRef = useRef<Set<string>>(new Set());
  const [colliderKeys, setColliderKeys] = useState<string[]>([]);
  useFrame(() => {
    const p = devTelemetryRef.current.playerPos;
    if (Math.hypot(p[0] - streamCenter[0], p[2] - streamCenter[1]) > 88) {
      setStreamCenter([Math.round(p[0] / 80) * 80, Math.round(p[2] / 80) * 80]);
    }
  });

  const roadGeos = useMemo(() => {
    if (!data) return null;
    const buckets: Record<"major" | "minor" | "service", THREE.BufferGeometry[]> = { major: [], minor: [], service: [] };
    for (let ri = 0; ri < data.roads.length; ri++) {
      const r = data.roads[ri];
      const layer =
        r.highway === "primary" || r.highway === "secondary" || r.highway === "trunk"
          ? "major"
          : r.highway === "tertiary" || r.highway === "residential" || r.highway === "unclassified"
          ? "minor"
          : "service";
      const micro = (ri % 12) * 0.0014;
      const g = buildSmoothRoadRibbon(r.pts, r.width, (layer === "major" ? 0.028 : layer === "minor" ? 0.017 : 0.010) + micro * 0.6);
      if (g) buckets[layer].push(g);
    }
    const major = buckets.major.length ? mergeGeometries(buckets.major, false) : null;
    const minor = buckets.minor.length ? mergeGeometries(buckets.minor, false) : null;
    const service = buckets.service.length ? mergeGeometries(buckets.service, false) : null;
    const stripes = buildRoadCenterlines(data.roads, 9.5, 0.056, 0.052);
    [...buckets.major, ...buckets.minor, ...buckets.service].forEach((g) => g.dispose());
    return { major, minor, service, stripes };
  }, [data]);

  const parkGeo = useMemo(() => {
    if (!data) return null;
    const geos = data.parks.map((pk) => buildPolygonGeo(pk.pts, 0.044, 36)).filter(Boolean) as THREE.BufferGeometry[];
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    geos.forEach((g) => g.dispose());
    return merged;
  }, [data]);

  const waterGeo = useMemo(() => {
    if (!data?.waters?.length) return null;
    const geos = data.waters.map((wt) => buildPolygonGeo(wt.pts, 0.046, 20)).filter(Boolean) as THREE.BufferGeometry[];
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    geos.forEach((g) => g.dispose());
    return merged;
  }, [data]);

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
      roadGeos?.service?.dispose();
      roadGeos?.stripes?.dispose();
      parkGeo?.dispose();
      waterGeo?.dispose();
      chunkBundles.forEach((cb) => Object.values(cb.byStyle).forEach((g) => g?.dispose()));
    };
  }, [roadGeos, parkGeo, waterGeo, chunkBundles]);

  const distToIg = Math.hypot(streamCenter[0] - IG_ORIGIN_X, streamCenter[1] - IG_ORIGIN_Z);
  const showDetail = distToIg < 980;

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

  // Update live F4 telemetry when inside the India Gate expansion zone
  useEffect(() => {
    if (!data || !showDetail) return;
    const dt = devTelemetryRef.current;
    if (streamCenter[1] < -2300 || streamCenter[0] < -1800 || streamCenter[1] > 6500) return;
    if (streamCenter[1] > 650 || streamCenter[0] > 380) {
      dt.activeDistrict = getActiveDistrictLabel(streamCenter[0], streamCenter[1]);
      dt.loadedDistricts = 3;
      dt.streamedChunks = visibleBundles.length;
      dt.totalChunks = chunkBundles.length;
      dt.activeColliderChunks = colliderKeys.length;
    }
  }, [data, showDetail, streamCenter, visibleBundles.length, chunkBundles.length, colliderKeys.length]);

  // Lush symmetrical Lutyens Jamun/Neem/Peepal tree-lined Kartavya Path avenues & Central Vista lawns
  const vistaTrees = useMemo(() => {
    const out: Array<{ x: number; z: number; scale: number; species: "neem_tree" | "banyan_tree" | "peepal_tree" | "palm_tree"; rotY: number }> = [
      { x: IG_ORIGIN_X + 68, z: IG_ORIGIN_Z - 72, scale: 1.04, species: "palm_tree", rotY: 0.5 },
      { x: IG_ORIGIN_X + 72, z: IG_ORIGIN_Z + 76, scale: 1.04, species: "palm_tree", rotY: 2.4 },
      { x: IG_ORIGIN_X + 124, z: IG_ORIGIN_Z - 140, scale: 1.06, species: "banyan_tree", rotY: 1.6 },
      { x: IG_ORIGIN_X + 190, z: IG_ORIGIN_Z - 210, scale: 1.02, species: "neem_tree", rotY: 3.8 },
      { x: IG_ORIGIN_X + 205, z: IG_ORIGIN_Z + 96, scale: 1.0, species: "peepal_tree", rotY: 0.9 },
      { x: IG_ORIGIN_X - 60, z: IG_ORIGIN_Z + 124, scale: 1.05, species: "neem_tree", rotY: 2.2 },
    ];
    // Iconic dual tree-lined ceremonial rows flanking Kartavya Path (shifted along KARTAVYA_YAW slope!)
    const rowOffsets = [-316, -280, -244, -208, -172, -136, -100, -72];
    rowOffsets.forEach((dx, i) => {
      const zCenter = IG_ORIGIN_Z + dx * 0.0587;
      const spA = i % 3 === 0 ? "banyan_tree" : i % 2 === 0 ? "neem_tree" : "peepal_tree";
      const spB = i % 3 === 1 ? "banyan_tree" : i % 2 === 0 ? "peepal_tree" : "neem_tree";
      out.push({ x: IG_ORIGIN_X + dx, z: zCenter - 26, scale: 0.96 + (i % 3) * 0.08, species: spA, rotY: i * 1.1 });
      out.push({ x: IG_ORIGIN_X + dx, z: zCenter + 26, scale: 0.96 + ((i + 1) % 3) * 0.08, species: spB, rotY: i * 1.7 + 0.5 });
      if (i % 2 === 0) {
        out.push({ x: IG_ORIGIN_X + dx - 14, z: zCenter - 52, scale: 1.08, species: "neem_tree", rotY: i * 2.1 });
        out.push({ x: IG_ORIGIN_X + dx - 14, z: zCenter + 52, scale: 1.08, species: "peepal_tree", rotY: i * 0.8 });
      }
    });
    return out;
  }, []);

  // Expressway Connector linking South Hub South Gate [112, 180] -> Kartavya Path West [509.55, 1609.13]
  const exLen = Math.hypot(509.55 - 112, 1609.13 - 180);
  const exMidX = (112 + 509.55) / 2;
  const exMidZ = (180 + 1609.13) / 2;
  const exYaw = Math.atan2(509.55 - 112, 1609.13 - 180);

  if (!data) return null;

  return (
    <group>
      {/* Solid Unified Ground Slab & Expressway Connector Floor (always active so physics never falls through!) */}
      <RigidBody type="fixed" friction={1.0} restitution={0.04} colliders={false}>
        <CylinderCollider args={[0.5, 550]} position={[IG_ORIGIN_X, -0.5, IG_ORIGIN_Z]} />
        <CuboidCollider args={[16, 0.5, exLen / 2 + 12]} position={[exMidX, -0.5, exMidZ]} rotation={[0, exYaw, 0]} />
      </RigidBody>

      {/* South Hub → India Gate Overhead Bilingual Portal Gantry at x=112, z=184 */}
      <group position={[112, 0, 184]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.55, 3.2, 0.65]} position={[-9.2, 3.2, 0]} />
          <CuboidCollider args={[0.55, 3.2, 0.65]} position={[9.2, 3.2, 0]} />
          <mesh position={[-9.2, 3.2, 0]}>
            <boxGeometry args={[1.0, 6.4, 1.2]} />
            <meshStandardMaterial color="#7C2D12" roughness={0.55} />
          </mesh>
          <mesh position={[9.2, 3.2, 0]}>
            <boxGeometry args={[1.0, 6.4, 1.2]} />
            <meshStandardMaterial color="#7C2D12" roughness={0.55} />
          </mesh>
        </RigidBody>
        <mesh position={[0, 6.4, 0]}>
          <boxGeometry args={[19.4, 2.0, 1.4]} />
          <meshStandardMaterial color="#7C2D12" roughness={0.5} />
        </mesh>
        {igTex.portal && (
          <>
            <mesh position={[0, 6.4, -0.74]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[16.8, 1.75]} />
              <meshBasicMaterial map={igTex.portal} />
            </mesh>
            <mesh position={[0, 6.4, 0.74]}>
              <planeGeometry args={[16.8, 1.75]} />
              <meshBasicMaterial map={igTex.portal} />
            </mesh>
          </>
        )}
      </group>

      {/* Central Vista Expressway Ribbon linking South Hub to Kartavya Path West */}
      <group position={[exMidX, 0, exMidZ]} rotation={[0, exYaw, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]} receiveShadow>
          <planeGeometry args={[16, exLen + 14]} />
          <meshStandardMaterial
            map={igTex.asphalt}
            color="#3B424D"
            roughness={isRain ? 0.2 : 0.88}
            side={THREE.DoubleSide}
          />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
          <planeGeometry args={[0.26, exLen]} />
          <meshBasicMaterial color="#EAB308" />
        </mesh>
      </group>

      {/* Full India Gate & Central Vista Geometry (culled completely when player is >980m away in CP/South Hub!) */}
      {showDetail && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[IG_ORIGIN_X, -0.025, IG_ORIGIN_Z]} receiveShadow>
            <circleGeometry args={[540, 48]} />
            <meshStandardMaterial map={igTex.lawn} color="#6F8C58" roughness={0.94} />
          </mesh>

          {roadGeos?.major && (
            <mesh geometry={roadGeos.major} receiveShadow>
              <meshStandardMaterial
                map={igTex.asphalt}
                normalMap={igTex.asphaltNormal}
                normalScale={ASPHALT_NORMAL_SCALE}
                roughnessMap={isRain ? igTex.asphaltWet : igTex.asphaltDry}
                roughness={isRain ? 0.18 : 0.88}
                metalness={isRain ? 0.34 : 0.02}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
          {roadGeos?.minor && (
            <mesh geometry={roadGeos.minor} receiveShadow>
              <meshStandardMaterial map={igTex.asphalt} color="#454C57" roughness={isRain ? 0.24 : 0.9} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.service && (
            <mesh geometry={roadGeos.service} receiveShadow>
              <meshStandardMaterial color="#8F6A52" roughness={0.9} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.stripes && (
            <mesh geometry={roadGeos.stripes}>
              <meshBasicMaterial color="#EAB308" polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} side={THREE.DoubleSide} />
            </mesh>
          )}

          {parkGeo && (
            <mesh geometry={parkGeo} receiveShadow>
              <meshStandardMaterial map={igTex.lawn} roughness={0.95} side={THREE.DoubleSide} />
            </mesh>
          )}

          {waterGeo && (
            <mesh geometry={waterGeo} receiveShadow>
              <meshStandardMaterial
                color="#1E6091"
                roughness={0.12}
                metalness={0.48}
                emissive={isNight ? "#0B2545" : "#000000"}
                emissiveIntensity={isNight ? 0.35 : 0}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}

          {/* Bespoke 42m India Gate Monument + Netaji Canopy */}
          <IndiaGateMonument isNight={isNight} />
          <VistaCanopy isNight={isNight} />

          {/* National War Memorial (Param Yodha Sthal) Monument Plaque */}
          <group position={[1140.36, 0, 1402.18]} rotation={[0, -Math.PI / 2, 0]}>
            <RigidBody type="fixed" colliders={false}>
              <CylinderCollider args={[1.4, 8.5]} position={[0, 1.4, 0]} />
              <mesh position={[0, 0.35, 0]}>
                <cylinderGeometry args={[10.5, 11.2, 0.7, 28]} />
                <meshStandardMaterial color="#A34F35" roughness={0.85} />
              </mesh>
              <mesh position={[0, 3.6, 0]}>
                <cylinderGeometry args={[0.9, 1.4, 6.2, 8]} />
                <meshStandardMaterial color="#D9B68B" roughness={0.76} />
              </mesh>
            </RigidBody>
            {igTex.warMem && (
              <mesh position={[0, 2.2, 10.6]}>
                <planeGeometry args={[6.4, 1.55]} />
                <meshBasicMaterial map={igTex.warMem} />
              </mesh>
            )}
          </group>

          {/* Baroda House Lutyens Heritage Rooftop Plaque */}
          {igTex.baroda && (
            <group position={[1075.59, 15.2, 1200.57]}>
              <mesh>
                <planeGeometry args={[12, 3]} />
                <meshBasicMaterial map={igTex.baroda} side={THREE.DoubleSide} />
              </mesh>
            </group>
          )}

          {/* Branching Central Vista Avenue Trees + Heritage Kartavya Path Lamp Posts */}
          <RealisticFoliage
            trees={vistaTrees}
            bougainvilleas={[]}
            isNight={isNight}
            graphics="medium"
            castShadows={castShadows}
          />
          {[-300, -264, -228, -192, -156, -120, -84].flatMap((dx) => {
            const zc = IG_ORIGIN_Z + dx * 0.0587;
            return [-12.2, 12.2].map((offZ) => (
              <group key={`ig-lamp-${dx}-${offZ}`} position={[IG_ORIGIN_X + dx, 0, zc + offZ]}>
                <mesh position={[0, 2.7, 0]}>
                  <cylinderGeometry args={[0.08, 0.14, 5.4, 8]} />
                  <meshStandardMaterial color="#1F242B" metalness={0.75} roughness={0.36} />
                </mesh>
                <mesh position={[0, 5.45, 0]}>
                  <boxGeometry args={[0.14, 0.12, 0.85]} />
                  <meshStandardMaterial color="#1F242B" metalness={0.75} roughness={0.36} />
                </mesh>
                <mesh position={[0, 5.62, -0.34]}>
                  <sphereGeometry args={[0.16, 10, 8]} />
                  <meshBasicMaterial color={isNight ? "#FEF08A" : "#E5E7EB"} />
                </mesh>
                <mesh position={[0, 5.62, 0.34]}>
                  <sphereGeometry args={[0.16, 10, 8]} />
                  <meshBasicMaterial color={isNight ? "#FEF08A" : "#E5E7EB"} />
                </mesh>
              </group>
            ));
          })}

          {/* Real OSM Traffic Signals */}
          {data.signals.map((sig) => (
            <RigidBody key={sig.id} type="fixed" colliders={false} position={[sig.x, 0, sig.z]}>
              <CylinderCollider args={[2.0, 0.22]} position={[0, 2.0, 0]} />
              <GlbPropMesh type="traffic_light" castShadow={false} />
            </RigidBody>
          ))}

          {/* Chunk-Streamed Lutyens Sandstone Buildings */}
          {visibleBundles.map((cb) => {
            const withCol = activeColliderSet.has(cb.key);
            const content = (Object.keys(cb.byStyle) as OsmBuildingStyle[]).map((st) => {
              const g = cb.byStyle[st];
              if (!g) return null;
              return (
                <mesh key={st} geometry={g} receiveShadow castShadow={false}>
                  <meshStandardMaterial
                    map={igTex.facade}
                    color={BUILDING_COLORS[st]}
                    roughness={0.82}
                    emissive={isNight ? "#FFFFFF" : "#000000"}
                    emissiveMap={isNight ? igTex.facadeEm : null}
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
        </>
      )}

      {/* Real OSM C-Hexagon Roundabout Traffic with Visible Drivers/Riders */}
      <OsmIgTraffic
        loopPts={data.trafficLoops.cHexagon?.pts ?? []}
        isNight={isNight}
        active={showDetail}
      />
    </group>
  );
};
