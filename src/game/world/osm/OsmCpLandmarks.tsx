"use client";

import React, { useEffect, useMemo } from "react";
import { CuboidCollider, CylinderCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { getPbrTextures } from "@/game/world/pbrTextures";
import { CP_OSM_CENTER } from "./cpMapData";
import type { OsmDataset } from "./types";

interface OsmCpLandmarksProps {
  data: OsmDataset;
  isNight: boolean;
  streamCenter: [number, number];
}

function makeLandmarkTex(
  title: string,
  subtitle: string,
  bg: string,
  fg: string,
  border?: string
): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = border ?? fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);
  ctx.fillStyle = fg;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "bold 34px sans-serif";
  ctx.fillText(title, 256, 48, 472);
  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 21px sans-serif";
  ctx.fillText(subtitle, 256, 92, 472);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const NAMED_PLAQUES: Array<{
  name: string;
  label: string;
  sub: string;
  bg: string;
  fg: string;
  crown?: string;
}> = [
  { name: "Gopaldas Bhawan", label: "GOPALDAS BHAWAN", sub: "गोपालदास भवन • BARAKHAMBA RD", bg: "#0F172A", fg: "#38BDF8", crown: "#38BDF8" },
  { name: "Barakhamba Road Fire Station", label: "DELHI FIRE SERVICE", sub: "बाराखंभा फायर स्टेशन", bg: "#7F1D1D", fg: "#FEF08A", crown: "#DC2626" },
  { name: "Connaught House", label: "CONNAUGHT HOUSE", sub: "कनॉट हाउस • HERITAGE BLOCK", bg: "#1E293B", fg: "#FACC15" },
  { name: "Saraswati Bhawan", label: "SARASWATI BHAWAN", sub: "सरस्वती भवन", bg: "#1E293B", fg: "#FACC15" },
  { name: "Speedbird House", label: "SPEEDBIRD HOUSE", sub: "स्पीडबर्ड हाउस • MIDDLE CIRCLE", bg: "#1E293B", fg: "#FACC15" },
  { name: "Yogeshwar Building", label: "YOGESHWAR BUILDING", sub: "योगेश्वर बिल्डिंग", bg: "#1E293B", fg: "#FACC15" },
  { name: "Phelps Building", label: "PHELPS BUILDING", sub: "फेल्प्स बिल्डिंग • WEST BLOCK", bg: "#1E293B", fg: "#FACC15" },
];

/** Rooftop illuminated heritage/corporate landmark plaque mounted onto a real OSM building */
const BuildingLandmarkCrown: React.FC<{
  cx: number;
  cz: number;
  height: number;
  label: string;
  sub: string;
  bg: string;
  fg: string;
  crown?: string;
  isNight: boolean;
}> = React.memo(({ cx, cz, height, label, sub, bg, fg, crown, isNight }) => {
  const tex = useMemo(() => makeLandmarkTex(label, sub, bg, fg), [label, sub, bg, fg]);
  useEffect(() => () => tex?.dispose(), [tex]);
  const yaw = Math.atan2(CP_OSM_CENTER[0] - cx, CP_OSM_CENTER[1] - cz);
  return (
    <group position={[cx, height, cz]} rotation={[0, yaw, 0]}>
      {crown && (
        <mesh position={[0, 1.1, 0]}>
          <boxGeometry args={[12.5, 2.2, 8.5]} />
          <meshStandardMaterial
            color={crown}
            roughness={0.35}
            metalness={0.45}
            emissive={isNight ? crown : "#000000"}
            emissiveIntensity={isNight ? 0.55 : 0}
          />
        </mesh>
      )}
      <mesh position={[0, crown ? 3.2 : 1.8, 0]}>
        <boxGeometry args={[11.6, 2.4, 0.35]} />
        <meshStandardMaterial color={bg} roughness={0.6} />
      </mesh>
      {tex && (
        <>
          <mesh position={[0, crown ? 3.2 : 1.8, 0.22]}>
            <planeGeometry args={[11.2, 2.15]} />
            <meshBasicMaterial map={tex} />
          </mesh>
          <mesh position={[0, crown ? 3.2 : 1.8, -0.22]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[11.2, 2.15]} />
            <meshBasicMaterial map={tex} />
          </mesh>
        </>
      )}
    </group>
  );
});
BuildingLandmarkCrown.displayName = "BuildingLandmarkCrown";

