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
import {
  JAMA_MASJID_POS,
  OLD_DELHI_CENTER,
  RED_FORT_POS,
  useOldDelhiOsmData,
} from "./oldDelhiMapData";
import { getActiveDistrictLabel, updateHysteresisSet } from "./worldManifest";
import type { OsmBuilding, OsmBuildingStyle, OsmRoad } from "./types";
import type { TimeOfDay, WeatherMode } from "@/types/game";

interface OsmOldDelhiProps {
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  castShadows: boolean;
}

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
// Slightly tighter visual radius inside dense Old Delhi keeps Jama Masjid draw calls crisp
const ACTIVE_VISUAL_RADIUS = 540;
const COLLIDER_ENTER_RADIUS = 290;
const COLLIDER_EXIT_RADIUS = 330;

const OD_COLORS: Record<OsmBuildingStyle, string> = {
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

function makeOdBanner(
  title: string,
  subtitle: string,
  bg: string,
  fg: string
): THREE.CanvasTexture | null {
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
  ctx.font = "bold 35px sans-serif";
  ctx.fillText(title, 256, 48, 472);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 21px sans-serif";
  ctx.fillText(subtitle, 256, 92, 472);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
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

function createOrganicTurfTex(seedInit: number): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#3E6B31";
  ctx.fillRect(0, 0, 256, 256);
  let seed = seedInit;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 48; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const r = 16 + rand() * 34;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, rand() > 0.45 ? "rgba(96,144,62,0.24)" : "rgba(38,68,26,0.24)");
    g.addColorStop(1, "rgba(62,107,49,0)");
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
  for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 32, pos.getZ(i) / 32);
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
        uvs[i * 2] = h / 9;
        uvs[i * 2 + 1] = pos.getY(i) / 9;
      }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  } catch {
    return null;
  }
}

