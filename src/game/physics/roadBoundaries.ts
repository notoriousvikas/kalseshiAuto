/**
 * Unified Spatial Drivable Road Boundary & Footprint Enforcement Engine.
 * Covers South City Hub (5x5 grid + explicit park/pillar exclusions), inter-district
 * expressway connectors, and all 6 real OpenStreetMap Delhi districts (O(1) spatial hash).
 *
 * Non-drivable areas enforced:
 * - Footpaths & sidewalks
 * - Public parks, gardens, lawns & water canals (Shanti Vatika, Central Park, India Gate lawns)
 * - Buildings, houses, compound walls, shops & stalls
 * - Pedestrian-only plazas/ways (highway === "pedestrian" | "footway" | "path" | "steps" | "cycleway")
 * - Road dividers, planters, metro pillar bases & empty background ground
 */
import { ROAD_COORDS, ROAD_WIDTH } from "@/game/config/constants";
import { isClosedPolyline, smoothRoadPolyline } from "@/game/world/osm/roadSpline";
import type { OsmDataset } from "@/game/world/osm/types";

export const HUB_ROAD_HALF_WIDTH = ROAD_WIDTH / 2; // 7.0m — matches painted curb line 1:1
export const HUB_BLOCK_CENTERS = [-84, -28, 28, 84] as const;
export const HUB_BLOCK_HALF = 21.0; // 42x42m city blocks between ROAD_COORDS
export const HUB_BLOCK_CORNER_RADIUS = 5.5; // Shared rounded intersection fillet radius!
const CELL_SIZE = 32;
const NON_DRIVABLE_HW = new Set(["pedestrian", "footway", "path", "steps", "cycleway"]);

interface RoadSegment {
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  dx: number;
  dz: number;
  lenSq: number;
  halfWidth: number;
}

const spatialGrid = new Map<string, RoadSegment[]>();
const registeredDistricts = new Set<string>();
let connectorsInitialized = false;

function cellKey(cx: number, cz: number): string {
  return `${cx},${cz}`;
}

function insertSegment(seg: RoadSegment) {
  const pad = seg.halfWidth + 4;
  const minCx = Math.floor((Math.min(seg.x1, seg.x2) - pad) / CELL_SIZE);
  const maxCx = Math.floor((Math.max(seg.x1, seg.x2) + pad) / CELL_SIZE);
  const minCz = Math.floor((Math.min(seg.z1, seg.z2) - pad) / CELL_SIZE);
  const maxCz = Math.floor((Math.max(seg.z1, seg.z2) + pad) / CELL_SIZE);

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const k = cellKey(cx, cz);
      let list = spatialGrid.get(k);
      if (!list) {
        list = [];
        spatialGrid.set(k, list);
      }
      list.push(seg);
    }
  }
}

function addPolyline(pts: [number, number][], halfWidth: number) {
  for (let i = 0; i < pts.length - 1; i++) {
    const [x1, z1] = pts[i];
    const [x2, z2] = pts[i + 1];
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz;
    if (lenSq < 0.04) continue;
    insertSegment({ x1, z1, x2, z2, dx, dz, lenSq, halfWidth });
  }
}

function ensureConnectorsInitialized() {
  if (connectorsInitialized) return;
  connectorsInitialized = true;

  // Janpath Portal (South Hub <-> Connaught Place Outer Circle)
  addPolyline([[0, -155], [0, -262]], 7.2);
  // South Hub <-> India Gate Expressway
  addPolyline([[112, 158], [518, 1610]], 8.2);
  // Connaught Place <-> Old Delhi Arterial
  addPolyline([[12, -1042], [1116, -2640]], 7.2);
}

/** Register real drivable road segments from any loaded OSM district JSON into the O(1) spatial hash */
export function registerOsmRoadDataset(districtKey: string, data: OsmDataset): void {
  ensureConnectorsInitialized();
  if (registeredDistricts.has(districtKey)) return;
  registeredDistricts.add(districtKey);

  for (let i = 0; i < data.roads.length; i++) {
    const r = data.roads[i];
    if (NON_DRIVABLE_HW.has(r.highway)) continue;
    // Register EXACT same Catmull-Rom smoothed spline points rendered visually (zero curve drift & no fake chords!)
    const closed = isClosedPolyline(r.pts);
    const smoothed = smoothRoadPolyline(r.pts, closed);
    const hw = Math.max(3.6, (r.width || 7.5) * 0.5);
    addPolyline(smoothed, hw);
  }
}

export function isDistrictBoundaryRegistered(districtKey: string): boolean {
  return registeredDistricts.has(districtKey);
}

