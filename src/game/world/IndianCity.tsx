"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { CITY_HALF_SIZE, ROAD_COORDS, ROAD_WIDTH } from "@/game/config/constants";
import { HUB_BLOCK_CORNER_RADIUS, HUB_BLOCK_HALF } from "@/game/physics/roadBoundaries";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { BuildingData, HoardingData, getCityLayout } from "./cityGenerator";
import { getPbrTextures } from "./pbrTextures";
import { DelhiMetro } from "./DelhiMetro";
import { DelhiLandmarks } from "./DelhiLandmarks";
import { trafficSignalRef } from "@/game/ai/trafficState";
import { GlbVehicleMesh, GlbVehicleType, VEHICLE_SPECS } from "@/game/vehicles/GlbVehicleMesh";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { RealisticFoliage } from "@/game/world/RealisticFoliage";
import { OsmConnaughtPlace } from "@/game/world/osm/OsmConnaughtPlace";
import { OsmCpTraffic } from "@/game/world/osm/OsmCpTraffic";
import { OsmIndiaGate } from "@/game/world/osm/OsmIndiaGate";
import { OsmOldDelhi } from "@/game/world/osm/OsmOldDelhi";
import { OUTER_DISTRICTS, OsmOuterDistrict } from "@/game/world/osm/OsmOuterDistrict";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import { RiggedCharacter } from "@/game/vehicles/RiggedCharacter";
import { GRAVEL_ZONES, MUD_ZONES } from "@/game/physics/surfaceDetector";
import { useGameStore } from "@/stores/useGameStore";
import { GraphicsQuality, TimeOfDay, WeatherMode } from "@/types/game";

interface IndianCityProps {
  graphics: GraphicsQuality;
  timeOfDay: TimeOfDay;
  weather: WeatherMode;
}

const ASPHALT_NORMAL_SCALE = new THREE.Vector2(0.34, 0.34);
const RAIN_ASPHALT_NORMAL_SCALE = new THREE.Vector2(0.14, 0.14);
const SIDEWALK_NORMAL_SCALE = new THREE.Vector2(0.42, 0.42);
const FACADE_NORMAL_SCALE = new THREE.Vector2(0.55, 0.55);
const CONCRETE_NORMAL_SCALE = new THREE.Vector2(0.65, 0.65);
const CENTRAL_INTERSECTIONS: Array<[number, number]> = [
  [-56, -56], [0, -56], [56, -56],
  [-56, 0],   [0, 0],   [56, 0],
  [-56, 56],  [0, 56],  [56, 56],
];

/** Live Traffic Signal lens synced to DelhiTraffic 26s 4-phase cycle (zero React re-renders) */
const SyncedTrafficLens: React.FC = () => {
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

/** Subtle rising steam wisps above hero chai stalls (1 Points draw call) */
const ChaiSteamWisps: React.FC = () => {
  const ref = useRef<THREE.Points>(null);
  const origins = useMemo<[number, number, number][]>(
    () => [
      [-19.5, 1.45, -10.8],
      [13.5, 1.45, 31.5],
      [-11.2, 1.45, 20.0],
    ],
    []
  );
  const positions = useMemo(() => {
    const arr = new Float32Array(origins.length * 6 * 3);
    origins.forEach(([ox, oy, oz], oi) => {
      for (let k = 0; k < 6; k++) {
        const idx = (oi * 6 + k) * 3;
        arr[idx] = ox + ((k % 3) - 1) * 0.14;
        arr[idx + 1] = oy + k * 0.28;
        arr[idx + 2] = oz + ((k % 2) - 0.5) * 0.14;
      }
    });
    return arr;
  }, [origins]);

  useFrame((_, delta) => {
    const pts = ref.current;
    if (!pts || (typeof document !== "undefined" && document.hidden)) return;
    if (useGameStore.getState().screen === "paused") return;
    const attr = pts.geometry.attributes.position as THREE.BufferAttribute;
    for (let oi = 0; oi < origins.length; oi++) {
      const [ox, oy, oz] = origins[oi];
      for (let k = 0; k < 6; k++) {
        const i = oi * 6 + k;
        let y = attr.getY(i) + delta * 0.55;
        let x = attr.getX(i) + Math.sin(y * 3 + i) * delta * 0.12;
        if (y > oy + 1.8) {
          y = oy;
          x = ox + ((k % 3) - 1) * 0.12;
          attr.setZ(i, oz + ((k % 2) - 0.5) * 0.12);
        }
        attr.setX(i, x);
        attr.setY(i, y);
      }
    }
    attr.needsUpdate = true;
  });

  return (
    <points ref={ref}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#F1F5F9" size={0.28} transparent opacity={0.32} sizeAttenuation depthWrite={false} />
    </points>
  );
};

// All 16 South City Hub blocks between ROAD_COORDS (-112, -56, 0, 56, 112), rounded fillet R = 5.5m!
const BLOCK_CENTERS = [-84, -28, 28, 84] as const;
const BLK_H = HUB_BLOCK_HALF; // 21.0m
const BLK_R = HUB_BLOCK_CORNER_RADIUS; // 5.5m
const BLK_INNER = BLK_H - BLK_R; // 15.5m

/** Build 1 merged raised sidewalk apron + 1 merged continuous yellow-black curved curb ring for all 16 rounded blocks */
function buildRoundedBlocksGeometry(): {
  sidewalks: THREE.BufferGeometry | null;
  curbs: THREE.BufferGeometry | null;
} {
  const swGeos: THREE.BufferGeometry[] = [];
  const curbPos: number[] = [];
  const curbCol: number[] = [];
  const curbIdx: number[] = [];
  const cYellow = new THREE.Color("#D4A71F");
  const cDark = new THREE.Color("#222933");

  const corners: Array<{ cx: number; cz: number; a0: number }> = [
    { cx: BLK_INNER, cz: BLK_INNER, a0: 0 },
    { cx: -BLK_INNER, cz: BLK_INNER, a0: Math.PI / 2 },
    { cx: -BLK_INNER, cz: -BLK_INNER, a0: Math.PI },
    { cx: BLK_INNER, cz: -BLK_INNER, a0: Math.PI * 1.5 },
  ];
  const arcSteps = 8;
  const curbHalfW = 0.22;
  const curbH = 0.13;

  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      // Sample closed rounded rectangle perimeter in (x, z)
      const ring: Array<[number, number]> = [];
      for (const c of corners) {
        for (let s = 0; s <= arcSteps; s++) {
          const a = c.a0 + (s / arcSteps) * (Math.PI / 2);
          ring.push([bx + c.cx + Math.cos(a) * BLK_R, bz + c.cz + Math.sin(a) * BLK_R]);
        }
      }

      // 1. Rounded sidewalk apron ShapeGeometry
      const sh = new THREE.Shape();
      sh.moveTo(ring[0][0], -ring[0][1]);
      for (let i = 1; i < ring.length; i++) sh.lineTo(ring[i][0], -ring[i][1]);
      sh.closePath();
      const sg = new THREE.ShapeGeometry(sh);
      sg.rotateX(-Math.PI / 2);
      sg.translate(0, 0.019, 0);
      // World-metric sidewalk paving UVs
      const uv = sg.attributes.uv as THREE.BufferAttribute;
      const pos = sg.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) / 14, pos.getZ(i) / 14);
      uv.needsUpdate = true;
      const nonIdx = sg.index ? sg.toNonIndexed() : sg;
      if (nonIdx !== sg) sg.dispose();
      swGeos.push(nonIdx);

      // 2. Continuous alternating yellow/charcoal painted curb ring (flat top + outer face)
      let accLen = 0;
      const n = ring.length;
      for (let i = 0; i < n; i++) {
        const p0 = ring[i];
        const p1 = ring[(i + 1) % n];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const segLen = Math.hypot(dx, dz);
        if (segLen < 0.01) continue;
        // Outward normal for clockwise +Z-down / +X-right ring
        const nx = dz / segLen;
        const nz = -dx / segLen;
        const col = Math.floor(accLen / 4.2) % 2 === 0 ? cYellow : cDark;
        accLen += segLen;

        const base = curbPos.length / 3;
        const x0i = p0[0] - nx * curbHalfW;
        const z0i = p0[1] - nz * curbHalfW;
        const x0o = p0[0] + nx * curbHalfW;
        const z0o = p0[1] + nz * curbHalfW;
        const x1i = p1[0] - nx * curbHalfW;
        const z1i = p1[1] - nz * curbHalfW;
        const x1o = p1[0] + nx * curbHalfW;
        const z1o = p1[1] + nz * curbHalfW;

        // Top face (4 verts)
        curbPos.push(x0i, curbH, z0i, x0o, curbH, z0o, x1i, curbH, z1i, x1o, curbH, z1o);
        // Outer vertical face (4 verts)
        curbPos.push(x0o, 0, z0o, x0o, curbH, z0o, x1o, 0, z1o, x1o, curbH, z1o);
        for (let k = 0; k < 8; k++) curbCol.push(col.r, col.g, col.b);
        curbIdx.push(
          base, base + 2, base + 1, base + 1, base + 2, base + 3,
          base + 4, base + 5, base + 6, base + 5, base + 7, base + 6
        );
      }
    }
  }

  const sidewalks = swGeos.length ? mergeGeometries(swGeos, false) : null;
  swGeos.forEach((g) => g.dispose());
  const curbs = new THREE.BufferGeometry();
  curbs.setAttribute("position", new THREE.Float32BufferAttribute(curbPos, 3));
  curbs.setAttribute("color", new THREE.Float32BufferAttribute(curbCol, 3));
  curbs.setIndex(curbIdx);
  curbs.computeVertexNormals();
  return { sidewalks, curbs };
}

