/**
 * Reusable dev-time OpenStreetMap bounded bbox fetcher for any registered Delhi district.
 * Usage: node scripts/map-import/fetch-district-osm.mjs <district-id> [--force]
 *
 * Strictly obeys Overpass API guidelines:
 * - Reads bounded bbox from scripts/map-import/districts.json
 * - Caches locally under data/osm/<district-id>-raw.json (never fetched at runtime)
 * - Records ODbL 1.0 attribution metadata alongside every extraction
 */
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const REGISTRY_PATH = path.join(ROOT, "scripts", "map-import", "districts.json");
const OUT_DIR = path.join(ROOT, "data", "osm");

const districtId = process.argv[2];
const force = process.argv.includes("--force");
const registry = JSON.parse(fs.readFileSync(REGISTRY_PATH, "utf8"));

if (!districtId || !registry.districts[districtId]) {
  console.error(
    `Usage: node scripts/map-import/fetch-district-osm.mjs <district-id> [--force]\nAvailable: ${Object.keys(
      registry.districts
    ).join(", ")}`
  );
  process.exit(1);
}

const cfg = registry.districts[districtId];
const outRaw = path.join(OUT_DIR, `${districtId}-raw.json`);
const outMeta = path.join(OUT_DIR, `${districtId}-meta.json`);
fs.mkdirSync(OUT_DIR, { recursive: true });

if (fs.existsSync(outRaw) && !force) {
  console.log(`Using cached OSM file: ${outRaw} (${fs.statSync(outRaw).size} bytes)`);
  process.exit(0);
}

const { south, west, north, east } = cfg.bbox;
const QUERY = `
[out:json][timeout:60];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|pedestrian|living_street|primary_link|secondary_link|tertiary_link)$"](${south},${west},${north},${east});
  way["building"](${south},${west},${north},${east});
  way["leisure"~"^(park|garden|pitch)$"](${south},${west},${north},${east});
  way["natural"="water"](${south},${west},${north},${east});
  way["railway"="rail"](${south},${west},${north},${east});
  node["highway"="traffic_signals"](${south},${west},${north},${east});
  node["railway"~"^(station|subway_entrance)$"](${south},${west},${north},${east});
  node["historic"~"^(monument|memorial|fort|ruins)$"](${south},${west},${north},${east});
);
out body;
>;
out skel qt;
`.trim();

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

let chosen = null;
let lastErr = null;
for (const url of ENDPOINTS) {
  try {
    console.log(`[${districtId}] Querying ${url} ...`);
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
        "User-Agent": "AutoKaleshOpenWorldDev/1.0 (dev-time OSM cache; https://openstreetmap.org/copyright)",
      },
      body: "data=" + encodeURIComponent(QUERY),
      signal: AbortSignal.timeout(70000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} ${res.statusText}`);
    const data = await res.json();
    if (!Array.isArray(data?.elements) || data.elements.length < 50) {
      throw new Error(`Unexpected small payload: ${data?.elements?.length ?? 0}`);
    }
    chosen = { url, data };
    break;
  } catch (err) {
    console.warn(`Endpoint failed (${url}):`, err.message);
    lastErr = err;
  }
}

if (!chosen) {
  console.error("All Overpass endpoints failed:", lastErr?.message);
  process.exit(1);
}

fs.writeFileSync(outRaw, JSON.stringify(chosen.data));
const ways = chosen.data.elements.filter((e) => e.type === "way");
const nodes = chosen.data.elements.filter((e) => e.type === "node");
const meta = {
  districtId,
  label: cfg.label,
  styleProfile: cfg.styleProfile,
  sourceEndpoint: chosen.url,
  fetchedAt: new Date().toISOString(),
  license: "ODbL 1.0",
  attribution: "© OpenStreetMap contributors",
  bbox: cfg.bbox,
  osmTimestamp: chosen.data.osm3s?.timestamp_osm_base ?? null,
  counts: {
    totalElements: chosen.data.elements.length,
    nodes: nodes.length,
    ways: ways.length,
    highways: ways.filter((w) => w.tags?.highway).length,
    buildings: ways.filter((w) => w.tags?.building).length,
    parks: ways.filter((w) => w.tags?.leisure).length,
  },
  rawFileBytes: fs.statSync(outRaw).size,
};
fs.writeFileSync(outMeta, JSON.stringify(meta, null, 2));
console.log(`Saved ${districtId} OSM dataset:`, JSON.stringify(meta, null, 2));
