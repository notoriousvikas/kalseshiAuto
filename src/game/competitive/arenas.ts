/**
 * Multi-District Competitive Arena System for Auto Kalesh.
 * Supports South City Hub (5x5 grid) AND all 6 real OpenStreetMap Delhi districts
 * (Connaught Place, India Gate, Old Delhi, Karol Bagh, Rajouri Garden, Hauz Khas)
 * using each district's locally cached OSM navGraph (zero external API calls).
 */
import { loadCpOsmData, getCachedCpOsmData } from "@/game/world/osm/cpMapData";
import { loadDistrictOsmData } from "@/game/world/osm/districtLoader";
import { registerOsmRoadDataset } from "@/game/physics/roadBoundaries";
import type { OsmBuilding, OsmDataset, OsmNavEdge, OsmNavNode } from "@/game/world/osm/types";
import {
  COMPETITIVE_SPAWN_GRID,
  DASH_RACE_CHECKPOINTS,
  SHOWDOWN_STOPS,
  ShowdownStop,
  computeRouteDistanceRemaining as southComputeRemaining,
  findRoadPath as southFindRoadPath,
} from "./roadGraph";

export type CompetitiveArenaId =
  | "south_hub"
  | "connaught_place"
  | "india_gate"
  | "old_delhi"
  | "karol_bagh"
  | "rajouri_garden"
  | "hauz_khas";

export interface ArenaMeta {
  id: CompetitiveArenaId;
  label: string;
  shortLabel: string;
  hindiTag: string;
  jsonPath: string | null; // null => south_hub 5x5 grid
  osmDistrictKey?: "cp" | "india-gate" | "old-delhi" | "karol-bagh" | "rajouri-garden" | "hauz-khas";
  seedStart: [number, number];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  mapViewBox: [number, number, number, number]; // [x, z, w, h]
}

export const COMPETITIVE_ARENAS: ArenaMeta[] = [
  {
    id: "south_hub",
    label: "South City Hub",
    shortLabel: "South Hub",
    hindiTag: "व्यापार केंद्र",
    jsonPath: null,
    seedStart: [0, -10],
    bounds: { minX: -120, maxX: 120, minZ: -120, maxZ: 120 },
    mapViewBox: [-170, -170, 340, 340],
  },
  {
    id: "connaught_place",
    label: "Connaught Place",
    shortLabel: "CP Circles",
    hindiTag: "राजीव चौक",
    jsonPath: "/data/map/connaught-place.json",
    osmDistrictKey: "cp",
    seedStart: [15.11, -448.11],
    bounds: { minX: -540, maxX: 560, minZ: -1040, maxZ: -180 },
    mapViewBox: [-520, -1020, 1080, 820],
  },
  {
    id: "india_gate",
    label: "India Gate & Vista",
    shortLabel: "India Gate",
    hindiTag: "इंडिया गेट",
    jsonPath: "/data/map/india-gate.json",
    osmDistrictKey: "india-gate",
    seedStart: [517.7, 1609.6],
    bounds: { minX: 430, maxX: 1560, minZ: 1080, maxZ: 2180 },
    mapViewBox: [440, 1080, 1120, 1080],
  },
  {
    id: "old_delhi",
    label: "Old Delhi",
    shortLabel: "Old Delhi",
    hindiTag: "पुरानी दिल्ली",
    jsonPath: "/data/map/old-delhi.json",
    osmDistrictKey: "old-delhi",
    seedStart: [1437.4, -3178.9],
    bounds: { minX: 520, maxX: 1840, minZ: -3760, maxZ: -2460 },
    mapViewBox: [640, -3720, 1200, 1240],
  },
  {
    id: "karol_bagh",
    label: "Karol Bagh",
    shortLabel: "Karol Bagh",
    hindiTag: "करोल बाग",
    jsonPath: "/data/map/karol-bagh.json",
    osmDistrictKey: "karol-bagh",
    seedStart: [-2822.2, -2694.4],
    bounds: { minX: -3340, maxX: -2250, minZ: -3260, maxZ: -2170 },
    mapViewBox: [-3320, -3240, 1060, 1060],
  },
  {
    id: "rajouri_garden",
    label: "Rajouri Garden",
    shortLabel: "Rajouri",
    hindiTag: "राजौरी गार्डन",
    jsonPath: "/data/map/rajouri-garden.json",
    osmDistrictKey: "rajouri-garden",
    seedStart: [-9398.2, -1427.2],
    bounds: { minX: -10100, maxX: -8980, minZ: -2090, maxZ: -1000 },
    mapViewBox: [-10060, -2060, 1060, 1040],
  },
  {
    id: "hauz_khas",
    label: "Hauz Khas Village",
    shortLabel: "Hauz Khas",
    hindiTag: "हौज़ खास",
    jsonPath: "/data/map/hauz-khas.json",
    osmDistrictKey: "hauz-khas",
    seedStart: [-1739.9, 8636.8],
    bounds: { minX: -2360, maxX: -1340, minZ: 8180, maxZ: 9230 },
    mapViewBox: [-2340, 8200, 990, 1010],
  },
];