/** Build authentic Delhi road surface details in 3 merged geometries: white stop bars/lane arrows, cast-iron manholes, roadside drains */
function buildDelhiRoadDetails(): {
  paintMarks: THREE.BufferGeometry | null;
  manholes: THREE.BufferGeometry | null;
  drains: THREE.BufferGeometry | null;
} {
  const paintGeos: THREE.BufferGeometry[] = [];
  const mhGeos: THREE.BufferGeometry[] = [];
  const drainGeos: THREE.BufferGeometry[] = [];

  const pushQuad = (arr: THREE.BufferGeometry[], x: number, z: number, w: number, d: number, y: number, rotY = 0) => {
    const g = new THREE.PlaneGeometry(w, d);
    g.rotateX(-Math.PI / 2);
    if (rotY) g.rotateY(rotY);
    g.translate(x, y, z);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    arr.push(nonIdx);
  };

  const pushArrow = (x: number, z: number, rotY: number) => {
    // Simple painted straight arrow shaft + head (2 merged non-indexed tris/quads)
    const sh = new THREE.Shape();
    sh.moveTo(-0.18, -1.3);
    sh.lineTo(0.18, -1.3);
    sh.lineTo(0.18, 0.3);
    sh.lineTo(0.55, 0.3);
    sh.lineTo(0, 1.35);
    sh.lineTo(-0.55, 0.3);
    sh.lineTo(-0.18, 0.3);
    sh.closePath();
    const g = new THREE.ShapeGeometry(sh);
    g.rotateX(-Math.PI / 2);
    g.rotateY(rotY);
    g.translate(x, 0.022, z);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    paintGeos.push(nonIdx);
  };

  for (const [ix, iz] of CENTRAL_INTERSECTIONS) {
    // Stop bars just behind zebra crossings on all 4 approaches
    pushQuad(paintGeos, ix, iz + 10.6, 12.2, 0.42, 0.021);
    pushQuad(paintGeos, ix, iz - 10.6, 12.2, 0.42, 0.021);
    pushQuad(paintGeos, ix + 10.6, iz, 0.42, 12.2, 0.021);
    pushQuad(paintGeos, ix - 10.6, iz, 0.42, 12.2, 0.021);

    // Painted directional lane arrows on left-hand Delhi approaches
    pushArrow(ix - 3.3, iz - 15.2, Math.PI);     // Heading -Z
    pushArrow(ix + 3.3, iz + 15.2, 0);           // Heading +Z
    pushArrow(ix + 15.2, iz - 3.3, Math.PI / 2); // Heading +X
    pushArrow(ix - 15.2, iz + 3.3, -Math.PI / 2);// Heading -X
  }

  // Subtle cast-iron circular manhole covers along grid avenues
  for (const rc of ROAD_COORDS) {
    for (let pos = -84; pos <= 84; pos += 56) {
      const g = new THREE.CircleGeometry(0.46, 12);
      g.rotateX(-Math.PI / 2);
      g.translate(rc + 1.8, 0.018, pos + 20);
      const nonIdx = g.index ? g.toNonIndexed() : g;
      if (nonIdx !== g) g.dispose();
      mhGeos.push(nonIdx);
    }
  }

  // Roadside storm drainage grates tucked right against block curbs
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      pushQuad(drainGeos, bx - 20.3, bz - 6, 0.58, 1.35, 0.018);
      pushQuad(drainGeos, bx + 20.3, bz + 6, 0.58, 1.35, 0.018);
    }
  }

  const paintMarks = paintGeos.length ? mergeGeometries(paintGeos, false) : null;
  const manholes = mhGeos.length ? mergeGeometries(mhGeos, false) : null;
  const drains = drainGeos.length ? mergeGeometries(drainGeos, false) : null;
  [...paintGeos, ...mhGeos, ...drainGeos].forEach((g) => g.dispose());
  return { paintMarks, manholes, drains };
}

/** Build authentic sagging Delhi overhead cables, market bunting pennants & curb-base contact AO (3 draw calls total!) */
function buildDelhiStreetAtmosphere(): {
  cables: THREE.BufferGeometry | null;
  bunting: THREE.BufferGeometry | null;
  curbAo: THREE.BufferGeometry | null;
} {
  const cablePts: number[] = [];
  const pushCable = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, sag: number) => {
    const segs = 10;
    for (let i = 0; i < segs; i++) {
      const t0 = i / segs;
      const t1 = (i + 1) / segs;
      const s0 = Math.sin(t0 * Math.PI) * sag;
      const s1 = Math.sin(t1 * Math.PI) * sag;
      cablePts.push(
        x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0 - s0, z0 + (z1 - z0) * t0,
        x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1 - s1, z0 + (z1 - z0) * t1
      );
    }
  };

  // High overhead Delhi feeder wires flanking avenues & crossing side bays (clear of Metro viaduct!)
  for (const z of [-76, -34, -22, 22, 34, 76]) {
    pushCable(-7.8, 6.2, z, -7.8, 6.2, z + 26, 0.58);
    pushCable(7.8, 6.2, z, 7.8, 6.2, z + 26, 0.58);
    pushCable(-7.8, 6.55, z, -7.8, 6.55, z + 26, 0.72);
    pushCable(7.8, 6.55, z, 7.8, 6.55, z + 26, 0.72);
  }
  // Cross-road overhead cable drops over secondary east-west & north-south market lanes
  for (const rc of [-56, 56]) {
    for (const off of [-36, -20, 20, 36]) {
      pushCable(rc - 7.8, 6.8, off, rc + 7.8, 6.8, off, 0.85);
      pushCable(rc - 7.8, 7.1, off, rc + 7.8, 7.1, off, 1.05);
      pushCable(off, 6.8, rc - 7.8, off, 6.8, rc + 7.8, 0.85);
    }
  }
  // Overhead side-to-side cables across main avenue north & south of spawn (above auto, well clear of viaduct bottom 7.26m)
  for (const z of [-28, -42, 28, 42]) {
    pushCable(-11.8, 5.4, z, -2.9, 5.8, z, 0.42);
    pushCable(2.9, 5.8, z, 11.8, 5.4, z, 0.42);
  }
  const cables = new THREE.BufferGeometry();
  cables.setAttribute("position", new THREE.Float32BufferAttribute(cablePts, 3));

  // Colorful festive Indian market triangular bunting pennants (saffron / marigold / magenta / teal)
  const bPos: number[] = [];
  const bCol: number[] = [];
  const palette = [
    new THREE.Color("#F97316"),
    new THREE.Color("#FACC15"),
    new THREE.Color("#EC4899"),
    new THREE.Color("#14B8A6"),
  ];
  const addBuntingSpan = (x0: number, z0: number, x1: number, z1: number, y: number, sag: number, count: number) => {
    for (let i = 0; i < count; i++) {
      const tA = (i + 0.1) / count;
      const tB = (i + 0.9) / count;
      const tM = (i + 0.5) / count;
      const yA = y - Math.sin(tA * Math.PI) * sag;
      const yB = y - Math.sin(tB * Math.PI) * sag;
      const yM = y - Math.sin(tM * Math.PI) * sag - 0.34;
      bPos.push(
        x0 + (x1 - x0) * tA, yA, z0 + (z1 - z0) * tA,
        x0 + (x1 - x0) * tB, yB, z0 + (z1 - z0) * tB,
        x0 + (x1 - x0) * tM, yM, z0 + (z1 - z0) * tM
      );
      const col = palette[i % palette.length];
      bCol.push(col.r, col.g, col.b, col.r, col.g, col.b, col.r, col.g, col.b);
    }
  };
  for (const z of [-34, -46]) {
    addBuntingSpan(-11.2, z, -3.1, z, 5.95, 0.38, 11);
    addBuntingSpan(3.1, z, 11.2, z, 5.95, 0.38, 11);
  }
  addBuntingSpan(-63.8, -32, -48.2, -32, 5.7, 0.65, 16);
  addBuntingSpan(-63.8, -22, -48.2, -22, 5.7, 0.65, 16);
  const bunting = new THREE.BufferGeometry();
  bunting.setAttribute("position", new THREE.Float32BufferAttribute(bPos, 3));
  bunting.setAttribute("color", new THREE.Float32BufferAttribute(bCol, 3));
  bunting.computeVertexNormals();

  // Curbside Contact AO Strips around all 16 South Hub rounded blocks (grounds curbs, parked sedans & walls!)
  const aoPos: number[] = [];
  const aoCol: number[] = [];
  const aoIdx: number[] = [];
  let av = 0;
  const aoW = 0.85;
  const corners = [
    { cx: BLK_INNER, cz: BLK_INNER, a0: 0 },
    { cx: -BLK_INNER, cz: BLK_INNER, a0: Math.PI / 2 },
    { cx: -BLK_INNER, cz: -BLK_INNER, a0: Math.PI },
    { cx: BLK_INNER, cz: -BLK_INNER, a0: Math.PI * 1.5 },
  ];
  for (const bx of BLOCK_CENTERS) {
    for (const bz of BLOCK_CENTERS) {
      const ring: Array<[number, number]> = [];
      for (const c of corners) {
        for (let s = 0; s <= 6; s++) {
          const a = c.a0 + (s / 6) * (Math.PI / 2);
          ring.push([bx + c.cx + Math.cos(a) * BLK_R, bz + c.cz + Math.sin(a) * BLK_R]);
        }
      }
      for (let i = 0; i < ring.length; i++) {
        const p0 = ring[i];
        const p1 = ring[(i + 1) % ring.length];
        const dx = p1[0] - p0[0];
        const dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz) || 1;
        const nx = dz / len;
        const nz = -dx / len;
        aoPos.push(
          p0[0], 0.015, p0[1],
          p0[0] + nx * aoW, 0.015, p0[1] + nz * aoW,
          p1[0], 0.015, p1[1],
          p1[0] + nx * aoW, 0.015, p1[1] + nz * aoW
        );
        // Dark silt shade at curb base fading out to white (Multiply or alpha? Standard alpha black via vertex? Wait: use basic black transparent? No, keep vertex colors on white->dark not possible w/o alpha! So use 2-color alpha canvas map OR simpler dark tint mesh!)
        aoCol.push(0.05, 0.05, 0.06, 0.05, 0.05, 0.06, 0.05, 0.05, 0.06, 0.05, 0.05, 0.06);
        aoIdx.push(av, av + 1, av + 2, av + 1, av + 3, av + 2);
        av += 4;
      }
    }
  }
  const curbAo = new THREE.BufferGeometry();
  curbAo.setAttribute("position", new THREE.Float32BufferAttribute(aoPos, 3));
  curbAo.setAttribute("color", new THREE.Float32BufferAttribute(aoCol, 3));
  curbAo.setIndex(aoIdx);
  curbAo.computeVertexNormals();
  return { cables, bunting, curbAo };
}

