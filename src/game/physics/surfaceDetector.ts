import { RoadSurface, WeatherMode } from "@/types/game";
import { isPointOnDrivableRoad } from "@/game/physics/roadBoundaries";

export interface SurfaceProperties {
  surface: RoadSurface;
  grip: number;
  rollingDrag: number;
}

export const MUD_ZONES: Array<{ x: number; z: number; r: number }> = [
  { x: -56, z: 36, r: 5.5 },
  { x: 56, z: -82, r: 5.5 },
  { x: -112, z: -22, r: 5.5 },
];

export const GRAVEL_ZONES: Array<{ x: number; z: number; w: number; d: number }> = [
  { x: 112, z: 18, w: 12, d: 18 },
  { x: -24, z: -148, w: 24, d: 14 },
];

export function detectRoadSurface(
  x: number,
  z: number,
  weather: WeatherMode
): SurfaceProperties {
  for (const m of MUD_ZONES) {
    if (Math.hypot(x - m.x, z - m.z) < m.r) {
      return { surface: "mud", grip: 0.48, rollingDrag: 1.45 };
    }
  }

  for (const g of GRAVEL_ZONES) {
    if (Math.abs(x - g.x) < g.w / 2 && Math.abs(z - g.z) < g.d / 2) {
      return { surface: "gravel", grip: 0.65, rollingDrag: 0.65 };
    }
  }

  const onRoad = isPointOnDrivableRoad(x, z);

  if (!onRoad) {
    // Non-drivable footpath / curb edge / park margin
    return { surface: "gravel", grip: 0.58, rollingDrag: 1.1 };
  }

  if (weather === "rain") {
    return { surface: "wet_asphalt", grip: 0.72, rollingDrag: 0.2 };
  }

  return { surface: "asphalt", grip: 1.0, rollingDrag: 0.25 };
}
