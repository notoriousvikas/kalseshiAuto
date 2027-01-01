/**
 * Reusable OSM-to-Game Metric Projection & Chunk Pipeline for any registered Delhi district.
 * Usage: node scripts/map-import/process-district-osm.mjs <district-id>
 *
 * Uses the EXACT global Delhi anchor from scripts/map-import/districts.json so every
 * district aligns seamlessly in 1:1 metric coordinates (+X = East, -Z = North).
 */
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, "scripts", "map-import", "districts.json");
const districtId = process.argv[2];
const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));

if (!districtId || !registry.districts[districtId]) {
  console.error(`Usage: node scripts/map-import/process-district-osm.mjs <district-id>`);
  process.exit(1);
}

const cfg = registry.districts[districtId];
const GA = registry.globalAnchor;
const RAW_FILE = path.join(ROOT, "data", "osm", `${districtId}-raw.json`);
const META_FILE = path.join(ROOT, "data", "osm", `${districtId}-meta.json`);
const OUT_PROCESSED = path.join(ROOT, "data", "processed", `${districtId}.json`);
const OUT_PUBLIC = path.join(ROOT, "public", "data", "map", `${districtId}.json`);

if (!fs.existsSync(RAW_FILE)) {
  console.error(`Missing raw OSM cache: ${RAW_FILE}. Run fetch-district-osm.mjs ${districtId} first.`);
  process.exit(1);
}

const raw = JSON.parse(fs.readFileSync(RAW_FILE, "utf8"));
const rawMeta = fs.existsSync(META_FILE) ? JSON.parse(fs.readFileSync(META_FILE, "utf8")) : {};

const EARTH_R = 6378137;
const COS_LAT = Math.cos((GA.lat * Math.PI) / 180);

function projectWorld(lat, lon) {
  const lx = (((lon - GA.lon) * Math.PI) / 180) * EARTH_R * COS_LAT * GA.worldScale;
  const lz = -(((lat - GA.lat) * Math.PI) / 180) * EARTH_R * GA.worldScale;
  return [
    Math.round((lx + GA.worldOrigin[0]) * 100) / 100,
    Math.round((lz + GA.worldOrigin[1]) * 100) / 100,
  ];
}

const [anchorX, anchorZ] = projectWorld(cfg.anchor[0], cfg.anchor[1]);
const CLIP_R = cfg.clipRadiusMeters;
const CHUNK_SIZE = cfg.chunkSizeMeters || 160;

const ROAD_WIDTH_MAP = {
  motorway: 16,
  trunk: 15.5,
  primary: 14.5,
  primary_link: 9.5,
  secondary: 13.5,
  secondary_link: 8.5,
  tertiary: 10.5,
  tertiary_link: 7.5,
  unclassified: 8.0,
  residential: 7.5,
  living_street: 6.0,
  service: 5.0,
  pedestrian: 5.6,
};

function chunkKey(x, z) {
  return `${Math.floor(x / CHUNK_SIZE)}_${Math.floor(z / CHUNK_SIZE)}`;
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
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
}

function distToAnchor(x, z) {
  return Math.hypot(x - anchorX, z - anchorZ);
}