/** Build 4 smooth curved 90-degree Outer Ring Road corner quadrant ribbons (centered ±122, ±122, R=26m) */
function buildOuterRingCorners(): THREE.BufferGeometry | null {
  const parts: THREE.BufferGeometry[] = [];
  const rMid = 26;
  const hw = ROAD_WIDTH / 2;
  const steps = 16;
  const quads: Array<{ cx: number; cz: number; a0: number }> = [
    { cx: 122, cz: 122, a0: 0 },
    { cx: -122, cz: 122, a0: Math.PI / 2 },
    { cx: -122, cz: -122, a0: Math.PI },
    { cx: 122, cz: -122, a0: Math.PI * 1.5 },
  ];
  for (const q of quads) {
    const pos: number[] = [];
    const norm: number[] = [];
    const idx: number[] = [];
    for (let s = 0; s <= steps; s++) {
      const a = q.a0 + (s / steps) * (Math.PI / 2);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      pos.push(q.cx + ca * (rMid - hw), 0.011, q.cz + sa * (rMid - hw));
      pos.push(q.cx + ca * (rMid + hw), 0.011, q.cz + sa * (rMid + hw));
      norm.push(0, 1, 0, 0, 1, 0);
      if (s < steps) {
        const b = s * 2;
        idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(norm, 3));
    g.setIndex(idx);
    const nonIdx = g.index ? g.toNonIndexed() : g;
    if (nonIdx !== g) g.dispose();
    parts.push(nonIdx);
  }
  const merged = mergeGeometries(parts, false);
  parts.forEach((g) => g.dispose());
  return merged;
}

/** Precompute 4 straight + 12 curved corner chord collider specs per rounded block (exact 1:1 with visual curb!) */
const CORNER_CHORD_SPECS: Array<{ dx: number; dz: number; rotY: number; halfLen: number }> = [];
const _cAngles = [15, 45, 75].map((d) => (d * Math.PI) / 180);
const _chordHalfLen = BLK_R * Math.sin(Math.PI / 12) + 0.08;
const _chordRad = BLK_R * Math.cos(Math.PI / 12);
for (const [sx, sz, baseA] of [
  [1, 1, 0],
  [-1, 1, Math.PI / 2],
  [-1, -1, Math.PI],
  [1, -1, Math.PI * 1.5],
] as const) {
  for (const off of _cAngles) {
    const a = baseA + off;
    CORNER_CHORD_SPECS.push({
      dx: sx * BLK_INNER + Math.cos(a) * _chordRad,
      dz: sz * BLK_INNER + Math.sin(a) * _chordRad,
      rotY: -a,
      halfLen: _chordHalfLen,
    });
  }
}

function createSignTexture(
  text: string,
  bgColor: string,
  fgColor = "#111827",
  subtext?: string
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = subtext ? 512 : 256;
  canvas.height = subtext ? 160 : 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.strokeStyle = subtext ? fgColor : "#0F172A";
  ctx.lineWidth = subtext ? 6 : 4;
  ctx.strokeRect(3, 3, canvas.width - 6, canvas.height - 6);

  ctx.fillStyle = fgColor;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (subtext) {
    ctx.font = "bold 40px sans-serif";
    ctx.fillText(text, canvas.width / 2, 62);
    ctx.font = "bold 24px sans-serif";
    ctx.fillStyle = "#F8FAFC";
    ctx.fillText(subtext, canvas.width / 2, 118);
  } else {
    ctx.font = "bold 22px sans-serif";
    ctx.fillText(text, canvas.width / 2, 32);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const SignBoard: React.FC<{
  text: string;
  bgColor: string;
  position: [number, number, number];
  width: number;
  rotation?: [number, number, number];
}> = ({ text, bgColor, position, width, rotation }) => {
  const tex = useMemo(() => createSignTexture(text, bgColor), [text, bgColor]);
  useEffect(() => () => tex?.dispose(), [tex]);
  if (!tex) return null;
  return (
    <mesh position={position} rotation={rotation}>
      <planeGeometry args={[Math.min(width * 0.8, 6.2), 1.35]} />
      <meshBasicMaterial map={tex} />
    </mesh>
  );
};

const HoardingBoard: React.FC<{ h: HoardingData; isNight: boolean; castShadows: boolean }> = ({
  h,
  isNight,
  castShadows,
}) => {
  const tex = useMemo(
    () => createSignTexture(h.text, h.bg, h.fg, h.subtext),
    [h.text, h.bg, h.fg, h.subtext]
  );
  useEffect(() => () => tex?.dispose(), [tex]);
  if (!tex) return null;
  return (
    <group position={[h.x, 0, h.z]} rotation={[0, h.rotY, 0]}>
      {[-2.1, 2.1].map((px, i) => (
        <mesh key={i} position={[px, 2.1, 0]} castShadow={castShadows}>
          <cylinderGeometry args={[0.1, 0.12, 4.2, 6]} />
          <meshStandardMaterial color="#334155" metalness={0.6} roughness={0.45} />
        </mesh>
      ))}
      <mesh position={[0, 4.1, 0]} castShadow={castShadows}>
        <boxGeometry args={[5.4, 1.9, 0.16]} />
        <meshStandardMaterial color="#1E293B" roughness={0.6} />
      </mesh>
      <mesh position={[0, 4.1, 0.09]}>
        <planeGeometry args={[5.15, 1.68]} />
        <meshBasicMaterial map={tex} />
      </mesh>
      <mesh position={[0, 4.1, -0.09]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.15, 1.68]} />
        <meshBasicMaterial map={tex} />
      </mesh>
      {isNight && (
        <mesh position={[0, 5.1, 0.35]}>
          <boxGeometry args={[3.4, 0.08, 0.14]} />
          <meshBasicMaterial color="#FEF3C7" />
        </mesh>
      )}
    </group>
  );
};

const ModularBuilding: React.FC<{
  b: BuildingData;
  textures: ReturnType<typeof getPbrTextures>;
  isNight: boolean;
  castShadows: boolean;
}> = React.memo(({ b, textures, isNight, castShadows }) => {
  // Real CC0 Indian architecture GLBs placed on key district corners!
  if (b.glbVariant) {
    return (
      <RigidBody type="fixed" colliders={false} position={[b.x, 0, b.z]} rotation={[0, b.rotY, 0]}>
        <CuboidCollider args={[b.w / 2, b.h / 2, b.d / 2]} position={[0, b.h / 2, 0]} />
        <GlbPropMesh type={b.glbVariant} castShadow={false} />
        {isNight && (
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, b.d / 2 + 1.2]}>
            <planeGeometry args={[5.2, 5.2]} />
            <meshBasicMaterial
              map={textures?.lightPoolMap ?? null}
              color="#FED7AA"
              transparent
              opacity={0.3}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        )}
      </RigidBody>
    );
  }

  const isCommercial = b.style === "commercial_office";
  const isColony = b.style === "residential_colony";
  const isMarket = b.style === "market_shop";
  const groundH = isCommercial ? 4.0 : Math.min(3.4, b.h * 0.36);
  const upperH = Math.max(2.0, b.h - groundH);
  const nightIntensity = isNight
    ? b.id.charCodeAt(b.id.length - 1) % 4 === 0
      ? 0.12
      : isCommercial
      ? 0.95
      : 1.15
    : 0;

  return (
    <RigidBody type="fixed" colliders={false} position={[b.x, b.h / 2, b.z]} rotation={[0, b.rotY, 0]}>
      <CuboidCollider args={[b.w / 2, b.h / 2, b.d / 2]} />
      {/* Ground Floor Base (Distinct per district — NO dark garage shutters on homes!) */}
      {isColony ? (
        <>
          <mesh position={[0, -b.h / 2 + groundH / 2, 0]} castShadow={castShadows} receiveShadow>
            <boxGeometry args={[b.w, groundH, b.d]} />
            <meshStandardMaterial
              map={textures?.plasterWallMap ?? null}
              color={b.color}
              roughness={0.86}
            />
          </mesh>
          {/* Recessed Wooden Front Entry Door */}
          <mesh position={[0, -b.h / 2 + 1.25, b.d / 2 + 0.06]}>
            <boxGeometry args={[1.65, 2.35, 0.1]} />
            <meshStandardMaterial color="#4A3222" roughness={0.78} />
          </mesh>
        </>
      ) : isCommercial ? (
        <mesh position={[0, -b.h / 2 + groundH / 2, 0]} castShadow={castShadows} receiveShadow>
          <boxGeometry args={[b.w, groundH, b.d]} />
          <meshStandardMaterial color="#3A424D" roughness={0.55} metalness={0.28} />
        </mesh>
      ) : (
        /* Market / College / Rail: smaller recessed shutter bays inside plastered piers */
        <>
          <mesh position={[0, -b.h / 2 + groundH / 2, 0]} castShadow={castShadows} receiveShadow>
            <boxGeometry args={[b.w, groundH, b.d]} />
            <meshStandardMaterial
              map={textures?.plasterWallMap ?? null}
              color={b.color}
              roughness={0.84}
            />
          </mesh>
          <mesh position={[0, -b.h / 2 + groundH * 0.44, b.d / 2 + 0.05]}>
            <boxGeometry args={[b.w * 0.72, groundH * 0.78, 0.08]} />
            <meshStandardMaterial
              map={textures?.shutterMap ?? null}
              color="#7C8794"
              roughness={0.62}
              metalness={0.32}
            />
          </mesh>
        </>
      )}

      {/* Upper Textured Facade */}
      <mesh
        position={[0, -b.h / 2 + groundH + upperH / 2, 0]}
        castShadow={castShadows}
        receiveShadow
      >
        <boxGeometry args={[b.w * 0.97, upperH, b.d * 0.97]} />
        <meshStandardMaterial
          map={
            isCommercial
              ? textures?.commercialFacadeMap ?? null
              : textures?.facadeMap ?? null
          }
          normalMap={isCommercial ? null : textures?.facadeNormal ?? null}
          normalScale={FACADE_NORMAL_SCALE}
          color={b.color}
          roughness={isCommercial ? 0.32 : 0.82}
          metalness={isCommercial ? 0.38 : 0.02}
          emissive={isNight ? "#FFFFFF" : "#000000"}
          emissiveMap={
            isNight
              ? isCommercial
                ? textures?.commercialEmissiveMap ?? null
                : textures?.facadeEmissiveMap ?? null
              : null
          }
          emissiveIntensity={nightIntensity}
        />
      </mesh>

      {/* Striped Indian Bazaar Shop Awning */}
      {b.awningVariant !== "none" && (
        <mesh
          position={[0, -b.h / 2 + groundH - 0.15, b.d / 2 + 0.72]}
          rotation={[0.38, 0, 0]}
        >
          <boxGeometry args={[b.w * 0.84, 0.08, 1.55]} />
          <meshStandardMaterial
            map={
              b.awningVariant === "red"
                ? textures?.awningStripTex ?? null
                : textures?.awningTealTex ?? null
            }
            roughness={0.85}
          />
        </mesh>
      )}

      {/* Protruding Balcony with Lean Metal Guard Rail (2 meshes instead of 6!) */}
      {!isCommercial && (
        <group position={[0, -b.h / 2 + groundH + 0.22, b.d / 2 + 0.44]}>
          <mesh receiveShadow>
            <boxGeometry args={[b.w * 0.78, 0.18, 0.88]} />
            <meshStandardMaterial color="#8B8D92" roughness={0.84} />
          </mesh>
          <mesh position={[0, 0.45, 0.4]}>
            <boxGeometry args={[b.w * 0.78, 0.72, 0.06]} />
            <meshStandardMaterial color="#27303C" metalness={0.62} roughness={0.38} transparent opacity={0.78} />
          </mesh>
        </group>
      )}

      {/* Low Residential Compound Wall & Gate Posts (solid collider matches wall!) */}
      {b.hasCompoundWall && (
        <>
          <CuboidCollider args={[b.w * 0.47, 0.65, 0.14]} position={[0, -b.h / 2 + 0.65, b.d / 2 + 1.15]} />
          <mesh position={[0, -b.h / 2 + 0.65, b.d / 2 + 1.15]} receiveShadow>
            <boxGeometry args={[b.w * 0.94, 1.3, 0.22]} />
            <meshStandardMaterial
              map={textures?.plasterWallMap ?? null}
              color="#DDD4C2"
              roughness={0.88}
            />
          </mesh>
        </>
      )}

      {/* Rooftop Parapet Coping */}
      <mesh position={[0, b.h / 2 + 0.22, 0]}>
        <boxGeometry args={[b.w + 0.3, 0.44, b.d + 0.3]} />
        <meshStandardMaterial color={isCommercial ? "#334155" : "#64748B"} roughness={0.86} />
      </mesh>

      {/* Rooftop Staircase Mumty */}
      {b.hasMumty && (
        <mesh position={[-b.w * 0.2, b.h / 2 + 1.25, -b.d * 0.16]}>
          <boxGeometry args={[2.6, 2.0, 2.4]} />
          <meshStandardMaterial color={b.color} roughness={0.85} />
        </mesh>
      )}

      {/* Porch Sconce Light & Soft Sidewalk Glow Pool at Night */}
      {isNight && (isMarket || isColony) && (
        <>
          <mesh position={[0, -b.h / 2 + groundH + 0.12, b.d / 2 + 0.16]}>
            <boxGeometry args={[0.42, 0.1, 0.12]} />
            <meshBasicMaterial color="#FEF3C7" />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -b.h / 2 + 0.04, b.d / 2 + 1.4]}>
            <planeGeometry args={[5.2, 5.2]} />
            <meshBasicMaterial
              map={textures?.lightPoolMap ?? null}
              color="#FED7AA"
              transparent
              opacity={0.34}
              depthWrite={false}
              blending={THREE.AdditiveBlending}
            />
          </mesh>
        </>
      )}

      {/* Hindi/English Shop Signboard */}
      {b.signText && b.signColor && (
        <SignBoard
          text={b.signText}
          bgColor={b.signColor}
          position={[0, -b.h / 2 + groundH + 0.6, b.d / 2 + 0.14]}
          width={b.w}
        />
      )}
    </RigidBody>
  );
});
ModularBuilding.displayName = "ModularBuilding";

