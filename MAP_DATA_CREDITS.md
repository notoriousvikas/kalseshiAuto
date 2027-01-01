# MAP_DATA_CREDITS.md — Auto Kalesh Geographic Data Attribution

This project uses real-world geographic vector data extracted at development time from **OpenStreetMap** for the **Connaught Place (Rajiv Chowk), New Delhi** district expansion. No live third-party map APIs, Google Maps tiles, Google Earth 3D buildings, or copyrighted Street View imagery are used.

---

## 1. OpenStreetMap Data Attribution (ODbL 1.0)

> **© OpenStreetMap contributors** — Data is available under the **Open Database License (ODbL) 1.0**.
> License & Copyright: https://www.openstreetmap.org/copyright

- **Extraction Tool (dev-time only):** Overpass API (`https://overpass-api.de/api/interpreter`), cached locally to `data/osm/connaught-place-raw.json` (never queried during player runtime).
- **OSM Base Timestamp:** `2027-01-01T05:12:14Z` (fetched `2027-01-01T05:14:16.904Z`).
- **Bounded Area (WGS84):** `south=28.6272, west=77.2134, north=28.6382, east=77.2256` (centered on Rajiv Chowk Central Park: `28.632822° N, 77.219671° E`).
- **Raw Cache:** `data/osm/connaught-place-raw.json` (`564 KB`, `6,248` elements).
- **Processed Runtime Payload:** `data/processed/connaught-place.json` / `public/data/map/connaught-place.json` (`~223 KB`, served same-origin offline).

### Usage Policy & Share-Alike Compliance
- The game's rendered 3D city, road meshes, and minimap constitute a **Produced Work** under ODbL 1.0. Attribution (`© OpenStreetMap contributors`, ODbL) is displayed inside the in-game World Map (`M`) and in this file.
- If the processed derivative dataset (`data/processed/connaught-place.json`) is redistributed publicly outside the application, it must remain licensed under ODbL 1.0 with attribution preserved.

---

## 2. Coordinate Projection & Scale Spec

- **Projection:** Local Equirectangular metric tangent plane (`R = 6,378,137 m`, `cos(28.632822°)`).
- **Scale:** `1.0` (`1 game unit = 1 real-world meter`, zero horizontal street distortion).
- **Orientation:** `+X = East`, `-Z = North`, `+Z = South` (true north aligned with the existing Auto Kalesh city).
- **World Placement:** `CP_ORIGIN = [11.8, 0, -580]` so real OSM **Janpath** meets the existing city's north boulevard (`x = 0, z = -180`) via a straight `40 m` connector boulevard (`northTarget: [0.01, -220.4]`).

---

## 3. Geographic Accuracy vs. Estimated / Artist-Authored Details

| Layer | Source / Accuracy |
|---|---|
| Inner Circle, Middle Circle, Outer Circle, Radial Roads 1–7, Janpath, Barakhamba Rd, KG Marg, Sansad Marg, BKS Marg | **Real OSM polylines** (1:1 meters; 178 clipped road segments, one-way flags preserved). |
| Building Footprints (111 surface polygons) | **Real OSM footprints** (subterranean `layer < 0` Rajiv Chowk metro concourse filtered out). |
| Building Heights — `49` buildings | **Real OSM tags** (`height` or `building:levels × 3.6 m`). |
| Building Heights — `62` buildings | **Estimated** district-calibrated fallbacks (`11.5–13.0 m` colonial Inner/Middle/Outer ring, `11–26 m` outer commercial blocks). |
| Parks (Central Park, Palika Park, NDMC Park) | **Real OSM polygons**. |
| Traffic Signals (`9`) & Metro Gates (`14`) | **Real OSM node coordinates**. |
| Textures, colonial cornice/parapet trims, Central Park flagpole, DMRC-style gate kiosks, street trees | **Artist-authored / CC0 procedural & existing game assets**. |
| South City starter block (`[-180..+180]`) | Original handcrafted **Auto Kalesh** hub district (connected via open north Janpath portal). |

---

## 4. India Gate & Central Vista Real-OSM Dataset (Phase 6)

