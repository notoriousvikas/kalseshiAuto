/**
 * Reusable OSM-to-Game Metric Projection & Chunk Pipeline for Connaught Place (Rajiv Chowk).
 *
 * Input:  data/osm/connaught-place-raw.json (cached Overpass API response, ODbL 1.0)
 * Output: data/processed/connaught-place.json
 *         public/data/map/connaught-place.json (compact same-origin runtime payload; zero external API calls)
 *
 * Coordinate System:
 * - Equirectangular metric projection anchored on Rajiv Chowk Central Park (28.632822°N, 77.219671°E)
 * - Scale: 1.0 (1 game unit = 1 real meter; zero horizontal distortion)
 * - +X = East, -Z = North, +Z = South
 * - World Offset: CP_ORIGIN = [-9.3, 0, -560] so OSM Janpath aligns straight onto existing city road x=0!
 */
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const RAW_FILE = path.join(ROOT, "data", "osm", "connaught-place-raw.json");
const META_FILE = path.join(ROOT, "data", "osm", "connaught-place-meta.json");
const OUT_PROCESSED = path.join(ROOT, "data", "processed", "connaught-place.json");
const OUT_PUBLIC = path.join(ROOT, "public", "data", "map", "connaught-place.json");

const ANCHOR_LAT = 28.632822;
const ANCHOR_LON = 77.219671;
const EARTH_R = 6378137;
const COS_LAT = Math.cos((ANCHOR_LAT * Math.PI) / 180);

// World shift so OSM Janpath's southern exit connects dead-straight onto existing boulevard (x=0, z=-180)!
const CP_ORIGIN_X = 11.8;
const CP_ORIGIN_Z = -580;
const WORLD_SCALE = 1.0;

// Clip radius from Central Park so the district ends cleanly with outer arterial avenues (no stray shards)
const CLIP_RADIUS = 465;
// Clip southern extent strictly north of existing city north boundary (world z <= -215 => local z <= +365)
const MAX_LOCAL_Z = 365;
const CHUNK_SIZE = 160;

const ROAD_WIDTH_MAP = {
  motorway: 16,
  trunk: 15,
  primary: 14,
  primary_link: 9,
  secondary: 13.5,
  secondary_link: 8.5,
  tertiary: 10.5,
  tertiary_link: 7.5,
  unclassified: 8.0,
  residential: 7.5,
  living_street: 6.0,
  service: 5.2,
  pedestrian: 4.5,
};

function project(lat, lon) {
  const lx = ((lon - ANCHOR_LON) * Math.PI) / 180 * EARTH_R * COS_LAT * WORLD_SCALE;
  const lz = -(((lat - ANCHOR_LAT) * Math.PI) / 180 * EARTH_R) * WORLD_SCALE;
  return [lx, lz];
}

function toWorld(lx, lz) {
  return [
    Math.round((lx + CP_ORIGIN_X) * 100) / 100,
    Math.round((lz + CP_ORIGIN_Z) * 100) / 100,
  ];
}

function polygonArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const j = (i + 1) % pts.length;
    a += pts[i][0] * pts[j][1] - pts[j][0] * pts[i][1];
  }
  return a / 2;
}

function centroid(pts) {
  const n = pts.length || 1;
  return [
    pts.reduce((s, p) => s + p[0], 0) / n,
    pts.reduce((s, p) => s + p[1], 0) / n,
  ];
}

function estimateBuildingHeight(tags, distFromCenter, areaM2) {
  if (tags.height) {
    const parsed = parseFloat(String(tags.height).replace(/[^\d.]/g, ""));
    if (Number.isFinite(parsed) && parsed >= 3 && parsed <= 160) {
      return { height: Math.round(parsed * 10) / 10, heightSource: "osm" };
    }
  }
  if (tags["building:levels"]) {
    const lvls = parseFloat(String(tags["building:levels"]));
    if (Number.isFinite(lvls) && lvls >= 1 && lvls <= 45) {
      return { height: Math.round(lvls * 3.6 * 10) / 10, heightSource: "osm" };
    }
  }
  // Honest district-calibrated estimates for unlabelled footprints:
  // CP colonial Inner/Middle/Outer Circles are historically 2-3 storeys (~11-12m),
  // outer Barakhamba / KG Marg commercial ring rises to 18-38m.
  if (distFromCenter < 355) {
    return { height: distFromCenter < 260 ? 11.5 : 13.0, heightSource: "estimated" };
  }
  const floors = areaM2 > 900 ? 7 : areaM2 > 380 ? 5 : 3;
  return { height: Math.round(floors * 3.8 * 10) / 10, heightSource: "estimated" };
}

