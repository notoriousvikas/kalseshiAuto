/**
 * Development-time OpenStreetMap extraction script for Connaught Place (Rajiv Chowk), New Delhi.
 *
 * Strictly obeys Overpass API usage guidelines:
 * - Single bounded bbox query (approx 1.2km x 1.35km around Central Park)
 * - Descriptive User-Agent header
 * - Cached locally in data/osm/connaught-place-raw.json (never queried at runtime)
 * - Data © OpenStreetMap contributors, licensed under ODbL 1.0 (https://www.openstreetmap.org/copyright)
 */
import fs from "fs";
import path from "path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "data", "osm");
const OUT_FILE = path.join(OUT_DIR, "connaught-place-raw.json");
const META_FILE = path.join(OUT_DIR, "connaught-place-meta.json");

// Bounded box centered on Connaught Place Central Park (28.63278°N, 77.21944°E)
// Captures Inner Circle, Middle Circle, Outer Circle (Connaught Circus), Radial Roads,
// Janpath, Barakhamba Road, KG Marg, Sansad Marg, BKS Marg, Chelmsford/Minto corridors.
export const CP_BBOX = {
  south: 28.6272,
  west: 77.2134,
  north: 28.6382,
  east: 77.2256,
};

const QUERY = `
[out:json][timeout:60];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|unclassified|residential|service|pedestrian|living_street|primary_link|secondary_link|tertiary_link)$"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  way["building"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  way["leisure"~"^(park|garden|pitch)$"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  node["highway"="traffic_signals"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  node["railway"~"^(station|subway_entrance)$"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  node["station"="subway"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
  node["amenity"~"^(fuel|parking|place_of_worship|cafe|restaurant)$"](${CP_BBOX.south},${CP_BBOX.west},${CP_BBOX.north},${CP_BBOX.east});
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

async function fetchFromOverpass() {
  let lastErr = null;
  for (const url of ENDPOINTS) {
    try {
      console.log(`Querying ${url} ...`);
      const res = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8",
          "User-Agent": "AutoKaleshOpenWorldDev/1.0 (dev-time OSM cache; https://openstreetmap.org/copyright)",
        },
        body: "data=" + encodeURIComponent(QUERY),
        signal: AbortSignal.timeout(70000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status} ${res.statusText}`);
      }
      const data = await res.json();
      if (!Array.isArray(data?.elements) || data.elements.length < 100) {
        throw new Error(`Unexpected small payload: ${data?.elements?.length ?? 0} elements`);
      }
      return { url, data };
    } catch (err) {
      console.warn(`Endpoint failed (${url}):`, err.message);
      lastErr = err;
    }
  }
  throw lastErr ?? new Error("All Overpass endpoints failed");
}

fs.mkdirSync(OUT_DIR, { recursive: true });

if (fs.existsSync(OUT_FILE) && !process.argv.includes("--force")) {
  console.log(`Using cached OSM file: ${OUT_FILE}`);
  process.exit(0);
}

const { url, data } = await fetchFromOverpass();
fs.writeFileSync(OUT_FILE, JSON.stringify(data));

const ways = data.elements.filter((e) => e.type === "way");
const nodes = data.elements.filter((e) => e.type === "node");
const highways = ways.filter((w) => w.tags?.highway);
const buildings = ways.filter((w) => w.tags?.building);
const parks = ways.filter((w) => w.tags?.leisure);
const signals = nodes.filter((n) => n.tags?.highway === "traffic_signals");
const metroNodes = nodes.filter((n) => n.tags?.railway === "subway_entrance" || n.tags?.station === "subway");

const meta = {
  sourceEndpoint: url,
  fetchedAt: new Date().toISOString(),
  license: "ODbL 1.0",
  attribution: "© OpenStreetMap contributors",
  bbox: CP_BBOX,
  osmTimestamp: data.osm3s?.timestamp_osm_base ?? null,
  counts: {
    totalElements: data.elements.length,
    nodes: nodes.length,
    ways: ways.length,
    highways: highways.length,
    buildings: buildings.length,
    parks: parks.length,
    trafficSignals: signals.length,
    metroNodes: metroNodes.length,
  },
  rawFileBytes: fs.statSync(OUT_FILE).size,
};
fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
console.log("Saved OSM Connaught Place dataset:", JSON.stringify(meta, null, 2));
