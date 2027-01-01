"use client";

import React, { useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import { devTelemetryRef } from "./devTelemetry";
import { adaptiveQuality, EffectiveQuality } from "./adaptiveQuality";
import { useGameStore } from "@/stores/useGameStore";

export interface PerfStats {
  fps: number;
  calls: number;
  triangles: number;
}

export const perfStatsRef: { current: PerfStats } = {
  current: { fps: 60, calls: 0, triangles: 0 },
};

export const PerfMonitor: React.FC<{
  onEffectiveQualityChange?: (tier: EffectiveQuality, drsScale: number) => void;
}> = ({ onEffectiveQualityChange }) => {
  const { gl, camera, size } = useThree();
  const framesRef = useRef(0);
  const lastTimeRef = useRef(performance.now());
  const lastFrameRef = useRef(performance.now());
  const emaFrameMsRef = useRef(16.7);
  const fpsSumRef = useRef(0);
  const fpsSamplesRef = useRef(0);
  const minFpsRef = useRef(Infinity);

  useFrame(() => {
    if (typeof document !== "undefined" && document.hidden) return;
    const now = performance.now();
    const frameMs = Math.max(0.1, Math.min(500, now - lastFrameRef.current));
    lastFrameRef.current = now;
    emaFrameMsRef.current = emaFrameMsRef.current * 0.88 + frameMs * 0.12;

    framesRef.current++;
    const elapsedSec = (now - lastTimeRef.current) / 1000;
    if (elapsedSec >= 1.0) {
      const fps = Math.round(framesRef.current / elapsedSec);
      const calls = gl.info.render.calls;
      const triangles = gl.info.render.triangles;
      const preset = useGameStore.getState().settings.graphics;

      // Feed adaptive AUTO quality + DRS controller (hysteresis-gated, never thrashes!)
      if (adaptiveQuality.update(preset, emaFrameMsRef.current, elapsedSec)) {
        const baseDpr =
          preset === "low" || adaptiveQuality.effectiveTier === "low"
            ? 1.0
            : Math.min(window.devicePixelRatio || 1, 1.5);
        gl.setPixelRatio(Math.max(0.68, baseDpr * adaptiveQuality.drsScale));
        onEffectiveQualityChange?.(adaptiveQuality.effectiveTier, adaptiveQuality.drsScale);
      }

      if (fps > 0) {
        fpsSumRef.current += fps;
        fpsSamplesRef.current += 1;
        if (fps < minFpsRef.current) minFpsRef.current = fps;
      }

      const perfWithMem = performance as Performance & {
        memory?: { usedJSHeapSize: number };
      };
      const heapMb = perfWithMem.memory
        ? perfWithMem.memory.usedJSHeapSize / 1048576
        : null;

      const dpr = gl.getPixelRatio();
      const dt = devTelemetryRef.current;
      perfStatsRef.current = { fps, calls, triangles };
      dt.fps = fps;
      dt.avgFps = fpsSamplesRef.current
        ? Math.round(fpsSumRef.current / fpsSamplesRef.current)
        : fps;
      dt.minFps = minFpsRef.current === Infinity ? fps : minFpsRef.current;
      dt.frameTimeMs = emaFrameMsRef.current;
      dt.calls = calls;
      dt.triangles = triangles;
      dt.geometries = gl.info.memory.geometries;
      dt.textures = gl.info.memory.textures;
      dt.heapMb = heapMb;
      dt.graphicsPreset = preset;
      dt.effectivePreset = adaptiveQuality.effectiveTier;
      dt.resolution = `${Math.round(size.width * dpr)}×${Math.round(size.height * dpr)} @${dpr.toFixed(2)}x`;
      dt.cameraPos = [camera.position.x, camera.position.y, camera.position.z];

      framesRef.current = 0;
      lastTimeRef.current = now;
    }
  });

  return null;
};