function classifyBuildingStyle(tags, distFromCenter) {
  const nm = (tags.name || "").toLowerCase();
  if (distFromCenter < 345) return "cp_colonial";
  if (
    nm.includes("bhawan") ||
    nm.includes("tower") ||
    nm.includes("centre") ||
    nm.includes("center") ||
    nm.includes("bank") ||
    nm.includes("bharti") ||
    nm.includes("ndmc") ||
    tags.building === "office" ||
    tags.building === "commercial"
  ) {
    return "cp_modern_tower";
  }
  if (tags.building === "retail" || tags.shop) return "cp_commercial";
  return "cp_civic";
}

function chunkKey(wx, wz) {
  const cx = Math.floor(wx / CHUNK_SIZE);
  const cz = Math.floor(wz / CHUNK_SIZE);
  return `${cx}_${cz}`;
}

function distSq(a, b) {
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
}

const raw = JSON.parse(fs.readFileSync(RAW_FILE, "utf8"));
const meta = fs.existsSync(META_FILE) ? JSON.parse(fs.readFileSync(META_FILE, "utf8")) : null;

const nodeMap = new Map();
for (const el of raw.elements) {
  if (el.type === "node") nodeMap.set(el.id, el);
}

// 1. PROCESS ROADS (preserving circular geometry, one-way flags, roundabouts, hierarchy & widths!)
const roads = [];
const navNodes = new Map(); // osmNodeId -> { id, x, z }
const navEdges = []; // { from, to, roadName, oneway, dist, highway }

let clippedRoadCount = 0;
let osmRoadCount = 0;

function registerNavNode(osmId, wx, wz) {
  if (!navNodes.has(osmId)) {
    navNodes.set(osmId, { id: osmId, x: wx, z: wz });
  }
  return osmId;
}

function clipPolylineToBounds(ptsWithIds) {
  const segments = [];
  let cur = [];
  for (const item of ptsWithIds) {
    const r = Math.hypot(item.lx, item.lz);
    const inside = r <= CLIP_RADIUS && item.lz <= MAX_LOCAL_Z;
    if (inside) {
      cur.push(item);
    } else if (cur.length >= 2) {
      segments.push(cur);
      cur = [];
    } else {
      cur = [];
    }
  }
  if (cur.length >= 2) segments.push(cur);
  return segments;
}

for (const el of raw.elements) {
  if (el.type !== "way" || !el.tags?.highway) continue;
  const hw = el.tags.highway;
  // Skip tiny private alleys/tunnels below surface to keep ground roads razor clean
  if (el.tags.tunnel === "yes" && el.tags.layer === "-1") continue;
  if (el.tags.area === "yes") continue;

  osmRoadCount++;
  const rawPts = el.nodes
    .map((id) => {
      const n = nodeMap.get(id);
      if (!n) return null;
      const [lx, lz] = project(n.lat, n.lon);
      return { id, lx, lz };
    })
    .filter(Boolean);

  if (rawPts.length < 2) continue;

  const isCircle =
    el.tags.name === "Inner Circle" ||
    el.tags.name === "Middle Circle" ||
    el.tags.name === "Outer Circle" ||
    el.tags.junction === "roundabout";

  // Keep full width based on real OSM lanes/class
  const lanes = parseFloat(el.tags.lanes || "0");
  let width = ROAD_WIDTH_MAP[hw] ?? 8.0;
  if (Number.isFinite(lanes) && lanes >= 2 && lanes <= 6 && hw !== "service") {
    width = Math.max(width, lanes * 3.4);
  }
  if (el.tags.name === "Inner Circle") width = 15.0;
  if (el.tags.name === "Middle Circle") width = 10.5;
  if (el.tags.name === "Outer Circle") width = 15.5;
  if (el.tags.name === "Janpath" || el.tags.name === "Barakhamba Road") width = 15.0;

  const clippedSegs = clipPolylineToBounds(rawPts);
  for (let sIdx = 0; sIdx < clippedSegs.length; sIdx++) {
    const seg = clippedSegs[sIdx];
    const wPts = seg.map((p) => toWorld(p.lx, p.lz));
    const mid = centroid(wPts);
    const oneway = el.tags.oneway === "yes" || isCircle;

    roads.push({
      id: `${el.id}_${sIdx}`,
      name: el.tags.name || "",
      highway: hw,
      width: Math.round(width * 10) / 10,
      oneway,
      roundabout: el.tags.junction === "roundabout" || isCircle,
      pts: wPts,
      chunk: chunkKey(mid[0], mid[1]),
    });
    clippedRoadCount++;

    // Add driveable roads to navigation graph (exclude pedestrian paths & tiny service bays)
    if (hw !== "pedestrian" && hw !== "living_street") {
      for (let i = 0; i < seg.length - 1; i++) {
        const a = seg[i];
        const b = seg[i + 1];
        const wa = toWorld(a.lx, a.lz);
        const wb = toWorld(b.lx, b.lz);
        const d = Math.round(Math.hypot(wb[0] - wa[0], wb[1] - wa[1]) * 10) / 10;
        if (d < 0.5) continue;
        registerNavNode(a.id, wa[0], wa[1]);
        registerNavNode(b.id, wb[0], wb[1]);
        navEdges.push({
          from: a.id,
          to: b.id,
          dist: d,
          hw,
          oneway,
          name: el.tags.name || "",
        });
        if (!oneway) {
          navEdges.push({
            from: b.id,
            to: a.id,
            dist: d,
            hw,
            oneway: false,
            name: el.tags.name || "",
          });
        }
      }
    }
  }
}