function estimateHeight(tags, areaM2, styleProfile) {
  if (tags.height) {
    const parsed = parseFloat(String(tags.height).replace(/[^\d.]/g, ""));
    if (Number.isFinite(parsed) && parsed >= 3 && parsed <= 160) {
      return { height: Math.round(parsed * 10) / 10, heightSource: "osm" };
    }
  }
  if (tags["building:levels"]) {
    const lvls = parseFloat(String(tags["building:levels"]));
    if (Number.isFinite(lvls) && lvls >= 1 && lvls <= 45) {
      return { height: Math.round(lvls * 3.8 * 10) / 10, heightSource: "osm" };
    }
  }
  if (styleProfile === "lutyens_monumental") {
    const nm = (tags.name || "").toLowerCase();
    if (nm.includes("house") || nm.includes("bhawan") || nm.includes("museum") || nm.includes("gallery")) {
      return { height: 13.5, heightSource: "estimated" };
    }
    const floors = areaM2 > 1400 ? 3 : areaM2 > 400 ? 2 : 1;
    return { height: Math.round(floors * 4.2 * 10) / 10, heightSource: "estimated" };
  }
  if (styleProfile === "mughal_bazaar") {
    const nm = (tags.name || "").toLowerCase();
    if (nm.includes("red fort") || nm.includes("lal qila") || nm.includes("lahori")) {
      return { height: 18.0, heightSource: "estimated" };
    }
    if (nm.includes("jama masjid") || nm.includes("sis ganj") || nm.includes("fatehpuri")) {
      return { height: 16.0, heightSource: "estimated" };
    }
    const floors = areaM2 > 600 ? 4 : areaM2 > 180 ? 3 : 2;
    return { height: Math.round(floors * 3.3 * 10) / 10, heightSource: "estimated" };
  }
  if (styleProfile === "dense_commercial_market") {
    const nm = (tags.name || "").toLowerCase();
    if (nm.includes("mall") || nm.includes("metro") || nm.includes("hotel") || nm.includes("plaza")) {
      return { height: 18.0, heightSource: "estimated" };
    }
    const floors = areaM2 > 500 ? 4 : areaM2 > 180 ? 3 : 2;
    return { height: Math.round(floors * 3.5 * 10) / 10, heightSource: "estimated" };
  }
  if (styleProfile === "west_delhi_commercial") {
    const floors = areaM2 > 750 ? 5 : areaM2 > 260 ? 3 : 2;
    return { height: Math.round(floors * 3.6 * 10) / 10, heightSource: "estimated" };
  }
  if (styleProfile === "heritage_village_cafe") {
    const nm = (tags.name || "").toLowerCase();
    if (nm.includes("fort") || nm.includes("tomb") || nm.includes("hauz") || nm.includes("madrasa")) {
      return { height: 13.5, heightSource: "estimated" };
    }
    const floors = areaM2 > 500 ? 3 : 2;
    return { height: Math.round(floors * 3.4 * 10) / 10, heightSource: "estimated" };
  }
  const floors = areaM2 > 900 ? 5 : areaM2 > 380 ? 3 : 2;
  return { height: Math.round(floors * 3.6 * 10) / 10, heightSource: "estimated" };
}

function classifyStyle(tags, styleProfile) {
  const nm = (tags.name || "").toLowerCase();
  if (styleProfile === "lutyens_monumental") {
    if (nm.includes("india gate") || nm.includes("memorial") || nm.includes("canopy")) return "ig_monument";
    if (nm.includes("bikaner") || nm.includes("hyderabad") || nm.includes("jaipur") || nm.includes("baroda") || nm.includes("patiala") || nm.includes("princess") || nm.includes("gallery")) {
      return "ig_lutyens_palace";
    }
    if (tags.building === "civic" || tags.building === "government" || tags.building === "public" || tags.building === "museum") {
      return "ig_civic";
    }
    return "ig_lutyens";
  }
  if (styleProfile === "mughal_bazaar") {
    if (nm.includes("red fort") || nm.includes("lal qila") || nm.includes("lahori")) return "od_red_fort";
    if (nm.includes("jama masjid") || nm.includes("masjid") || tags.building === "mosque") return "od_mosque";
    if (nm.includes("gurudwara") || nm.includes("mandir") || nm.includes("temple") || nm.includes("church") || nm.includes("town hall") || nm.includes("haveli")) {
      return "od_heritage";
    }
    return "od_bazaar";
  }
  if (styleProfile === "dense_commercial_market") {
    return nm.includes("metro") || nm.includes("hotel") || nm.includes("mall") ? "kb_commercial" : "kb_market";
  }
  if (styleProfile === "west_delhi_commercial") {
    return nm.includes("mall") || nm.includes("metro") || nm.includes("centre") ? "rg_mall" : "rg_colony";
  }
  if (styleProfile === "heritage_village_cafe") {
    return nm.includes("tomb") || nm.includes("fort") || nm.includes("madrasa") || nm.includes("complex") ? "hk_ruins" : "hk_cafe";
  }
  return "cp_commercial";
}

function isUnderground(tags) {
  if (!tags) return false;
  if (tags.location === "underground" || tags.tunnel === "yes") return true;
  if (tags.layer !== undefined && parseFloat(tags.layer) < 0) return true;
  return false;
}

const nodeMap = new Map();
for (const el of raw.elements) {
  if (el.type === "node") nodeMap.set(el.id, el);
}

// 1. Roads + NavGraph + Roundabout Loop Extraction
const roads = [];
const roundaboutSegs = [];
const navNodeIdx = new Map();
const navNodes = [];
const navEdges = [];