/** Iconic Palika Bazaar Underground Market circular dome & sunken entry gate in Palika Park */
const PalikaBazaarLandmark: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => {
  const textures = useMemo(() => getPbrTextures(), []);
  const palikaTex = useMemo(
    () =>
      makeLandmarkTex(
        "PALIKA BAZAAR • पालिका बाज़ार",
        "UNDERGROUND AC MARKET • GATE 1",
        "#0F4C81",
        "#FACC15",
        "#FACC15"
      ),
    []
  );
  useEffect(() => () => palikaTex?.dispose(), [palikaTex]);

  return (
    <group position={[-56.5, 0, -367.8]}>
      {/* Circular Agra-Sandstone Forecourt Plaza */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, 0]} receiveShadow>
        <circleGeometry args={[16.5, 36]} />
        <meshStandardMaterial map={textures?.sandstoneMap ?? null} roughness={0.86} />
      </mesh>

      {/* Solid Ribbed Concrete Iconic Dome Rotunda */}
      <RigidBody type="fixed" colliders={false}>
        <CylinderCollider args={[3.2, 7.6]} position={[0, 3.2, 0]} />
        <mesh position={[0, 1.35, 0]}>
          <cylinderGeometry args={[7.4, 7.8, 2.7, 24]} />
          <meshStandardMaterial color="#DFD9CE" roughness={0.82} />
        </mesh>
        {/* Fluted Rib Rings on Dome */}
        <mesh position={[0, 2.85, 0]}>
          <cylinderGeometry args={[7.9, 7.5, 0.45, 24]} />
          <meshStandardMaterial color="#334155" roughness={0.62} metalness={0.35} />
        </mesh>
        <mesh position={[0, 3.05, 0]} scale={[1, 0.56, 1]}>
          <sphereGeometry args={[7.2, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial color="#EAE4D8" roughness={0.78} />
        </mesh>
        {/* Skylight Oculus Ring */}
        <mesh position={[0, 6.95, 0]}>
          <cylinderGeometry args={[2.1, 2.4, 0.5, 16]} />
          <meshStandardMaterial
            color="#38BDF8"
            emissive={isNight ? "#FDE68A" : "#000000"}
            emissiveIntensity={isNight ? 0.9 : 0}
            roughness={0.18}
            metalness={0.5}
          />
        </mesh>
      </RigidBody>

      {/* Recessed Market Entry Portal with Descending Stairwell & Warm Glow facing South / Outer Circle */}
      <group position={[0, 0, 8.2]}>
        <RigidBody type="fixed" colliders={false}>
          <CuboidCollider args={[4.4, 2.1, 1.2]} position={[0, 2.1, 0]} />
          {/* Side Masonry Cheek Walls */}
          <mesh position={[-3.95, 1.65, -0.35]}>
            <boxGeometry args={[0.9, 3.3, 1.8]} />
            <meshStandardMaterial color="#334155" roughness={0.78} />
          </mesh>
          <mesh position={[3.95, 1.65, -0.35]}>
            <boxGeometry args={[0.9, 3.3, 1.8]} />
            <meshStandardMaterial color="#334155" roughness={0.78} />
          </mesh>
          {/* Canopy Soffit & Back Depth Wall */}
          <mesh position={[0, 3.05, -0.35]}>
            <boxGeometry args={[8.8, 0.5, 1.8]} />
            <meshStandardMaterial color="#1E293B" roughness={0.72} />
          </mesh>
          <mesh position={[0, 1.4, -1.25]}>
            <boxGeometry args={[7.2, 2.8, 0.25]} />
            <meshStandardMaterial color="#0F172A" roughness={0.9} />
          </mesh>
          {/* Warm Subterranean Market Entry Glow Strip */}
          <mesh position={[0, 2.72, -0.3]}>
            <boxGeometry args={[6.4, 0.14, 0.45]} />
            <meshBasicMaterial color={isNight ? "#FDE68A" : "#FEF3C7"} />
          </mesh>
          {/* Granite Entry Stair Treads & Stainless Handrails leading down */}
          {[0, 1, 2, 3, 4].map((s) => (
            <mesh key={`palika-step-${s}`} position={[0, 0.08 + s * 0.24, -0.95 + s * 0.34]} receiveShadow>
              <boxGeometry args={[6.8, 0.16, 0.36]} />
              <meshStandardMaterial color={s % 2 === 0 ? "#64748B" : "#475569"} roughness={0.78} />
            </mesh>
          ))}
          {[-1.8, 0, 1.8].map((hx) => (
            <mesh key={`palika-rail-${hx}`} position={[hx, 1.15, -0.15]} rotation={[0.58, 0, 0]}>
              <cylinderGeometry args={[0.045, 0.045, 2.35, 8]} />
              <meshStandardMaterial color="#CBD5E1" metalness={0.82} roughness={0.25} />
            </mesh>
          ))}
        </RigidBody>
        <mesh position={[0, 3.85, 0.35]}>
          <boxGeometry args={[9.2, 1.7, 0.3]} />
          <meshStandardMaterial color="#0F4C81" roughness={0.45} />
        </mesh>
        {palikaTex && (
          <mesh position={[0, 3.85, 0.54]}>
            <planeGeometry args={[8.8, 1.5]} />
            <meshBasicMaterial map={palikaTex} />
          </mesh>
        )}
      </group>

      {isNight && (
        <pointLight position={[0, 5.2, 11]} color="#FDE68A" intensity={26} distance={34} />
      )}
    </group>
  );
});
PalikaBazaarLandmark.displayName = "PalikaBazaarLandmark";