// 2. EXTRACT CLEAN CONTINUOUS TRAFFIC LOOPS FOR INNER, MIDDLE & OUTER CIRCLES
function buildClosedLoopFromWays(targetName, fallbackRadius) {
  const matching = roads.filter((r) => r.name === targetName && r.pts.length >= 2);
  if (matching.length === 0) return [];
  if (matching.length === 1) {
    const p = matching[0].pts;
    const closed =
      p.length >= 6 &&
      Math.hypot(p[0][0] - p[p.length - 1][0], p[0][1] - p[p.length - 1][1]) < 25;
    return { pts: p, closed };
  }
  // Stitch segments end-to-end by nearest endpoint (handles Outer Circle's 17 ways!)
  const pool = matching.map((r) => ({ pts: [...r.pts], used: false }));
  const chain = [...pool[0].pts];
  pool[0].used = true;
  for (let iter = 1; iter < pool.length; iter++) {
    const tail = chain[chain.length - 1];
    let bestIdx = -1;
    let bestRev = false;
    let bestD = Infinity;
    for (let j = 0; j < pool.length; j++) {
      if (pool[j].used) continue;
      const dStart = distSq(tail, pool[j].pts[0]);
      const dEnd = distSq(tail, pool[j].pts[pool[j].pts.length - 1]);
      if (dStart < bestD) { bestD = dStart; bestIdx = j; bestRev = false; }
      if (dEnd < bestD) { bestD = dEnd; bestIdx = j; bestRev = true; }
    }
    if (bestIdx === -1 || bestD > 90 * 90) break;
    pool[bestIdx].used = true;
    const nextPts = bestRev ? pool[bestIdx].pts.reverse() : pool[bestIdx].pts;
    chain.push(...nextPts.slice(1));
  }
  // Resample smoothly around Central Park center sorted by angle ONLY if stitching broke
  if (chain.length < 18 && fallbackRadius) {
    const pts = [];
    for (let k = 0; k < 48; k++) {
      const a = (k / 48) * Math.PI * 2;
      pts.push([
        Math.round((CP_ORIGIN_X + Math.cos(a) * fallbackRadius) * 100) / 100,
        Math.round((CP_ORIGIN_Z + Math.sin(a) * fallbackRadius) * 100) / 100,
      ]);
    }
    return pts;
  }
  // Check whether loop closes smoothly (< 25m gap)
  const closed =
    chain.length >= 6 &&
    Math.hypot(chain[0][0] - chain[chain.length - 1][0], chain[0][1] - chain[chain.length - 1][1]) < 25;
  return { pts: chain, closed };
}

const trafficLoops = {
  innerCircle: buildClosedLoopFromWays("Inner Circle", 128),
  middleCircle: buildClosedLoopFromWays("Middle Circle", 236),
  outerCircle: buildClosedLoopFromWays("Outer Circle", 318),
};

// 3. PROCESS REAL OSM BUILDING FOOTPRINTS (with height source honesty!)
const buildings = [];
let osmHeightCount = 0;
let estHeightCount = 0;

