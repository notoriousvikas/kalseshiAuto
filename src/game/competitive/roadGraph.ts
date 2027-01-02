/**
 * Drivable Road-Graph Pathfinder & Route Data for Auto Kalesh Competitive Modes.
 * Built directly over the real South City Hub road grid (ROAD_COORDS = -112,-56,0,56,112),
 * so every node, lane, spawn slot, pickup, drop-off, and checkpoint lies strictly on drivable asphalt.
 */
import { ROAD_COORDS } from "@/game/config/constants";

export interface RoadNode {
  id: number;
  gx: number;
  gz: number;
  x: number;
  z: number;
}

const COORDS = ROAD_COORDS as readonly number[]; // [-112, -56, 0, 56, 112]
const N = COORDS.length; // 5 x 5 = 25 intersections

export const ROAD_NODES: RoadNode[] = [];
for (let gz = 0; gz < N; gz++) {
  for (let gx = 0; gx < N; gx++) {
    ROAD_NODES.push({
      id: gz * N + gx,
      gx,
      gz,
      x: COORDS[gx],
      z: COORDS[gz],
    });
  }
}

export function nearestRoadNode(x: number, z: number): RoadNode {
  let best = ROAD_NODES[0];
  let bestD = Infinity;
  for (let i = 0; i < ROAD_NODES.length; i++) {
    const nd = ROAD_NODES[i];
    const d = (nd.x - x) ** 2 + (nd.z - z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = nd;
    }
  }
  return best;
}

function getNeighbors(id: number): number[] {
  const nd = ROAD_NODES[id];
  const out: number[] = [];
  if (nd.gx > 0) out.push(nd.gz * N + (nd.gx - 1));
  if (nd.gx < N - 1) out.push(nd.gz * N + (nd.gx + 1));
  if (nd.gz > 0) out.push((nd.gz - 1) * N + nd.gx);
  if (nd.gz < N - 1) out.push((nd.gz + 1) * N + nd.gx);
  return out;
}

/**
 * A* shortest drivable road path across the 5x5 intersection graph.
 * Returns world waypoints [x, z] including exact final goal point.
 * Optionally penalizes intersections near an avoided rival position (for tactical defending!).
 */
export function findRoadPath(
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number,
  avoidPos?: [number, number] | null
): [number, number][] {
  const s = nearestRoadNode(startX, startZ);
  const g = nearestRoadNode(goalX, goalZ);
  if (s.id === g.id) return [[goalX, goalZ]];

  const gScore = new Float64Array(ROAD_NODES.length).fill(Infinity);
  const fScore = new Float64Array(ROAD_NODES.length).fill(Infinity);
  const cameFrom = new Int32Array(ROAD_NODES.length).fill(-1);
  const closed = new Uint8Array(ROAD_NODES.length);
  const open = new Set<number>([s.id]);

  gScore[s.id] = 0;
  fScore[s.id] = Math.hypot(g.x - s.x, g.z - s.z);

  while (open.size > 0) {
    let cur = -1;
    let bestF = Infinity;
    for (const id of open) {
      if (fScore[id] < bestF) {
        bestF = fScore[id];
        cur = id;
      }
    }
    if (cur === -1) break;
    if (cur === g.id) {
      const pts: [number, number][] = [];
      let k = cur;
      while (k !== -1) {
        pts.push([ROAD_NODES[k].x, ROAD_NODES[k].z]);
        k = cameFrom[k];
      }
      pts.reverse();
      // Drop starting intersection if already close so bot doesn't backtrack!
      if (pts.length > 1 && Math.hypot(pts[0][0] - startX, pts[0][1] - startZ) < 12) {
        pts.shift();
      }
      pts[pts.length - 1] = [goalX, goalZ];
      return pts;
    }
    open.delete(cur);
    closed[cur] = 1;
    const cn = ROAD_NODES[cur];
    const nbs = getNeighbors(cur);
    for (let i = 0; i < nbs.length; i++) {
      const nid = nbs[i];
      if (closed[nid]) continue;
      const nb = ROAD_NODES[nid];
      let stepCost = Math.hypot(nb.x - cn.x, nb.z - cn.z);
      if (avoidPos) {
        const dAvoid = Math.hypot(nb.x - avoidPos[0], nb.z - avoidPos[1]);
        if (dAvoid < 48) stepCost += (48 - dAvoid) * 2.5;
      }
      const tent = gScore[cur] + stepCost;
      if (tent < gScore[nid]) {
        cameFrom[nid] = cur;
        gScore[nid] = tent;
        fScore[nid] = tent + Math.hypot(g.x - nb.x, g.z - nb.z);
        open.add(nid);
      }
    }
  }
  return [[goalX, goalZ]];
}

