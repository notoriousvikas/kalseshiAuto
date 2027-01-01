export interface DevTelemetryState {
  fps: number;
  avgFps: number;
  minFps: number;
  frameTimeMs: number;
  calls: number;
  triangles: number;
  geometries: number;
  textures: number;
  heapMb: number | null;
  graphicsPreset: string;
  effectivePreset: string;
  resolution: string;
  playerMode: "DRIVING" | "ON_FOOT";
  playerPos: [number, number, number];
  vehicleSpeedKmh: number;
  vehicleHeadingDeg: number;
  vehicleGroundedWheels: number;
  vehicleGroundDist: number;
  vehicleForwardSpeed: number;
  vehicleLongAccel: number;
  vehicleLatG: number;
  vehicleSlipDeg: number;
  vehicleGear: string;
  vehicleSteerAngle: number;
  vehicleIsNitro: boolean;
  vehicleIsDrifting: boolean;
  footGrounded: boolean;
  footGroundDist: number;
  cameraPos: [number, number, number];
  loadedAssets: number;
  totalAssets: number;
  failedAssets: string[];
  activeDistrict: string;
  loadedDistricts: number;
  streamedChunks: number;
  totalChunks: number;
  activeColliderChunks: number;
}

export const devTelemetryRef: { current: DevTelemetryState } = {
  current: {
    fps: 0,
    avgFps: 0,
    minFps: 0,
    frameTimeMs: 0,
    calls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    heapMb: null,
    graphicsPreset: "medium",
    effectivePreset: "medium",
    resolution: "",
    playerMode: "DRIVING",
    playerPos: [0, 0, 0],
    vehicleSpeedKmh: 0,
    vehicleHeadingDeg: 0,
    vehicleGroundedWheels: 0,
    vehicleGroundDist: 0,
    vehicleForwardSpeed: 0,
    vehicleLongAccel: 0,
    vehicleLatG: 0,
    vehicleSlipDeg: 0,
    vehicleGear: "N",
    vehicleSteerAngle: 0,
    vehicleIsNitro: false,
    vehicleIsDrifting: false,
    footGrounded: false,
    footGroundDist: 0,
    cameraPos: [0, 0, 0],
    loadedAssets: 0,
    totalAssets: 0,
    failedAssets: [],
    activeDistrict: "South City Hub",
    loadedDistricts: 2,
    streamedChunks: 0,
    totalChunks: 0,
    activeColliderChunks: 0,
  },
};