function getNavNode(osmId, x, z) {
  if (navNodeIdx.has(osmId)) return navNodeIdx.get(osmId);
  const id = navNodes.length;
  navNodeIdx.set(osmId, id);
  navNodes.push({ id, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 });
  return id;
}

const ways = raw.elements.filter((e) => e.type === "way");
for (const w of ways) {
  const t = w.tags || {};
  if (!t.highway || !ROAD_WIDTH_MAP[t.highway]) continue;
  if (isUnderground(t)) continue;
  const pts = [];
  const rawIds = [];
  for (const nid of w.nodes || []) {
    const nd = nodeMap.get(nid);
    if (!nd) continue;
    const p = projectWorld(nd.lat, nd.lon);
    if (distToAnchor(p[0], p[1]) <= CLIP_R + 40) {
      pts.push(p);
      rawIds.push(nid);
    }
  }
  if (pts.length < 2) continue;

  const isRoundabout = t.junction === "roundabout" || t.junction === "circular";
  const oneway = t.oneway === "yes" || t.oneway === "1" || isRoundabout;
  const mid = pts[Math.floor(pts.length / 2)];
  const hw = t.highway;
  const width = ROAD_WIDTH_MAP[hw] || 8;
  const name = t.name || t["name:en"] || "";

  roads.push({
    id: `w${w.id}`,
    name,
    highway: hw,
    width,
    oneway,
    roundabout: isRoundabout,
    pts,
    chunk: chunkKey(mid[0], mid[1]),
  });

  if (
    isRoundabout ||
    name.toLowerCase().includes("c-hexagon") ||
    name.toLowerCase().includes("india gate circle")
  ) {
    roundaboutSegs.push({ pts, name });
  }

  // NavGraph edges (drivable roads)
  if (hw !== "pedestrian") {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = getNavNode(rawIds[i], pts[i][0], pts[i][1]);
      const b = getNavNode(rawIds[i + 1], pts[i + 1][0], pts[i + 1][1]);
      if (a === b) continue;
      const dist = Math.round(Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]) * 100) / 100;
      if (dist < 0.2) continue;
      navEdges.push({ from: a, to: b, dist, hw, oneway, name });
      if (!oneway) navEdges.push({ from: b, to: a, dist, hw, oneway: false, name });
    }
  }
}

// Build ordered C-Hexagon traffic loop around anchor by collecting roundabout points sorted by angle!
function buildRadialLoopFromRoundabout(segs, cx, cz, minR, maxR) {
  const bucketPts = [];
  for (const seg of segs) {
    for (const p of seg.pts) {
      const r = Math.hypot(p[0] - cx, p[1] - cz);
      if (r >= minR && r <= maxR) {
        bucketPts.push({ p, ang: Math.atan2(p[1] - cz, p[0] - cx) });
      }
    }
  }
  // If OSM lacks roundabout tag on C-Hexagon, fall back to clean circular ring matching real C-Hexagon (~290m radius)
  if (bucketPts.length < 18) {
    const fallback = [];
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * Math.PI * 2;
      fallback.push([Math.round((cx + Math.cos(a) * 292) * 100) / 100, Math.round((cz + Math.sin(a) * 292) * 100) / 100]);
    }
    return { pts: fallback, closed: true, source: "fallback_circle" };
  }
  // Bin by angular sector (60 sectors around India Gate) and average points to eliminate cross-lane zigzags!
  const bins = Array.from({ length: 60 }, () => []);
  for (const item of bucketPts) {
    const norm = ((item.ang + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2);
    const bi = Math.min(59, Math.floor(norm * 60));
    bins[bi].push(item.p);
  }
  const loop = [];
  for (const b of bins) {
    if (b.length === 0) continue;
    const avgX = b.reduce((s, p) => s + p[0], 0) / b.length;
    const avgZ = b.reduce((s, p) => s + p[1], 0) / b.length;
    loop.push([Math.round(avgX * 100) / 100, Math.round(avgZ * 100) / 100]);
  }
  if (loop.length >= 14) {
    loop.push([...loop[0]]);
    return { pts: loop, closed: true, source: "osm_roundabout" };
  }
  return { pts: [], closed: false, source: "empty" };
}

const cHexagonLoop = buildRadialLoopFromRoundabout(roundaboutSegs, anchorX, anchorZ, 185, 465);