/** Iconic Mughal Red Fort (Lal Qila — Lahori Gate) facing West down historic Chandni Chowk */
const RedFortLandmark: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => {
  const flagRef = useRef<THREE.Mesh>(null);
  const bannerTex = useMemo(
    () => makeOdBanner("RED FORT • लाल किला • لال قلعہ", "LAHORI GATE • UNESCO HERITAGE", "#7F1D1D", "#FDE68A"),
    []
  );
  const flagTex = useMemo(() => {
    if (typeof document === "undefined") return null;
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 170;
    const ctx = c.getContext("2d");
    if (!ctx) return null;
    ctx.fillStyle = "#FF9933";
    ctx.fillRect(0, 0, 256, 57);
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 57, 256, 56);
    ctx.fillStyle = "#138808";
    ctx.fillRect(0, 113, 256, 57);
    ctx.strokeStyle = "#000080";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(128, 85, 22, 0, Math.PI * 2);
    ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, []);
  useEffect(() => () => { bannerTex?.dispose(); flagTex?.dispose(); }, [bannerTex, flagTex]);

  useFrame((state) => {
    if (flagRef.current) flagRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 1.5) * 0.14;
  });

  return (
    <group position={[RED_FORT_POS[0], 0, RED_FORT_POS[1]]} rotation={[0, Math.PI / 2, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[52, 11, 10]} position={[0, 11, 0]} />
        {/* Forecourt Sandstone Esplanade */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, -24]} receiveShadow>
          <planeGeometry args={[120, 48]} />
          <meshStandardMaterial color="#9E6248" roughness={0.88} />
        </mesh>
        {/* Main Red Sandstone Fortification Walls (104m wide!) */}
        <mesh position={[0, 9.5, 0]} castShadow receiveShadow>
          <boxGeometry args={[104, 19, 14]} />
          <meshStandardMaterial color="#9E3B2B" roughness={0.84} />
        </mesh>
        {/* Central Projecting Lahori Gate Tower */}
        <mesh position={[0, 13.5, -6.5]} castShadow>
          <boxGeometry args={[28, 27, 13]} />
          <meshStandardMaterial color="#8F2E21" roughness={0.82} />
        </mesh>
        {/* Twin Flanking Octagonal Minaret Turrets */}
        {[-12.5, 12.5].map((tx) => (
          <React.Fragment key={tx}>
            <mesh position={[tx, 16, -12.5]}>
              <cylinderGeometry args={[3.4, 3.8, 32, 10]} />
              <meshStandardMaterial color="#A33B2E" roughness={0.8} />
            </mesh>
            {/* White Marble Chhatri Cupola Dome */}
            <mesh position={[tx, 33.4, -12.5]}>
              <sphereGeometry args={[3.3, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#F1ECE4" roughness={0.62} />
            </mesh>
          </React.Fragment>
        ))}
        {/* Row of 7 Heritage Marble Chhatri Domes across Rampart Crown */}
        {[-32, -22, -6, 0, 6, 22, 32].map((dx, i) => (
          <mesh key={i} position={[dx, Math.abs(dx) <= 6 ? 28.5 : 21.0, Math.abs(dx) <= 6 ? -6.5 : 0]}>
            <sphereGeometry args={[Math.abs(dx) === 0 ? 3.2 : 2.1, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#F5F0E6" roughness={0.6} />
          </mesh>
        ))}
        {/* Dark Arched Lahori Gate Entrance Portal */}
        <mesh position={[0, 6.2, -13.1]}>
          <boxGeometry args={[9.5, 12.4, 0.8]} />
          <meshStandardMaterial color="#271411" roughness={0.9} />
        </mesh>
        {bannerTex && (
          <mesh position={[0, 18.2, -13.2]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[18, 3.6]} />
            <meshBasicMaterial map={bannerTex} />
          </mesh>
        )}
        {/* National Flag Mast atop Lahori Gate */}
        <mesh position={[0, 35.5, -6.5]}>
          <cylinderGeometry args={[0.14, 0.24, 15, 10]} />
          <meshStandardMaterial color="#E2E8F0" metalness={0.78} roughness={0.28} />
        </mesh>
        <mesh ref={flagRef} position={[3.0, 41.2, -6.5]}>
          <planeGeometry args={[5.8, 3.8]} />
          <meshStandardMaterial map={flagTex} side={THREE.DoubleSide} roughness={0.75} />
        </mesh>
      </RigidBody>
      {isNight && (
        <>
          <pointLight position={[0, 12, -22]} color="#FDE68A" intensity={56} distance={85} />
          <pointLight position={[-28, 12, -18]} color="#FED7AA" intensity={34} distance={65} />
          <pointLight position={[28, 12, -18]} color="#FED7AA" intensity={34} distance={65} />
        </>
      )}
    </group>
  );
});
RedFortLandmark.displayName = "RedFortLandmark";

/** Grand Mughal Jama Masjid with striped marble onion domes & towering red-sandstone minarets */
const JamaMasjidLandmark: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => {
  const bannerTex = useMemo(
    () => makeOdBanner("JAMA MASJID • जामा मस्जिद", "جامع مسجد • SHAHJAHANABAD 1656", "#78350F", "#FDE68A"),
    []
  );
  useEffect(() => () => bannerTex?.dispose(), [bannerTex]);

  return (
    <group position={[JAMA_MASJID_POS[0], 0, JAMA_MASJID_POS[1]]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[28, 9, 18]} position={[0, 9, 0]} />
        {/* Raised Sandstone Courtyard Plinth */}
        <mesh position={[0, 1.4, -8]} receiveShadow>
          <boxGeometry args={[62, 2.8, 42]} />
          <meshStandardMaterial color="#A34F35" roughness={0.86} />
        </mesh>
        {/* Main Prayer Sanctuary Facade */}
        <mesh position={[0, 8.8, 6]} castShadow receiveShadow>
          <boxGeometry args={[48, 12.6, 16]} />
          <meshStandardMaterial color="#B95D42" roughness={0.82} />
        </mesh>
        {/* Central Towering Marble Pishtaq Arch */}
        <mesh position={[0, 12.2, -2.5]}>
          <boxGeometry args={[14, 19.5, 4.5]} />
          <meshStandardMaterial color="#EAE3D8" roughness={0.68} />
        </mesh>
        <mesh position={[0, 8.2, -4.9]}>
          <boxGeometry args={[8.5, 11.5, 0.4]} />
          <meshStandardMaterial color="#271411" roughness={0.9} />
        </mesh>
        {/* Three Iconic Bulbous Marble Domes */}
        {[
          { x: 0, y: 19.2, r: 7.4 },
          { x: -14.5, y: 17.6, r: 5.0 },
          { x: 14.5, y: 17.6, r: 5.0 },
        ].map((dm, idx) => (
          <React.Fragment key={idx}>
            <mesh position={[dm.x, dm.y, 6]} scale={[1, 1.08, 1]}>
              <sphereGeometry args={[dm.r, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.72]} />
              <meshStandardMaterial color="#F5F0E6" roughness={0.55} />
            </mesh>
            <mesh position={[dm.x, dm.y + dm.r * 1.12, 6]}>
              <cylinderGeometry args={[0.08, 0.35, 3.2, 8]} />
              <meshStandardMaterial color="#EAB308" metalness={0.82} roughness={0.28} />
            </mesh>
          </React.Fragment>
        ))}
        {/* Twin Flanking Tall Minarets */}
        {[-25, 25].map((mx) => (
          <React.Fragment key={mx}>
            <mesh position={[mx, 21.5, -2]}>
              <cylinderGeometry args={[1.6, 2.3, 39, 12]} />
              <meshStandardMaterial color="#C87556" roughness={0.78} />
            </mesh>
            <mesh position={[mx, 42.0, -2]}>
              <sphereGeometry args={[1.8, 12, 10, 0, Math.PI * 2, 0, Math.PI / 2]} />
              <meshStandardMaterial color="#F5F0E6" roughness={0.56} />
            </mesh>
          </React.Fragment>
        ))}
        {bannerTex && (
          <mesh position={[0, 18.8, -5.0]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[13.2, 2.8]} />
            <meshBasicMaterial map={bannerTex} />
          </mesh>
        )}
      </RigidBody>
      {isNight && (
        <>
          <pointLight position={[0, 16, -16]} color="#FDE68A" intensity={46} distance={72} />
          <pointLight position={[0, 26, 6]} color="#FEF3C7" intensity={28} distance={54} />
        </>
      )}
    </group>
  );
});
JamaMasjidLandmark.displayName = "JamaMasjidLandmark";

const _e = new THREE.Euler();
const _q = new THREE.Quaternion();

const OD_TRAFFIC: Array<{
  id: string;
  kind: GlbVehicleType;
  driver: CharacterId;
  helmet?: string | null;
  x0: number;
  z0: number;
  dir: 1 | -1;
  speed: number;
}> = [
  { id: "od-er-1", kind: "erickshaw", driver: "babu", x0: 1410, z0: -3163, dir: 1, speed: 5.8 },
  { id: "od-cyc-1", kind: "bicycle", driver: "raju", x0: 1520, z0: -3158, dir: -1, speed: 4.1 },
  { id: "od-auto-1", kind: "auto", driver: "raju", x0: 1320, z0: -3168, dir: 1, speed: 7.4 },
  { id: "od-scoot-1", kind: "scooter", driver: "priya", helmet: "#991B1B", x0: 1590, z0: -3162, dir: -1, speed: 8.6 },
  { id: "od-moto-1", kind: "motorcycle", driver: "vikram", helmet: "#0F4C81", x0: 1210, z0: -3176, dir: 1, speed: 8.8 },
];

export const OsmOldDelhi: React.FC<OsmOldDelhiProps> = ({ timeOfDay, weather, castShadows }) => {
  const data = useOldDelhiOsmData();
  useEffect(() => {
    if (data) registerOsmRoadDataset("old-delhi", data);
  }, [data]);
  const textures = useMemo(() => getPbrTextures(), []);
  const odTex = useMemo(() => {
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
      turf: createOrganicTurfTex(77312),
      chandniSign: makeOdBanner("CHANDNI CHOWK • चाँदनी चौक", "چاندنی چوک • HERITAGE BAZAAR", "#7F1D1D", "#FACC15"),
      metroSign: makeOdBanner("LAL QUILA / CHANDNI", "VIOLET & YELLOW LINE METRO", "#4C1D95", "#FACC15"),
    };
  }, [textures]);
  useEffect(() => () => Object.values(odTex).forEach((t) => t?.dispose()), [odTex]);

  const isNight = timeOfDay === "night";
  const isRain = weather === "rain";

  const [streamCenter, setStreamCenter] = useState<[number, number]>([0, -10]);
  const activeCollidersRef = useRef<Set<string>>(new Set());
  const [colliderKeys, setColliderKeys] = useState<string[]>([]);
  const rbRefs = useRef<(RapierRigidBody | null)[]>([]);
  const posXRef = useRef<number[]>(OD_TRAFFIC.map((t) => t.x0));

  useFrame((_, delta) => {
    const p = devTelemetryRef.current.playerPos;
    if (Math.hypot(p[0] - streamCenter[0], p[2] - streamCenter[1]) > 88) {
      setStreamCenter([Math.round(p[0] / 80) * 80, Math.round(p[2] / 80) * 80]);
    }
    if (useGameStore.getState().screen === "paused") return;
    if (p[2] > -2100) return;
    const dt = Math.min(delta, 0.05);
    for (let i = 0; i < OD_TRAFFIC.length; i++) {
      const a = OD_TRAFFIC[i];
      let nx = posXRef.current[i] + a.dir * a.speed * dt;
      if (nx > 1638) nx = 1120;
      if (nx < 1110) nx = 1628;
      posXRef.current[i] = nx;
      const frac = (nx - 1110) / (1640 - 1110);
      const nz = -3184 + frac * 26 + (a.dir > 0 ? 2.5 : -2.5);
      const yaw = a.dir > 0 ? Math.PI / 2 - 0.05 : -Math.PI / 2 - 0.05;
      const rb = rbRefs.current[i];
      if (rb) {
        try {
          if (typeof rb.isValid === "function" && !rb.isValid()) continue;
          rb.setNextKinematicTranslation({ x: nx, y: 0, z: nz });
          _e.set(0, yaw, 0);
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
    const buckets: Record<"major" | "minor" | "service", THREE.BufferGeometry[]> = { major: [], minor: [], service: [] };
    for (let ri = 0; ri < data.roads.length; ri++) {
      const r = data.roads[ri] as OsmRoad;
      const layer =
        r.highway === "primary" || r.highway === "secondary" || r.highway === "trunk"
          ? "major"
          : r.highway === "tertiary" || r.highway === "residential"
          ? "minor"
          : "service";
      const micro = (ri % 12) * 0.0014;
      const g = buildSmoothRoadRibbon(r.pts, r.width, (layer === "major" ? 0.028 : layer === "minor" ? 0.017 : 0.010) + micro * 0.6);
      if (g) buckets[layer].push(g);
    }
    const major = buckets.major.length ? mergeGeometries(buckets.major, false) : null;
    const minor = buckets.minor.length ? mergeGeometries(buckets.minor, false) : null;
    const service = buckets.service.length ? mergeGeometries(buckets.service, false) : null;
    const stripes = buildRoadCenterlines(data.roads as OsmRoad[], 9.0, 0.056, 0.052);
    [...buckets.major, ...buckets.minor, ...buckets.service].forEach((g) => g.dispose());
    return { major, minor, service, stripes };
  }, [data]);

  const parkGeo = useMemo(() => {
    if (!data) return null;
    const geos = data.parks.map((pk) => buildPolygonGeo(pk.pts, 0.044)).filter(Boolean) as THREE.BufferGeometry[];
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
      chunkBundles.forEach((cb) => Object.values(cb.byStyle).forEach((g) => g?.dispose()));
    };
  }, [roadGeos, parkGeo, chunkBundles]);

  const distToOd = Math.hypot(streamCenter[0] - OLD_DELHI_CENTER[0], streamCenter[1] - OLD_DELHI_CENTER[1]);
  const showDetail = distToOd < 1100;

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
    if (!data || !showDetail || streamCenter[1] >= -2300) return;
    const dt = devTelemetryRef.current;
    dt.activeDistrict = getActiveDistrictLabel(streamCenter[0], streamCenter[1]);
    dt.loadedDistricts = 4;
    dt.streamedChunks = visibleBundles.length;
    dt.totalChunks = chunkBundles.length;
    dt.activeColliderChunks = colliderKeys.length;
  }, [data, showDetail, streamCenter, visibleBundles.length, chunkBundles.length, colliderKeys.length]);

  const heritageTrees = useMemo(
    () => [
      { x: 1580, z: -3192, scale: 1.0, species: "peepal_tree" as const, rotY: 0.8 },
      { x: 1580, z: -3122, scale: 0.96, species: "neem_tree" as const, rotY: 2.1 },
      { x: 1380, z: -2608, scale: 1.02, species: "banyan_tree" as const, rotY: 1.4 },
      { x: 1326, z: -2608, scale: 0.95, species: "peepal_tree" as const, rotY: 3.1 },
    ],
    []
  );

  // Arterial highway linking CP North edge [12, -1046] -> Old Delhi South entry [1116, -2640]
  const exLen = Math.hypot(1116 - 12, -2640 - -1046);
  const exMidX = (12 + 1116) / 2;
  const exMidZ = (-1046 + -2640) / 2;
  const exYaw = Math.atan2(1116 - 12, -2640 - -1046);

  if (!data) return null;

  return (
    <group>
      {/* Solid Unified Ground Slab & CP→Old Delhi Highway Collider */}
      <RigidBody type="fixed" friction={1.0} restitution={0.04} colliders={false}>
        <CylinderCollider args={[0.5, 680]} position={[OLD_DELHI_CENTER[0] + 180, -0.5, OLD_DELHI_CENTER[1]]} />
        <CuboidCollider args={[14, 0.5, exLen / 2 + 16]} position={[exMidX, -0.5, exMidZ]} rotation={[0, exYaw, 0]} />
      </RigidBody>

      {/* Arterial Asphalt Connector CP North → Old Delhi */}
      <group position={[exMidX, 0, exMidZ]} rotation={[0, exYaw, 0]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, 0]} receiveShadow>
          <planeGeometry args={[14, exLen + 20]} />
          <meshStandardMaterial map={odTex.asphalt} color="#3B424D" roughness={isRain ? 0.2 : 0.9} side={THREE.DoubleSide} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]}>
          <planeGeometry args={[0.24, exLen]} />
          <meshBasicMaterial color="#EAB308" />
        </mesh>
      </group>

      {showDetail && (
        <>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[OLD_DELHI_CENTER[0] + 180, -0.025, OLD_DELHI_CENTER[1]]} receiveShadow>
            <circleGeometry args={[675, 48]} />
            <meshStandardMaterial color="#8E7968" roughness={0.95} />
          </mesh>

          {roadGeos?.major && (
            <mesh geometry={roadGeos.major} receiveShadow>
              <meshStandardMaterial
                map={odTex.asphalt}
                normalMap={odTex.asphaltNormal}
                normalScale={ASPHALT_NORMAL_SCALE}
                roughnessMap={isRain ? odTex.asphaltWet : odTex.asphaltDry}
                roughness={isRain ? 0.2 : 0.9}
                metalness={isRain ? 0.3 : 0.02}
                polygonOffset
                polygonOffsetFactor={-1}
                polygonOffsetUnits={-1}
                side={THREE.DoubleSide}
              />
            </mesh>
          )}
          {roadGeos?.minor && (
            <mesh geometry={roadGeos.minor} receiveShadow>
              <meshStandardMaterial color="#4B4845" roughness={0.92} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.service && (
            <mesh geometry={roadGeos.service} receiveShadow>
              <meshStandardMaterial color="#7C5E4A" roughness={0.92} side={THREE.DoubleSide} />
            </mesh>
          )}
          {roadGeos?.stripes && (
            <mesh geometry={roadGeos.stripes}>
              <meshBasicMaterial color="#EAB308" polygonOffset polygonOffsetFactor={-2} polygonOffsetUnits={-2} side={THREE.DoubleSide} />
            </mesh>
          )}
          {parkGeo && (
            <mesh geometry={parkGeo} receiveShadow>
              <meshStandardMaterial map={odTex.turf} roughness={0.95} side={THREE.DoubleSide} />
            </mesh>
          )}

          {/* Chandni Chowk Heritage Overhead Bazaar Arch */}
          <group position={[1515, 0, -3162]} rotation={[0, Math.PI / 2 - 0.05, 0]}>
            <mesh position={[-7.8, 3.2, 0]}>
              <boxGeometry args={[0.9, 6.4, 1.1]} />
              <meshStandardMaterial color="#7F1D1D" roughness={0.72} />
            </mesh>
            <mesh position={[7.8, 3.2, 0]}>
              <boxGeometry args={[0.9, 6.4, 1.1]} />
              <meshStandardMaterial color="#7F1D1D" roughness={0.72} />
            </mesh>
            <mesh position={[0, 6.5, 0]}>
              <boxGeometry args={[16.8, 2.0, 1.3]} />
              <meshStandardMaterial color="#7F1D1D" roughness={0.68} />
            </mesh>
            {odTex.chandniSign && (
              <>
                <mesh position={[0, 6.5, -0.7]} rotation={[0, Math.PI, 0]}>
                  <planeGeometry args={[14.8, 1.7]} />
                  <meshBasicMaterial map={odTex.chandniSign} />
                </mesh>
                <mesh position={[0, 6.5, 0.7]}>
                  <planeGeometry args={[14.8, 1.7]} />
                  <meshBasicMaterial map={odTex.chandniSign} />
                </mesh>
              </>
            )}
          </group>

          {/* Bespoke Mughal Landmarks: Red Fort (Lal Qila) & Jama Masjid */}
          <RedFortLandmark isNight={isNight} />
          <JamaMasjidLandmark isNight={isNight} />

          {/* Real OSM Chandni Chowk & Lal Quila Metro Gates */}
          {data.metroGates.slice(0, 8).map((mg) => (
            <RigidBody key={mg.id} type="fixed" colliders={false} position={[mg.x, 0, mg.z]}>
              <CuboidCollider args={[1.9, 1.8, 2.2]} position={[0, 1.8, 0]} />
              <mesh position={[0, 1.6, 0]}>
                <boxGeometry args={[3.8, 3.2, 4.4]} />
                <meshStandardMaterial color="#334155" roughness={0.75} />
              </mesh>
              <mesh position={[0, 3.55, 0]}>
                <boxGeometry args={[4.4, 0.5, 5.0]} />
                <meshStandardMaterial color="#4C1D95" roughness={0.48} />
              </mesh>
              {odTex.metroSign && (
                <mesh position={[0, 3.55, 2.55]}>
                  <planeGeometry args={[4.1, 0.45]} />
                  <meshBasicMaterial map={odTex.metroSign} />
                </mesh>
              )}
            </RigidBody>
          ))}

          {/* Real OSM Traffic Signals (filtered outside Red Fort Lahori Gate esplanade!) */}
          {data.signals
            .filter((s) => Math.hypot(s.x - RED_FORT_POS[0], s.z - RED_FORT_POS[1]) > 55)
            .map((s) => (
              <RigidBody key={s.id} type="fixed" colliders={false} position={[s.x, 0, s.z]}>
                <CylinderCollider args={[2.0, 0.22]} position={[0, 2.0, 0]} />
                <GlbPropMesh type="traffic_light" castShadow={false} />
              </RigidBody>
            ))}

          <RealisticFoliage
            trees={heritageTrees}
            bougainvilleas={[]}
            isNight={isNight}
            graphics="medium"
            castShadows={castShadows}
          />

          {/* Chunk-Streamed Dense Heritage Bazaar Buildings */}
          {visibleBundles.map((cb) => {
            const withCol = activeColliderSet.has(cb.key);
            const content = (Object.keys(cb.byStyle) as OsmBuildingStyle[]).map((st) => {
              const g = cb.byStyle[st];
              if (!g) return null;
              return (
                <mesh key={st} geometry={g} receiveShadow castShadow={false}>
                  <meshStandardMaterial
                    map={odTex.facade}
                    color={OD_COLORS[st]}
                    roughness={0.86}
                    emissive={isNight ? "#FFFFFF" : "#000000"}
                    emissiveMap={isNight ? odTex.facadeEm : null}
                    emissiveIntensity={isNight ? 1.0 : 0}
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

          {/* Historic Chandni Chowk E-Rickshaw, Cycle, Scooter & Auto Traffic */}
          {OD_TRAFFIC.map((a, idx) => {
            const spec = VEHICLE_SPECS[a.kind];
            return (
              <RigidBody
                key={a.id}
                ref={(el) => { rbRefs.current[idx] = el; }}
                type="kinematicPosition"
                colliders={false}
                position={[a.x0, 0, a.z0]}
              >
                <CuboidCollider args={[Math.max(0.32, spec.shadowW * 0.48), 0.85, Math.max(0.85, spec.shadowL * 0.48)]} position={[0, 0.85, 0]} />
                <GlbVehicleMesh
                  type={a.kind}
                  isNight={isNight}
                  castShadow={false}
                  hasDriver
                  driverCharId={a.driver}
                  helmetColor={a.helmet}
                  isMoving
                />
              </RigidBody>
            );
          })}
        </>
      )}
    </group>
  );
};