for (const el of raw.elements) {
  if (el.type !== "way" || !el.tags?.building) continue;
  // Skip underground metro concourses / subterranean structures (e.g. Rajiv Chowk layer=-2!)
  if (el.tags.location === "underground" || parseFloat(el.tags.layer || "0") < 0) continue;
  const rawPts = el.nodes
    .map((id) => {
      const n = nodeMap.get(id);
      if (!n) return null;
      return project(n.lat, n.lon);
    })
    .filter(Boolean);

  if (rawPts.length < 4) continue;
  // Drop closing duplicate vertex
  if (
    rawPts.length > 3 &&
    Math.hypot(rawPts[0][0] - rawPts[rawPts.length - 1][0], rawPts[0][1] - rawPts[rawPts.length - 1][1]) < 0.2
  ) {
    rawPts.pop();
  }
  if (rawPts.length < 3) continue;

  const lc = centroid(rawPts);
  const distFromCenter = Math.hypot(lc[0], lc[1]);
  if (distFromCenter > CLIP_RADIUS - 12 || lc[1] > MAX_LOCAL_Z - 12) continue;

  const area = Math.abs(polygonArea(rawPts));
  if (area < 28) continue; // skip tiny kiosks/sheds
  // Skip large unnamed underground-like footprints directly inside Central Park lawn
  if (distFromCenter < 116 && !el.tags.name && area > 250) continue;

  // Ensure counter-clockwise winding in (x, z)
  const ordered = polygonArea(rawPts) < 0 ? [...rawPts].reverse() : rawPts;

  // Keep world coordinates relative to building centroid for precision & clean chunking
  const wPts = ordered.map(([lx, lz]) => toWorld(lx, lz));
  const wc = centroid(wPts);
  const { height, heightSource } = estimateBuildingHeight(el.tags, distFromCenter, area);
  if (heightSource === "osm") osmHeightCount++;
  else estHeightCount++;

  const style = classifyBuildingStyle(el.tags, distFromCenter);
  const roofColor = style === "cp_colonial" ? "#EAE4D8" : "#4B5563";

  buildings.push({
    id: String(el.id),
    name: el.tags.name || "",
    style,
    height,
    heightSource,
    cx: Math.round(wc[0] * 100) / 100,
    cz: Math.round(wc[1] * 100) / 100,
    roofColor,
    pts: wPts.map(([wx, wz]) => [
      Math.round((wx - wc[0]) * 100) / 100,
      Math.round((wz - wc[1]) * 100) / 100,
    ]),
    chunk: chunkKey(wc[0], wc[1]),
  });
}

// 4. PROCESS PARKS (Central Park, Palika Park, NDMC Park, etc.)
const parks = [];
for (const el of raw.elements) {
  if (el.type !== "way" || !el.tags?.leisure) continue;
  const rawPts = el.nodes
    .map((id) => {
      const n = nodeMap.get(id);
      return n ? project(n.lat, n.lon) : null;
    })
    .filter(Boolean);
  if (rawPts.length < 4) continue;
  const lc = centroid(rawPts);
  if (Math.hypot(lc[0], lc[1]) > CLIP_RADIUS || lc[1] > MAX_LOCAL_Z) continue;
  if (Math.hypot(rawPts[0][0] - rawPts[rawPts.length - 1][0], rawPts[0][1] - rawPts[rawPts.length - 1][1]) < 0.2) {
    rawPts.pop();
  }
  const area = Math.abs(polygonArea(rawPts));
  if (area < 80) continue;
  const wPts = rawPts.map(([lx, lz]) => toWorld(lx, lz));
  parks.push({
    id: String(el.id),
    name: el.tags.name || "Park",
    pts: wPts,
  });
}

// 5. PROCESS TRAFFIC SIGNALS & METRO ENTRANCES
const signals = [];
const metroGates = [];
for (const el of raw.elements) {
  if (el.type !== "node") continue;
  const [lx, lz] = project(el.lat, el.lon);
  if (Math.hypot(lx, lz) > CLIP_RADIUS || lz > MAX_LOCAL_Z) continue;
  const [wx, wz] = toWorld(lx, lz);
  if (el.tags?.highway === "traffic_signals") {
    signals.push({ id: String(el.id), x: wx, z: wz });
  } else if (el.tags?.railway === "subway_entrance" || el.tags?.station === "subway") {
    metroGates.push({
      id: String(el.id),
      name: el.tags.name || `Metro Gate ${el.tags.ref || ""}`.trim(),
      x: wx,
      z: wz,
    });
  }
}