export const IndianCity: React.FC<IndianCityProps> = ({
  graphics,
  timeOfDay,
  weather,
}) => {
  const layout = useMemo(() => getCityLayout(), []);
  const textures = useMemo(() => getPbrTextures(), []);
  const castShadows = graphics !== "low";
  const isNight = timeOfDay === "night";
  const isRain = weather === "rain";

  // Merged rounded-block sidewalk, painted curved curb & outer ring corner meshes (3 draw calls total!)
  const roundedBlocks = useMemo(() => buildRoundedBlocksGeometry(), []);
  const outerRingCorners = useMemo(() => buildOuterRingCorners(), []);
  const roadDetails = useMemo(() => buildDelhiRoadDetails(), []);
  const streetAtmo = useMemo(() => buildDelhiStreetAtmosphere(), []);
  useEffect(() => {
    return () => {
      roundedBlocks.sidewalks?.dispose();
      roundedBlocks.curbs?.dispose();
      outerRingCorners?.dispose();
      roadDetails.paintMarks?.dispose();
      roadDetails.manholes?.dispose();
      roadDetails.drains?.dispose();
      streetAtmo.cables?.dispose();
      streetAtmo.bunting?.dispose();
      streetAtmo.curbAo?.dispose();
    };
  }, [roundedBlocks, outerRingCorners, roadDetails, streetAtmo]);

  // InstancedMesh refs (drastic draw-call savings across the entire 360x360m city!)
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampArmRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const lampWireRef = useRef<THREE.InstancedMesh>(null);
  const tankRef = useRef<THREE.InstancedMesh>(null);
  const tankStandRef = useRef<THREE.InstancedMesh>(null);
  const acRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const binGreenRef = useRef<THREE.InstancedMesh>(null);
  const binBlueRef = useRef<THREE.InstancedMesh>(null);

  // Distance-based chunk streaming (updates only when player moves >56m block) + South Hub visual culling hysteresis
  const [chunkOrigin, setChunkOrigin] = useState<[number, number]>([0, 0]);
  const [inSouthHub, setInSouthHub] = useState(true);
  useFrame(() => {
    const [px, , pz] = devTelemetryRef.current.playerPos;
    const cx = Math.round(px / 56) * 56;
    const cz = Math.round(pz / 56) * 56;
    if (cx !== chunkOrigin[0] || cz !== chunkOrigin[1]) {
      setChunkOrigin([cx, cz]);
    }
    if (inSouthHub && (pz < -430 || pz > 460 || Math.abs(px) > 460)) setInSouthHub(false);
    else if (!inSouthHub && pz >= -340 && pz <= 360 && Math.abs(px) <= 360) setInSouthHub(true);
  });

  const streamRadius =
    graphics === "low" ? 78 : graphics === "medium" ? 112 : graphics === "high" ? 136 : 160;
  const visibleBuildings = useMemo(
    () =>
      layout.buildings.filter(
        (b) => Math.hypot(b.x - chunkOrigin[0], b.z - chunkOrigin[1]) <= streamRadius
      ),
    [layout.buildings, chunkOrigin, streamRadius]
  );
  const tankBuildings = useMemo(
    () => visibleBuildings.filter((b) => b.hasWaterTank && !b.glbVariant),
    [visibleBuildings]
  );
  const acBuildings = useMemo(
    () => visibleBuildings.filter((b) => b.hasAcUnits && !b.glbVariant),
    [visibleBuildings]
  );
  const bollardCoords = useMemo(() => {
    const pts: Array<[number, number]> = [];
    // Roundabout perimeter bollards (r = 4.6m)
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      pts.push([Math.cos(a) * 4.55, Math.sin(a) * 4.55]);
    }
    // India Gate Kartavya Path walkway bollards
    for (let bx = 10; bx <= 26; bx += 4) {
      pts.push([bx, 78.6], [bx, 89.4]);
    }
    return pts;
  }, []);

  const binCoords = useMemo<Array<[number, number]>>(
    () => [
      [-8.5, -14],
      [8.5, -14],
      [-8.5, 16],
      [8.5, 22],
      [-28, 10.6],
      [14, 10.6],
      [-48, -12],
      [48, -28],
    ],
    []
  );

  // Populate all InstancedMeshes once
  useEffect(() => {
    const dummy = new THREE.Object3D();

    if (lampPoleRef.current && lampArmRef.current && lampHeadRef.current && lampWireRef.current) {
      layout.lightPoles.forEach((lp, idx) => {
        const cos = Math.cos(lp.rotY);
        const sin = Math.sin(lp.rotY);

        dummy.position.set(lp.x, 2.6, lp.z);
        dummy.rotation.set(0, lp.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lp.x + cos * 0.45, 5.12, lp.z - sin * 0.45);
        dummy.rotation.set(0, lp.rotY, 0);
        dummy.updateMatrix();
        lampArmRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lp.x + cos * 0.88, 5.05, lp.z - sin * 0.88);
        dummy.rotation.set(0, lp.rotY, 0);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(lp.x + sin * 20, 4.92, lp.z + cos * 20);
        dummy.quaternion.setFromEuler(new THREE.Euler(Math.PI / 2, lp.rotY, 0, "YXZ"));
        dummy.updateMatrix();
        lampWireRef.current!.setMatrixAt(idx, dummy.matrix);
        dummy.quaternion.identity();
      });
      lampPoleRef.current.instanceMatrix.needsUpdate = true;
      lampArmRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
      lampWireRef.current.instanceMatrix.needsUpdate = true;
    }

    if (tankRef.current && tankStandRef.current) {
      tankBuildings.forEach((b, idx) => {
        const tx = b.x + b.w * 0.2;
        const tz = b.z + b.d * 0.18;
        dummy.position.set(tx, b.h + 0.65, tz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tankStandRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(tx, b.h + 1.55, tz);
        dummy.updateMatrix();
        tankRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      tankRef.current.instanceMatrix.needsUpdate = true;
      tankStandRef.current.instanceMatrix.needsUpdate = true;
    }

    if (acRef.current) {
      acBuildings.forEach((b, idx) => {
        const sin = Math.sin(b.rotY);
        const cos = Math.cos(b.rotY);
        const lx = b.w * 0.26;
        const lz = b.d / 2 + 0.22;
        dummy.position.set(
          b.x + lx * cos + lz * sin,
          Math.min(b.h - 1.6, 5.2),
          b.z - lx * sin + lz * cos
        );
        dummy.rotation.set(0, b.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        acRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      acRef.current.instanceMatrix.needsUpdate = true;
    }

    if (bollardRef.current) {
      bollardCoords.forEach(([x, z], idx) => {
        dummy.position.set(x, 0.36, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bollardRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      bollardRef.current.instanceMatrix.needsUpdate = true;
    }

    if (binGreenRef.current && binBlueRef.current) {
      binCoords.forEach(([x, z], idx) => {
        dummy.position.set(x - 0.3, 0.42, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        binGreenRef.current!.setMatrixAt(idx, dummy.matrix);

        dummy.position.set(x + 0.3, 0.42, z);
        dummy.updateMatrix();
        binBlueRef.current!.setMatrixAt(idx, dummy.matrix);
      });
      binGreenRef.current.instanceMatrix.needsUpdate = true;
      binBlueRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [layout, tankBuildings, acBuildings, bollardCoords, binCoords]);

  const visibleProps = useMemo(
    () =>
      layout.props.filter(
        (p) => Math.hypot(p.x - chunkOrigin[0], p.z - chunkOrigin[1]) <= streamRadius
      ),
    [layout.props, chunkOrigin, streamRadius]
  );
  const visibleTrees = useMemo(
    () =>
      layout.trees.filter(
        (t) => Math.hypot(t.x - chunkOrigin[0], t.z - chunkOrigin[1]) <= streamRadius
      ),
    [layout.trees, chunkOrigin, streamRadius]
  );
  const visibleBougainvilleas = useMemo(
    () =>
      layout.bougainvilleas.filter(
        (bg) => Math.hypot(bg.x - chunkOrigin[0], bg.z - chunkOrigin[1]) <= streamRadius * 0.8
      ),
    [layout.bougainvilleas, chunkOrigin, streamRadius]
  );

  return (
    <group>
      {/* Ground Base & Physics Floor (North wall leaves an 18m Janpath Portal open into Real OSM Connaught Place!) */}
      <RigidBody type="fixed" friction={1.0} restitution={0.05}>
        <CuboidCollider args={[CITY_HALF_SIZE, 1, CITY_HALF_SIZE]} position={[0, -1, 0]} />
        <CuboidCollider args={[(CITY_HALF_SIZE - 9) / 2, 6, 1]} position={[-(CITY_HALF_SIZE + 9) / 2, 3, -CITY_HALF_SIZE]} />
        <CuboidCollider args={[(CITY_HALF_SIZE - 9) / 2, 6, 1]} position={[(CITY_HALF_SIZE + 9) / 2, 3, -CITY_HALF_SIZE]} />
        <CuboidCollider args={[140.5, 6, 1]} position={[-39.5, 3, CITY_HALF_SIZE]} />
        <CuboidCollider args={[28.5, 6, 1]} position={[151.5, 3, CITY_HALF_SIZE]} />
        <CuboidCollider args={[1, 6, CITY_HALF_SIZE]} position={[-CITY_HALF_SIZE, 3, 0]} />
        <CuboidCollider args={[1, 6, CITY_HALF_SIZE]} position={[CITY_HALF_SIZE, 3, 0]} />
      </RigidBody>

      {/* Sidewalk / Earth Ground Under-Plane (pushed cleanly below asphalt to eliminate Z-fighting!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.04, 0]} receiveShadow>
        <planeGeometry args={[CITY_HALF_SIZE * 2, CITY_HALF_SIZE * 2]} />
        <meshStandardMaterial
          map={textures?.sidewalkMap ?? null}
          normalMap={textures?.sidewalkNormal ?? null}
          normalScale={SIDEWALK_NORMAL_SCALE}
          color="#9A948A"
          roughness={isRain ? 0.38 : 0.92}
        />
      </mesh>

      {/* Textured PBR Asphalt Roads (layered cleanly with polygonOffset — ZERO flickering seams!) */}
      {ROAD_COORDS.map((coord) => (
        <React.Fragment key={`road-${coord}`}>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[coord, 0.008, 0]} receiveShadow>
            <planeGeometry args={[ROAD_WIDTH, CITY_HALF_SIZE * 1.8]} />
            <meshStandardMaterial
              map={textures?.asphaltMap ?? null}
              normalMap={textures?.asphaltNormal ?? null}
              normalScale={isRain ? RAIN_ASPHALT_NORMAL_SCALE : ASPHALT_NORMAL_SCALE}
              roughnessMap={
                isRain ? textures?.asphaltRoughness ?? null : textures?.asphaltDryRoughness ?? null
              }
              roughness={isRain ? 0.24 : 0.88}
              metalness={isRain ? 0.22 : 0.02}
              envMapIntensity={isRain ? 1.8 : 0.85}
            />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[0, 0.009, coord]} receiveShadow>
            <planeGeometry args={[ROAD_WIDTH, CITY_HALF_SIZE * 1.8]} />
            <meshStandardMaterial
              map={textures?.asphaltMap ?? null}
              normalMap={textures?.asphaltNormal ?? null}
              normalScale={isRain ? RAIN_ASPHALT_NORMAL_SCALE : ASPHALT_NORMAL_SCALE}
              roughnessMap={
                isRain ? textures?.asphaltRoughness ?? null : textures?.asphaltDryRoughness ?? null
              }
              roughness={isRain ? 0.24 : 0.88}
              metalness={isRain ? 0.22 : 0.02}
              envMapIntensity={isRain ? 1.8 : 0.85}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-1}
            />
          </mesh>
        </React.Fragment>
      ))}

      {/* Flush Dark Asphalt Intersection Junction Pads (25 junctions — clean turning apron, hides crossing lines!) */}
      {ROAD_COORDS.flatMap((ix) =>
        ROAD_COORDS.map((iz) => (
          <mesh
            key={`junc-${ix}-${iz}`}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[ix, 0.013, iz]}
            receiveShadow
          >
            <planeGeometry args={[ROAD_WIDTH + 3.2, ROAD_WIDTH + 3.2]} />
            <meshStandardMaterial
              color="#2A303A"
              roughness={isRain ? 0.18 : 0.88}
              metalness={isRain ? 0.32 : 0.03}
              polygonOffset
              polygonOffsetFactor={-2}
              polygonOffsetUnits={-2}
            />
          </mesh>
        ))
      )}

      {/* Smooth Rounded-Corner Sidewalks & Continuous Painted Yellow-Black Curbs (R = 5.5m, 2 draw calls!) */}
      {roundedBlocks.sidewalks && (
        <mesh geometry={roundedBlocks.sidewalks} receiveShadow>
          <meshStandardMaterial
            map={textures?.sidewalkMap ?? null}
            normalMap={textures?.sidewalkNormal ?? null}
            normalScale={SIDEWALK_NORMAL_SCALE}
            color="#9D968A"
            roughness={isRain ? 0.38 : 0.9}
          />
        </mesh>
      )}
      {/* Sagging Overhead Delhi Utility Wires, Festive Market Bunting & Curbside Contact AO (3 draw calls!) */}
      {inSouthHub && streetAtmo.cables && (
        <lineSegments geometry={streetAtmo.cables}>
          <lineBasicMaterial color="#181C22" transparent opacity={0.82} />
        </lineSegments>
      )}
      {inSouthHub && streetAtmo.bunting && (
        <mesh geometry={streetAtmo.bunting}>
          <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.78} />
        </mesh>
      )}
      {inSouthHub && streetAtmo.curbAo && (
        <mesh geometry={streetAtmo.curbAo}>
          <meshBasicMaterial color="#0A0D12" transparent opacity={0.22} depthWrite={false} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-1} />
        </mesh>
      )}
      {roundedBlocks.curbs && (
        <mesh geometry={roundedBlocks.curbs} receiveShadow castShadow={false}>
          <meshStandardMaterial vertexColors roughness={0.86} />
        </mesh>
      )}

      {/* Authentic Delhi Stop Bars, Lane Direction Arrows, Manholes & Roadside Storm Drains (3 draw calls!) */}
      {roadDetails.paintMarks && (
        <mesh geometry={roadDetails.paintMarks}>
          <meshStandardMaterial color="#E2E8F0" roughness={0.78} polygonOffset polygonOffsetFactor={-4} polygonOffsetUnits={-4} />
        </mesh>
      )}
      {roadDetails.manholes && (
        <mesh geometry={roadDetails.manholes}>
          <meshStandardMaterial color="#3E4754" roughness={0.58} metalness={0.52} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>
      )}
      {roadDetails.drains && (
        <mesh geometry={roadDetails.drains}>
          <meshStandardMaterial color="#1B2129" roughness={0.55} metalness={0.65} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>
      )}

      {/* Physical Rounded-Corner Concrete Curb Colliders (straight edges + 3 chord segments per corner arc!) */}
      <RigidBody type="fixed" colliders={false} friction={0.4} restitution={0.05}>
        {BLOCK_CENTERS.flatMap((bx) =>
          BLOCK_CENTERS.flatMap((bz) => [
            <CuboidCollider key={`c-n-${bx}-${bz}`} args={[BLK_INNER, 0.24, 0.22]} position={[bx, 0.24, bz - BLK_H]} />,
            <CuboidCollider key={`c-s-${bx}-${bz}`} args={[BLK_INNER, 0.24, 0.22]} position={[bx, 0.24, bz + BLK_H]} />,
            <CuboidCollider key={`c-w-${bx}-${bz}`} args={[0.22, 0.24, BLK_INNER]} position={[bx - BLK_H, 0.24, bz]} />,
            <CuboidCollider key={`c-e-${bx}-${bz}`} args={[0.22, 0.24, BLK_INNER]} position={[bx + BLK_H, 0.24, bz]} />,
            ...CORNER_CHORD_SPECS.map((cs, ci) => (
              <CuboidCollider
                key={`c-arc-${bx}-${bz}-${ci}`}
                args={[0.22, 0.24, cs.halfLen]}
                position={[bx + cs.dx, 0.24, bz + cs.dz]}
                rotation={[0, cs.rotY, 0]}
              />
            )),
          ])
        )}
      </RigidBody>

      {/* Street-Side Delhi Shopkeepers & Auto Stand Waiting Commuters (Real Rigged Characters) */}
      {(
        [
          { pos: [-9.2, 0.02, -34] as [number, number, number], ry: 0.4, charId: "babu" as const, mode: "interact" as const },
          { pos: [11.6, 0.02, 19.5] as [number, number, number], ry: -Math.PI / 2, charId: "raju" as const, mode: "idle" as const },
          { pos: [9.0, 0.02, 42] as [number, number, number], ry: -0.6, charId: "vikram" as const, mode: "idle" as const },
        ]
      ).map((npc, idx) => (
        <group key={`street-npc-${idx}`} position={npc.pos} rotation={[0, npc.ry, 0]}>
          <RiggedCharacter mode={npc.mode} characterId={npc.charId} castShadow={castShadows} />
        </group>
      ))}

      {/* 4-Way Zebra Crossings at the 9 Central Intersections (all 4 approaches!) */}
      {CENTRAL_INTERSECTIONS.flatMap(([ix, iz], idx) => [
        <mesh key={`zebra-s-${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[ix, 0.017, iz + ROAD_WIDTH / 2 + 2.2]}>
          <planeGeometry args={[ROAD_WIDTH * 0.85, 2.2]} />
          <meshStandardMaterial map={textures?.zebraMap ?? null} roughness={0.82} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>,
        <mesh key={`zebra-n-${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[ix, 0.017, iz - ROAD_WIDTH / 2 - 2.2]}>
          <planeGeometry args={[ROAD_WIDTH * 0.85, 2.2]} />
          <meshStandardMaterial map={textures?.zebraMap ?? null} roughness={0.82} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>,
        <mesh key={`zebra-e-${idx}`} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[ix + ROAD_WIDTH / 2 + 2.2, 0.017, iz]}>
          <planeGeometry args={[ROAD_WIDTH * 0.85, 2.2]} />
          <meshStandardMaterial map={textures?.zebraMap ?? null} roughness={0.82} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>,
        <mesh key={`zebra-w-${idx}`} rotation={[-Math.PI / 2, 0, Math.PI / 2]} position={[ix - ROAD_WIDTH / 2 - 2.2, 0.017, iz]}>
          <planeGeometry args={[ROAD_WIDTH * 0.85, 2.2]} />
          <meshStandardMaterial map={textures?.zebraMap ?? null} roughness={0.82} polygonOffset polygonOffsetFactor={-3} polygonOffsetUnits={-3} />
        </mesh>,
      ])}

      {/* CONNAUGHT PLACE LANDSCAPED CENTRAL ROUNDABOUT (Replaces primitive red/yellow cone!) */}
      <group position={[0, 0, 0]}>
        <RigidBody type="fixed" colliders={false}>
          <CylinderCollider args={[0.5, 4.4]} position={[0, 0.5, 0]} />
          {/* Carved Agra Sandstone Outer Planter Kerb */}
          <mesh position={[0, 0.21, 0]} receiveShadow>
            <cylinderGeometry args={[4.4, 4.55, 0.42, 28]} />
            <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.86} />
          </mesh>
          {/* Manicured Grass Ring */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.43, 0]} receiveShadow>
            <circleGeometry args={[4.02, 28]} />
            <meshStandardMaterial map={textures?.parkLawnMap ?? null} roughness={0.95} />
          </mesh>
          {/* Shallow Shimmering Fountain Basin */}
          <mesh position={[0, 0.52, 0]} receiveShadow>
            <cylinderGeometry args={[2.15, 2.25, 0.22, 24]} />
            <meshStandardMaterial color="#B9A58D" roughness={0.82} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.64, 0]}>
            <circleGeometry args={[1.9, 24]} />
            <meshStandardMaterial
              color="#3A7C9E"
              roughness={0.1}
              metalness={0.35}
              envMapIntensity={1.6}
            />
          </mesh>
        </RigidBody>
        {/* Real CC0 3-Tier Carved Stone Garden Fountain */}
        <group position={[0, 0.42, 0]}>
          <GlbPropMesh type="stone_fountain" castShadow={false} />
        </group>
        {/* Bougainvillea flowering shrubs at roundabout corners are rendered via GPU-instanced RealisticFoliage */}
        {isNight && (
          <pointLight position={[0, 2.8, 0]} color="#FDE68A" intensity={18} distance={22} />
        )}
      </group>

      {/* PUBLIC PARK: SHANTI VATIKA (Dedicated SW Central Block [-28, 0, 28], 38x38m) */}
      <group position={[-28, 0, 28]}>
        {/* Manicured Grass Lawn */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
          <planeGeometry args={[37.6, 37.6]} />
          <meshStandardMaterial map={textures?.parkLawnMap ?? null} roughness={0.95} />
        </mesh>
        {/* Cross Sandstone Walking Paths + Central Gazebo Plaza */}
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.032, 0]} receiveShadow>
          <planeGeometry args={[37.6, 4.4]} />
          <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.88} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.033, 0]} receiveShadow>
          <planeGeometry args={[4.4, 37.6]} />
          <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.88} />
        </mesh>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.038, 0]} receiveShadow>
          <circleGeometry args={[6.2, 24]} />
          <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.86} />
        </mesh>

        {/* Central White Wooden Park Gazebo */}
        <RigidBody type="fixed" colliders={false}>
          <CylinderCollider args={[2.2, 2.4]} position={[0, 2.2, 0]} />
          <GlbPropMesh type="white_gazebo" castShadow={false} />
        </RigidBody>

        {/* Low Sandstone Park Boundary Wall & Open Gateways (North & East remain passable!) */}
        <RigidBody type="fixed" colliders={false}>
          {[
            [-10.5, 0.4, -18.8, 16.5, 0.8, 0.45],
            [10.5, 0.4, -18.8, 16.5, 0.8, 0.45],
            [0, 0.4, 18.8, 37.6, 0.8, 0.45],
            [-18.8, 0.4, 0, 0.45, 0.8, 37.6],
            [18.8, 0.4, -10.5, 0.45, 0.8, 16.5],
            [18.8, 0.4, 10.5, 0.45, 0.8, 16.5],
          ].map(([wx, wy, wz, ww, wh, wd], i) => (
            <React.Fragment key={`pk-wall-${i}`}>
              <CuboidCollider args={[ww / 2, wh / 2, wd / 2]} position={[wx, wy, wz]} />
              <mesh position={[wx, wy, wz]} castShadow={castShadows} receiveShadow>
                <boxGeometry args={[ww, wh, wd]} />
                <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.88} />
              </mesh>
            </React.Fragment>
          ))}
        </RigidBody>

        {/* Pedestrian Steel Bollards across North & East Park Gateways (people walk between, autos physically blocked!) */}
        <RigidBody type="fixed" colliders={false}>
          {([-1.4, 0, 1.4] as const).map((off) => (
            <React.Fragment key={`pk-bol-${off}`}>
              <CylinderCollider args={[0.42, 0.12]} position={[off, 0.42, -18.8]} />
              <mesh position={[off, 0.42, -18.8]} castShadow={castShadows}>
                <cylinderGeometry args={[0.09, 0.11, 0.84, 10]} />
                <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[off, 0.72, -18.8]}>
                <cylinderGeometry args={[0.095, 0.095, 0.14, 10]} />
                <meshStandardMaterial color="#FACC15" roughness={0.4} />
              </mesh>
              <CylinderCollider args={[0.42, 0.12]} position={[18.8, 0.42, off]} />
              <mesh position={[18.8, 0.42, off]} castShadow={castShadows}>
                <cylinderGeometry args={[0.09, 0.11, 0.84, 10]} />
                <meshStandardMaterial color="#1E293B" roughness={0.45} metalness={0.65} />
              </mesh>
              <mesh position={[18.8, 0.72, off]}>
                <cylinderGeometry args={[0.095, 0.095, 0.14, 10]} />
                <meshStandardMaterial color="#FACC15" roughness={0.4} />
              </mesh>
            </React.Fragment>
          ))}
        </RigidBody>

        {/* Park Benches facing Gazebo */}
        {[
          [0, -4.8, 0],
          [0, 4.8, Math.PI],
          [-4.8, 0, Math.PI / 2],
          [4.8, 0, -Math.PI / 2],
        ].map(([bx, bz, ry], i) => (
          <RigidBody key={`pk-b-${i}`} type="fixed" colliders={false} position={[bx, 0, bz]} rotation={[0, ry, 0]}>
            <CuboidCollider args={[0.9, 0.5, 0.4]} position={[0, 0.5, 0]} />
            <GlbPropMesh type="park_bench" castShadow={false} />
          </RigidBody>
        ))}

        {/* Warm Park Path Bollard Lamps at Night */}
        {isNight && (
          <pointLight position={[0, 3.6, 0]} color="#FDE68A" intensity={22} distance={28} />
        )}
      </group>

      {/* AUTO-RICKSHAW STAND APRON (SE Central Block [10..29, 10..29]) */}
      <group position={[18.5, 0, 20]}>
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.025, 0]} receiveShadow>
          <planeGeometry args={[18, 22]} />
          <meshStandardMaterial map={textures?.sidewalkMap ?? null} color="#8D8B85" roughness={0.9} />
        </mesh>
        {/* Painted Yellow Auto Parking Bay Stripes */}
        {[-5.5, 0, 5.5].map((bz, i) => (
          <mesh key={`bay-${i}`} rotation={[-Math.PI / 2, 0, 0]} position={[-6.7, 0.032, bz]}>
            <planeGeometry args={[3.4, 0.18]} />
            <meshStandardMaterial color="#D8AA28" roughness={0.85} />
          </mesh>
        ))}
        {/* Waiting Bench */}
        <RigidBody type="fixed" colliders={false} position={[-5.2, 0, -9.2]} rotation={[0, Math.PI, 0]}>
          <CuboidCollider args={[0.9, 0.5, 0.4]} position={[0, 0.5, 0]} />
          <GlbPropMesh type="park_bench" castShadow={false} />
        </RigidBody>
      </group>

      {/* Outer Ring Road Bypass with 4 Smooth Curved 90-Degree Corners (R = 26m!) */}
      {[
        [0, -148, 244, ROAD_WIDTH],
        [0, 148, 244, ROAD_WIDTH],
        [-148, 0, ROAD_WIDTH, 244],
        [148, 0, ROAD_WIDTH, 244],
      ].map(([x, z, w, d], idx) => (
        <mesh key={`ring-${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.011, z]} receiveShadow>
          <planeGeometry args={[w, d]} />
          <meshStandardMaterial
            color="#2A2F38"
            roughness={isRain ? 0.22 : 0.88}
            metalness={isRain ? 0.28 : 0.04}
          />
        </mesh>
      ))}
      {outerRingCorners && (
        <mesh geometry={outerRingCorners} receiveShadow>
          <meshStandardMaterial
            color="#2A2F38"
            roughness={isRain ? 0.22 : 0.88}
            metalness={isRain ? 0.28 : 0.04}
          />
        </mesh>
      )}

      {/* Delhi Metro Elevated Viaduct, Station & Blue Line Train */}
      <DelhiMetro castShadows={castShadows} isNight={isNight} />

      {/* Iconic Delhi Landmarks (Connaught Place, India Gate Lawns, IGI Airport, Noida Border) */}
      <DelhiLandmarks castShadows={castShadows} isNight={isNight} />

      {/* Dynamic Chunk-Centered Sodium-Vapor Streetlamp Pools in Night Mode (South City only) */}
      {inSouthHub && isNight && graphics !== "low" && (
        <>
          <pointLight position={[chunkOrigin[0] + 10, 5.4, chunkOrigin[1] - 20]} color="#FDE68A" intensity={22} distance={34} />
          <pointLight position={[chunkOrigin[0] - 10, 5.4, chunkOrigin[1] + 20]} color="#FDE68A" intensity={22} distance={34} />
          <pointLight position={[chunkOrigin[0] + 10, 5.4, chunkOrigin[1] + 24]} color="#FED7AA" intensity={18} distance={30} />
          <pointLight position={[chunkOrigin[0] - 10, 5.4, chunkOrigin[1] - 24]} color="#FED7AA" intensity={18} distance={30} />
        </>
      )}

      {/* CC0 Traffic Signals at the 9 Central Intersections (solid pole collider, synced live!) */}
      {CENTRAL_INTERSECTIONS.slice(0, graphics === "low" ? 4 : 9).map(([ix, iz], idx) => (
        <RigidBody
          key={`sig-${idx}`}
          type="fixed"
          colliders={false}
          position={[ix + ROAD_WIDTH / 2 + 2.2, 0, iz + ROAD_WIDTH / 2 + 2.2]}
        >
          <CylinderCollider args={[2.0, 0.22]} position={[0, 2.0, 0]} />
          <GlbPropMesh type="traffic_light" castShadow={false} />
          <SyncedTrafficLens />
        </RigidBody>
      ))}

      {/* Subtle Rising Steam Wisps above Hero Chai Stalls */}
      {inSouthHub && graphics !== "low" && <ChaiSteamWisps />}

      {/* Speed Breakers (visual strips; smooth suspension impulse handled cleanly in PlayerRickshaw) */}
      {layout.speedBreakers.map((sb) => (
        <mesh
          key={sb.id}
          position={[sb.x, 0.04, sb.z]}
          rotation={[0, sb.rotY, 0]}
          receiveShadow
        >
          <boxGeometry args={[ROAD_WIDTH * 0.9, 0.07, 1.1]} />
          <meshStandardMaterial color="#D4A71F" roughness={0.78} />
        </mesh>
      ))}

      {/* Potholes */}
      {layout.potholes.map((ph) => (
        <mesh key={ph.id} rotation={[-Math.PI / 2, 0, 0]} position={[ph.x, 0.025, ph.z]}>
          <circleGeometry args={[ph.radius, 12]} />
          <meshStandardMaterial color="#12161D" roughness={1} />
        </mesh>
      ))}

      {/* Mud Patches (Low Traction) */}
      {MUD_ZONES.map((m, idx) => (
        <mesh key={`mud-${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[m.x, 0.024, m.z]}>
          <circleGeometry args={[m.r, 14]} />
          <meshStandardMaterial color="#5C3A21" roughness={0.95} />
        </mesh>
      ))}

      {/* Gravel / Construction Zones */}
      {GRAVEL_ZONES.map((g, idx) => (
        <mesh key={`gravel-${idx}`} rotation={[-Math.PI / 2, 0, 0]} position={[g.x, 0.023, g.z]}>
          <planeGeometry args={[g.w, g.d]} />
          <meshStandardMaterial color="#78716C" roughness={1} />
        </mesh>
      ))}

      {/* Flyover Ramp (East Bypass at X=112, Z=-28) */}
      <group position={[112, 0, -28]}>
        <RigidBody type="fixed">
          <mesh position={[0, 1.35, -10]} rotation={[0.25, 0, 0]} receiveShadow castShadow={castShadows}>
            <boxGeometry args={[9, 0.5, 11.5]} />
            <meshStandardMaterial map={textures?.concreteViaductMap ?? null} normalMap={textures?.concreteNormal ?? null} normalScale={CONCRETE_NORMAL_SCALE} color="#7D848F" roughness={0.88} />
          </mesh>
          <mesh position={[0, 2.7, 0]} receiveShadow castShadow={castShadows}>
            <boxGeometry args={[9, 0.5, 9]} />
            <meshStandardMaterial map={textures?.concreteViaductMap ?? null} normalMap={textures?.concreteNormal ?? null} normalScale={CONCRETE_NORMAL_SCALE} color="#646B75" roughness={0.88} />
          </mesh>
          <mesh position={[0, 1.35, 10]} rotation={[-0.25, 0, 0]} receiveShadow castShadow={castShadows}>
            <boxGeometry args={[9, 0.5, 11.5]} />
            <meshStandardMaterial map={textures?.concreteViaductMap ?? null} normalMap={textures?.concreteNormal ?? null} normalScale={CONCRETE_NORMAL_SCALE} color="#7D848F" roughness={0.88} />
          </mesh>
        </RigidBody>
      </group>

      {/* Sleeping Dynamic Road Debris (Cones & Crates) */}
      {[
        [-52, 0.5, -18, "cone"],
        [-54, 0.5, -15, "cone"],
        [52, 0.5, 18, "crate"],
        [6, 0.5, -36, "cone"],
        [-6, 0.5, 36, "crate"],
      ].map(([dx, dy, dz, kind], idx) => (
        <RigidBody
          key={`debris-${idx}`}
          position={[dx as number, dy as number, dz as number]}
          mass={14}
          canSleep
          linearDamping={0.6}
          angularDamping={0.6}
        >
          {kind === "cone" ? (
            <mesh castShadow={castShadows}>
              <coneGeometry args={[0.32, 0.85, 8]} />
              <meshStandardMaterial color="#EA580C" roughness={0.55} />
            </mesh>
          ) : (
            <mesh castShadow={castShadows}>
              <boxGeometry args={[0.8, 0.8, 0.8]} />
              <meshStandardMaterial color="#9A5B25" roughness={0.86} />
            </mesh>
          )}
        </RigidBody>
      ))}

      {/* District-Styled Modular & CC0 Indian Buildings */}
      {visibleBuildings.map((b) => (
        <ModularBuilding
          key={b.id}
          b={b}
          textures={textures}
          isNight={isNight}
          castShadows={castShadows}
        />
      ))}

      {/* Chai Tapris, Kirana Shops, Food Kiosks, Bus Stands, Auto Stand, Railway Station, Parked Vehicles */}
      {visibleProps.map((p, idx) => {
        if (p.kind === "parked_auto") {
          const parkedTypes: GlbVehicleType[] = ["auto", "scooter", "hatchback", "sedan", "erickshaw"];
          const vType = parkedTypes[idx % parkedTypes.length];
          const vSpec = VEHICLE_SPECS[vType];
          const halfW = Math.max(0.4, vSpec.shadowW * 0.48);
          const halfL = Math.max(0.9, vSpec.shadowL * 0.48);
          const halfH = vType === "scooter" ? 0.65 : vType === "sedan" || vType === "hatchback" ? 0.78 : 0.92;
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[halfW, halfH, halfL]} position={[0, halfH, 0]} />
              <GlbVehicleMesh type={vType} isNight={isNight} castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "chai_stall") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
              <GlbPropMesh type="chai_stall_indian" castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "food_kiosk") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
              <GlbPropMesh type="food_kiosk" castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "food_cart") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
              <GlbPropMesh type="food_cart" castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "kirana_shop") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
              <GlbPropMesh type="kirana_shop" castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "bus_stop") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
              <GlbPropMesh type="bus_stand" castShadow={castShadows} />
            </RigidBody>
          );
        }
        if (p.kind === "auto_stand") {
          return (
            <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
              <CuboidCollider args={[p.w / 2, 2.2, p.d / 2]} position={[0, 2.2, 0]} />
              <GlbPropMesh type="auto_stand" castShadow={castShadows} />
              {p.label && (
                <SignBoard
                  text={p.label}
                  bgColor="#FACC15"
                  position={[0, 4.9, p.d / 2 + 0.1]}
                  width={6.8}
                />
              )}
            </RigidBody>
          );
        }
        // New Delhi Railway Station (CC0 GLB!)
        return (
          <RigidBody key={p.id} type="fixed" colliders={false} position={[p.x, 0, p.z]} rotation={[0, p.rotY, 0]}>
            <CuboidCollider args={[p.w / 2, p.h / 2, p.d / 2]} position={[0, p.h / 2, 0]} />
            <GlbPropMesh type="indian_railway_station" castShadow={castShadows} />
            {p.label && (
              <SignBoard
                text={p.label}
                bgColor="#FACC15"
                position={[0, 7.6, p.d / 2 + 0.15]}
                width={9.0}
              />
            )}
          </RigidBody>
        );
      })}

      {/* Lightweight Rapier Trunk Colliders + GPU-Instanced Realistic Branching Indian Vegetation */}
      {visibleTrees.map((t, idx) => (
        <RigidBody key={`tree-col-${idx}`} type="fixed" colliders={false} position={[t.x, 0, t.z]}>
          <CylinderCollider args={[1.6, 0.36 * t.scale]} position={[0, 1.6, 0]} />
        </RigidBody>
      ))}
      <RealisticFoliage
        trees={visibleTrees}
        bougainvilleas={visibleBougainvilleas}
        isNight={isNight}
        graphics={graphics}
        castShadows={castShadows}
      />

      {/* Bilingual Delhi Roadside Hoardings */}
      {layout.hoardings.map((h) => (
        <HoardingBoard key={h.id} h={h} isNight={isNight} castShadows={castShadows} />
      ))}

      {/* Narrow Gali Overhead Electrical Wires & Night String Lights */}
      {/* Overhead Gali Power Wires & Nighttime Bulbs (culled outside South Hub) */}
      {inSouthHub && graphics !== "low" &&
        layout.galiWires.map((w, idx) => (
          <group key={`gw-${idx}`} position={[w.x, w.y, w.z]} rotation={[0, w.rotY, 0]}>
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[0.018, 0.018, w.length, 4]} />
              <meshBasicMaterial color="#1E293B" />
            </mesh>
            {isNight && (
              <mesh position={[0, -0.1, 0]}>
                <sphereGeometry args={[0.1, 6, 6]} />
                <meshBasicMaterial color="#FEF08A" />
              </mesh>
            )}
          </group>
        ))}

      {/* Roadside CC0 Park Benches along Connaught Place Avenues */}
      {graphics !== "low" &&
        [
          [-10.2, -30, Math.PI / 2],
          [10.2, -18, -Math.PI / 2],
          [-10.2, 22, Math.PI / 2],
          [10.2, 34, -Math.PI / 2],
        ].map(([bx, bz, ry], idx) => (
          <RigidBody key={`bench-${idx}`} type="fixed" colliders={false} position={[bx, 0, bz]} rotation={[0, ry, 0]}>
            <CuboidCollider args={[0.9, 0.5, 0.4]} position={[0, 0.5, 0]} />
            <GlbPropMesh type="park_bench" castShadow={castShadows} />
          </RigidBody>
        ))}

      {/* INSTANCED Streetlights (4 draw calls total, hidden cleanly deep inside CP OSM!) */}
      {graphics !== "low" && (
        <>
          <instancedMesh visible={inSouthHub} ref={lampPoleRef} args={[undefined, undefined, layout.lightPoles.length]}>
            <cylinderGeometry args={[0.07, 0.115, 5.2, 8]} />
            <meshStandardMaterial color="#475569" metalness={0.65} roughness={0.38} />
          </instancedMesh>
          <instancedMesh visible={inSouthHub} ref={lampArmRef} args={[undefined, undefined, layout.lightPoles.length]}>
            <boxGeometry args={[1.05, 0.09, 0.2]} />
            <meshStandardMaterial color="#64748B" metalness={0.6} roughness={0.35} />
          </instancedMesh>
          <instancedMesh visible={inSouthHub} ref={lampHeadRef} args={[undefined, undefined, layout.lightPoles.length]}>
            <boxGeometry args={[0.36, 0.06, 0.22]} />
            <meshBasicMaterial color={isNight ? "#FEF08A" : "#E2E8F0"} />
          </instancedMesh>
          <instancedMesh visible={inSouthHub} ref={lampWireRef} args={[undefined, undefined, layout.lightPoles.length]}>
            <cylinderGeometry args={[0.014, 0.014, 40, 4]} />
            <meshBasicMaterial color="#1E293B" />
          </instancedMesh>

          {/* Soft Night Road Pools (only near active chunk inside South Hub!) */}
          {inSouthHub && isNight &&
            layout.lightPoles
              .filter((lp) => Math.hypot(lp.x - chunkOrigin[0], lp.z - chunkOrigin[1]) < 95)
              .map((lp, idx) => (
                <mesh
                  key={`lp-pool-${idx}`}
                  rotation={[-Math.PI / 2, 0, 0]}
                  position={[lp.x + Math.cos(lp.rotY) * 0.9, 0.036, lp.z - Math.sin(lp.rotY) * 0.9]}
                >
                  <planeGeometry args={[9.5, 9.5]} />
                  <meshBasicMaterial
                    map={textures?.lightPoolMap ?? null}
                    color="#FDE68A"
                    transparent
                    opacity={0.42}
                    depthWrite={false}
                    blending={THREE.AdditiveBlending}
                  />
                </mesh>
              ))}
        </>
      )}

      {/* INSTANCED Rooftop Ribbed Sintex Water Tanks & Steel Stands (re-keyed on visibleBuildings so zero floating tanks!) */}
      <instancedMesh key={`tstand-${tankBuildings.length}-${chunkOrigin[0]}-${chunkOrigin[1]}`} ref={tankStandRef} args={[undefined, undefined, Math.max(1, tankBuildings.length)]} visible={tankBuildings.length > 0}>
        <boxGeometry args={[1.45, 0.85, 1.45]} />
        <meshStandardMaterial color="#475569" roughness={0.8} metalness={0.35} />
      </instancedMesh>
      <instancedMesh key={`tank-${tankBuildings.length}-${chunkOrigin[0]}-${chunkOrigin[1]}`} ref={tankRef} args={[undefined, undefined, Math.max(1, tankBuildings.length)]} visible={tankBuildings.length > 0}>
        <cylinderGeometry args={[0.68, 0.68, 1.35, 10]} />
        <meshStandardMaterial color="#111827" roughness={0.52} />
      </instancedMesh>

      {/* INSTANCED Exterior Split AC Condenser Units (1 draw call total!) */}
      <instancedMesh key={`ac-${acBuildings.length}-${chunkOrigin[0]}-${chunkOrigin[1]}`} ref={acRef} args={[undefined, undefined, Math.max(1, acBuildings.length)]} visible={acBuildings.length > 0}>
        <boxGeometry args={[0.92, 0.64, 0.36]} />
        <meshStandardMaterial color="#D6D3CE" roughness={0.72} metalness={0.2} />
      </instancedMesh>

      {/* INSTANCED Steel Bollards (Roundabout + Kartavya Path) */}
      <instancedMesh visible={inSouthHub} ref={bollardRef} args={[undefined, undefined, bollardCoords.length]}>
        <cylinderGeometry args={[0.08, 0.1, 0.72, 8]} />
        <meshStandardMaterial color="#27303C" metalness={0.72} roughness={0.36} />
      </instancedMesh>

      {/* INSTANCED Paired Swachh-Bharat-Style Municipal Waste Bins (2 draw calls!) */}
      <instancedMesh visible={inSouthHub} ref={binGreenRef} args={[undefined, undefined, binCoords.length]}>
        <cylinderGeometry args={[0.2, 0.17, 0.84, 8]} />
        <meshStandardMaterial color="#1E6B3A" roughness={0.68} />
      </instancedMesh>
      <instancedMesh visible={inSouthHub} ref={binBlueRef} args={[undefined, undefined, binCoords.length]}>
        <cylinderGeometry args={[0.2, 0.17, 0.84, 8]} />
        <meshStandardMaterial color="#1E4D8A" roughness={0.68} />
      </instancedMesh>

      {/* Ring Road Concrete Highway Barriers (North wall opens cleanly at Janpath Portal x in [-9..+9]) */}
      {[
        { pos: [-(CITY_HALF_SIZE + 9) / 2, 1.1, -CITY_HALF_SIZE] as [number, number, number], size: [CITY_HALF_SIZE - 9, 2.2, 1.2] as [number, number, number] },
        { pos: [(CITY_HALF_SIZE + 9) / 2, 1.1, -CITY_HALF_SIZE] as [number, number, number], size: [CITY_HALF_SIZE - 9, 2.2, 1.2] as [number, number, number] },
        { pos: [-39.5, 1.1, CITY_HALF_SIZE] as [number, number, number], size: [281, 2.2, 1.2] as [number, number, number] },
        { pos: [151.5, 1.1, CITY_HALF_SIZE] as [number, number, number], size: [57, 2.2, 1.2] as [number, number, number] },
        { pos: [-CITY_HALF_SIZE, 1.1, 0] as [number, number, number], size: [1.2, 2.2, CITY_HALF_SIZE * 2] as [number, number, number] },
        { pos: [CITY_HALF_SIZE, 1.1, 0] as [number, number, number], size: [1.2, 2.2, CITY_HALF_SIZE * 2] as [number, number, number] },
      ].map((wall, idx) => (
        <mesh key={`barrier-${idx}`} position={wall.pos} receiveShadow>
          <boxGeometry args={wall.size} />
          <meshStandardMaterial color="#3A424D" roughness={0.88} metalness={0.08} />
        </mesh>
      ))}

      {/* Connected Real OpenStreetMap Connaught Place District (1:1 metric scale, chunk-streamed!) */}
      <OsmConnaughtPlace timeOfDay={timeOfDay} weather={weather} castShadows={castShadows} />
      <OsmCpTraffic isNight={isNight} />

      {/* Connected Real OpenStreetMap India Gate & Central Vista District (1:1 metric SE of CP!) */}
      <OsmIndiaGate timeOfDay={timeOfDay} weather={weather} castShadows={castShadows} />

      {/* Connected Real OpenStreetMap Old Delhi District (Chandni Chowk / Red Fort / Jama Masjid) */}
      <OsmOldDelhi timeOfDay={timeOfDay} weather={weather} castShadows={castShadows} />

      {/* Phase 8 Real-OSM Outer Districts (Karol Bagh, Rajouri Garden, Hauz Khas) */}
      {OUTER_DISTRICTS.map((cfg) => (
        <OsmOuterDistrict
          key={cfg.id}
          config={cfg}
          timeOfDay={timeOfDay}
          weather={weather}
          castShadows={castShadows}
        />
      ))}

      {/* Distant Delhi Skyline Silhouettes beyond South Ring Road (culled when deep inside CP OSM!) */}
      {inSouthHub && graphics !== "low" &&
        [-190, -135, -75, -15, 45, 105, 165].map((coord, idx) => {
          const h2 = 24 + ((idx + 1) % 3) * 12;
          return (
            <React.Fragment key={`skyline-${idx}`}>
              <group position={[coord, 0, CITY_HALF_SIZE + 26]}>
                <mesh position={[0, h2 / 2, 0]}>
                  <boxGeometry args={[24, h2, 18]} />
                  <meshStandardMaterial
                    map={textures?.commercialFacadeMap ?? null}
                    color="#CFD6DF"
                    roughness={0.82}
                    emissive={isNight ? "#FFFFFF" : "#000000"}
                    emissiveMap={isNight ? textures?.commercialEmissiveMap ?? null : null}
                    emissiveIntensity={isNight ? 0.85 : 0}
                  />
                </mesh>
                <mesh position={[0, h2 + 0.6, 0]}>
                  <boxGeometry args={[25, 1.2, 19]} />
                  <meshStandardMaterial color="#3A424D" roughness={0.9} />
                </mesh>
              </group>
            </React.Fragment>
          );
        })}
    </group>
  );
};
