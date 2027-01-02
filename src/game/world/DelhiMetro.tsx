"use client";

import React, { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { CuboidCollider, RigidBody } from "@react-three/rapier";
import * as THREE from "three";
import { getPbrTextures } from "./pbrTextures";

const PILLAR_Z_POSITIONS = [-136, -92, -48, 48, 92, 136];
const GIRDER_RIB_Z = Array.from({ length: 17 }, (_, i) => -128 + i * 16);
const CATENARY_Z = Array.from({ length: 13 }, (_, i) => -132 + i * 22);

function createMetroSign(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 112;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;

  ctx.fillStyle = "#172554";
  ctx.fillRect(0, 0, 640, 112);
  ctx.fillStyle = "#2563EB";
  ctx.fillRect(0, 0, 640, 16);
  ctx.fillStyle = "#FACC15";
  ctx.fillRect(0, 98, 640, 14);
  // Subtle DMRC emblem ring
  ctx.strokeStyle = "#EF4444";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.arc(54, 58, 22, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "#FFFFFF";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(39, 58);
  ctx.lineTo(69, 58);
  ctx.stroke();

  ctx.fillStyle = "#F8FAFC";
  ctx.font = "bold 36px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("राजीव चौक  •  RAJIV CHOWK", 352, 58);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createHazardStripeTex(): THREE.CanvasTexture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#D4A71F";
  ctx.fillRect(0, 0, 128, 64);
  ctx.fillStyle = "#1E242E";
  for (let x = -64; x < 192; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 16, 64);
    ctx.lineTo(x + 40, 0);
    ctx.lineTo(x + 24, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(3, 1);
  tex.needsUpdate = true;
  return tex;
}

export const DelhiMetro: React.FC<{ castShadows: boolean; isNight: boolean }> = ({
  castShadows,
  isNight,
}) => {
  const trainRef = useRef<THREE.Group>(null);
  const frontLampMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const rearLampMatRef = useRef<THREE.MeshBasicMaterial>(null);
  const lastZRef = useRef(0);
  const textures = useMemo(() => getPbrTextures(), []);
  const metroSignTex = useMemo(() => createMetroSign(), []);
  const hazardTex = useMemo(() => createHazardStripeTex(), []);

  useFrame((state) => {
    if (!trainRef.current) return;
    const t = state.clock.elapsedTime * 0.22;
    const z = Math.sin(t) * 142;
    const movingPosZ = z >= lastZRef.current;
    lastZRef.current = z;
    trainRef.current.position.z = z;
    if (frontLampMatRef.current && rearLampMatRef.current) {
      frontLampMatRef.current.color.set(movingPosZ ? "#FEF9C3" : "#EF4444");
      rearLampMatRef.current.color.set(movingPosZ ? "#EF4444" : "#FEF9C3");
    }
  });

  const concreteTex = textures?.concreteViaductMap ?? null;
  const concreteNorm = textures?.concreteNormal ?? null;
  const concreteNormScale = useMemo(() => new THREE.Vector2(0.85, 0.85), []);

  return (
    <group>
      {/* Box-Girder Spine Underneath Elevated Viaduct */}
      <mesh position={[0, 7.62, 0]} castShadow={castShadows} receiveShadow>
        <boxGeometry args={[3.4, 0.72, 316]} />
        <meshStandardMaterial map={concreteTex} normalMap={concreteNorm} normalScale={concreteNormScale} color="#A6ACB5" roughness={0.9} />
      </mesh>

      {/* Main Elevated Viaduct Deck along X=0 */}
      <mesh position={[0, 8.28, 0]} castShadow={castShadows} receiveShadow>
        <boxGeometry args={[5.6, 0.62, 320]} />
        <meshStandardMaterial map={concreteTex} normalMap={concreteNorm} normalScale={concreteNormScale} color="#B4BAC2" roughness={0.86} />
      </mesh>

      {/* Viaduct Side Noise-Barrier Parapets + Blue Metro Trim */}
      {[-2.7, 2.7].map((px, i) => (
        <group key={`parapet-${i}`}>
          <mesh position={[px, 8.95, 0]} castShadow={castShadows}>
            <boxGeometry args={[0.26, 0.78, 320]} />
            <meshStandardMaterial map={concreteTex} color="#B8BEC6" roughness={0.84} />
          </mesh>
          <mesh position={[px + (px > 0 ? 0.14 : -0.14), 8.66, 0]}>
            <boxGeometry args={[0.04, 0.22, 320]} />
            <meshStandardMaterial color="#1D4ED8" roughness={0.55} />
          </mesh>
        </group>
      ))}

      {/* Underside Structural Girder Ribs */}
      {GIRDER_RIB_Z.map((rz) => (
        <mesh key={`rib-${rz}`} position={[0, 7.86, rz]}>
          <boxGeometry args={[5.15, 0.26, 0.36]} />
          <meshStandardMaterial color="#6D747E" roughness={0.92} />
        </mesh>
      ))}

      {/* Twin Steel Metro Rails */}
      {[-0.9, 0.9].map((rx, i) => (
        <mesh key={`rail-${i}`} position={[rx, 8.64, 0]}>
          <boxGeometry args={[0.14, 0.12, 320]} />
          <meshStandardMaterial color="#3F4752" metalness={0.82} roughness={0.32} />
        </mesh>
      ))}

      {/* Overhead Catenary Masts & Single Contact Wire */}
      {CATENARY_Z.map((cz) => (
        <group key={`cat-${cz}`} position={[2.35, 8.6, cz]}>
          <mesh position={[0, 1.85, 0]}>
            <cylinderGeometry args={[0.06, 0.08, 3.7, 6]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
          </mesh>
          <mesh position={[-1.2, 3.45, 0]}>
            <boxGeometry args={[2.5, 0.07, 0.07]} />
            <meshStandardMaterial color="#475569" metalness={0.7} roughness={0.4} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, 11.98, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.018, 0.018, 316, 4]} />
        <meshBasicMaterial color="#1E293B" />
      </mesh>

      {/* Concrete T-Pillars with Hazard-Striped Base Collars & Physics Colliders */}
      {PILLAR_Z_POSITIONS.map((pz) => (
        <group key={`metro-pillar-${pz}`} position={[0, 0, pz]}>
          <RigidBody type="fixed" colliders={false}>
            <CuboidCollider args={[0.92, 3.8, 0.92]} position={[0, 3.8, 0]} />
            {/* Concrete Plinth Foundation */}
            <mesh position={[0, 0.25, 0]} receiveShadow>
              <cylinderGeometry args={[1.22, 1.32, 0.5, 10]} />
              <meshStandardMaterial color="#646B75" roughness={0.95} />
            </mesh>
            {/* Yellow-Black Painted Hazard Safety Collar */}
            <mesh position={[0, 0.95, 0]} receiveShadow>
              <cylinderGeometry args={[0.98, 1.02, 0.92, 12]} />
              <meshStandardMaterial map={hazardTex} roughness={0.75} />
            </mesh>
            {/* Fluted Pillar Shaft */}
            <mesh position={[0, 4.1, 0]} castShadow={castShadows} receiveShadow>
              <cylinderGeometry args={[0.78, 0.92, 5.5, 12]} />
              <meshStandardMaterial map={concreteTex} color="#828994" roughness={0.9} />
            </mesh>
          </RigidBody>
          {/* Chamfered Pier Cap + Bearing Blocks */}
          <mesh position={[0, 6.95, 0]} castShadow={castShadows}>
            <cylinderGeometry args={[2.1, 0.9, 0.72, 8]} />
            <meshStandardMaterial map={concreteTex} color="#8B929D" roughness={0.88} />
          </mesh>
          <mesh position={[0, 7.36, 0]} castShadow={castShadows}>
            <boxGeometry args={[4.85, 0.36, 1.85]} />
            <meshStandardMaterial map={concreteTex} color="#9BA1AA" roughness={0.86} />
          </mesh>
        </group>
      ))}

      {/* Rajiv Chowk Elevated Metro Station Canopy at Z = -28 */}
      <group position={[0, 8.6, -28]}>
        {/* Cantilevered Roof Canopy + Trim Fascia */}
        <mesh position={[0, 3.15, 0]} castShadow={castShadows}>
          <boxGeometry args={[9.4, 0.28, 26]} />
          <meshStandardMaterial color="#1E3A8A" roughness={0.38} metalness={0.35} />
        </mesh>
        <mesh position={[0, 3.34, 0]}>
          <boxGeometry args={[9.8, 0.14, 26.6]} />
          <meshStandardMaterial color="#CBD5E1" roughness={0.4} metalness={0.45} />
        </mesh>
        {/* Warm Station Platform Ceiling Light Strip */}
        <mesh position={[0, 2.96, 0]}>
          <boxGeometry args={[5.2, 0.06, 22]} />
          <meshBasicMaterial color={isNight ? "#FEF3C7" : "#E2E8F0"} />
        </mesh>
        {/* Side Platform Decks */}
        {[-3.45, 3.45].map((px, i) => (
          <mesh key={`plat-${i}`} position={[px, 0.18, 0]} receiveShadow>
            <boxGeometry args={[2.1, 0.36, 24]} />
            <meshStandardMaterial color="#B5BAC2" roughness={0.85} />
          </mesh>
        ))}
        {/* Steel Support Frames */}
        {[-10, -3.3, 3.3, 10].map((sz, idx) => (
          <React.Fragment key={`sf-${idx}`}>
            {[-4.25, 4.25].map((sx, side) => (
              <mesh key={`st-${side}`} position={[sx, 1.65, sz]}>
                <boxGeometry args={[0.2, 3.0, 0.2]} />
                <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.35} />
              </mesh>
            ))}
          </React.Fragment>
        ))}
        {/* Tempered Blue Glazing Windbreaks */}
        {[-4.22, 4.22].map((sx, idx) => (
          <mesh key={`glz-${idx}`} position={[sx, 1.35, 0]}>
            <boxGeometry args={[0.1, 2.1, 23]} />
            <meshStandardMaterial
              color="#7DD3FC"
              transparent
              opacity={0.38}
              roughness={0.08}
              metalness={0.25}
            />
          </mesh>
        ))}
        {metroSignTex && (
          <>
            <mesh position={[4.75, 2.75, 0]} rotation={[0, Math.PI / 2, 0]}>
              <planeGeometry args={[18, 2.25]} />
              <meshBasicMaterial map={metroSignTex} />
            </mesh>
            <mesh position={[-4.75, 2.75, 0]} rotation={[0, -Math.PI / 2, 0]}>
              <planeGeometry args={[18, 2.25]} />
              <meshBasicMaterial map={metroSignTex} />
            </mesh>
          </>
        )}
      </group>

      {/* Animated 4-Coach Delhi Metro Train (Blue Line) */}
      <group ref={trainRef} position={[0, 9.65, 0]}>
        {[-12, -4, 4, 12].map((cz, idx) => (
          <group key={`coach-${idx}`} position={[0, 0, cz]}>
            <mesh castShadow={castShadows}>
              <boxGeometry args={[2.38, 1.9, 7.5]} />
              <meshStandardMaterial color="#E5E9F0" metalness={0.62} roughness={0.26} />
            </mesh>
            {/* Roof AC Pods */}
            {[-2, 2].map((az, ai) => (
              <mesh key={`ac-${ai}`} position={[0, 1.04, az]}>
                <boxGeometry args={[1.25, 0.24, 1.55]} />
                <meshStandardMaterial color="#94A3B8" roughness={0.6} metalness={0.3} />
              </mesh>
            ))}
            {/* Blue Line Stripe */}
            <mesh position={[0, -0.38, 0]}>
              <boxGeometry args={[2.41, 0.3, 7.52]} />
              <meshStandardMaterial color="#1D4ED8" roughness={0.4} />
            </mesh>
            {/* Window Band */}
            <mesh position={[0, 0.24, 0]}>
              <boxGeometry args={[2.41, 0.62, 6.45]} />
              <meshStandardMaterial
                color="#172130"
                emissive={isNight ? "#FDE68A" : "#38BDF8"}
                emissiveIntensity={isNight ? 1.15 : 0.14}
              />
            </mesh>
            {/* Inter-coach Accordion Gangway */}
            {idx < 3 && (
              <mesh position={[0, -0.05, 4.0]}>
                <boxGeometry args={[1.85, 1.55, 0.55]} />
                <meshStandardMaterial color="#1F2937" roughness={0.95} />
              </mesh>
            )}
          </group>
        ))}
        {/* Front & Rear Cab Head/Taillights */}
        <mesh position={[0, -0.15, 15.8]}>
          <boxGeometry args={[1.8, 0.25, 0.1]} />
          <meshBasicMaterial ref={frontLampMatRef} color="#FEF9C3" />
        </mesh>
        <mesh position={[0, -0.15, -15.8]}>
          <boxGeometry args={[1.8, 0.25, 0.1]} />
          <meshBasicMaterial ref={rearLampMatRef} color="#EF4444" />
        </mesh>
      </group>
    </group>
  );
};
