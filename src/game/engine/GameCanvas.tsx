"use client";

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Cloud, Clouds, Environment, Lightformer, Sky, Stars } from "@react-three/drei";
import { Physics, RapierRigidBody } from "@react-three/rapier";
import { devTelemetryRef } from "@/game/optimization/devTelemetry";
import * as THREE from "three";
import { IndianCity } from "@/game/world/IndianCity";
import { PlayerRickshaw } from "@/game/vehicles/PlayerRickshaw";
import { PlayerOnFoot } from "@/game/vehicles/PlayerOnFoot";
import { VehicleEffects } from "@/game/vehicles/VehicleEffects";
import { PerfMonitor } from "@/game/optimization/PerfMonitor";
import { EffectiveQuality, adaptiveQuality } from "@/game/optimization/adaptiveQuality";
import { RemotePlayers } from "@/multiplayer/RemotePlayers";
import { GameCamera } from "@/game/cameras/GameCamera";
import { RideMarkers } from "@/game/missions/RideMarkers";
import { KaleshRace } from "@/game/missions/KaleshRace";
import { CompetitiveAutos } from "@/game/competitive/CompetitiveAutos";
import { DelhiTraffic } from "@/game/ai/DelhiTraffic";
import { DelhiMemeEvents } from "@/game/world/DelhiMemeEvents";
import { useGameStore } from "@/stores/useGameStore";

/** Realistic angled monsoon rain streaks using LineSegments */
const RainStreaks: React.FC<{ count: number }> = ({ count }) => {
  const linesRef = useRef<THREE.LineSegments>(null);

  const positions = useMemo(() => {
    const arr = new Float32Array(count * 6);
    for (let i = 0; i < count; i++) {
      const x = (Math.random() - 0.5) * 90;
      const y = Math.random() * 34;
      const z = (Math.random() - 0.5) * 90;
      arr[i * 6] = x;
      arr[i * 6 + 1] = y;
      arr[i * 6 + 2] = z;
      arr[i * 6 + 3] = x - 0.14;
      arr[i * 6 + 4] = y - 0.95;
      arr[i * 6 + 5] = z - 0.08;
    }
    return arr;
  }, [count]);

  useFrame((state, delta) => {
    if (!linesRef.current) return;
    const pos = linesRef.current.geometry.attributes.position as THREE.BufferAttribute;
    const cam = state.camera.position;
    linesRef.current.position.set(cam.x, 0, cam.z);
    const fall = delta * 34;
    for (let i = 0; i < count; i++) {
      let y0 = pos.getY(i * 2) - fall;
      if (y0 < 0) y0 = 34;
      pos.setY(i * 2, y0);
      pos.setY(i * 2 + 1, y0 - 0.95);
    }
    pos.needsUpdate = true;
  });

  return (
    <lineSegments ref={linesRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <lineBasicMaterial color="#BAE6FD" transparent opacity={0.42} />
    </lineSegments>
  );
};

/** Subtle golden-hour / city atmospheric dust motes */
const AtmosphericDust: React.FC = () => {
  const pointsRef = useRef<THREE.Points>(null);
  const count = 160;
  const positions = useMemo(() => {
    const arr = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 55;
      arr[i * 3 + 1] = 0.5 + Math.random() * 8;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 55;
    }
    return arr;
  }, []);

  useFrame((state, delta) => {
    if (!pointsRef.current) return;
    const cam = state.camera.position;
    pointsRef.current.position.set(cam.x, 0, cam.z);
    pointsRef.current.rotation.y += delta * 0.02;
  });

  return (
    <points ref={pointsRef}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#FDE68A" size={0.09} transparent opacity={0.35} sizeAttenuation />
    </points>
  );
};

/** Keeps WebGL ACES tone-mapping exposure calibrated dynamically on time-of-day/weather changes */
const ExposureSync: React.FC<{ exposure: number }> = ({ exposure }) => {
  const { gl } = useThree();
  useEffect(() => {
    gl.toneMappingExposure = exposure;
  }, [gl, exposure]);
  return null;
};