// Compute Janpath connector anchor (point on Janpath closest to existing boulevard x=0)
const janpathWays = roads.filter((r) => r.name === "Janpath");
let janpathEnd = [0, -220];
let bestDist = Infinity;
for (const jw of janpathWays) {
  for (const pt of jw.pts) {
    if (pt[1] < -280) continue;
    const d = Math.abs(pt[0]) * 2 + (pt[1] + 215 < 0 ? Math.abs(pt[1] + 215) : 0);
    if (pt[1] > -260 && Math.hypot(pt[0], pt[1] + 215) < bestDist) {
      bestDist = Math.hypot(pt[0], pt[1] + 215);
      janpathEnd = pt;
    }
  }
}

// Build compact district landmark POIs grounded to real OSM coordinates
const landmarks = [
  { id: "cp-central-park", name: "Central Park (Rajiv Chowk)", x: CP_ORIGIN_X, z: CP_ORIGIN_Z, kind: "park" },
  { id: "cp-inner-south", name: "Inner Circle (Block A/B)", x: CP_ORIGIN_X, z: CP_ORIGIN_Z + 128, kind: "circle" },
  { id: "cp-middle-east", name: "Middle Circle", x: CP_ORIGIN_X + 236, z: CP_ORIGIN_Z, kind: "circle" },
  { id: "cp-outer-south", name: "Outer Circle • Janpath", x: janpathEnd[0], z: janpathEnd[1], kind: "junction" },
];
const namedTargets = ["Jeevan Bharti", "Palika Park", "Barakhamba Tower", "Kailash Building", "Janpath Bhawan", "DLF Centre"];
for (const nm of namedTargets) {
  const b = buildings.find((x) => x.name === nm);
  if (b) landmarks.push({ id: `osm-${b.id}`, name: nm, x: b.cx, z: b.cz, kind: "building" });
}

// Group chunk summaries
const chunkSet = new Set([
  ...roads.map((r) => r.chunk),
  ...buildings.map((b) => b.chunk),
]);

const dataset = {
  meta: {
    district: "Connaught Place (Rajiv Chowk)",
    license: "ODbL 1.0",
    attribution: "© OpenStreetMap contributors",
    sourceEndpoint: meta?.sourceEndpoint ?? "https://overpass-api.de/api/interpreter",
    osmTimestamp: meta?.osmTimestamp ?? null,
    anchorLatLon: [ANCHOR_LAT, ANCHOR_LON],
    worldOrigin: [CP_ORIGIN_X, CP_ORIGIN_Z],
    worldScale: WORLD_SCALE,
    clipRadiusMeters: CLIP_RADIUS,
    chunkSizeMeters: CHUNK_SIZE,
    janpathConnector: {
      southPortal: [0, -180],
      northTarget: janpathEnd,
      width: 14.0,
    },
    counts: {
      osmRoadWaysInBbox: osmRoadCount,
      roads: roads.length,
      buildings: buildings.length,
      buildingsWithOsmHeight: osmHeightCount,
      buildingsWithEstimatedHeight: estHeightCount,
      parks: parks.length,
      signals: signals.length,
      metroGates: metroGates.length,
      navNodes: navNodes.size,
      navEdges: navEdges.length,
      chunks: chunkSet.size,
    },
  },
  bounds: {
    minX: Math.round(CP_ORIGIN_X - CLIP_RADIUS),
    maxX: Math.round(CP_ORIGIN_X + CLIP_RADIUS),
    minZ: Math.round(CP_ORIGIN_Z - CLIP_RADIUS),
    maxZ: -180,
  },
  roads,
  trafficLoops,
  buildings,
  parks,
  signals,
  metroGates,
  landmarks,
  navGraph: {
    nodes: Array.from(navNodes.values()),
    edges: navEdges,
  },
};

fs.mkdirSync(path.dirname(OUT_PROCESSED), { recursive: true });
fs.mkdirSync(path.dirname(OUT_PUBLIC), { recursive: true });
const jsonStr = JSON.stringify(dataset);
fs.writeFileSync(OUT_PROCESSED, jsonStr);
fs.writeFileSync(OUT_PUBLIC, jsonStr);

console.log("Processed Connaught Place OSM Map:");
console.log(JSON.stringify(dataset.meta, null, 2));
console.log(`Output size: ${Math.round(jsonStr.length / 1024)} KB`);
console.log("Traffic loop points:", {
  inner: { len: trafficLoops.innerCircle.pts.length, closed: trafficLoops.innerCircle.closed },
  middle: { len: trafficLoops.middleCircle.pts.length, closed: trafficLoops.middleCircle.closed },
  outer: { len: trafficLoops.outerCircle.pts.length, closed: trafficLoops.outerCircle.closed },
});