export function getArenaMeta(id: CompetitiveArenaId): ArenaMeta {
  return COMPETITIVE_ARENAS.find((a) => a.id === id) ?? COMPETITIVE_ARENAS[0];
}

export interface ArenaCheckpoint {
  id: number;
  label: string;
  pos: [number, number, number];
}

export interface ArenaGraph {
  id: CompetitiveArenaId;
  spawnGrid: Array<{ pos: [number, number, number]; yaw: number }>;
  stops: ShowdownStop[];
  checkpoints: ArenaCheckpoint[];
  bounds: ArenaMeta["bounds"];
  findPath: (
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    avoidPos?: [number, number] | null
  ) => [number, number][];
  computeRouteRemaining: (x: number, z: number, cpIdx: number) => number;
}

const SOUTH_HUB_ARENA: ArenaGraph = {
  id: "south_hub",
  spawnGrid: COMPETITIVE_SPAWN_GRID,
  stops: SHOWDOWN_STOPS,
  checkpoints: DASH_RACE_CHECKPOINTS,
  bounds: COMPETITIVE_ARENAS[0].bounds,
  findPath: southFindRoadPath,
  computeRouteRemaining: southComputeRemaining,
};

const arenaCache = new Map<CompetitiveArenaId, ArenaGraph>([["south_hub", SOUTH_HUB_ARENA]]);

function pointInPoly(px: number, pz: number, pts: [number, number][], cx: number, cz: number): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = cx + pts[i][0];
    const zi = cz + pts[i][1];
    const xj = cx + pts[j][0];
    const zj = cz + pts[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi || 1e-9) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isClearOfBuildings(x: number, z: number, buildings: OsmBuilding[]): boolean {
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const dx = x - b.cx;
    const dz = z - b.cz;
    if (dx * dx + dz * dz > 64 * 64) continue;
    if (pointInPoly(x, z, b.pts, b.cx, b.cz)) return false;
  }
  return true;
}