// 2. Buildings (keep payload lean: prioritize named/OSM-height/larger footprints, max 420 per district!)
const buildingsRaw = [];
const buildings = [];
let bWithOsmH = 0;
let bWithEstH = 0;
const chunkSet = new Set();
for (const w of ways) {
  const t = w.tags || {};
  if (!t.building || isUnderground(t)) continue;
  const ptsW = [];
  for (const nid of w.nodes || []) {
    const nd = nodeMap.get(nid);
    if (!nd) continue;
    ptsW.push(projectWorld(nd.lat, nd.lon));
  }
  if (ptsW.length >= 4 && ptsW[0][0] === ptsW[ptsW.length - 1][0] && ptsW[0][1] === ptsW[ptsW.length - 1][1]) {
    ptsW.pop();
  }
  if (ptsW.length < 3) continue;
  const [cx, cz] = centroid(ptsW);
  if (distToAnchor(cx, cz) > CLIP_R - 10) continue;
  const areaM2 = Math.abs(polygonArea(ptsW));
  if (areaM2 < 42 || areaM2 > 45000) continue;
  const nmLower = (t.name || "").toLowerCase();
  if (
    nmLower === "india gate" ||
    nmLower === "amar jawan jyoti" ||
    (districtId === "india-gate" && distToAnchor(cx, cz) < 35)
  ) {
    continue;
  }
  const { height, heightSource } = estimateHeight(t, areaM2, cfg.styleProfile);
  const relPts = ptsW.map(([x, z]) => [Math.round((x - cx) * 100) / 100, Math.round((z - cz) * 100) / 100]);
  buildingsRaw.push({
    id: `b${w.id}`,
    name: t.name || t["name:en"] || "",
    style: classifyStyle(t, cfg.styleProfile),
    height,
    heightSource,
    cx: Math.round(cx * 100) / 100,
    cz: Math.round(cz * 100) / 100,
    roofColor: "#7F6B5D",
    pts: relPts,
    chunk: chunkKey(cx, cz),
    _score: (t.name ? 5000 : 0) + (heightSource === "osm" ? 2000 : 0) + areaM2,
  });
}
buildingsRaw.sort((a, b) => b._score - a._score);
for (const br of buildingsRaw.slice(0, 420)) {
  const { _score, ...clean } = br;
  if (clean.heightSource === "osm") bWithOsmH++;
  else bWithEstH++;
  chunkSet.add(clean.chunk);
  buildings.push(clean);
}

// 3. Parks / Central Vista Lawns & Reflecting Canals
const parks = [];
const waters = [];
for (const w of ways) {
  const t = w.tags || {};
  if (isUnderground(t)) continue;
  const isPark = t.leisure === "park" || t.leisure === "garden" || t.leisure === "pitch";
  const isWater = t.natural === "water";
  if (!isPark && !isWater) continue;
  const ptsW = [];
  for (const nid of w.nodes || []) {
    const nd = nodeMap.get(nid);
    if (!nd) continue;
    ptsW.push(projectWorld(nd.lat, nd.lon));
  }
  if (ptsW.length >= 4 && ptsW[0][0] === ptsW[ptsW.length - 1][0] && ptsW[0][1] === ptsW[ptsW.length - 1][1]) {
    ptsW.pop();
  }
  if (ptsW.length < 3) continue;
  const [cx, cz] = centroid(ptsW);
  if (distToAnchor(cx, cz) > CLIP_R + 60) continue;
  if (Math.abs(polygonArea(ptsW)) < 60) continue;
  if (isWater) {
    waters.push({ id: `wt${w.id}`, name: t.name || "", pts: ptsW });
  } else {
    parks.push({ id: `pk${w.id}`, name: t.name || "", pts: ptsW });
  }
}

// 4. Signals, Metro Gates & Named Historic Landmarks
const signals = [];
const metroGates = [];
const landmarks =
  districtId === "india-gate"
    ? [{ id: "lm-india-gate", name: "India Gate (इंडिया गेट)", x: anchorX, z: anchorZ, kind: "monument" }]
    : districtId === "old-delhi"
    ? [{ id: "lm-chandni-chowk", name: "Chandni Chowk (चाँदनी चौक)", x: anchorX, z: anchorZ, kind: "bazaar" }]
    : districtId === "karol-bagh"
    ? [{ id: "lm-karol-bagh", name: "Karol Bagh (करोल बाग)", x: anchorX, z: anchorZ, kind: "market" }]
    : districtId === "rajouri-garden"
    ? [{ id: "lm-rajouri", name: "Rajouri Garden (राजौरी गार्डन)", x: anchorX, z: anchorZ, kind: "commercial" }]
    : districtId === "hauz-khas"
    ? [{ id: "lm-hauz-khas", name: "Hauz Khas (हौज़ खास)", x: anchorX, z: anchorZ, kind: "heritage" }]
    : [];