/**
 * Separate valid road starting grid for all 5 competitors (Player + 4 Bots).
 * Player sits in front-center pole row (clear straight shot down x=0 boulevard facing -Z).
 */
export const COMPETITIVE_SPAWN_GRID: Array<{ pos: [number, number, number]; yaw: number }> = [
  { pos: [3.4, 0.08, -14.2], yaw: Math.PI },   // Slot 0: Player (clear right lane, unobstructed chase camera at z≈-8.9)
  { pos: [-3.4, 0.08, -14.2], yaw: Math.PI },  // Slot 1: Raju (parallel left lane)
  { pos: [-3.4, 0.08, -9.8], yaw: Math.PI },   // Slot 2: Bunty (rear left lane — clear of player camera sightline)
  { pos: [3.4, 0.08, -6.2], yaw: Math.PI },    // Slot 3: Meera (rear right lane behind camera, clear of [0,0] fountain)
  { pos: [-3.4, 0.08, -5.8], yaw: Math.PI },   // Slot 4: Vikram (back left lane, clear of [0,0] fountain)
];

/** Curated road-aligned pickup & drop-off stops guaranteed clear of buildings & pillars */
export interface ShowdownStop {
  id: string;
  label: string;
  pos: [number, number, number];
}

export const SHOWDOWN_STOPS: ShowdownStop[] = [
  { id: "cp-north", label: "Connaught Avenue", pos: [3.5, 0.1, -56] },
  { id: "sadar", label: "Chandni Chowk Corner", pos: [-56, 0.1, -56] },
  { id: "du-north", label: "DU North Campus", pos: [56, 0.1, -56] },
  { id: "ring-nw", label: "Ring Road NW", pos: [-56, 0.1, -112] },
  { id: "ring-ne", label: "Kashmere Gate", pos: [56, 0.1, -112] },
  { id: "karol", label: "Karol Bagh Turn", pos: [-112, 0.1, -56] },
  { id: "rajouri", label: "Rajouri Market", pos: [-112, 0.1, 56] },
  { id: "shanti", label: "Shanti Nagar", pos: [-56, 0.1, 56] },
  { id: "india-gate", label: "India Gate Lawn", pos: [3.5, 0.1, 56] },
  { id: "station", label: "Railway Junction", pos: [56, 0.1, 56] },
  { id: "east-ring", label: "East Ring Road", pos: [112, 0.1, -56] },
  { id: "south-east", label: "SE Metro Crossing", pos: [112, 0.1, 56] },
];

/**
 * Connected 8-checkpoint Dash Race circuit strictly following South City Hub's real roads
 * (zero shortcuts through buildings — and x=3.5 clears every x=0 Delhi Metro pillar!).
 */
export const DASH_RACE_CHECKPOINTS: Array<{ id: number; label: string; pos: [number, number, number] }> = [
  { id: 1, label: "Connaught Avenue", pos: [3.5, 0.15, -56] },
  { id: 2, label: "Ring Road North", pos: [3.5, 0.15, -112] },
  { id: 3, label: "Kashmere Gate", pos: [56, 0.15, -112] },
  { id: 4, label: "East Ring Crossing", pos: [112, 0.15, -112] },
  { id: 5, label: "SE Metro Crossing", pos: [112, 0.15, 56] },
  { id: 6, label: "Railway Junction", pos: [56, 0.15, 56] },
  { id: 7, label: "India Gate Lawn", pos: [3.5, 0.15, 56] },
  { id: 8, label: "Finish: Central Chowk", pos: [3.5, 0.15, -5.8] },
];

/** Compute remaining distance along ordered Dash Race checkpoints from (x, z) starting at cpIdx */
export function computeRouteDistanceRemaining(x: number, z: number, cpIdx: number): number {
  const n = DASH_RACE_CHECKPOINTS.length;
  if (cpIdx >= n) return 0;
  let total = Math.hypot(
    DASH_RACE_CHECKPOINTS[cpIdx].pos[0] - x,
    DASH_RACE_CHECKPOINTS[cpIdx].pos[2] - z
  );
  for (let i = cpIdx; i < n - 1; i++) {
    const a = DASH_RACE_CHECKPOINTS[i].pos;
    const b = DASH_RACE_CHECKPOINTS[i + 1].pos;
    total += Math.hypot(b[0] - a[0], b[2] - a[2]);
  }
  return total;
}

export const DASH_RACE_TOTAL_DISTANCE = computeRouteDistanceRemaining(0, -10, 0);
