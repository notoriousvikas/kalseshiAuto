"use client";

import React, { useEffect, useMemo, useRef } from "react";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { getPbrTextures } from "@/game/world/pbrTextures";
import { GlbPropMesh } from "@/game/world/GlbPropMesh";
import { GlbVehicleMesh, GlbVehicleType, VEHICLE_SPECS } from "@/game/vehicles/GlbVehicleMesh";
import { CP_OSM_CENTER } from "./cpMapData";
import type { OsmBuilding, OsmDataset, OsmMetroGate } from "./types";

interface OsmCpArchitectureProps {
  data: OsmDataset;
  isNight: boolean;
  streamCenter: [number, number];
}

interface EdgePlacement {
  x: number;
  z: number;
  rotY: number;
  len: number;
  h: number;
  isColonial: boolean;
  isInnerRing: boolean;
  idx: number;
}

/** Generate crisp heritage black-and-gold CP fascia signboard texture */
function makeSignTex(title: string, subtitle?: string, bg = "#111827", fg = "#F4C420"): THREE.CanvasTexture | null {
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
  if (subtitle) {
    ctx.font = "bold 34px sans-serif";
    ctx.fillText(title, 256, 48, 472);
    ctx.fillStyle = "#F8FAFC";
    ctx.font = "bold 21px sans-serif";
    ctx.fillText(subtitle, 256, 92, 472);
  } else {
    ctx.font = "bold 38px sans-serif";
    ctx.fillText(title, 256, 64, 472);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Compute outward-facing normal for a building footprint edge relative to building centroid */
function getOutwardEdgeNormal(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number
): [number, number] {
  const dx = bx - ax;
  const dz = bz - az;
  const len = Math.hypot(dx, dz) || 1;
  const nx1 = -dz / len;
  const nz1 = dx / len;
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const dot = (mx - cx) * nx1 + (mz - cz) * nz1;
  return dot >= 0 ? [nx1, nz1] : [-nx1, -nz1];
}

/** DMRC-style modern Delhi Metro Entrance Pavilion (glass canopy + steel columns + bilingual banner) */
export const MetroGatePavilion: React.FC<{
  gate: OsmMetroGate;
  bannerTex: THREE.CanvasTexture | null;
  isNight: boolean;
}> = React.memo(({ gate, bannerTex, isNight }) => {
  // Orient canopy outward away from Central Park center
  const yaw = Math.atan2(gate.x - CP_OSM_CENTER[0], gate.z - CP_OSM_CENTER[1]);
  return (
    <RigidBody type="fixed" colliders={false} position={[gate.x, 0, gate.z]} rotation={[0, yaw, 0]}>
      <CuboidCollider args={[1.9, 1.85, 2.3]} position={[0, 1.85, 0]} />
      {/* Granite Entry Plinth */}
      <mesh position={[0, 0.14, 0]} receiveShadow>
        <boxGeometry args={[4.2, 0.28, 5.2]} />
        <meshStandardMaterial color="#64748B" roughness={0.82} />
      </mesh>
      {/* Recessed Dark Escalator Stairwell Enclosure */}
      <mesh position={[0, 1.1, -0.5]}>
        <boxGeometry args={[3.4, 1.8, 3.6]} />
        <meshStandardMaterial color="#1E293B" roughness={0.78} />
      </mesh>
      {/* Glass Side Curtain Panels */}
      {[-1.78, 1.78].map((sx, i) => (
        <mesh key={i} position={[sx, 1.85, -0.1]}>
          <boxGeometry args={[0.08, 2.9, 4.4]} />
          <meshStandardMaterial
            color="#93C5FD"
            transparent
            opacity={0.45}
            roughness={0.14}
            metalness={0.5}
          />
        </mesh>
      ))}
      {/* Brushed Stainless Steel Canopy Columns */}
      {[-1.75, 1.75].map((cx) =>
        [-2.0, 2.0].map((cz) => (
          <mesh key={`${cx}-${cz}`} position={[cx, 1.9, cz]}>
            <cylinderGeometry args={[0.09, 0.1, 3.6, 8]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.82} roughness={0.28} />
          </mesh>
        ))
      )}
      {/* Sloped Translucent Glass-and-Steel Roof Canopy */}
      <mesh position={[0, 3.72, 0]} rotation={[0.05, 0, 0]}>
        <boxGeometry args={[4.5, 0.18, 5.5]} />
        <meshStandardMaterial color="#E2E8F0" metalness={0.62} roughness={0.28} />
      </mesh>
      {/* Iconic DMRC Blue & Yellow Fascia Band */}
      <mesh position={[0, 3.25, 2.26]}>
        <boxGeometry args={[4.42, 0.82, 0.22]} />
        <meshStandardMaterial
          color="#1D4ED8"
          roughness={0.42}
          metalness={0.22}
          emissive={isNight ? "#1E40AF" : "#000000"}
          emissiveIntensity={isNight ? 0.45 : 0}
        />
      </mesh>
      {bannerTex && (
        <mesh position={[0, 3.25, 2.39]}>
          <planeGeometry args={[4.1, 0.7]} />
          <meshBasicMaterial map={bannerTex} />
        </mesh>
      )}
      {isNight && (
        <mesh position={[0, 3.55, 0.3]}>
          <boxGeometry args={[2.8, 0.08, 3.2]} />
          <meshBasicMaterial color="#FEF9C3" />
        </mesh>
      )}
    </RigidBody>
  );
});
MetroGatePavilion.displayName = "MetroGatePavilion";

const CP_HERITAGE_SIGNS: Array<{
  title: string;
  subtitle: string;
  angle: number;
  radius: number;
  bg?: string;
  fg?: string;
}> = [
  { title: "CONNAUGHT PLACE • ब्लॉक A", subtitle: "INNER CIRCLE • RAJIV CHOWK", angle: Math.PI * 0.48, radius: 141 },
  { title: "राजीव चौक बाज़ार • BLOCK B", subtitle: "HERITAGE SHOPPING ARCADE", angle: Math.PI * 0.24, radius: 141 },
  { title: "CONNAUGHT PLACE • ब्लॉक C", subtitle: "BOOK & CAFE COLONNADE", angle: -Math.PI * 0.08, radius: 141 },
  { title: "BLOCK D • इनर सर्कल", subtitle: "APPAREL & SHOWROOMS", angle: -Math.PI * 0.42, radius: 141 },
  { title: "CONNAUGHT PLACE • ब्लॉक E", subtitle: "WEST ARCADE • SHANKAR MKT", angle: -Math.PI * 0.78, radius: 141 },
  { title: "पालिका बाज़ार • PALIKA", subtitle: "UNDERGROUND MARKET • PARK", angle: Math.PI * 0.64, radius: 148, bg: "#0F4C81", fg: "#FACC15" },
  { title: "JANPATH • जनपथ", subtitle: "OUTER CIRCLE ←→ INDIA GATE", angle: Math.PI * 0.5, radius: 334, bg: "#14532D", fg: "#FEF3C7" },
  { title: "BARAKHAMBA RD • बाराखंभा", subtitle: "COMMERCIAL DISTRICT →", angle: Math.PI * 0.16, radius: 338, bg: "#1E293B", fg: "#FACC15" },
];

const HeritageSignPost: React.FC<{
  title: string;
  subtitle: string;
  x: number;
  z: number;
  yaw: number;
  bg?: string;
  fg?: string;
}> = React.memo(({ title, subtitle, x, z, yaw, bg, fg }) => {
  const tex = useMemo(() => makeSignTex(title, subtitle, bg, fg), [title, subtitle, bg, fg]);
  useEffect(() => () => tex?.dispose(), [tex]);
  if (!tex) return null;
  return (
    <group position={[x, 0, z]} rotation={[0, yaw, 0]}>
      <mesh position={[-2.2, 2.3, 0]}>
        <cylinderGeometry args={[0.09, 0.11, 4.6, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[2.2, 2.3, 0]}>
        <cylinderGeometry args={[0.09, 0.11, 4.6, 6]} />
        <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[0, 4.4, 0]}>
        <boxGeometry args={[5.4, 1.38, 0.18]} />
        <meshStandardMaterial color="#111827" roughness={0.65} />
      </mesh>
      <mesh position={[0, 4.4, 0.1]}>
        <planeGeometry args={[5.2, 1.24]} />
        <meshBasicMaterial map={tex} />
      </mesh>
      <mesh position={[0, 4.4, -0.1]} rotation={[0, Math.PI, 0]}>
        <planeGeometry args={[5.2, 1.24]} />
        <meshBasicMaterial map={tex} />
      </mesh>
    </group>
  );
});
HeritageSignPost.displayName = "HeritageSignPost";

export const OsmCpArchitecture: React.FC<OsmCpArchitectureProps> = ({
  data,
  isNight,
  streamCenter,
}) => {
  const textures = useMemo(() => getPbrTextures(), []);

  // Clone RepeatWrapping shopfront texture for colonial ground-floor boutiques
  const shopTex = useMemo(() => {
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
      map: mk(textures.cpShopfrontMap),
      em: mk(textures.cpShopfrontEmissiveMap),
      awningRed: mk(textures.awningStripTex),
      awningTeal: mk(textures.awningTealTex),
    };
  }, [textures]);
  useEffect(() => {
    return () => {
      shopTex?.map?.dispose();
      shopTex?.em?.dispose();
      shopTex?.awningRed?.dispose();
      shopTex?.awningTeal?.dispose();
    };
  }, [shopTex]);

  const rajivBannerTex = useMemo(
    () => makeSignTex("RAJIV CHOWK METRO", "राजीव चौक मेट्रो स्टेशन", "#1D4ED8", "#FACC15"),
    []
  );
  const baraBannerTex = useMemo(
    () => makeSignTex("BARAKHAMBA ROAD", "बाराखंभा रोड मेट्रो", "#1D4ED8", "#FACC15"),
    []
  );
  const sandstoneTexSet = useMemo(() => {
    const src = textures?.sandstoneMap;
    if (!src) return null;
    const mk = (rx: number, ry: number) => {
      const c = src.clone();
      c.wrapS = THREE.RepeatWrapping;
      c.wrapT = THREE.RepeatWrapping;
      c.repeat.set(rx, ry);
      c.needsUpdate = true;
      return c;
    };
    return {
      ring: mk(20, 2),
      plaza: mk(6, 6),
      radial: mk(36, 1),
    };
  }, [textures]);
  useEffect(() => {
    return () => {
      rajivBannerTex?.dispose();
      baraBannerTex?.dispose();
      sandstoneTexSet?.ring.dispose();
      sandstoneTexSet?.plaza.dispose();
      sandstoneTexSet?.radial.dispose();
    };
  }, [rajivBannerTex, baraBannerTex, sandstoneTexSet]);

  // Precompute all colonial colonnade edges, columns, rooftops, streetlights & Central Park bollards ONCE!
  const archData = useMemo(() => {
    const colPositions: Array<{ x: number; z: number; h: number }> = [];
    const fasciaEdges: EdgePlacement[] = [];
    const parapetEdges: EdgePlacement[] = [];
    const shopEdges: EdgePlacement[] = [];
    const awningRedEdges: EdgePlacement[] = [];
    const awningTealEdges: EdgePlacement[] = [];
    const tanks: Array<{ x: number; y: number; z: number }> = [];
    const acs: Array<{ x: number; y: number; z: number; rotY: number }> = [];
    const mumties: Array<{ x: number; y: number; z: number }> = [];

    let eIdx = 0;
    for (const b of data.buildings as OsmBuilding[]) {
      const distC = Math.hypot(b.cx - CP_OSM_CENTER[0], b.cz - CP_OSM_CENTER[1]);
      const isCol = b.style === "cp_colonial";
      const isInner = distC < 215;

      // Rooftop Sintex tanks & staircase mumties on every building > 7m
      if (b.height >= 7) {
        tanks.push({ x: b.cx + (b.id.charCodeAt(0) % 5) - 2, y: b.height + 0.72, z: b.cz + (b.id.charCodeAt(1) % 5) - 2 });
        if (b.style !== "cp_modern_tower" && eIdx % 2 === 0) {
          mumties.push({ x: b.cx - 2.2, y: b.height + 1.05, z: b.cz - 1.6 });
        }
      }

      const n = b.pts.length;
      for (let i = 0; i < n; i++) {
        const [ax, az] = b.pts[i];
        const [bx, bz] = b.pts[(i + 1) % n];
        const segLen = Math.hypot(bx - ax, bz - az);
        if (segLen < 5.5) continue;

        const wx0 = b.cx + ax;
        const wz0 = b.cz + az;
        const wx1 = b.cx + bx;
        const wz1 = b.cz + bz;
        const [nx, nz] = getOutwardEdgeNormal(wx0, wz0, wx1, wz1, b.cx, b.cz);
        const mx = (wx0 + wx1) / 2;
        const mz = (wz0 + wz1) / 2;
        const rotY = Math.atan2(nx, nz);

        // Rooftop parapet trim on major visible edges
        if (segLen >= 9) {
          parapetEdges.push({
            x: mx + nx * 0.14,
            z: mz + nz * 0.14,
            rotY,
            len: segLen,
            h: b.height,
            isColonial: isCol,
            isInnerRing: isInner,
            idx: eIdx,
          });
        }

        // AC condensers on select upper facades
        if (segLen >= 10 && eIdx % 3 === 0) {
          acs.push({
            x: mx + nx * 0.25,
            y: Math.min(b.height - 1.8, 6.2),
            z: mz + nz * 0.25,
            rotY,
          });
        }

        // Georgian Colonial Colonnade Arcade (columns, black-gold fascia, awnings, boutiques!)
        if (isCol && segLen >= 7.0) {
          // Place colonnade columns along the outer facade
          const colCount = Math.min(8, Math.max(2, Math.floor(segLen / 6.6) + 1));
          for (let ci = 0; ci < colCount; ci++) {
            const t = colCount === 1 ? 0.5 : 0.08 + (ci / (colCount - 1)) * 0.84;
            const px = wx0 + (wx1 - wx0) * t + nx * 0.65;
            const pz = wz0 + (wz1 - wz0) * t + nz * 0.65;
            colPositions.push({ x: px, z: pz, h: Math.min(4.2, b.height * 0.4) });
          }

          fasciaEdges.push({
            x: mx + nx * 0.72,
            z: mz + nz * 0.72,
            rotY,
            len: segLen * 0.96,
            h: b.height,
            isColonial: true,
            isInnerRing: isInner,
            idx: eIdx,
          });

          shopEdges.push({
            x: mx + nx * 0.12,
            z: mz + nz * 0.12,
            rotY,
            len: Math.min(segLen * 0.86, 18),
            h: b.height,
            isColonial: true,
            isInnerRing: isInner,
            idx: eIdx,
          });

          if (eIdx % 2 === 0) {
            awningRedEdges.push({
              x: mx + nx * 0.95,
              z: mz + nz * 0.95,
              rotY,
              len: Math.min(segLen * 0.78, 12),
              h: b.height,
              isColonial: true,
              isInnerRing: isInner,
              idx: eIdx,
            });
          } else {
            awningTealEdges.push({
              x: mx + nx * 0.95,
              z: mz + nz * 0.95,
              rotY,
              len: Math.min(segLen * 0.78, 12),
              h: b.height,
              isColonial: true,
              isInnerRing: isInner,
              idx: eIdx,
            });
          }
        }
        eIdx++;
      }
    }

    // Streetlights spaced cleanly along real OSM Inner Circle & Outer Circle curbs (zero lane obstruction!)
    const lightPoles: Array<{ x: number; z: number; rotY: number }> = [];
    const samplePoles = (pts: [number, number][], offsetOut: number, stride: number) => {
      for (let i = 0; i < pts.length; i += stride) {
        const [px, pz] = pts[i];
        const rx = px - CP_OSM_CENTER[0];
        const rz = pz - CP_OSM_CENTER[1];
        const rLen = Math.hypot(rx, rz) || 1;
        const ux = rx / rLen;
        const uz = rz / rLen;
        lightPoles.push({
          x: px + ux * offsetOut,
          z: pz + uz * offsetOut,
          rotY: Math.atan2(-ux, -uz), // arm faces inward toward carriageway
        });
      }
    };
    samplePoles(data.trafficLoops.innerCircle?.pts ?? [], -8.8, 3);
    samplePoles(data.trafficLoops.outerCircle?.pts ?? [], 9.2, 4);

    // Central Park perimeter heritage steel bollards (r = 113m around Central Park)
    const bollards: Array<[number, number]> = [];
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      bollards.push([CP_OSM_CENTER[0] + Math.cos(a) * 112, CP_OSM_CENTER[1] + Math.sin(a) * 112]);
    }

    // Municipal waste bins paired around Inner Circle sidewalk
    const bins: Array<[number, number]> = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.12;
      bins.push([CP_OSM_CENTER[0] + Math.cos(a) * 138.5, CP_OSM_CENTER[1] + Math.sin(a) * 138.5]);
    }

    return {
      colPositions,
      fasciaEdges,
      parapetEdges,
      shopEdges,
      awningRedEdges,
      awningTealEdges,
      tanks,
      acs,
      mumties,
      lightPoles,
      bollards,
      bins,
    };
  }, [data]);

  // Refs for all GPU InstancedMeshes
  const colShaftRef = useRef<THREE.InstancedMesh>(null);
  const colPlinthRef = useRef<THREE.InstancedMesh>(null);
  const colCapRef = useRef<THREE.InstancedMesh>(null);
  const fasciaRef = useRef<THREE.InstancedMesh>(null);
  const parapetRef = useRef<THREE.InstancedMesh>(null);
  const shopRef = useRef<THREE.InstancedMesh>(null);
  const awnRedRef = useRef<THREE.InstancedMesh>(null);
  const awnTealRef = useRef<THREE.InstancedMesh>(null);
  const tankRef = useRef<THREE.InstancedMesh>(null);
  const acRef = useRef<THREE.InstancedMesh>(null);
  const mumtyRef = useRef<THREE.InstancedMesh>(null);
  const lampPoleRef = useRef<THREE.InstancedMesh>(null);
  const lampArmRef = useRef<THREE.InstancedMesh>(null);
  const lampHeadRef = useRef<THREE.InstancedMesh>(null);
  const bollardRef = useRef<THREE.InstancedMesh>(null);
  const binGreenRef = useRef<THREE.InstancedMesh>(null);
  const binBlueRef = useRef<THREE.InstancedMesh>(null);

  useEffect(() => {
    const dummy = new THREE.Object3D();

    if (colShaftRef.current && colPlinthRef.current && colCapRef.current) {
      archData.colPositions.forEach((c, i) => {
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.position.set(c.x, 0.28, c.z);
        dummy.updateMatrix();
        colPlinthRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(c.x, 0.56 + (c.h - 0.84) / 2, c.z);
        dummy.scale.set(1, (c.h - 0.84) / 3.2, 1);
        dummy.updateMatrix();
        colShaftRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.scale.set(1, 1, 1);
        dummy.position.set(c.x, c.h - 0.14, c.z);
        dummy.updateMatrix();
        colCapRef.current!.setMatrixAt(i, dummy.matrix);
      });
      colPlinthRef.current.instanceMatrix.needsUpdate = true;
      colShaftRef.current.instanceMatrix.needsUpdate = true;
      colCapRef.current.instanceMatrix.needsUpdate = true;
    }

    if (fasciaRef.current) {
      archData.fasciaEdges.forEach((e, i) => {
        dummy.position.set(e.x, 4.55, e.z);
        dummy.rotation.set(0, e.rotY, 0);
        dummy.scale.set(e.len, 1, 1);
        dummy.updateMatrix();
        fasciaRef.current!.setMatrixAt(i, dummy.matrix);
      });
      fasciaRef.current.instanceMatrix.needsUpdate = true;
    }

    if (parapetRef.current) {
      archData.parapetEdges.forEach((e, i) => {
        dummy.position.set(e.x, e.h + 0.25, e.z);
        dummy.rotation.set(0, e.rotY, 0);
        dummy.scale.set(e.len + 0.3, 1, 1);
        dummy.updateMatrix();
        parapetRef.current!.setMatrixAt(i, dummy.matrix);
      });
      parapetRef.current.instanceMatrix.needsUpdate = true;
    }

    if (shopRef.current) {
      archData.shopEdges.forEach((e, i) => {
        dummy.position.set(e.x, 1.85, e.z);
        dummy.rotation.set(0, e.rotY, 0);
        dummy.scale.set(e.len, 1, 1);
        dummy.updateMatrix();
        shopRef.current!.setMatrixAt(i, dummy.matrix);
      });
      shopRef.current.instanceMatrix.needsUpdate = true;
    }

    if (awnRedRef.current) {
      dummy.rotation.order = "YXZ";
      archData.awningRedEdges.forEach((e, i) => {
        dummy.position.set(e.x, 3.42, e.z);
        dummy.rotation.set(0.36, e.rotY, 0);
        dummy.scale.set(e.len, 1, 1);
        dummy.updateMatrix();
        awnRedRef.current!.setMatrixAt(i, dummy.matrix);
      });
      awnRedRef.current.instanceMatrix.needsUpdate = true;
    }

    if (awnTealRef.current) {
      dummy.rotation.order = "YXZ";
      archData.awningTealEdges.forEach((e, i) => {
        dummy.position.set(e.x, 3.42, e.z);
        dummy.rotation.set(0.36, e.rotY, 0);
        dummy.scale.set(e.len, 1, 1);
        dummy.updateMatrix();
        awnTealRef.current!.setMatrixAt(i, dummy.matrix);
      });
      awnTealRef.current.instanceMatrix.needsUpdate = true;
      dummy.rotation.order = "XYZ";
    }

    if (tankRef.current) {
      archData.tanks.forEach((t, i) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        tankRef.current!.setMatrixAt(i, dummy.matrix);
      });
      tankRef.current.instanceMatrix.needsUpdate = true;
    }

    if (acRef.current) {
      archData.acs.forEach((a, i) => {
        dummy.position.set(a.x, a.y, a.z);
        dummy.rotation.set(0, a.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        acRef.current!.setMatrixAt(i, dummy.matrix);
      });
      acRef.current.instanceMatrix.needsUpdate = true;
    }

    if (mumtyRef.current) {
      archData.mumties.forEach((m, i) => {
        dummy.position.set(m.x, m.y, m.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        mumtyRef.current!.setMatrixAt(i, dummy.matrix);
      });
      mumtyRef.current.instanceMatrix.needsUpdate = true;
    }

    if (lampPoleRef.current && lampArmRef.current && lampHeadRef.current) {
      archData.lightPoles.forEach((lp, i) => {
        const s = Math.sin(lp.rotY);
        const c = Math.cos(lp.rotY);
        dummy.position.set(lp.x, 3.0, lp.z);
        dummy.rotation.set(0, lp.rotY, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lp.x + s * 0.65, 5.9, lp.z + c * 0.65);
        dummy.updateMatrix();
        lampArmRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(lp.x + s * 1.15, 5.82, lp.z + c * 1.15);
        dummy.updateMatrix();
        lampHeadRef.current!.setMatrixAt(i, dummy.matrix);
      });
      lampPoleRef.current.instanceMatrix.needsUpdate = true;
      lampArmRef.current.instanceMatrix.needsUpdate = true;
      lampHeadRef.current.instanceMatrix.needsUpdate = true;
    }

    if (bollardRef.current) {
      archData.bollards.forEach(([x, z], i) => {
        dummy.position.set(x, 0.36, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bollardRef.current!.setMatrixAt(i, dummy.matrix);
      });
      bollardRef.current.instanceMatrix.needsUpdate = true;
    }

    if (binGreenRef.current && binBlueRef.current) {
      archData.bins.forEach(([x, z], i) => {
        dummy.position.set(x - 0.3, 0.42, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        binGreenRef.current!.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x + 0.3, 0.42, z);
        dummy.updateMatrix();
        binBlueRef.current!.setMatrixAt(i, dummy.matrix);
      });
      binGreenRef.current.instanceMatrix.needsUpdate = true;
      binBlueRef.current.instanceMatrix.needsUpdate = true;
    }
  }, [archData]);

  // Curated authentic Delhi sidewalk props around Inner Circle & Palika Park (clear of road lanes!)
  const cpVendors: Array<{ id: string; prop: "chai_stall_indian" | "food_kiosk" | "food_cart" | "park_bench"; x: number; z: number; rotY: number }> = [
    { id: "cp-chai-s", prop: "chai_stall_indian", x: -4.5, z: -437.5, rotY: Math.PI },
    { id: "cp-kiosk-e", prop: "food_kiosk", x: 152, z: -572, rotY: -Math.PI / 2 },
    { id: "cp-cart-palika", prop: "food_cart", x: -34, z: -362, rotY: 0.4 },
    { id: "cp-bench-1", prop: "park_bench", x: 4.5, z: -472, rotY: 0 },
    { id: "cp-bench-2", prop: "park_bench", x: 24, z: -470, rotY: -0.2 },
    { id: "cp-bench-3", prop: "park_bench", x: -16, z: -472, rotY: 0.2 },
    { id: "cp-bench-4", prop: "park_bench", x: 122, z: -580, rotY: Math.PI / 2 },
    { id: "cp-bench-5", prop: "park_bench", x: -98, z: -580, rotY: -Math.PI / 2 },
  ];

  // Empty parked vehicles along Inner Circle & Outer Circle sidewalks (hasDriver={false}!)
  const parkedVehicles: Array<{ id: string; kind: GlbVehicleType; x: number; z: number; rotY: number }> = [
    { id: "cp-pk-auto-1", kind: "auto", x: 26, z: -437, rotY: Math.PI / 2 },
    { id: "cp-pk-scoot-1", kind: "scooter", x: 34, z: -437, rotY: Math.PI / 2 + 0.15 },
    { id: "cp-pk-sedan-1", kind: "sedan", x: -38, z: -436, rotY: -Math.PI * 0.42 },
    { id: "cp-pk-hatch-1", kind: "hatchback", x: 146, z: -552, rotY: 0 },
    { id: "cp-pk-auto-2", kind: "auto", x: 8, z: -242, rotY: Math.PI / 2 },
    { id: "cp-pk-scoot-2", kind: "scooter", x: -18, z: -242, rotY: Math.PI * 0.56 },
  ];

  return (
    <group>
      {/* Central Park Agra-Sandstone Circular Promenade & Radial Flagpole Paths (properly tiled UVs!) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CP_OSM_CENTER[0], 0.048, CP_OSM_CENTER[1]]} receiveShadow>
        <ringGeometry args={[103, 111, 48]} />
        <meshStandardMaterial map={sandstoneTexSet?.ring ?? textures?.sandstoneMap ?? null} roughness={0.88} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[CP_OSM_CENTER[0], 0.052, CP_OSM_CENTER[1]]} receiveShadow>
        <circleGeometry args={[24, 32]} />
        <meshStandardMaterial map={sandstoneTexSet?.plaza ?? textures?.sandstoneMap ?? null} roughness={0.88} />
      </mesh>
      {[0, 1, 2, 3].map((k) => (
        <mesh
          key={`cp-path-${k}`}
          rotation={[-Math.PI / 2, 0, (k * Math.PI) / 4]}
          position={[CP_OSM_CENTER[0], 0.05, CP_OSM_CENTER[1]]}
          receiveShadow
        >
          <planeGeometry args={[214, 5.2]} />
          <meshStandardMaterial map={sandstoneTexSet?.radial ?? textures?.sandstoneMap ?? null} roughness={0.88} />
        </mesh>
      ))}

      {/* Georgian Colonial Tuscan Columns (3 InstancedMesh draw calls for all 57 curved CP blocks!) */}
      <instancedMesh ref={colPlinthRef} args={[undefined, undefined, archData.colPositions.length]} frustumCulled={false}>
        <boxGeometry args={[0.74, 0.56, 0.74]} />
        <meshStandardMaterial color="#DBD3C2" roughness={0.8} />
      </instancedMesh>
      <instancedMesh ref={colShaftRef} args={[undefined, undefined, archData.colPositions.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.25, 0.3, 3.2, 10]} />
        <meshStandardMaterial color="#F3EEE4" roughness={0.74} />
      </instancedMesh>
      <instancedMesh ref={colCapRef} args={[undefined, undefined, archData.colPositions.length]} frustumCulled={false}>
        <boxGeometry args={[0.8, 0.28, 0.8]} />
        <meshStandardMaterial color="#DBD3C2" roughness={0.8} />
      </instancedMesh>

      {/* Black-and-Gold CP Fascia Band & Rooftop Parapet Coping (2 draw calls!) */}
      <instancedMesh ref={fasciaRef} args={[undefined, undefined, archData.fasciaEdges.length]} frustumCulled={false}>
        <boxGeometry args={[1, 0.88, 0.55]} />
        <meshStandardMaterial color="#1B2430" roughness={0.62} />
      </instancedMesh>
      <instancedMesh ref={parapetRef} args={[undefined, undefined, archData.parapetEdges.length]} frustumCulled={false}>
        <boxGeometry args={[1, 0.52, 0.55]} />
        <meshStandardMaterial color="#DED7C8" roughness={0.86} />
      </instancedMesh>

      {/* Ground-Floor Illuminated Boutique Shopfronts & Striped Awnings (3 draw calls!) */}
      <instancedMesh ref={shopRef} args={[undefined, undefined, archData.shopEdges.length]} frustumCulled={false}>
        <boxGeometry args={[1, 2.75, 0.16]} />
        <meshStandardMaterial
          map={shopTex?.map ?? null}
          emissive={isNight ? "#FFFFFF" : "#000000"}
          emissiveMap={isNight ? shopTex?.em ?? null : null}
          emissiveIntensity={isNight ? 1.25 : 0}
          roughness={0.26}
          metalness={0.3}
        />
      </instancedMesh>
      <instancedMesh ref={awnRedRef} args={[undefined, undefined, archData.awningRedEdges.length]} frustumCulled={false}>
        <boxGeometry args={[1, 0.08, 1.55]} />
        <meshStandardMaterial map={shopTex?.awningRed ?? null} roughness={0.85} />
      </instancedMesh>
      <instancedMesh ref={awnTealRef} args={[undefined, undefined, archData.awningTealEdges.length]} frustumCulled={false}>
        <boxGeometry args={[1, 0.08, 1.55]} />
        <meshStandardMaterial map={shopTex?.awningTeal ?? null} roughness={0.85} />
      </instancedMesh>

      {/* Rooftop Ribbed Sintex Water Tanks, Staircase Mumties & Split AC Condensers (3 draw calls!) */}
      <instancedMesh ref={tankRef} args={[undefined, undefined, archData.tanks.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.72, 0.72, 1.4, 10]} />
        <meshStandardMaterial color="#111827" roughness={0.55} />
      </instancedMesh>
      <instancedMesh ref={mumtyRef} args={[undefined, undefined, archData.mumties.length]} frustumCulled={false}>
        <boxGeometry args={[2.8, 2.1, 2.6]} />
        <meshStandardMaterial color="#D6CFC2" roughness={0.86} />
      </instancedMesh>
      <instancedMesh ref={acRef} args={[undefined, undefined, archData.acs.length]} frustumCulled={false}>
        <boxGeometry args={[0.92, 0.64, 0.36]} />
        <meshStandardMaterial color="#D6D3CE" roughness={0.72} metalness={0.2} />
      </instancedMesh>

      {/* Curved Inner & Outer Circle Streetlights + Night Pools */}
      <instancedMesh ref={lampPoleRef} args={[undefined, undefined, archData.lightPoles.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.07, 0.11, 6.0, 8]} />
        <meshStandardMaterial color="#334155" metalness={0.68} roughness={0.38} />
      </instancedMesh>
      <instancedMesh ref={lampArmRef} args={[undefined, undefined, archData.lightPoles.length]} frustumCulled={false}>
        <boxGeometry args={[0.16, 0.1, 1.25]} />
        <meshStandardMaterial color="#475569" metalness={0.6} roughness={0.36} />
      </instancedMesh>
      <instancedMesh ref={lampHeadRef} args={[undefined, undefined, archData.lightPoles.length]} frustumCulled={false}>
        <boxGeometry args={[0.28, 0.08, 0.42]} />
        <meshBasicMaterial color={isNight ? "#FEF08A" : "#E2E8F0"} />
      </instancedMesh>
      {isNight &&
        archData.lightPoles
          .filter((lp) => Math.hypot(lp.x - streamCenter[0], lp.z - streamCenter[1]) < 160)
          .slice(0, 18)
          .map((lp, idx) => (
            <mesh
              key={`cp-lp-${idx}`}
              rotation={[-Math.PI / 2, 0, 0]}
              position={[lp.x + Math.sin(lp.rotY) * 1.4, 0.044, lp.z + Math.cos(lp.rotY) * 1.4]}
            >
              <planeGeometry args={[12, 12]} />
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

      {/* Central Park Perimeter Bollards & Municipal Bins */}
      <instancedMesh ref={bollardRef} args={[undefined, undefined, archData.bollards.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.08, 0.1, 0.72, 8]} />
        <meshStandardMaterial color="#27303C" metalness={0.72} roughness={0.36} />
      </instancedMesh>
      <instancedMesh ref={binGreenRef} args={[undefined, undefined, archData.bins.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.2, 0.17, 0.84, 8]} />
        <meshStandardMaterial color="#1E6B3A" roughness={0.68} />
      </instancedMesh>
      <instancedMesh ref={binBlueRef} args={[undefined, undefined, archData.bins.length]} frustumCulled={false}>
        <cylinderGeometry args={[0.2, 0.17, 0.84, 8]} />
        <meshStandardMaterial color="#1E4D8A" roughness={0.68} />
      </instancedMesh>

      {/* Heritage Bilingual Connaught Place Block Signboards */}
      {CP_HERITAGE_SIGNS.map((s) => {
        const sx = CP_OSM_CENTER[0] + Math.cos(s.angle) * s.radius;
        const sz = CP_OSM_CENTER[1] + Math.sin(s.angle) * s.radius;
        if (Math.hypot(sx - streamCenter[0], sz - streamCenter[1]) > 340) return null;
        return (
          <HeritageSignPost
            key={s.title}
            title={s.title}
            subtitle={s.subtitle}
            x={sx}
            z={sz}
            yaw={Math.atan2(CP_OSM_CENTER[0] - sx, CP_OSM_CENTER[1] - sz)}
            bg={s.bg}
            fg={s.fg}
          />
        );
      })}

      {/* Upgraded DMRC-Style Glass-and-Steel Metro Gate Pavilions (14 real OSM gates!) */}
      {data.metroGates.map((mg) => {
        if (Math.hypot(mg.x - streamCenter[0], mg.z - streamCenter[1]) > 280) return null;
        const isBara = mg.name.toLowerCase().includes("barakhamb");
        return (
          <MetroGatePavilion
            key={mg.id}
            gate={mg}
            bannerTex={isBara ? baraBannerTex : rajivBannerTex}
            isNight={isNight}
          />
        );
      })}

      {/* Sidewalk Chai Tapris, Food Kiosks, Carts & Park Benches */}
      {cpVendors.map((v) => {
        if (Math.hypot(v.x - streamCenter[0], v.z - streamCenter[1]) > 260) return null;
        const isBench = v.prop === "park_bench";
        return (
          <RigidBody key={v.id} type="fixed" colliders={false} position={[v.x, 0, v.z]} rotation={[0, v.rotY, 0]}>
            <CuboidCollider args={isBench ? [0.9, 0.5, 0.4] : [1.35, 1.35, 1.1]} position={[0, isBench ? 0.5 : 1.35, 0]} />
            <GlbPropMesh type={v.prop} castShadow={false} />
          </RigidBody>
        );
      })}

      {/* Empty Parked Vehicles along CP Inner & Outer Circle Sidewalks (hasDriver={false}!) */}
      {parkedVehicles.map((pv) => {
        if (Math.hypot(pv.x - streamCenter[0], pv.z - streamCenter[1]) > 240) return null;
        const sp = VEHICLE_SPECS[pv.kind];
        const hw = Math.max(0.4, sp.shadowW * 0.48);
        const hl = Math.max(0.9, sp.shadowL * 0.48);
        const hh = pv.kind === "scooter" ? 0.65 : pv.kind === "auto" ? 0.92 : 0.76;
        return (
          <RigidBody key={pv.id} type="fixed" colliders={false} position={[pv.x, 0, pv.z]} rotation={[0, pv.rotY, 0]}>
            <CuboidCollider args={[hw, hh, hl]} position={[0, hh, 0]} />
            <GlbVehicleMesh type={pv.kind} isNight={isNight} castShadow={false} hasDriver={false} />
          </RigidBody>
        );
      })}
    </group>
  );
};
