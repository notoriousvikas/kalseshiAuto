"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { getPbrTextures } from "@/game/world/pbrTextures";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { RealisticFoliage } from "@/game/world/RealisticFoliage";
import { trafficSignalRef } from "@/game/ai/trafficState";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { CP_OSM_CENTER, useCpOsmData } from "./cpMapData";
import { getActiveDistrictLabel, updateHysteresisSet } from "./worldManifest";
import { OsmCpArchitecture } from "./OsmCpArchitecture";
import { OsmCpLandmarks } from "./OsmCpLandmarks";
import { registerOsmRoadDataset } from "@/game/physics/roadBoundaries";
import { buildRoadCenterlines, buildSmoothRoadRibbon } from "./roadSpline";
import type { OsmBuilding, OsmBuildingStyle, OsmDataset, OsmRoad } from "./types";
import type { TimeOfDay, WeatherMode } from "@/types/game";

interface OsmConnaughtPlaceProps {
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
  castShadows: boolean;
}

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(0.32, 0.32);
const FACADE_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);
const SIDEWALK_NORMAL_SCALE = new THREE.Vector2(0.42, 0.42);
// Keep CP chunks streamed smoothly within approach range without wasting South City Hub draw calls!
const ACTIVE_VISUAL_RADIUS = 430;
// Hysteresis radii prevent Rapier trimesh colliders from thrashing right at chunk boundaries
const COLLIDER_ENTER_RADIUS = 290;
const COLLIDER_EXIT_RADIUS = 325;

/** High-res 512x512 organic non-repeating Delhi Central Park grass texture (zero checkerboard!) */
function createOrganicParkGrassTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#3E6B31";
  ctx.fillRect(0, 0, 512, 512);
  let seed = 42019;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 90; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const r = 24 + rand() * 58;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const light = rand() > 0.45;
    g.addColorStop(0, light ? "rgba(92,138,60,0.22)" : "rgba(38,66,26,0.24)");
    g.addColorStop(1, "rgba(62,107,49,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  for (let i = 0; i < 9000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const pick = rand();
    ctx.fillStyle =
      pick < 0.33
        ? "rgba(104,154,68,0.26)"
        : pick < 0.66
        ? "rgba(44,74,30,0.26)"
        : "rgba(128,162,76,0.16)";
    ctx.fillRect(x, y, 1 + rand() * 2, 2 + rand() * 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Convert a 2D (x, z) polyline into a flat upward-facing (+Y) road ribbon with metric UVs */
function buildRoadRibbonGeometry(
  pts: [number, number][],
  width: number,
  y: number
): THREE.BufferGeometry | null {
  if (pts.length < 2) return null;
  const hw = width / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Compute miter-blended perpendicular normals at each vertex
  const vNormals: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    const dx = next[0] - prev[0];
    const dz = next[1] - prev[1];
    const len = Math.hypot(dx, dz) || 1;
    vNormals.push([-dz / len, dx / len]);
  }

  let dist = 0;
  for (let i = 0; i < pts.length; i++) {
    const [px, pz] = pts[i];
    if (i > 0) dist += Math.hypot(px - pts[i - 1][0], pz - pts[i - 1][1]);
    const [nx, nz] = vNormals[i];
    // Left edge (0), Right edge (1) — exact u=0..1 puts crisp edge stripes & center divider on curved roads!
    positions.push(px - nx * hw, y, pz - nz * hw);
    positions.push(px + nx * hw, y, pz + nz * hw);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, dist / 16, 1, dist / 16);

    if (i < pts.length - 1) {
      const b = i * 2;
      // Verified upward (+Y) winding: (v1 - v0) x (v2 - v0) = +Y
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/** Build dashed yellow centerline stripes along major curved OSM roads (1 merged draw call!) */
function buildCenterlineGeometry(roads: OsmRoad[]): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vertCount = 0;
  const hw = 0.14;
  const dashLen = 3.2;
  const gapLen = 3.4;

  for (const r of roads) {
    if (r.width < 9.5 || r.pts.length < 2) continue;
    const y = r.roundabout ? 0.036 : 0.032;
    let acc = 0;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i];
      const [bx, bz] = r.pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 0.8) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      const nx = -dz;
      const nz = dx;

      let s = 0;
      while (s < segLen) {
        const mod = (acc + s) % (dashLen + gapLen);
        const rem = Math.min(segLen - s, mod < dashLen ? dashLen - mod : dashLen + gapLen - mod);
        if (mod < dashLen && rem > 0.4) {
          const sx0 = ax + dx * s;
          const sz0 = az + dz * s;
          const sx1 = ax + dx * (s + rem);
          const sz1 = az + dz * (s + rem);
          positions.push(
            sx0 - nx * hw, y, sz0 - nz * hw,
            sx0 + nx * hw, y, sz0 + nz * hw,
            sx1 - nx * hw, y, sz1 - nz * hw,
            sx1 + nx * hw, y, sz1 + nz * hw
          );
          normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          indices.push(vertCount, vertCount + 1, vertCount + 2, vertCount + 1, vertCount + 3, vertCount + 2);
          vertCount += 4;
        }
        s += Math.max(0.2, rem);
      }
      acc += segLen;
    }
  }

  if (vertCount === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

/** Build flat upward-facing polygon geometry for OSM parks (Central Park, Palika Park, etc.) */
function buildParkPolygonGeometry(pts: [number, number][], y: number): THREE.BufferGeometry | null {
  if (pts.length < 3) return null;
  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], -pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], -pts[i][1]);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, y, 0);
  // Tile grass UV smoothly every 34m so patches read organic at driving eye-level
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    uv.setXY(i, pos.getX(i) / 34, pos.getZ(i) / 34);
  }
  uv.needsUpdate = true;
  return geo;
}