const seenLm = new Set(landmarks.map((l) => l.name.toLowerCase()));
for (const nd of raw.elements) {
  if (nd.type !== "node" || !nd.tags) continue;
  const [x, z] = projectWorld(nd.lat, nd.lon);
  if (distToAnchor(x, z) > CLIP_R) continue;
  if (nd.tags.highway === "traffic_signals") {
    signals.push({ id: `s${nd.id}`, x, z });
  }
  if (nd.tags.railway === "subway_entrance" || nd.tags.railway === "station") {
    metroGates.push({ id: `m${nd.id}`, name: nd.tags.name || "Metro Gate", x, z });
  }
  if (nd.tags.historic && nd.tags.name) {
    const k = nd.tags.name.toLowerCase();
    if (!seenLm.has(k)) {
      seenLm.add(k);
      landmarks.push({ id: `h${nd.id}`, name: nd.tags.name, x, z, kind: nd.tags.historic });
    }
  }
}
for (const b of buildings) {
  if (
    b.name &&
    /bikaner|hyderabad|jaipur|baroda|patiala|national war|gallery of modern|princess|red fort|lal qila|jama masjid|lahori|sis ganj|fatehpuri|town hall|chawri|kashmere|sunehri/i.test(b.name)
  ) {
    const k = b.name.toLowerCase();
    if (!seenLm.has(k)) {
      seenLm.add(k);
      landmarks.push({ id: `blm-${b.id}`, name: b.name, x: b.cx, z: b.cz, kind: "heritage_palace" });
    }
  }
}

const allX = roads.flatMap((r) => r.pts.map((p) => p[0]));
const allZ = roads.flatMap((r) => r.pts.map((p) => p[1]));
const dataset = {
  meta: {
    district: districtId,
    label: cfg.label,
    license: "ODbL 1.0",
    attribution: "© OpenStreetMap contributors",
    sourceEndpoint: rawMeta.sourceEndpoint || "cached",
    osmTimestamp: rawMeta.osmTimestamp || null,
    anchorLatLon: cfg.anchor,
    worldOrigin: [anchorX, anchorZ],
    worldScale: GA.worldScale,
    clipRadiusMeters: CLIP_R,
    chunkSizeMeters: CHUNK_SIZE,
    counts: {
      osmRoadWaysInBbox: ways.filter((w) => w.tags?.highway).length,
      roads: roads.length,
      buildings: buildings.length,
      buildingsWithOsmHeight: bWithOsmH,
      buildingsWithEstimatedHeight: bWithEstH,
      parks: parks.length,
      waters: waters.length,
      signals: signals.length,
      metroGates: metroGates.length,
      landmarks: landmarks.length,
      navNodes: navNodes.length,
      navEdges: navEdges.length,
      chunks: chunkSet.size,
      roundaboutPts: cHexagonLoop.pts.length,
      roundaboutSource: cHexagonLoop.source,
    },
  },
  bounds: {
    minX: Math.min(...allX),
    maxX: Math.max(...allX),
    minZ: Math.min(...allZ),
    maxZ: Math.max(...allZ),
  },
  roads,
  trafficLoops: {
    cHexagon: { pts: cHexagonLoop.pts, closed: cHexagonLoop.closed },
  },
  buildings,
  parks,
  waters,
  signals,
  metroGates,
  landmarks,
  navGraph: { nodes: navNodes, edges: navEdges },
};

fs.mkdirSync(path.dirname(OUT_PROCESSED), { recursive: true });
fs.mkdirSync(path.dirname(OUT_PUBLIC), { recursive: true });
const payload = JSON.stringify(dataset);
fs.writeFileSync(OUT_PROCESSED, payload);
fs.writeFileSync(OUT_PUBLIC, payload);
console.log(`Processed ${districtId} (${Math.round(payload.length / 1024)} KB):`);
console.log(JSON.stringify({ meta: dataset.meta, bounds: dataset.bounds, landmarks: landmarks.slice(0, 10) }, null, 2));