export interface RoadBoundaryQuery {
  onRoad: boolean;
  /** <= 0 when inside road asphalt; > 0 meters PAST the road curb edge */
  distSigned: number;
  /** Unit normal pointing strictly back INTO drivable asphalt */
  nx: number;
  nz: number;
  nearestX: number;
  nearestZ: number;
}

const METRO_PILLAR_Z = [-136, -92, -48, 48, 92, 136] as const;

function checkHubExclusion(x: number, z: number): RoadBoundaryQuery | null {
  // Shanti Vatika Public Park ([-28, 28], 37.6 x 37.6m)
  const px0 = -47.0;
  const px1 = -9.0;
  const pz0 = 9.0;
  const pz1 = 47.0;
  if (x > px0 && x < px1 && z > pz0 && z < pz1) {
    const dL = x - px0;
    const dR = px1 - x;
    const dT = z - pz0;
    const dB = pz1 - z;
    const m = Math.min(dL, dR, dT, dB);
    if (m === dL) return { onRoad: false, distSigned: m, nx: -1, nz: 0, nearestX: px0, nearestZ: z };
    if (m === dR) return { onRoad: false, distSigned: m, nx: 1, nz: 0, nearestX: px1, nearestZ: z };
    if (m === dT) return { onRoad: false, distSigned: m, nx: 0, nz: -1, nearestX: x, nearestZ: pz0 };
    return { onRoad: false, distSigned: m, nx: 0, nz: 1, nearestX: x, nearestZ: pz1 };
  }

  // Central Sandstone Fountain Planter (radius 4.65m around [0, 0])
  const dF = Math.hypot(x, z);
  if (dF < 4.65) {
    const inv = dF > 0.01 ? 1 / dF : 0;
    const nx = dF > 0.01 ? x * inv : 1;
    const nz = dF > 0.01 ? z * inv : 0;
    return { onRoad: false, distSigned: 4.65 - dF, nx, nz, nearestX: nx * 4.65, nearestZ: nz * 4.65 };
  }

  // Delhi Metro concrete T-pillars along x=0 boulevard
  if (Math.abs(x) < 1.35) {
    for (let i = 0; i < METRO_PILLAR_Z.length; i++) {
      const pz = METRO_PILLAR_Z[i];
      const dz = z - pz;
      const d = Math.hypot(x, dz);
      if (d < 1.32) {
        const inv = d > 0.01 ? 1 / d : 0;
        const nx = d > 0.01 ? x * inv : 1;
        const nz = d > 0.01 ? dz * inv : 0;
        return { onRoad: false, distSigned: 1.32 - d, nx, nz, nearestX: nx * 1.32, nearestZ: pz + nz * 1.32 };
      }
    }
  }
  return null;
}