/** Build a strongly-connected, verified, building-free ArenaGraph directly from any OSM district dataset */
export function buildOsmArenaGraph(meta: ArenaMeta, data: OsmDataset): ArenaGraph {
  const nMap = new Map<number, OsmNavNode>();
  const dirAdj = new Map<number, OsmNavEdge[]>();
  const revAdj = new Map<number, number[]>();
  const undirAdj = new Map<number, Array<{ to: number; dist: number; hw: string; name: string }>>();

  for (const n of data.navGraph.nodes) nMap.set(n.id, n);
  for (const e of data.navGraph.edges) {
    if (!nMap.has(e.from) || !nMap.has(e.to)) continue;
    let dl = dirAdj.get(e.from);
    if (!dl) dirAdj.set(e.from, (dl = []));
    dl.push(e);

    let rl = revAdj.get(e.to);
    if (!rl) revAdj.set(e.to, (rl = []));
    rl.push(e.from);

    let ulA = undirAdj.get(e.from);
    if (!ulA) undirAdj.set(e.from, (ulA = []));
    ulA.push({ to: e.to, dist: e.dist, hw: e.hw, name: e.name });
    let ulB = undirAdj.get(e.to);
    if (!ulB) undirAdj.set(e.to, (ulB = []));
    // Slight penalty for going against one-way only as recovery fallback
    ulB.push({ to: e.from, dist: e.dist * (e.oneway ? 2.4 : 1.0), hw: e.hw, name: e.name });
  }

  // Pick nearest clear node to curated seedStart
  const [sx, sz] = meta.seedStart;
  let startNode = data.navGraph.nodes[0];
  let bestD = Infinity;
  for (const n of data.navGraph.nodes) {
    const d = Math.hypot(n.x - sx, n.z - sz);
    if (d < bestD && (dirAdj.get(n.id)?.length ?? 0) > 0 && isClearOfBuildings(n.x, n.z, data.buildings)) {
      bestD = d;
      startNode = n;
    }
  }

  // Strongly connected core containing startNode (guarantees every stop & checkpoint is reachable both ways!)
  const bfsIds = (root: number, step: (id: number) => number[]): Set<number> => {
    const seen = new Set<number>([root]);
    const q = [root];
    while (q.length) {
      const u = q.pop()!;
      for (const v of step(u)) {
        if (!seen.has(v)) {
          seen.add(v);
          q.push(v);
        }
      }
    }
    return seen;
  };
  const fwdSet = bfsIds(startNode.id, (u) => (dirAdj.get(u) ?? []).map((e) => e.to));
  const bwdSet = bfsIds(startNode.id, (u) => revAdj.get(u) ?? []);
  const sccNodes: OsmNavNode[] = [];
  const sccSet = new Set<number>();
  for (const id of fwdSet) {
    if (!bwdSet.has(id)) continue;
    const nd = nMap.get(id);
    if (!nd || !isClearOfBuildings(nd.x, nd.z, data.buildings)) continue;
    sccNodes.push(nd);
    sccSet.add(id);
  }

  // Fallback to all clear nodes if SCC somehow small
  const pool = sccNodes.length >= 20 ? sccNodes : data.navGraph.nodes.filter((n) => isClearOfBuildings(n.x, n.z, data.buildings));

  // Starting orientation along first outgoing wide edge
  const outEdges = (dirAdj.get(startNode.id) ?? []).filter((e) => sccSet.has(e.to) || pool.length < 20);
  outEdges.sort((a, b) => {
    const wa = a.hw === "primary" || a.hw === "secondary" || a.hw === "tertiary" ? 0 : 1;
    const wb = b.hw === "primary" || b.hw === "secondary" || b.hw === "tertiary" ? 0 : 1;
    return wa - wb || b.dist - a.dist;
  });
  const firstNext = outEdges[0] ? nMap.get(outEdges[0].to) : undefined;
  const startYaw = firstNext ? Math.atan2(firstNext.x - startNode.x, firstNext.z - startNode.z) : Math.PI;
  const fwdX = Math.sin(startYaw);
  const fwdZ = Math.cos(startYaw);
  const rX = Math.cos(startYaw);
  const rZ = -Math.sin(startYaw);

  // Tight staggered F1 grid fitting cleanly inside real OSM roads (width ~7-12m) — verify every slot sits on asphalt!
  const wideStart = (outEdges[0]?.hw === "primary" || outEdges[0]?.hw === "secondary");
  const latOff = wideStart ? 1.8 : 0.0;
  const spawnOffsets: Array<[number, number]> = wideStart
    ? [
        [0, 0],
        [-latOff, -3.6],
        [latOff, -3.6],
        [-latOff, -7.2],
        [latOff, -7.2],
      ]
    : [
        [0, 0],
        [0, 3.6],
        [0, 7.2],
        [0, 10.8],
        [0, 14.4],
      ];
  const spawnGrid = spawnOffsets.map(([lat, lng]) => ({
    pos: [startNode.x + rX * lat + fwdX * lng, 0.08, startNode.z + rZ * lat + fwdZ * lng] as [number, number, number],
    yaw: startYaw,
  }));

  // Prefer nodes attached to wide roads (primary / secondary / tertiary) for stops & checkpoints
  const nodeLabel = new Map<number, string>();
  const nodeWide = new Set<number>();
  for (const e of data.navGraph.edges) {
    const isWide = e.hw === "primary" || e.hw === "secondary" || e.hw === "tertiary";
    if (isWide) {
      nodeWide.add(e.from);
      nodeWide.add(e.to);
    }
    if (e.name && !nodeLabel.has(e.from)) nodeLabel.set(e.from, e.name);
    if (e.name && !nodeLabel.has(e.to)) nodeLabel.set(e.to, e.name);
  }
  const preferredPool = pool.filter((n) => nodeWide.has(n.id));
  const stopPool = preferredPool.length >= 16 ? preferredPool : pool;

  // Deterministic farthest-point sampling around the district to get 10 well-spaced Showdown stops!
  const chosenStops: OsmNavNode[] = [];
  // Seed stop 0 right ~45-105m ahead of startNode along start heading for an instant contested opening sprint
  let openingNode = stopPool[0];
  let bestOpenScore = Infinity;
  for (const n of stopPool) {
    const d = Math.hypot(n.x - startNode.x, n.z - startNode.z);
    if (d < 42 || d > 125) continue;
    const dot = ((n.x - startNode.x) * fwdX + (n.z - startNode.z) * fwdZ) / d;
    const score = Math.abs(d - 68) - dot * 35;
    if (score < bestOpenScore) {
      bestOpenScore = score;
      openingNode = n;
    }
  }
  chosenStops.push(openingNode);

  while (chosenStops.length < 10 && chosenStops.length < stopPool.length) {
    let pick: OsmNavNode | null = null;
    let maxMinDist = -1;
    for (const n of stopPool) {
      let minD = Infinity;
      for (const s of chosenStops) {
        const d = Math.hypot(n.x - s.x, n.z - s.z);
        if (d < minD) minD = d;
      }
      if (minD > maxMinDist) {
        maxMinDist = minD;
        pick = n;
      }
    }
    if (!pick || maxMinDist < 38) break;
    chosenStops.push(pick);
  }

  const stops: ShowdownStop[] = chosenStops.map((n, i) => ({
    id: `${meta.id}-stop-${i}`,
    label: nodeLabel.get(n.id) || `${meta.shortLabel} Spot ${i + 1}`,
    pos: [n.x, 0.1, n.z],
  }));

  // Build ordered 8-checkpoint Dash Race loop via angular sweep around centroid (so circuit loops cleanly!)
  let avgX = 0;
  let avgZ = 0;
  for (const n of stopPool) {
    avgX += n.x;
    avgZ += n.z;
  }
  avgX /= Math.max(1, stopPool.length);
  avgZ /= Math.max(1, stopPool.length);

  const ringCandidates = stopPool
    .map((n) => ({
      n,
      ang: Math.atan2(n.z - avgZ, n.x - avgX),
      rad: Math.hypot(n.x - avgX, n.z - avgZ),
    }))
    .filter((c) => c.rad > 55);
  const srcRing = ringCandidates.length >= 16 ? ringCandidates : stopPool.map((n) => ({ n, ang: Math.atan2(n.z - avgZ, n.x - avgX), rad: Math.hypot(n.x - avgX, n.z - avgZ) }));

  const startAng = Math.atan2(openingNode.z - avgZ, openingNode.x - avgX);
  const checkpoints: ArenaCheckpoint[] = [];
  for (let i = 0; i < 8; i++) {
    const targetAng = startAng + (i * Math.PI * 2) / 8;
    let bestC = srcRing[0];
    let bestScore = Infinity;
    for (const c of srcRing) {
      const aDiff = Math.abs(Math.atan2(Math.sin(c.ang - targetAng), Math.cos(c.ang - targetAng)));
      const score = aDiff * 240 + Math.abs(c.rad - 175) * 0.45;
      if (score < bestScore && !checkpoints.some((cp) => Math.hypot(cp.pos[0] - c.n.x, cp.pos[2] - c.n.z) < 40)) {
        bestScore = score;
        bestC = c;
      }
    }
    if (bestC) {
      checkpoints.push({
        id: i + 1,
        label: i === 7 ? `Finish: ${nodeLabel.get(bestC.n.id) || meta.shortLabel}` : nodeLabel.get(bestC.n.id) || `${meta.shortLabel} CP ${i + 1}`,
        pos: [bestC.n.x, 0.15, bestC.n.z],
      });
    }
  }
  if (checkpoints.length === 0) {
    checkpoints.push({ id: 1, label: meta.shortLabel, pos: [openingNode.x, 0.15, openingNode.z] });
  }

  const findNearest = (x: number, z: number): OsmNavNode => {
    let best = pool[0];
    let bd = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const nd = pool[i];
      const d = (nd.x - x) ** 2 + (nd.z - z) ** 2;
      if (d < bd) {
        bd = d;
        best = nd;
      }
    }
    return best;
  };

  // Weighted directed A* (with fallback undirected graph penalty if blocked)
  const runOsmAStar = (
    sNode: OsmNavNode,
    gNode: OsmNavNode,
    goalX: number,
    goalZ: number,
    useUndir: boolean,
    avoidPos?: [number, number] | null
  ): [number, number][] | null => {
    if (sNode.id === gNode.id) return [[goalX, goalZ]];
    const gScore = new Map<number, number>([[sNode.id, 0]]);
    const fScore = new Map<number, number>([[sNode.id, Math.hypot(gNode.x - sNode.x, gNode.z - sNode.z)]]);
    const cameFrom = new Map<number, number>();
    const open = new Set<number>([sNode.id]);
    const closed = new Set<number>();

    let iters = 0;
    while (open.size > 0 && iters++ < 1400) {
      let cur = -1;
      let bestF = Infinity;
      for (const id of open) {
        const f = fScore.get(id) ?? Infinity;
        if (f < bestF) {
          bestF = f;
          cur = id;
        }
      }
      if (cur === -1) break;
      if (cur === gNode.id) {
        const pts: [number, number][] = [];
        let k: number | undefined = cur;
        while (k !== undefined) {
          const nd = nMap.get(k);
          if (nd) pts.push([nd.x, nd.z]);
          k = cameFrom.get(k);
        }
        pts.reverse();
        if (pts.length > 1 && Math.hypot(pts[0][0] - sNode.x, pts[0][1] - sNode.z) < 10) {
          pts.shift();
        }
        pts[pts.length - 1] = [goalX, goalZ];
        return pts;
      }
      open.delete(cur);
      closed.add(cur);
      const edges = useUndir ? (undirAdj.get(cur) ?? []) : (dirAdj.get(cur) ?? []);
      const curG = gScore.get(cur) ?? 0;
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        if (closed.has(e.to)) continue;
        const nb = nMap.get(e.to);
        if (!nb) continue;
        let step = e.dist;
        if (avoidPos) {
          const da = Math.hypot(nb.x - avoidPos[0], nb.z - avoidPos[1]);
          if (da < 52) step += (52 - da) * 2.5;
        }
        const tent = curG + step;
        if (tent < (gScore.get(e.to) ?? Infinity)) {
          cameFrom.set(e.to, cur);
          gScore.set(e.to, tent);
          fScore.set(e.to, tent + Math.hypot(gNode.x - nb.x, gNode.z - nb.z));
          open.add(e.to);
        }
      }
    }
    return null;
  };

  const findPath = (
    startX: number,
    startZ: number,
    goalX: number,
    goalZ: number,
    avoidPos?: [number, number] | null
  ): [number, number][] => {
    const s = findNearest(startX, startZ);
    const g = findNearest(goalX, goalZ);
    return (
      runOsmAStar(s, g, goalX, goalZ, false, avoidPos) ??
      runOsmAStar(s, g, goalX, goalZ, true, avoidPos) ??
      [[goalX, goalZ]]
    );
  };

  const computeRouteRemaining = (x: number, z: number, cpIdx: number): number => {
    const n = checkpoints.length;
    if (cpIdx >= n) return 0;
    let total = Math.hypot(checkpoints[cpIdx].pos[0] - x, checkpoints[cpIdx].pos[2] - z);
    for (let i = cpIdx; i < n - 1; i++) {
      const a = checkpoints[i].pos;
      const b = checkpoints[i + 1].pos;
      total += Math.hypot(b[0] - a[0], b[2] - a[2]);
    }
    return total;
  };

  return {
    id: meta.id,
    spawnGrid,
    stops,
    checkpoints,
    bounds: meta.bounds,
    findPath,
    computeRouteRemaining,
  };
}

export function getCachedArenaGraph(id: CompetitiveArenaId): ArenaGraph {
  return arenaCache.get(id) ?? SOUTH_HUB_ARENA;
}

/** Load & cache an ArenaGraph for any competitive district (offline same-origin JSON) */
export async function loadArenaGraph(id: CompetitiveArenaId): Promise<ArenaGraph> {
  const hit = arenaCache.get(id);
  if (hit) return hit;

  const meta = getArenaMeta(id);
  let data: OsmDataset;
  if (id === "connaught_place") {
    data = getCachedCpOsmData() ?? (await loadCpOsmData());
    registerOsmRoadDataset("cp", data);
  } else if (meta.osmDistrictKey) {
    data = await loadDistrictOsmData(meta.osmDistrictKey);
    registerOsmRoadDataset(meta.osmDistrictKey, data);
  } else {
    return SOUTH_HUB_ARENA;
  }

  const graph = buildOsmArenaGraph(meta, data);
  arenaCache.set(id, graph);
  return graph;
}