/** Elevated DMRC Blue Line / Barakhamba Road Arterial Gateway Arch */
const BarakhambaGateway: React.FC<{ isNight: boolean }> = React.memo(({ isNight }) => {
  const tex = useMemo(
    () =>
      makeLandmarkTex(
        "BARAKHAMBA RD • बाराखंभा मार्ग",
        "BLUE LINE METRO • CONNAUGHT PLACE",
        "#1E3A8A",
        "#FACC15",
        "#60A5FA"
      ),
    []
  );
  useEffect(() => () => tex?.dispose(), [tex]);

  // Midpoint along real OSM Barakhamba Road exiting SE of Outer Circle
  const ax = 307.75;
  const az = -378.29;
  const bx = 361.97;
  const bz = -342.1;
  const mx = (ax + bx) / 2;
  const mz = (az + bz) / 2;
  const yaw = Math.atan2(bx - ax, bz - az);

  return (
    <group position={[mx, 0, mz]} rotation={[0, yaw, 0]}>
      <RigidBody type="fixed" colliders={false}>
        <CuboidCollider args={[0.6, 3.6, 0.7]} position={[-8.6, 3.6, 0]} />
        <CuboidCollider args={[0.6, 3.6, 0.7]} position={[8.6, 3.6, 0]} />
        <mesh position={[-8.6, 3.6, 0]}>
          <boxGeometry args={[1.1, 7.2, 1.25]} />
          <meshStandardMaterial color="#1E3A8A" roughness={0.45} metalness={0.3} />
        </mesh>
        <mesh position={[8.6, 3.6, 0]}>
          <boxGeometry args={[1.1, 7.2, 1.25]} />
          <meshStandardMaterial color="#1E3A8A" roughness={0.45} metalness={0.3} />
        </mesh>
      </RigidBody>
      {/* Sleek overhead DMRC-inspired steel arch beam */}
      <mesh position={[0, 7.2, 0]}>
        <boxGeometry args={[18.8, 2.2, 1.55]} />
        <meshStandardMaterial
          color="#1E3A8A"
          roughness={0.42}
          metalness={0.32}
          emissive={isNight ? "#1D4ED8" : "#000000"}
          emissiveIntensity={isNight ? 0.4 : 0}
        />
      </mesh>
      {tex && (
        <>
          <mesh position={[0, 7.2, 0.82]}>
            <planeGeometry args={[16.2, 1.9]} />
            <meshBasicMaterial map={tex} />
          </mesh>
          <mesh position={[0, 7.2, -0.82]} rotation={[0, Math.PI, 0]}>
            <planeGeometry args={[16.2, 1.9]} />
            <meshBasicMaterial map={tex} />
          </mesh>
        </>
      )}
    </group>
  );
});
BarakhambaGateway.displayName = "BarakhambaGateway";