function querySouthHub(x: number, z: number): RoadBoundaryQuery {
  const excl = checkHubExclusion(x, z);
  if (excl) return excl;

  // Authorized Janpath & India Gate portal aprons at North/South edges
  if (Math.abs(x) <= 7.2 && z <= -155 && z >= -184) {
    return { onRoad: true, distSigned: Math.abs(x) - 7.2, nx: x > 0 ? -1 : 1, nz: 0, nearestX: x, nearestZ: z };
  }
  if (Math.abs(x - 112) <= 8.2 && z >= 155 && z <= 184) {
    return { onRoad: true, distSigned: Math.abs(x - 112) - 8.2, nx: x > 112 ? -1 : 1, nz: 0, nearestX: x, nearestZ: z };
  }

  // Exact rounded-box SDF check for all 16 South City Hub blocks (matches 5.5m curved corner curbs 1:1!)
  const inner = HUB_BLOCK_HALF - HUB_BLOCK_CORNER_RADIUS; // 15.5
  for (let bi = 0; bi < HUB_BLOCK_CENTERS.length; bi++) {
    const bx = HUB_BLOCK_CENTERS[bi];
    if (Math.abs(x - bx) > HUB_BLOCK_HALF) continue;
    for (let bj = 0; bj < HUB_BLOCK_CENTERS.length; bj++) {
      const bz = HUB_BLOCK_CENTERS[bj];
      const lx = x - bx;
      const lz = z - bz;
      if (Math.abs(lz) > HUB_BLOCK_HALF) continue;
      const qx = Math.abs(lx) - inner;
      const qz = Math.abs(lz) - inner;
      const ox = Math.max(qx, 0);
      const oz = Math.max(qz, 0);
      const extD = Math.hypot(ox, oz);
      const sdf = extD + Math.min(Math.max(qx, qz), 0) - HUB_BLOCK_CORNER_RADIUS;
      if (sdf < 0) {
        // Vehicle point penetrated inside rounded sidewalk/building block -> push straight along arc normal!
        let nx = 0;
        let nz = 0;
        if (extD > 0.001) {
          nx = (lx >= 0 ? ox : -ox) / extD;
          nz = (lz >= 0 ? oz : -oz) / extD;
        } else if (qx > qz) {
          nx = lx >= 0 ? 1 : -1;
        } else {
          nz = lz >= 0 ? 1 : -1;
        }
        const pen = -sdf;
        return {
          onRoad: false,
          distSigned: pen,
          nx,
          nz,
          nearestX: x + nx * pen,
          nearestZ: z + nz * pen,
        };
      }
    }
  }

  // Exact distance to nearest N-S or E-W road corridor (ROAD_COORDS = -112..112, length ±162m)
  let bestSigned = Infinity;
  let bestNx = 0;
  let bestNz = 0;
  let bestRx = x;
  let bestRz = z;
  const maxExt = 162;

  for (let i = 0; i < ROAD_COORDS.length; i++) {
    const rc = ROAD_COORDS[i];

    // N-S road at x = rc
    const clampedZ = Math.max(-maxExt, Math.min(maxExt, z));
    const dx = x - rc;
    const dz = z - clampedZ;
    const distNS = Math.hypot(dx, dz);
    const signedNS = distNS - HUB_ROAD_HALF_WIDTH;
    if (signedNS < bestSigned) {
      bestSigned = signedNS;
      const inv = distNS > 0.001 ? 1 / distNS : 0;
      bestNx = distNS > 0.001 ? -dx * inv : 0;
      bestNz = distNS > 0.001 ? -dz * inv : 0;
      bestRx = rc + (distNS > 0.001 ? dx * inv * Math.min(distNS, HUB_ROAD_HALF_WIDTH) : 0);
      bestRz = clampedZ + (distNS > 0.001 ? dz * inv * Math.min(distNS, HUB_ROAD_HALF_WIDTH) : 0);
    }

    // E-W road at z = rc
    const clampedX = Math.max(-maxExt, Math.min(maxExt, x));
    const ex = x - clampedX;
    const ez = z - rc;
    const distEW = Math.hypot(ex, ez);
    const signedEW = distEW - HUB_ROAD_HALF_WIDTH;
    if (signedEW < bestSigned) {
      bestSigned = signedEW;
      const inv = distEW > 0.001 ? 1 / distEW : 0;
      bestNx = distEW > 0.001 ? -ex * inv : 0;
      bestNz = distEW > 0.001 ? -ez * inv : 0;
      bestRx = clampedX + (distEW > 0.001 ? ex * inv * Math.min(distEW, HUB_ROAD_HALF_WIDTH) : 0);
      bestRz = rc + (distEW > 0.001 ? ez * inv * Math.min(distEW, HUB_ROAD_HALF_WIDTH) : 0);
    }
  }

  // Smooth rounded intersection aprons: if inside corner fillet band between straight road edges,
  // it's valid drivable asphalt (we already rejected penetration into rounded blocks above!)
  if (bestSigned > 0 && Math.abs(x) <= 105 && Math.abs(z) <= 105) {
    return { onRoad: true, distSigned: -0.1, nx: 0, nz: 0, nearestX: x, nearestZ: z };
  }

  // Smooth outer ring road straight spans (±148, |coord| <= 122)
  for (const sign of [-1, 1] as const) {
    const rx = sign * 148;
    const cz = Math.max(-122, Math.min(122, z));
    const dx = x - rx;
    const dz = z - cz;
    const dNS = Math.hypot(dx, dz);
    const sNS = dNS - HUB_ROAD_HALF_WIDTH;
    if (sNS < bestSigned) {
      bestSigned = sNS;
      const inv = dNS > 0.001 ? 1 / dNS : 0;
      bestNx = dNS > 0.001 ? -dx * inv : 0;
      bestNz = dNS > 0.001 ? -dz * inv : 0;
      bestRx = rx + (dNS > 0.001 ? dx * inv * Math.min(dNS, HUB_ROAD_HALF_WIDTH) : 0);
      bestRz = cz + (dNS > 0.001 ? dz * inv * Math.min(dNS, HUB_ROAD_HALF_WIDTH) : 0);
    }

    const rz = sign * 148;
    const cx = Math.max(-122, Math.min(122, x));
    const ex = x - cx;
    const ez = z - rz;
    const dEW = Math.hypot(ex, ez);
    const sEW = dEW - HUB_ROAD_HALF_WIDTH;
    if (sEW < bestSigned) {
      bestSigned = sEW;
      const inv = dEW > 0.001 ? 1 / dEW : 0;
      bestNx = dEW > 0.001 ? -ex * inv : 0;
      bestNz = dEW > 0.001 ? -ez * inv : 0;
      bestRx = cx + (dEW > 0.001 ? ex * inv * Math.min(dEW, HUB_ROAD_HALF_WIDTH) : 0);
      bestRz = rz + (dEW > 0.001 ? ez * inv * Math.min(dEW, HUB_ROAD_HALF_WIDTH) : 0);
    }
  }

  // Smooth outer ring road quadrant corners (centered ±122, ±122, radius 26m, width 14m)
  if (Math.abs(x) > 122 && Math.abs(z) > 122) {
    const cx = x > 0 ? 122 : -122;
    const cz = z > 0 ? 122 : -122;
    const dArc = Math.hypot(x - cx, z - cz);
    const sArc = Math.abs(dArc - 26) - HUB_ROAD_HALF_WIDTH;
    if (sArc < bestSigned) {
      bestSigned = sArc;
      const signIn = dArc > 26 ? -1 : 1;
      const inv = dArc > 0.01 ? 1 / dArc : 0;
      bestNx = (x - cx) * inv * signIn;
      bestNz = (z - cz) * inv * signIn;
      bestRx = cx + (x - cx) * inv * Math.max(26 - HUB_ROAD_HALF_WIDTH, Math.min(26 + HUB_ROAD_HALF_WIDTH, dArc));
      bestRz = cz + (z - cz) * inv * Math.max(26 - HUB_ROAD_HALF_WIDTH, Math.min(26 + HUB_ROAD_HALF_WIDTH, dArc));
    }
  }

  return {
    onRoad: bestSigned <= 0,
    distSigned: bestSigned,
    nx: bestNx,
    nz: bestNz,
    nearestX: bestRx,
    nearestZ: bestRz,
  };
}