/** Build extruded 3D geometry for an OSM building footprint with crisp world-metric facade UVs */
function buildBuildingGeo(b: OsmBuilding): THREE.BufferGeometry | null {
  if (b.pts.length < 3) return null;
  try {
    const shape = new THREE.Shape();
    shape.moveTo(b.pts[0][0], -b.pts[0][1]);
    for (let i = 1; i < b.pts.length; i++) {
      shape.lineTo(b.pts[i][0], -b.pts[i][1]);
    }
    shape.closePath();
    const raw = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
    raw.rotateX(-Math.PI / 2);
    raw.translate(b.cx, 0, b.cz);

    // Ensure non-indexed for safe merging with consistent attribute layout
    const geo = raw.index ? raw.toNonIndexed() : raw;
    if (geo !== raw) raw.dispose();
    geo.computeVertexNormals();

    // Recompute clean triplanar-style architectural UVs (horizontal meters / 10, vertical meters / 10)
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const norm = geo.attributes.normal as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      const ny = Math.abs(norm.getY(i));
      if (ny > 0.7) {
        // Roof cap UV
        uvs[i * 2] = x / 16;
        uvs[i * 2 + 1] = z / 16;
      } else {
        const horiz = Math.abs(norm.getX(i)) > Math.abs(norm.getZ(i)) ? z : x;
        uvs[i * 2] = horiz / 11;
        uvs[i * 2 + 1] = y / 10;
      }
    }
    geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    return geo;
  } catch {
    return null;
  }
}

function createPortalBannerTex(line1: string, line2: string): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 192;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#0F4C81";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.strokeStyle = "#FACC15";
  ctx.lineWidth = 10;
  ctx.strokeRect(8, 8, c.width - 16, c.height - 16);
  ctx.fillStyle = "#FACC15";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 54px sans-serif";
  ctx.fillText(line1, 512, 74);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(line2, 512, 136);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SyncedSignalLens: React.FC = () => {
  const matRef = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(() => {
    const mat = matRef.current;
    if (!mat) return;
    const p = trafficSignalRef.current.phase;
    if (p === "NS_GREEN") mat.color.set("#22C55E");
    else if (p === "NS_AMBER") mat.color.set("#FACC15");
    else mat.color.set("#EF4444");
  });
  return (
    <mesh position={[0, 4.18, 0.36]}>
      <sphereGeometry args={[0.095, 8, 8]} />
      <meshBasicMaterial ref={matRef} color="#22C55E" />
    </mesh>
  );
};

interface ChunkMeshBundle {
  key: string;
  cx: number;
  cz: number;
  byStyle: Partial<Record<OsmBuildingStyle, THREE.BufferGeometry>>;
  parapetGeo: THREE.BufferGeometry | null;
}