export const OsmCpLandmarks: React.FC<OsmCpLandmarksProps> = ({
  data,
  isNight,
  streamCenter,
}) => {
  // Match named real OSM buildings to landmark plaques
  const crowns = useMemo(() => {
    const out: Array<{
      id: string;
      cx: number;
      cz: number;
      height: number;
      label: string;
      sub: string;
      bg: string;
      fg: string;
      crown?: string;
    }> = [];
    for (const p of NAMED_PLAQUES) {
      const b = data.buildings.find((x) => x.name === p.name);
      if (b) {
        out.push({
          id: b.id,
          cx: b.cx,
          cz: b.cz,
          height: b.height,
          label: p.label,
          sub: p.sub,
          bg: p.bg,
          fg: p.fg,
          crown: p.crown,
        });
      }
    }
    return out;
  }, [data.buildings]);

  // Rajiv Chowk Interchange Metro Totem Poles (Blue & Yellow Line indicator badges!)
  const totemTex = useMemo(
    () =>
      makeLandmarkTex(
        "M • RAJIV CHOWK",
        "BLUE LINE • YELLOW LINE",
        "#0F172A",
        "#FACC15",
        "#3B82F6"
      ),
    []
  );
  useEffect(() => () => totemTex?.dispose(), [totemTex]);

  return (
    <group>
      {/* Palika Bazaar Underground Market Circular Dome & Entry */}
      <PalikaBazaarLandmark isNight={isNight} />

      {/* Elevated Barakhamba Road / Blue Line Approach Arch */}
      <BarakhambaGateway isNight={isNight} />

      {/* Real Named OSM Connaught Place Landmark Crowns & Illuminated Rooftop Plaques */}
      {crowns.map((c) => {
        if (Math.hypot(c.cx - streamCenter[0], c.cz - streamCenter[1]) > 560) return null;
        return (
          <BuildingLandmarkCrown
            key={c.id}
            cx={c.cx}
            cz={c.cz}
            height={c.height}
            label={c.label}
            sub={c.sub}
            bg={c.bg}
            fg={c.fg}
            crown={c.crown}
            isNight={isNight}
          />
        );
      })}

      {/* Illuminated Blue/Yellow Line Metro Interchange Totems beside major Rajiv Chowk gates */}
      {data.metroGates.slice(0, 8).map((mg) => {
        if (Math.hypot(mg.x - streamCenter[0], mg.z - streamCenter[1]) > 260) return null;
        const rx = mg.x - CP_OSM_CENTER[0];
        const rz = mg.z - CP_OSM_CENTER[1];
        const rLen = Math.hypot(rx, rz) || 1;
        const tx = mg.x + (rx / rLen) * 3.1;
        const tz = mg.z + (rz / rLen) * 3.1;
        const yaw = Math.atan2(rx, rz);
        return (
          <group key={`totem-${mg.id}`} position={[tx, 0, tz]} rotation={[0, yaw, 0]}>
            <mesh position={[0, 2.2, 0]}>
              <boxGeometry args={[0.24, 4.4, 0.24]} />
              <meshStandardMaterial color="#1E293B" metalness={0.7} roughness={0.35} />
            </mesh>
            {/* Blue & Yellow Line color pill stripes */}
            <mesh position={[0, 3.85, 0]}>
              <boxGeometry args={[1.6, 0.26, 0.16]} />
              <meshBasicMaterial color="#2563EB" />
            </mesh>
            <mesh position={[0, 3.55, 0]}>
              <boxGeometry args={[1.6, 0.26, 0.16]} />
              <meshBasicMaterial color="#FACC15" />
            </mesh>
            {totemTex && (
              <>
                <mesh position={[0, 4.25, 0.1]}>
                  <planeGeometry args={[1.9, 0.5]} />
                  <meshBasicMaterial map={totemTex} />
                </mesh>
                <mesh position={[0, 4.25, -0.1]} rotation={[0, Math.PI, 0]}>
                  <planeGeometry args={[1.9, 0.5]} />
                  <meshBasicMaterial map={totemTex} />
                </mesh>
              </>
            )}
          </group>
        );
      })}
    </group>
  );
};