/** Player-tracking directional sun rig with tight texel-snapped shadow frustum */
const SunRig: React.FC<{
  sunPos: [number, number, number];
  sunIntensity: number;
  sunColor: string;
  castShadow: boolean;
  shadowSize: number;
}> = ({ sunPos, sunIntensity, sunColor, castShadow, shadowSize }) => {
  const lightRef = useRef<THREE.DirectionalLight>(null);
  const targetObj = useMemo(() => new THREE.Object3D(), []);

  useFrame(() => {
    const light = lightRef.current;
    if (!light) return;
    const state = useGameStore.getState();
    const pos = state.isOnFoot ? state.footPosition : state.telemetry.position;
    // Snap shadow anchor to 4m grid to eliminate shadow-edge shimmer/swimming
    const sx = Math.round(pos[0] / 4) * 4;
    const sz = Math.round(pos[2] / 4) * 4;
    targetObj.position.set(sx, 0, sz);
    targetObj.updateMatrixWorld();
    light.position.set(sx + sunPos[0], sunPos[1], sz + sunPos[2]);
  });

  return (
    <>
      <primitive object={targetObj} />
      <directionalLight
        ref={lightRef}
        target={targetObj}
        position={sunPos}
        intensity={sunIntensity}
        color={sunColor}
        castShadow={castShadow}
        shadow-mapSize-width={shadowSize}
        shadow-mapSize-height={shadowSize}
        shadow-camera-near={10}
        shadow-camera-far={240}
        shadow-camera-left={-34}
        shadow-camera-right={34}
        shadow-camera-top={34}
        shadow-camera-bottom={-34}
        shadow-bias={-0.00035}
        shadow-normalBias={0.045}
        shadow-radius={2.4}
      />
    </>
  );
};

const PlayerAnchoredSky: React.FC<{
  sunPosition: [number, number, number];
  turbidity: number;
  rayleigh: number;
  mieCoefficient: number;
  mieDirectionalG: number;
}> = (props) => {
  const grpRef = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!grpRef.current) return;
    const p = devTelemetryRef.current.playerPos;
    grpRef.current.position.set(p[0], 0, p[2]);
  });
  return (
    <group ref={grpRef}>
      <Sky distance={2400} {...props} />
    </group>
  );
};