- **Extraction Tool (dev-time only):** `scripts/map-import/fetch-district-osm.mjs india-gate` → `data/osm/india-gate-raw.json` (`406 KB`, `4,864` elements, Overpass API, `osmTimestamp: 2027-01-01T06:46:03Z`).
- **Bounded Area (WGS84):** `south=28.6075, west=77.2175, north=28.6185, east=77.2365` (anchored on India Gate `28.612912° N, 77.229509° E` ↔ world `[973.03, 1636.37]`, exact `1:1` meters relative to Connaught Place!).
- **Processed Runtime Payload:** `data/processed/india-gate.json` / `public/data/map/india-gate.json` (`114 KB`, served same-origin offline):
  - `136` curved real OSM roads (`Kartavya Path`, `Akbar Rd`, `Ashoka Rd`, `Shahjahan Rd`, `Tilak Marg`, `KG Marg`, `Purana Quila Rd`, `C-Hexagon` roundabout loop).
  - `29` Central Vista park/lawn polygons (`India Gate Park`, `Children's Park`) & `5` reflecting water canals.
  - `25` surface Lutyens building footprints (`5` OSM heights / `20` honest district-calibrated estimates).
  - `2` traffic signals, `3` landmarks (`India Gate`, `Param Yodha Sthal / National War Memorial`, `Baroda House`).
  - `446` directed nav nodes / `680` edges, `16` chunks.
- **Bespoke 3D Art:** Monumental 42 m Bharatpur/Agra sandstone India Gate arch, Amar Jawan Jyoti eternal flame plinth, Netaji Canopy pavilion, War Memorial plaque, Baroda House plaque, and South Hub → Kartavya Path Expressway connector.
- **License:** © OpenStreetMap contributors — **ODbL 1.0**.

## 5. Old Delhi (Chandni Chowk / Red Fort / Jama Masjid) Real-OSM Dataset (Phase 7)

- **Extraction Tool (dev-time only):** `scripts/map-import/fetch-district-osm.mjs old-delhi` → `data/osm/old-delhi-raw.json` (`634 KB`, `7,617` elements, Overpass API, `osmTimestamp: 2027-01-01T11:49:50Z`).
- **Bounded Area (WGS84):** `south=28.6495, west=77.2225, north=28.6615, east=77.2435` (anchored on Chandni Chowk `28.656159° N, 77.230972° E` ↔ world `[1115.98, -3177.86]`, exact `1:1` meters relative to CP).
- **Processed Runtime Payload:** `data/processed/old-delhi.json` / `public/data/map/old-delhi.json` (`418 KB`, offline same-origin):
  - `241` curved real OSM streets (`Chandni Chowk`, `Netaji Subhash Marg`, `Ballimaran`, `Dariba Kalan`, `Kinari Bazar`, `Katra Neel`, `Jama Masjid Road`).
  - `335` surface building footprints (`19` OSM heights / `316` Mughal/bazaar calibrated estimates), `5` parks, `3` signals, `8` Metro gates (`Chandni Chowk`, `Lal Quila`), `1,435` nav nodes / `2,850` edges, `47` chunks.
- **Bespoke 3D Art:** Mughal Red Fort (Lal Qila — Lahori Gate) at `[1718, -3156]`, Jama Masjid at `[1357, -2568]`, Chandni Chowk overhead bazaar arch, CP North → Old Delhi arterial highway, and Chandni Chowk e-rickshaw/cycle/auto traffic.
- **License:** © OpenStreetMap contributors — **ODbL 1.0**.

## 6. Phase 8 Outer Delhi Districts — Real-OSM Datasets (ODbL 1.0)

| District | Raw Cache | Processed Payload | Roads | Footprints | Parks | Signals | World Origin `[x, z]` |
|---|---|---|---:|---:|---:|---:|---|
| **Karol Bagh** | `data/osm/karol-bagh-raw.json` (`1.17 MB`, `14,959` elems) | `public/data/map/karol-bagh.json` (`280 KB`) | `235` | `420` (top by named/size) | `2` | `7` | `[-2794.22, -2709.54]` |
| **Rajouri Garden** | `data/osm/rajouri-garden-raw.json` (`1.06 MB`, `13,557` elems) | `public/data/map/rajouri-garden.json` (`282 KB`) | `251` | `420` (top by named/size) | `4` | `0` | `[-9536.72, -1544.36]` |
| **Hauz Khas** | `data/osm/hauz-khas-raw.json` (`443 KB`, `5,403` elems) | `public/data/map/hauz-khas.json` (`191 KB`) | `129` | `273` | `15` | `2` | `[-1896.79, 8701.04]` |

- All building heights for Karol Bagh (`420/420`), Rajouri Garden (`420/420`), and Hauz Khas (`272/273`) are honest district-calibrated estimates; exact OSM heights are preserved where tagged.
- **License:** © OpenStreetMap contributors — **ODbL 1.0** (`https://www.openstreetmap.org/copyright`).
- All datasets are extracted at dev time and served offline same-origin (zero runtime Overpass API calls).