const BUILDING_CHUNK_MAT_COLOR: Record<OsmBuildingStyle, string> = {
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

const OsmChunkBuildings: React.FC<{
  bundle: ChunkMeshBundle;
  withCollider: boolean;
  textures: ReturnType<typeof getPbrTextures>;
  isNight: boolean;
}> = React.memo(({ bundle, withCollider, textures, isNight }) => {
  const styles = Object.keys(bundle.byStyle) as OsmBuildingStyle[];
  const texSet = useMemo(() => {
    if (!textures) return null;
    const mkRepeat = (src: THREE.CanvasTexture | null) => {
      if (!src) return null;
      const c = src.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(1, 1);
      c.needsUpdate = true;
      return c;
    };
    return {
      facade: mkRepeat(textures.facadeMap),
      facadeNormal: mkRepeat(textures.facadeNormal),
      facadeEm: mkRepeat(textures.facadeEmissiveMap),
      comm: mkRepeat(textures.commercialFacadeMap),
      commEm: mkRepeat(textures.commercialEmissiveMap),
    };
  }, [textures]);
  useEffect(() => {
    return () => {
      texSet?.facade?.dispose();
      texSet?.facadeNormal?.dispose();
      texSet?.facadeEm?.dispose();
      texSet?.comm?.dispose();
      texSet?.commEm?.dispose();
    };
  }, [texSet]);

  const content = (
    <>
      {styles.map((style) => {
        const geo = bundle.byStyle[style];
        if (!geo) return null;
        const isTower = style === "cp_modern_tower";
        const isCol = style === "cp_colonial";
        return (
          <mesh key={style} geometry={geo} receiveShadow castShadow={false}>
            <meshStandardMaterial
              map={isTower ? texSet?.comm ?? null : texSet?.facade ?? null}
              normalMap={isTower ? null : texSet?.facadeNormal ?? null}
              normalScale={FACADE_NORMAL_SCALE}
              color={BUILDING_CHUNK_MAT_COLOR[style]}
              roughness={isTower ? 0.32 : 0.84}
              metalness={isTower ? 0.38 : 0.02}
              emissive={isNight ? "#FFFFFF" : "#000000"}
              emissiveMap={
                isNight
                  ? isTower
                    ? texSet?.commEm ?? null
                    : texSet?.facadeEm ?? null
                  : null
              }
              emissiveIntensity={isNight ? (isCol ? 1.15 : 0.95) : 0}
            />
          </mesh>
        );
      })}
      {bundle.parapetGeo && (
        <mesh geometry={bundle.parapetGeo}>
          <meshStandardMaterial color="#475569" roughness={0.88} />
        </mesh>
      )}
    </>
  );

  if (withCollider) {
    return (
      <RigidBody type="fixed" colliders="trimesh">
        {content}
      </RigidBody>
    );
  }
  return <group>{content}</group>;
});
OsmChunkBuildings.displayName = "OsmChunkBuildings";

/** Iconic Central Park National Flag Mast with stepped Agra-sandstone amphitheater plaza & night uplights */
const CentralParkFlag: React.FC<{ x: number; z: number; isNight: boolean }> = ({ x, z, isNight }) => {
  const flagRef = useRef<THREE.Mesh>(null);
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
  useEffect(() => () => flagTex?.dispose(), [flagTex]);

  useFrame((state) => {
    if (flagRef.current) {
      flagRef.current.rotation.y = Math.sin(state.clock.elapsedTime * 1.4) * 0.14;
    }
  });

  return (
    <RigidBody type="fixed" colliders={false} position={[x, 0, z]}>
      <CylinderCollider args={[2.2, 4.2]} position={[0, 2.2, 0]} />
      {/* Stepped Agra-Sandstone Civic Plinth & Amphitheater Ring */}
      <mesh position={[0, 0.22, 0]} receiveShadow>
        <cylinderGeometry args={[6.8, 7.4, 0.44, 28]} />
        <meshStandardMaterial color="#B57B52" roughness={0.86} />
      </mesh>
      <mesh position={[0, 0.65, 0]} receiveShadow>
        <cylinderGeometry args={[3.9, 4.4, 0.6, 24]} />
        <meshStandardMaterial color="#D6CEC0" roughness={0.82} />
      </mesh>
      <mesh position={[0, 1.15, 0]}>
        <cylinderGeometry args={[2.0, 2.4, 0.55, 20]} />
        <meshStandardMaterial color="#EAE3D5" roughness={0.78} />
      </mesh>
      <mesh position={[0, 15.8, 0]}>
        <cylinderGeometry args={[0.14, 0.34, 31.6, 12]} />
        <meshStandardMaterial color="#E2E8F0" metalness={0.78} roughness={0.28} />
      </mesh>
      <mesh ref={flagRef} position={[2.6, 29.0, 0]}>
        <planeGeometry args={[5.2, 3.4]} />
        <meshStandardMaterial map={flagTex} side={THREE.DoubleSide} roughness={0.75} />
      </mesh>
      {/* 4 Uplight Beacons + Warm Flagpole Floodlight at Night */}
      {isNight && (
        <>
          <pointLight position={[0, 3.8, 0]} color="#FDE68A" intensity={30} distance={45} />
          <pointLight position={[0, 28.5, 4.5]} color="#FEF9C3" intensity={22} distance={24} />
        </>
      )}
    </RigidBody>
  );
};

export const OsmConnaughtPlace: React.FC<OsmConnaughtPlaceProps> = ({
  timeOfDay,
  weather,
  castShadows,
}) => {
  const data = useCpOsmData();
  useEffect(() => {
    if (data) registerOsmRoadDataset("cp", data);
  }, [data]);
  const textures = useMemo(() => getPbrTextures(), []);
  const cpTex = useMemo(() => {
    if (!textures) return null;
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
      asphalt: mk(textures.asphaltMap),
      asphaltNormal: mk(textures.asphaltNormal),
      asphaltWet: mk(textures.asphaltRoughness),
      asphaltDry: mk(textures.asphaltDryRoughness),
      parkLawn: createOrganicParkGrassTex() ?? mk(textures.parkLawnMap),
    };
  }, [textures]);
  useEffect(() => {
    return () => {
      cpTex?.asphalt?.dispose();
      cpTex?.asphaltNormal?.dispose();
      cpTex?.asphaltWet?.dispose();
      cpTex?.asphaltDry?.dispose();
      cpTex?.parkLawn?.dispose();
    };
  }, [cpTex]);
  const isNight = timeOfDay === "night";
  const isRain = weather === "rain";

  // Player-anchored streaming origin with genuine 88m hysteresis (instant snap on fast-travel jumps >160m)
  const [streamCenter, setStreamCenter] = useState<[number, number]>([0, -10]);
  const activeCollidersRef = useRef<Set<string>>(new Set());
  const [colliderKeys, setColliderKeys] = useState<string[]>([]);
  useFrame(() => {
    const p = devTelemetryRef.current.playerPos;
    const dist = Math.hypot(p[0] - streamCenter[0], p[2] - streamCenter[1]);
    if (dist > 88) {
      setStreamCenter([Math.round(p[0] / 80) * 80, Math.round(p[2] / 80) * 80]);
    }
  });

  // Merge all 178 curved OSM roads into just 3 draw-call layers (zero Z-fighting!)
  const roadGeos = useMemo(() => {
    if (!data) return null;
    const buckets: Record<"major" | "minor" | "service", THREE.BufferGeometry[]> = {
      major: [],
      minor: [],
      service: [],
    };
    for (let ri = 0; ri < data.roads.length; ri++) {
      const r = data.roads[ri];
      const layer =
        r.highway === "secondary" || r.highway === "secondary_link" || r.highway === "primary"
          ? "major"
          : r.highway === "tertiary" || r.highway === "residential" || r.highway === "unclassified"
          ? "minor"
          : "service";
      // Deterministic micro-layer stagger prevents intersecting ribbons from EVER Z-fighting!
      const micro = (ri % 12) * 0.0014;
      const y = (layer === "major" ? 0.028 : layer === "minor" ? 0.017 : 0.010) + micro * 0.6;
      const g = buildSmoothRoadRibbon(r.pts, r.width, y);
      if (g) buckets[layer].push(g);
    }

    const major = buckets.major.length ? mergeGeometries(buckets.major, false) : null;
    const minor = buckets.minor.length ? mergeGeometries(buckets.minor, false) : null;
    const service = buckets.service.length ? mergeGeometries(buckets.service, false) : null;
    const stripes = buildRoadCenterlines(data.roads, 9.5, 0.056, 0.052);
    [...buckets.major, ...buckets.minor, ...buckets.service].forEach((g) => g.dispose());
    return { major, minor, service, stripes };
  }, [data]);

  // Real OSM park polygons
  const parkGeo = useMemo(() => {
    if (!data) return null;
    const geos: THREE.BufferGeometry[] = [];
    for (const pk of data.parks) {
      const g = buildParkPolygonGeometry(pk.pts, 0.044);
      if (g) geos.push(g);
    }
    const merged = geos.length ? mergeGeometries(geos, false) : null;
    geos.forEach((g) => g.dispose());
    return merged;
  }, [data]);

  // Chunked extruded building bundles (160m x 160m chunks)
  const chunkBundles = useMemo<ChunkMeshBundle[]>(() => {
    if (!data) return [];
    const byChunk = new Map<string, OsmBuilding[]>();
    for (const b of data.buildings) {
      const list = byChunk.get(b.chunk);
      if (list) list.push(b);
      else byChunk.set(b.chunk, [b]);
    }
    const bundles: ChunkMeshBundle[] = [];
    for (const [key, list] of byChunk.entries()) {
      const [ix, iz] = key.split("_").map(Number);
      const cx = (ix + 0.5) * data.meta.chunkSizeMeters;
      const cz = (iz + 0.5) * data.meta.chunkSizeMeters;
      const styleGeos: Record<string, THREE.BufferGeometry[]> = {};
      const parapetGeos: THREE.BufferGeometry[] = [];

      for (const b of list) {
        const g = buildBuildingGeo(b);
        if (!g) continue;
        if (!styleGeos[b.style]) styleGeos[b.style] = [];
        styleGeos[b.style].push(g);
      }

      const byStyle: Partial<Record<OsmBuildingStyle, THREE.BufferGeometry>> = {};
      for (const [st, arr] of Object.entries(styleGeos)) {
        if (arr.length) {
          byStyle[st as OsmBuildingStyle] = mergeGeometries(arr, false) ?? undefined;
          arr.forEach((x) => x.dispose());
        }
      }
      bundles.push({
        key,
        cx,
        cz,
        byStyle,
        parapetGeo: parapetGeos.length ? mergeGeometries(parapetGeos, false) : null,
      });
    }
    return bundles;
  }, [data]);

  // Dispose merged GPU geometries cleanly on unmount
  useEffect(() => {
    return () => {
      roadGeos?.major?.dispose();
      roadGeos?.minor?.dispose();
      roadGeos?.service?.dispose();
      roadGeos?.stripes?.dispose();
      parkGeo?.dispose();
      chunkBundles.forEach((cb) => {
        Object.values(cb.byStyle).forEach((g) => g?.dispose());
        cb.parapetGeo?.dispose();
      });
    };
  }, [roadGeos, parkGeo, chunkBundles]);

  const portalTex = useMemo(
    () => createPortalBannerTex("CONNAUGHT PLACE • राजीव चौक", "REAL OSM CIRCULAR DISTRICT ↑"),
    []
  );
  useEffect(() => () => portalTex?.dispose(), [portalTex]);

  // Outer perimeter fence segments (r = 466m, open Janpath south portal!)
  const perimeterSegments = useMemo(() => {
    const segs: Array<{ x: number; z: number; rotY: number; len: number }> = [];
    const N = 32;
    const R = 468;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = ((i + 1) / N) * Math.PI * 2;
      const x0 = CP_OSM_CENTER[0] + Math.cos(a0) * R;
      const z0 = CP_OSM_CENTER[1] + Math.sin(a0) * R;
      const x1 = CP_OSM_CENTER[0] + Math.cos(a1) * R;
      const z1 = CP_OSM_CENTER[1] + Math.sin(a1) * R;
      const mx = (x0 + x1) / 2;
      const mz = (z0 + z1) / 2;
      // Leave wide open gateway on south Janpath approach!
      if (mz > -220 && Math.abs(mx) < 48) continue;
      segs.push({
        x: mx,
        z: mz,
        rotY: -Math.atan2(z1 - z0, x1 - x0),
        len: Math.hypot(x1 - x0, z1 - z0) + 1.5,
      });
    }
    return segs;
  }, []);

  // Instanced branching Indian trees inside Central Park & Palika Park (NO broccoli balls!)
  const parkTrees = useMemo(
    () => [
      { x: CP_OSM_CENTER[0] - 58, z: CP_OSM_CENTER[1] - 42, scale: 1.05, species: "neem_tree" as const, rotY: 0.4 },
      { x: CP_OSM_CENTER[0] + 54, z: CP_OSM_CENTER[1] - 48, scale: 1.12, species: "banyan_tree" as const, rotY: 1.8 },
      { x: CP_OSM_CENTER[0] - 62, z: CP_OSM_CENTER[1] + 44, scale: 1.02, species: "peepal_tree" as const, rotY: 2.5 },
      { x: CP_OSM_CENTER[0] + 62, z: CP_OSM_CENTER[1] + 40, scale: 0.96, species: "neem_tree" as const, rotY: 0.9 },
      { x: CP_OSM_CENTER[0] - 28, z: CP_OSM_CENTER[1] - 74, scale: 1.0, species: "palm_tree" as const, rotY: 1.1 },
      { x: CP_OSM_CENTER[0] + 32, z: CP_OSM_CENTER[1] + 74, scale: 1.04, species: "palm_tree" as const, rotY: 2.9 },
      { x: CP_OSM_CENTER[0] - 88, z: CP_OSM_CENTER[1] + 4, scale: 0.95, species: "peepal_tree" as const, rotY: 0.2 },
      { x: CP_OSM_CENTER[0] + 88, z: CP_OSM_CENTER[1] - 6, scale: 1.0, species: "neem_tree" as const, rotY: 3.1 },
      { x: CP_OSM_CENTER[0] + 12, z: CP_OSM_CENTER[1] + 92, scale: 1.04, species: "neem_tree" as const, rotY: 1.4 },
      { x: CP_OSM_CENTER[0] - 24, z: CP_OSM_CENTER[1] + 88, scale: 0.96, species: "palm_tree" as const, rotY: 2.3 },
      { x: CP_OSM_CENTER[0] + 46, z: CP_OSM_CENTER[1] + 84, scale: 1.02, species: "peepal_tree" as const, rotY: 0.7 },
      { x: CP_OSM_CENTER[0] + 74, z: CP_OSM_CENTER[1] + 64, scale: 1.08, species: "palm_tree" as const, rotY: 3.5 },
      { x: CP_OSM_CENTER[0] - 74, z: CP_OSM_CENTER[1] - 72, scale: 1.0, species: "palm_tree" as const, rotY: 1.9 },
      { x: CP_OSM_CENTER[0] + 74, z: CP_OSM_CENTER[1] - 72, scale: 1.06, species: "neem_tree" as const, rotY: 4.1 },
      { x: CP_OSM_CENTER[0] - 32, z: CP_OSM_CENTER[1] + 225, scale: 1.0, species: "neem_tree" as const, rotY: 0.6 },
      { x: CP_OSM_CENTER[0] - 92, z: CP_OSM_CENTER[1] + 224, scale: 1.08, species: "banyan_tree" as const, rotY: 2.0 },
      // Outer Circle & Janpath gateway framing trees (rich depth right from CP arrival!)
      { x: 24, z: -268, scale: 1.04, species: "neem_tree" as const, rotY: 1.1 },
      { x: 46, z: -272, scale: 1.06, species: "peepal_tree" as const, rotY: 2.4 },
      { x: 74, z: -278, scale: 1.0, species: "neem_tree" as const, rotY: 0.3 },
      { x: 102, z: -286, scale: 1.08, species: "banyan_tree" as const, rotY: 3.1 },
      { x: -28, z: -276, scale: 1.0, species: "peepal_tree" as const, rotY: 1.6 },
      { x: -58, z: -284, scale: 1.05, species: "neem_tree" as const, rotY: 2.8 },
      { x: -18, z: -232, scale: 0.94, species: "palm_tree" as const, rotY: 0.9 },
      { x: 34, z: -236, scale: 0.98, species: "palm_tree" as const, rotY: 2.1 },
      { x: 138, z: -300, scale: 1.04, species: "neem_tree" as const, rotY: 4.0 },
    ],
    []
  );
  const parkBougs = useMemo(
    () => [
      { x: CP_OSM_CENTER[0] - 18, z: CP_OSM_CENTER[1], scale: 1.0, rotY: 0.2 },
      { x: CP_OSM_CENTER[0] + 18, z: CP_OSM_CENTER[1], scale: 1.0, rotY: 1.9 },
      { x: CP_OSM_CENTER[0], z: CP_OSM_CENTER[1] - 18, scale: 1.0, rotY: 3.1 },
      { x: CP_OSM_CENTER[0], z: CP_OSM_CENTER[1] + 18, scale: 1.0, rotY: 4.5 },
    ],
    []
  );

  // Gate dense CP street-level colonnades, landmarks, trees & signals until approaching Janpath (~z < -120)
  // South City Hub spawn (0,-10) sits 570m from CP_OSM_CENTER [11.8,-580], so < 460 culls cleanly in Hub yet loads ahead of the z=-184 portal!
  const distToCpCenter = Math.hypot(streamCenter[0] - CP_OSM_CENTER[0], streamCenter[1] - CP_OSM_CENTER[1]);
  const showDetail = distToCpCenter < 460;

  // Update Rapier trimesh collider set with hysteresis so colliders never thrash across chunk borders
  useEffect(() => {
    if (chunkBundles.length === 0) return;
    const changed = updateHysteresisSet(
      activeCollidersRef.current,
      chunkBundles,
      streamCenter[0],
      streamCenter[1],
      COLLIDER_ENTER_RADIUS,
      COLLIDER_EXIT_RADIUS
    );
    if (changed) {
      setColliderKeys(Array.from(activeCollidersRef.current));
    }
  }, [chunkBundles, streamCenter]);

  const activeColliderSet = useMemo(() => new Set(colliderKeys), [colliderKeys]);
  const visibleChunkBundles = useMemo(
    () =>
      chunkBundles.filter(
        (cb) => Math.hypot(cb.cx - streamCenter[0], cb.cz - streamCenter[1]) <= ACTIVE_VISUAL_RADIUS
      ),
    [chunkBundles, streamCenter]
  );

  // Publish live world-streaming metrics to F4 Dev Telemetry when in South Hub / CP zone
  useEffect(() => {
    if (streamCenter[1] > 650 || streamCenter[0] > 380 || streamCenter[1] < -2300 || streamCenter[0] < -1800) return;
    const dt = devTelemetryRef.current;
    dt.activeDistrict = getActiveDistrictLabel(streamCenter[0], streamCenter[1]);
    dt.loadedDistricts = data ? 2 : 1;
    dt.streamedChunks = visibleChunkBundles.length;
    dt.totalChunks = chunkBundles.length;
    dt.activeColliderChunks = colliderKeys.length;
  }, [data, streamCenter, visibleChunkBundles.length, chunkBundles.length, colliderKeys.length]);

  if (!data) return null;

  return (
    <group>
      {/* Solid Unified Ground Slab & Janpath Connector Floor (flush at y = 0.0) */}
      <RigidBody type="fixed" friction={1.0} restitution={0.04} colliders={false}>
        <CylinderCollider args={[0.5, 485]} position={[CP_OSM_CENTER[0], -0.5, CP_OSM_CENTER[1]]} />
        <CuboidCollider args={[36, 0.5, 58]} position={[0, -0.5, -214]} />
      </RigidBody>

      {/* Outer District Ground Plane (Earth / Sidewalk Paving) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[CP_OSM_CENTER[0], -0.025, CP_OSM_CENTER[1]]}
        receiveShadow
      >
        <circleGeometry args={[480, 48]} />
        <meshStandardMaterial
          map={textures?.sidewalkMap ?? null}
          normalMap={textures?.sidewalkNormal ?? null}
          normalScale={SIDEWALK_NORMAL_SCALE}
          color="#9E988E"
          roughness={isRain ? 0.42 : 0.92}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -206]} receiveShadow>
        <planeGeometry args={[54, 62]} />
        <meshStandardMaterial
          map={textures?.sidewalkMap ?? null}
          color="#9A948A"
          roughness={isRain ? 0.42 : 0.92}
        />
      </mesh>

      {/* Janpath North Connector Boulevard connecting Existing City (x=0, z=-180) -> Real OSM Outer Circle (y=0.014 tucked under Outer Circle!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.014, -206]} receiveShadow>
        <planeGeometry args={[14.5, 56]} />
        <meshStandardMaterial
          map={cpTex?.asphalt ?? null}
          normalMap={cpTex?.asphaltNormal ?? null}
          normalScale={ASPHALT_NORMAL_SCALE}
          roughness={isRain ? 0.18 : 0.88}
          metalness={isRain ? 0.32 : 0.02}
          side={THREE.DoubleSide}
        />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.052, -204]}>
        <planeGeometry args={[0.24, 38]} />
        <meshBasicMaterial color="#EAB308" />
      </mesh>

      {/* Overhead Bilingual Portal Gantry framing the Real OSM Connaught Place Entrance */}
      <group position={[0, 0, -184]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[0.55, 3.2, 0.65]} position={[-8.4, 3.2, 0]} />
          <CuboidCollider args={[0.55, 3.2, 0.65]} position={[8.4, 3.2, 0]} />
          <mesh position={[-8.4, 3.2, 0]}>
            <boxGeometry args={[1.0, 6.4, 1.2]} />
            <meshStandardMaterial color="#0F4C81" roughness={0.5} metalness={0.25} />
          </mesh>
          <mesh position={[8.4, 3.2, 0]}>
            <boxGeometry args={[1.0, 6.4, 1.2]} />
            <meshStandardMaterial color="#0F4C81" roughness={0.5} metalness={0.25} />
          </mesh>
        </RigidBody>
        <mesh position={[0, 6.4, 0]}>
          <boxGeometry args={[17.8, 2.0, 1.4]} />
          <meshStandardMaterial color="#0F4C81" roughness={0.48} metalness={0.25} />
        </mesh>
        {portalTex && (
          <>
            <mesh position={[0, 6.4, 0.74]}>
              <planeGeometry args={[15.5, 1.75]} />
              <meshBasicMaterial map={portalTex} />
            </mesh>
            <mesh position={[0, 6.4, -0.74]} rotation={[0, Math.PI, 0]}>
              <planeGeometry args={[15.5, 1.75]} />
              <meshBasicMaterial map={portalTex} />
            </mesh>
          </>
        )}
      </group>

      {/* Curved Real OSM Asphalt Roads (3 merged layers + 1 dashed stripe layer = 4 draw calls!) */}
      {roadGeos?.major && (
        <mesh geometry={roadGeos.major} receiveShadow>
          <meshStandardMaterial
            map={cpTex?.asphalt ?? null}
            normalMap={cpTex?.asphaltNormal ?? null}
            normalScale={ASPHALT_NORMAL_SCALE}
            roughnessMap={
              isRain ? cpTex?.asphaltWet ?? null : cpTex?.asphaltDry ?? null
            }
            roughness={isRain ? 0.26 : 0.88}
            metalness={isRain ? 0.2 : 0.02}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-1}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {roadGeos?.minor && (
        <mesh geometry={roadGeos.minor} receiveShadow>
          <meshStandardMaterial
            map={cpTex?.asphalt ?? null}
            color="#434A55"
            roughness={isRain ? 0.24 : 0.9}
            polygonOffset
            polygonOffsetFactor={0}
            polygonOffsetUnits={0}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}
      {roadGeos?.service && (
        <mesh geometry={roadGeos.service} receiveShadow>
          <meshStandardMaterial color="#50565F" roughness={0.92} side={THREE.DoubleSide} />
        </mesh>
      )}
      {roadGeos?.stripes && (
        <mesh geometry={roadGeos.stripes}>
          <meshBasicMaterial
            color="#EAB308"
            polygonOffset
            polygonOffsetFactor={-2}
            polygonOffsetUnits={-2}
            side={THREE.DoubleSide}
          />
        </mesh>
      )}

      {/* Real OSM Parks (Central Park, Palika Park, NDMC Park) */}
      {parkGeo && (
        <mesh geometry={parkGeo} receiveShadow>
          <meshStandardMaterial map={cpTex?.parkLawn ?? null} roughness={0.95} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Central Park Flagpole Monument & Realistic Branching Trees (only rendered when nearby) */}
      {showDetail && (
        <>
          <CentralParkFlag x={CP_OSM_CENTER[0]} z={CP_OSM_CENTER[1]} isNight={isNight} />
          <RealisticFoliage
            trees={parkTrees}
            bougainvilleas={parkBougs}
            isNight={isNight}
            graphics="medium"
            castShadows={castShadows}
          />
        </>
      )}

      {/* Chunk-Streamed Real OSM Building Footprints with Hysteresis-Gated Solid Trimesh Colliders */}
      {visibleChunkBundles.map((cb) => (
        <OsmChunkBuildings
          key={cb.key}
          bundle={cb}
          withCollider={activeColliderSet.has(cb.key)}
          textures={textures}
          isNight={isNight}
        />
      ))}

      {/* Real OSM Traffic Signals (9 intersections) */}
      {showDetail &&
        data.signals.map((sig) => {
          const d = Math.hypot(sig.x - streamCenter[0], sig.z - streamCenter[1]);
          if (d > 260) return null;
          return (
            <RigidBody key={sig.id} type="fixed" colliders={false} position={[sig.x, 0, sig.z]}>
              <CylinderCollider args={[2.0, 0.22]} position={[0, 2.0, 0]} />
              <GlbPropMesh type="traffic_light" castShadow={false} />
              <SyncedSignalLens />
            </RigidBody>
          );
        })}

      {/* Real OSM Connaught Place Georgian Colonnades, Awnings, DMRC Metro Gates, Streetlights & Street Life */}
      {showDetail && (
        <>
          <OsmCpArchitecture data={data} isNight={isNight} streamCenter={streamCenter} />
          <OsmCpLandmarks data={data} isNight={isNight} streamCenter={streamCenter} />
        </>
      )}

      {/* Outer Circular District Perimeter Guard (solid colliders, Janpath south gateway open) */}
      <RigidBody type="fixed" colliders={false}>
        {perimeterSegments.map((s, idx) => (
          <React.Fragment key={`cp-perim-${idx}`}>
            <CuboidCollider args={[s.len / 2, 1.4, 0.6]} position={[s.x, 1.4, s.z]} rotation={[0, s.rotY, 0]} />
            <mesh position={[s.x, 0.75, s.z]} rotation={[0, s.rotY, 0]}>
              <boxGeometry args={[s.len, 1.5, 0.85]} />
              <meshStandardMaterial color="#3A424D" roughness={0.88} />
            </mesh>
          </React.Fragment>
        ))}
      </RigidBody>
    </group>
  );
};