function querySpatialSegments(x: number, z: number, strictOffRoad = false): RoadBoundaryQuery {
  const cx = Math.floor(x / CELL_SIZE);
  const cz = Math.floor(z / CELL_SIZE);

  let bestSigned = Infinity;
  let bestNx = 0;
  let bestNz = 0;
  let bestRx = x;
  let bestRz = z;
  let foundAny = false;

  // Query 3x3 cell neighborhood to find accurate inward normal near curb boundaries
  for (let ox = -1; ox <= 1; ox++) {
    for (let oz = -1; oz <= 1; oz++) {
      const list = spatialGrid.get(cellKey(cx + ox, cz + oz));
      if (!list) continue;
      foundAny = true;
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const t = Math.max(0, Math.min(1, ((x - s.x1) * s.dx + (z - s.z1) * s.dz) / s.lenSq));
        const px = s.x1 + s.dx * t;
        const pz = s.z1 + s.dz * t;
        const dx = x - px;
        const dz = z - pz;
        const dist = Math.hypot(dx, dz);
        const signed = dist - s.halfWidth;
        if (signed < bestSigned) {
          bestSigned = signed;
          const inv = dist > 0.001 ? 1 / dist : 0;
          bestNx = dist > 0.001 ? -dx * inv : 0;
          bestNz = dist > 0.001 ? -dz * inv : 0;
          const clampDist = Math.min(dist, s.halfWidth);
          bestRx = px + (dist > 0.001 ? dx * inv * clampDist : 0);
          bestRz = pz + (dist > 0.001 ? dz * inv * clampDist : 0);
        }
      }
    }
  }

  if (!foundAny) {
    if (strictOffRoad) {
      // Deep inside a registered district park, lawn, canal, or empty ground — strictly NON-DRIVABLE!
      return { onRoad: false, distSigned: 16, nx: 0, nz: 0, nearestX: x, nearestZ: z };
    }
    // Unregistered/distant area — fail safe so async loading never locks vehicle movement
    return { onRoad: true, distSigned: -1, nx: 0, nz: 0, nearestX: x, nearestZ: z };
  }

  return {
    onRoad: bestSigned <= 0,
    distSigned: bestSigned,
    nx: bestNx,
    nz: bestNz,
    nearestX: bestRx,
    nearestZ: bestRz,
  };
}

function getActiveOsmDistrictKey(x: number, z: number): string | null {
  if (x < -6500) return "rajouri-garden";
  if (x < -1800 && z < -1500) return "karol-bagh";
  if (z > 6500) return "hauz-khas";
  if (z < -2300) return "old-delhi";
  if (z < -182) return "cp";
  if (z > 650 || x > 380) return "india-gate";
  return null;
}