export const GameCanvas: React.FC = () => {
  const rickshawGroupRef = useRef<THREE.Group | null>(null);
  const footGroupRef = useRef<THREE.Group | null>(null);
  const rickshawRbRef = useRef<RapierRigidBody | null>(null);
  const footRbRef = useRef<RapierRigidBody | null>(null);
  const runId = useGameStore((s) => s.runId);
  const graphicsPreset = useGameStore((s) => s.settings.graphics);
  const [autoTier, setAutoTier] = useState<EffectiveQuality>("medium");
  const graphics: EffectiveQuality = graphicsPreset === "auto" ? autoTier : graphicsPreset;
  const handleQualityChange = useCallback((tier: EffectiveQuality) => {
    setAutoTier(tier);
  }, []);
  useEffect(() => {
    adaptiveQuality.reset(graphicsPreset);
    if (graphicsPreset !== "auto") setAutoTier(graphicsPreset);
  }, [graphicsPreset]);
  const timeOfDay = useGameStore((s) => s.settings.timeOfDay);
  const weather = useGameStore((s) => s.settings.weather);
  const showColliders = useGameStore((s) => s.devTelemetryOpen && s.showColliderWireframes);
  const isLoaded = useGameStore((s) => s.isLoaded);
  const loadProgress = useGameStore((s) => s.loadProgress);
  const setLoaded = useGameStore((s) => s.setLoaded);
  const setLoadProgress = useGameStore((s) => s.setLoadProgress);

  useEffect(() => {
    const manager = THREE.DefaultLoadingManager;
    let settled = false;

    const prevOnProgress = manager.onProgress;
    const prevOnLoad = manager.onLoad;
    const prevOnError = manager.onError;

    manager.onProgress = (_url, itemsLoaded, itemsTotal) => {
      devTelemetryRef.current.loadedAssets = itemsLoaded;
      devTelemetryRef.current.totalAssets = itemsTotal;
      if (itemsTotal > 0) {
        const pct = Math.min(99, Math.round((itemsLoaded / itemsTotal) * 100));
        setLoadProgress(pct);
      }
      prevOnProgress?.(_url, itemsLoaded, itemsTotal);
    };

    manager.onLoad = () => {
      settled = true;
      setLoadProgress(100);
      setLoaded(true);
      prevOnLoad?.();
    };

    manager.onError = (url) => {
      if (!devTelemetryRef.current.failedAssets.includes(url)) {
        devTelemetryRef.current.failedAssets.push(url);
      }
      prevOnError?.(url);
    };

    // Fallback if all assets were already cached before mount
    const fallback = setTimeout(() => {
      if (!settled) {
        setLoadProgress(100);
        setLoaded(true);
      }
    }, 3500);

    return () => {
      clearTimeout(fallback);
      manager.onProgress = prevOnProgress;
      manager.onLoad = prevOnLoad;
      manager.onError = prevOnError;
    };
  }, [setLoaded, setLoadProgress]);

  const dpr: [number, number] =
    graphics === "low"
      ? [0.75, 1]
      : graphics === "medium"
      ? [1, 1.25]
      : graphics === "high"
      ? [1, 1.5]
      : [1, 1.75];

  const shadowSize =
    graphics === "ultra" ? 2048 : graphics === "high" ? 2048 : graphics === "medium" ? 1024 : 512;

  const lighting =
    weather === "rain" && timeOfDay !== "night"
      ? {
          bg: "#526072",
          fog: "#5C6B7D",
          fogNear: 38,
          fogFar: 185,
          ambient: 0.56,
          ambientColor: "#94A3B8",
          hemiTop: "#64748B",
          hemiBot: "#374151",
          hemiIntensity: 0.52,
          sunIntensity: 0.9,
          sunColor: "#D1D9E6",
          sunPos: [48, 52, 32] as [number, number, number],
          exposure: 0.98,
        }
      : timeOfDay === "night"
      ? {
          bg: "#0A111F",
          fog: "#131E30",
          fogNear: weather === "rain" ? 32 : 58,
          fogFar: weather === "rain" ? 165 : 235,
          ambient: 0.38,
          ambientColor: "#4F6282",
          hemiTop: "#1E2F4A",
          hemiBot: "#241D18",
          hemiIntensity: 0.42,
          sunIntensity: 0.72,
          sunColor: "#93B8F0",
          sunPos: [-42, 58, -36] as [number, number, number],
          exposure: 1.2,
        }
      : timeOfDay === "morning"
      ? {
          // Crisp golden-apricot Delhi morning haze with soft long shadows
          bg: "#E9CFA9",
          fog: "#EED7B8",
          fogNear: 72,
          fogFar: 280,
          ambient: 0.5,
          ambientColor: "#FCE8C8",
          hemiTop: "#9CC9EA",
          hemiBot: "#7A6550",
          hemiIntensity: 0.66,
          sunIntensity: 2.25,
          sunColor: "#FFE2B8",
          sunPos: [-82, 28, 44] as [number, number, number],
          exposure: 1.02,
        }
      : timeOfDay === "sunset"
      ? {
          bg: "#E2A673",
          fog: "#DFB88E",
          fogNear: 56,
          fogFar: 245,
          ambient: 0.48,
          ambientColor: "#F5D0A9",
          hemiTop: "#89A9C9",
          hemiBot: "#7D6249",
          hemiIntensity: 0.62,
          sunIntensity: 2.35,
          sunColor: "#FFD19B",
          sunPos: [92, 24, 52] as [number, number, number],
          exposure: 1.06,
        }
      : {
          // Balanced Delhi golden-afternoon daylight (rich sunlit-vs-shadow contrast!)
          bg: "#B5D2EE",
          fog: "#D8E4EF",
          fogNear: 88,
          fogFar: 320,
          ambient: 0.52,
          ambientColor: "#FAF0DC",
          hemiTop: "#85BFEA",
          hemiBot: "#6E6150",
          hemiIntensity: 0.62,
          sunIntensity: 2.35,
          sunColor: "#FFEAD0",
          sunPos: [76, 54, 46] as [number, number, number],
          exposure: 1.0,
        };

  return (
    <div className="fixed inset-0 w-full h-full bg-rickshaw-dark">
      {!isLoaded && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 pointer-events-none bg-rickshaw-navy/90 border border-rickshaw-yellow/60 rounded-2xl px-5 py-3 shadow-2xl backdrop-blur-md flex items-center gap-4 min-w-[260px]">
          <div className="w-5 h-5 border-2 border-rickshaw-yellow border-t-transparent rounded-full animate-spin shrink-0" />
          <div className="flex-1">
            <div className="flex justify-between text-xs font-bold text-white mb-1">
              <span>Loading Delhi Assets</span>
              <span className="text-rickshaw-yellow font-mono">{loadProgress}%</span>
            </div>
            <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-rickshaw-yellow transition-all duration-200"
                style={{ width: `${loadProgress}%` }}
              />
            </div>
          </div>
        </div>
      )}

      <Canvas
        shadows={graphics !== "low"}
        dpr={dpr}
        camera={{ fov: 60, near: 0.35, far: 2000, position: [-0.2, 1.9, -13.0] }}
        gl={{
          antialias: graphics !== "low",
          powerPreference: "high-performance",
          toneMapping: THREE.ACESFilmicToneMapping,
          toneMappingExposure: lighting.exposure,
        }}
      >
        <color attach="background" args={[lighting.bg]} />
        <fog attach="fog" args={[lighting.fog, lighting.fogNear, lighting.fogFar]} />
        <ExposureSync exposure={lighting.exposure} />

        {timeOfDay === "night" && weather !== "rain" && (
          <Stars radius={180} depth={45} count={1400} factor={3.2} saturation={0.1} fade speed={0.4} />
        )}

        {timeOfDay !== "night" && weather !== "rain" && (
          <PlayerAnchoredSky
            sunPosition={lighting.sunPos}
            turbidity={timeOfDay === "sunset" ? 8.5 : timeOfDay === "morning" ? 6.2 : 4.2}
            rayleigh={timeOfDay === "sunset" ? 2.2 : timeOfDay === "morning" ? 1.65 : 1.1}
            mieCoefficient={timeOfDay === "sunset" ? 0.015 : timeOfDay === "morning" ? 0.009 : 0.005}
            mieDirectionalG={0.88}
          />
        )}

        {(graphics === "high" || graphics === "ultra") && timeOfDay !== "night" && (
          <Clouds material={THREE.MeshBasicMaterial} limit={50}>
            <Cloud
              seed={12}
              bounds={[140, 8, 140]}
              segments={18}
              volume={14}
              opacity={weather === "rain" ? 0.44 : 0.22}
              color={weather === "rain" ? "#7C8A9C" : timeOfDay === "sunset" ? "#FDE4C8" : "#F8FAFC"}
              position={[0, 58, -40]}
            />
          </Clouds>
        )}

        {/* 3-Band Procedural IBL (Delhi zenith sky, golden horizon ring, dusty street bounce) */}
        {graphics !== "low" && (
          <Environment resolution={128} frames={1}>
            <Lightformer
              form="rect"
              intensity={timeOfDay === "night" ? 0.35 : timeOfDay === "sunset" ? 1.1 : timeOfDay === "morning" ? 1.35 : 1.55}
              color={timeOfDay === "sunset" ? "#89A9C9" : timeOfDay === "night" ? "#1E2F4A" : timeOfDay === "morning" ? "#C6E0F5" : "#D6E9FA"}
              scale={[50, 26, 1]}
              position={[0, 18, 0]}
              rotation={[Math.PI / 2, 0, 0]}
            />
            <Lightformer
              form="rect"
              intensity={timeOfDay === "sunset" ? 2.4 : timeOfDay === "night" ? 0.5 : timeOfDay === "morning" ? 1.9 : 1.25}
              color={timeOfDay === "sunset" ? "#FFC88A" : timeOfDay === "night" ? "#FBBF24" : timeOfDay === "morning" ? "#FFE4BA" : "#FFF4DC"}
              scale={[48, 10, 1]}
              position={[24, 5, 16]}
              rotation={[0, -Math.PI * 0.65, 0]}
            />
            <Lightformer
              form="rect"
              intensity={timeOfDay === "night" ? 0.2 : 0.55}
              color="#6B5B4B"
              scale={[50, 50, 1]}
              position={[0, -6, 0]}
              rotation={[-Math.PI / 2, 0, 0]}
            />
          </Environment>
        )}

        <ambientLight intensity={lighting.ambient} color={lighting.ambientColor} />
        <hemisphereLight args={[lighting.hemiTop, lighting.hemiBot, lighting.hemiIntensity]} />
        <SunRig
          sunPos={lighting.sunPos}
          sunIntensity={lighting.sunIntensity}
          sunColor={lighting.sunColor}
          castShadow={graphics !== "low"}
          shadowSize={shadowSize}
        />

        <Suspense fallback={null}>
          <Physics key={runId} gravity={[0, -20, 0]} timeStep={1 / 60} debug={showColliders}>
            <IndianCity graphics={graphics} timeOfDay={timeOfDay} weather={weather} />
            <PlayerRickshaw rickshawGroupRef={rickshawGroupRef} externalRbRef={rickshawRbRef} />
            <PlayerOnFoot footGroupRef={footGroupRef} externalRbRef={footRbRef} />
            <RideMarkers />
            <KaleshRace />
            <CompetitiveAutos playerRbRef={rickshawRbRef} />
            <RemotePlayers />
            <DelhiMemeEvents />
            <DelhiTraffic isNight={timeOfDay === "night"} />
            <GameCamera
              targetRef={rickshawGroupRef}
              footRef={footGroupRef}
              rickshawRbRef={rickshawRbRef}
              footRbRef={footRbRef}
            />
          </Physics>
          <VehicleEffects />
          <PerfMonitor onEffectiveQualityChange={handleQualityChange} />
          {weather === "rain" && <RainStreaks count={graphics === "low" ? 450 : 950} />}
          {(graphics === "high" || graphics === "ultra") && weather !== "rain" && (
            <AtmosphericDust />
          )}
        </Suspense>
      </Canvas>
    </div>
  );
};