/** Query signed distance to nearest valid drivable road edge anywhere in Greater Delhi */
export function queryNearestDrivablePoint(x: number, z: number): RoadBoundaryQuery {
  ensureConnectorsInitialized();

  // Check if strictly inside South City Hub box first
  if (Math.abs(x) <= 178 && Math.abs(z) <= 178) {
    return querySouthHub(x, z);
  }

  // Fail safe while an outer OSM district JSON is still streaming in
  const key = getActiveOsmDistrictKey(x, z);
  const strict = key !== null && registeredDistricts.has(key);
  if (key && !registeredDistricts.has(key)) {
    return { onRoad: true, distSigned: -1, nx: 0, nz: 0, nearestX: x, nearestZ: z };
  }

  return querySpatialSegments(x, z, strict);
}

/** Fast boolean check whether world point (x, z) lies strictly on designated drivable asphalt */
export function isPointOnDrivableRoad(x: number, z: number): boolean {
  return queryNearestDrivablePoint(x, z).onRoad;
}

export interface BoundaryEnforcementResult {
  hitCurb: boolean;
  impactSpeed: number;
  correctedX: number;
  correctedZ: number;
  vx: number;
  vz: number;
}

// 6 footprint sample offsets (full width & length of Bajaj RE auto-rickshaw)
const FOOTPRINT_OFFSETS: ReadonlyArray<[number, number]> = [
  [0, 1.18],        // Front nose bumper
  [-0.64, 0.92],    // Front-left corner
  [0.64, 0.92],     // Front-right corner
  [-0.64, -1.16],   // Rear-left corner
  [0.64, -1.16],    // Rear-right corner
  [0, -1.24],       // Rear bumper
];

/**
 * Full-footprint swept road-boundary validator & smooth curb sliding solver.
 * - Prevents crossing onto footpaths, parks, dividers, pedestrian plazas, or empty ground.
 * - Cancels ONLY the outward velocity component so vehicles slide naturally along curbs.
 * - Caps single-step pushback so vehicles never teleport or jitter.
 */
export function enforceVehicleRoadBoundary(
  x: number,
  z: number,
  yaw: number,
  vx: number,
  vz: number,
  dt: number,
  halfWidthScale = 1.0,
  halfLengthScale = 1.0
): BoundaryEnforcementResult {
  const predX = x + vx * dt;
  const predZ = z + vz * dt;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);

  let worstOver = 0;
  let worstQ: RoadBoundaryQuery | null = null;

  for (let i = 0; i < FOOTPRINT_OFFSETS.length; i++) {
    const ox = FOOTPRINT_OFFSETS[i][0] * halfWidthScale;
    const oz = FOOTPRINT_OFFSETS[i][1] * halfLengthScale;
    const px = predX + ox * cosY + oz * sinY;
    const pz = predZ - ox * sinY + oz * cosY;
    const q = queryNearestDrivablePoint(px, pz);
    if (!q.onRoad && q.distSigned > worstOver) {
      worstOver = q.distSigned;
      worstQ = q;
    }
  }

  if (!worstQ || worstOver <= 0.01) {
    return { hitCurb: false, impactSpeed: 0, correctedX: x, correctedZ: z, vx, vz };
  }

  const { nx, nz } = worstQ;
  const vDotN = vx * nx + vz * nz; // < 0 means moving OUT into footpath/park!
  let outVx = vx;
  let outVz = vz;
  let impactSpeed = 0;

  if (vDotN > 0.35) {
    // Player/bot is actively reversing or steering BACK onto drivable asphalt — never snag them!
    return { hitCurb: false, impactSpeed: 0, correctedX: x, correctedZ: z, vx, vz };
  }

  if (vDotN < 0) {
    impactSpeed = -vDotN;
    // Strip outward component, preserve smooth tangent sliding parallel to curb
    outVx -= nx * vDotN;
    outVz -= nz * vDotN;
    // Realistic mild curb friction/deceleration on angled scrape
    if (impactSpeed > 1.8) {
      outVx *= 0.88;
      outVz *= 0.88;
    }
  }

  // Smooth capped inward correction (prevents teleporting or snapping to road center!)
  const push = Math.min(worstOver, 0.34);
  const correctedX = x + nx * push;
  const correctedZ = z + nz * push;

  return {
    hitCurb: impactSpeed > 0.6 || worstOver > 0.08,
    impactSpeed,
    correctedX,
    correctedZ,
    vx: outVx,
    vz: outVz,
  };
}
