/**
 * Shared Single-Source-of-Truth Road Spline, Ribbon, Endcap & Corner-Fillet Geometry Engine.
 * Used identically across:
 *  - OsmConnaughtPlace, OsmIndiaGate, OsmOldDelhi, OsmOuterDistrict (visual road & stripe meshes)
 *  - OsmCpTraffic (smooth roundabout/circle loop motion)
 *  - roadBoundaries.ts (1:1 curved spatial collision boundaries!)
 *  - CompetitiveAutos.tsx (smooth rounded waypoint corner paths!)
 */
import * as THREE from "three";
import type { OsmRoad } from "./types";

const SMOOTH_CACHE = new WeakMap<Array<[number, number]>, Array<[number, number]>>();

function dist2D(a: [number, number], b: [number, number]): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

/**
 * Centripetal Catmull-Rom interpolation (alpha = 0.5 -> mathematically zero cusps or self-intersections!).
 * Adaptively subdivides curves & bends while keeping straight spans ultra-lean for 60 FPS performance.
 */
function sampleCatmullRomSegment(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  p3: [number, number],
  steps: number,
  out: Array<[number, number]>
) {
  const alpha = 0.5;
  const t0 = 0;
  const t1 = t0 + Math.pow(Math.max(0.05, dist2D(p0, p1)), alpha);
  const t2 = t1 + Math.pow(Math.max(0.05, dist2D(p1, p2)), alpha);
  const t3 = t2 + Math.pow(Math.max(0.05, dist2D(p2, p3)), alpha);

  for (let s = 1; s <= steps; s++) {
    const t = t1 + (s / steps) * (t2 - t1);

    const a1x = ((t1 - t) / (t1 - t0)) * p0[0] + ((t - t0) / (t1 - t0)) * p1[0];
    const a1z = ((t1 - t) / (t1 - t0)) * p0[1] + ((t - t0) / (t1 - t0)) * p1[1];
    const a2x = ((t2 - t) / (t2 - t1)) * p1[0] + ((t - t1) / (t2 - t1)) * p2[0];
    const a2z = ((t2 - t) / (t2 - t1)) * p1[1] + ((t - t1) / (t2 - t1)) * p2[1];
    const a3x = ((t3 - t) / (t3 - t2)) * p2[0] + ((t - t2) / (t3 - t2)) * p3[0];
    const a3z = ((t3 - t) / (t3 - t2)) * p2[1] + ((t - t2) / (t3 - t2)) * p3[1];

    const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x;
    const b1z = ((t2 - t) / (t2 - t0)) * a1z + ((t - t0) / (t2 - t0)) * a2z;
    const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x;
    const b2z = ((t3 - t) / (t3 - t1)) * a2z + ((t - t1) / (t3 - t1)) * a3z;

    const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x;
    const cz = ((t2 - t) / (t2 - t1)) * b1z + ((t - t1) / (t2 - t1)) * b2z;
    out.push([cx, cz]);
  }
}

export function isClosedPolyline(pts: [number, number][]): boolean {
  if (pts.length < 4) return false;
  return dist2D(pts[0], pts[pts.length - 1]) < 1.8;
}

/**
 * Smooth any OSM road polyline into a curve-continuous centripetal Catmull-Rom path.
 * Cached in a WeakMap so rendering meshes, stripes, traffic loops & roadBoundaries share identical points!
 */
export function smoothRoadPolyline(
  pts: [number, number][],
  forceClosed?: boolean
): [number, number][] {
  if (pts.length < 3) return pts;
  const cached = SMOOTH_CACHE.get(pts);
  if (cached) return cached;

  // Deduplicate ultra-close consecutive OSM vertices to prevent normal spikes
  const clean: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (dist2D(clean[clean.length - 1], pts[i]) >= 0.45) {
      clean.push(pts[i]);
    }
  }
  if (clean.length < 3) {
    SMOOTH_CACHE.set(pts, clean);
    return clean;
  }

  const closed =
    (forceClosed === true && dist2D(clean[0], clean[clean.length - 1]) < 4.5) ||
    (forceClosed !== false && isClosedPolyline(clean));
  // If closed loop has duplicated end point, drop trailing duplicate before wrapping
  const work = closed && dist2D(clean[0], clean[clean.length - 1]) < 1.8 ? clean.slice(0, -1) : clean;
  const n = work.length;
  if (n < 3) {
    SMOOTH_CACHE.set(pts, clean);
    return clean;
  }

  const segCount = closed ? n : n - 1;
  const out: [number, number][] = [work[0]];

  for (let i = 0; i < segCount; i++) {
    const p1 = work[i];
    const p2 = work[(i + 1) % n];
    const p0 = closed
      ? work[(i - 1 + n) % n]
      : i === 0
      ? ([p1[0] * 2 - p2[0], p1[1] * 2 - p2[1]] as [number, number])
      : work[i - 1];
    const p3 = closed
      ? work[(i + 2) % n]
      : i + 2 >= n
      ? ([p2[0] * 2 - p1[0], p2[1] * 2 - p1[1]] as [number, number])
      : work[i + 2];

    const segLen = dist2D(p1, p2);
    // Measure local bend angles on both ends to allocate subdivision strictly where curves bend!
    const v0x = p1[0] - p0[0];
    const v0z = p1[1] - p0[1];
    const v1x = p2[0] - p1[0];
    const v1z = p2[1] - p1[1];
    const v2x = p3[0] - p2[0];
    const v2z = p3[1] - p2[1];
    const l0 = Math.hypot(v0x, v0z) || 1;
    const l1 = Math.hypot(v1x, v1z) || 1;
    const l2 = Math.hypot(v2x, v2z) || 1;
    const cosA = Math.max(-1, Math.min(1, (v0x * v1x + v0z * v1z) / (l0 * l1)));
    const cosB = Math.max(-1, Math.min(1, (v1x * v2x + v1z * v2z) / (l1 * l2)));
    const bendRad = Math.max(Math.acos(cosA), Math.acos(cosB));

    let steps = 1;
    if (bendRad > 0.08 && segLen > 1.5) {
      // Smooth ~1 segment per 5-6 degrees of curve, capped for lightweight draw calls
      steps = Math.min(8, Math.max(2, Math.ceil(bendRad / 0.14)));
      if (segLen > 18 && bendRad > 0.22) steps = Math.min(10, steps + 2);
    }

    if (steps === 1) {
      out.push(p2);
    } else {
      sampleCatmullRomSegment(p0, p1, p2, p3, steps, out);
    }
  }

  if (closed && dist2D(out[0], out[out.length - 1]) > 0.1) {
    out.push([out[0][0], out[0][1]]);
  }

  SMOOTH_CACHE.set(pts, out);
  return out;
}

/**
 * Build an upward-facing (+Y) smooth road ribbon with:
 * - Centripetal Catmull-Rom curve smoothing
 * - Clamped miter-free normals (consistent road width on sharp hairpin turns & roundabouts!)
 * - Rounded semicircular endcap discs at road ends & intersections (eliminates V-notches & gaps!)
 */
export function buildSmoothRoadRibbon(
  rawPts: [number, number][],
  width: number,
  y: number,
  forceClosed?: boolean
): THREE.BufferGeometry | null {
  if (rawPts.length < 2) return null;
  // Never force-close open roundabout arc fragments (e.g. OSM CP Outer Circle & India Gate arcs!)
  const closed = isClosedPolyline(rawPts) || (Boolean(forceClosed) && dist2D(rawPts[0], rawPts[rawPts.length - 1]) < 4.5);
  const pts = smoothRoadPolyline(rawPts, closed);
  const n = pts.length;
  if (n < 2) return null;

  const hw = width / 2;
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  // Compute clamped miter perpendicular vectors preserving constant width through bends
  const offsets: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const prev = i === 0 ? (closed ? pts[n - 2] : pts[0]) : pts[i - 1];
    const next = i === n - 1 ? (closed ? pts[1] : pts[n - 1]) : pts[i + 1];
    const dx1 = pts[i][0] - prev[0];
    const dz1 = pts[i][1] - prev[1];
    const dx2 = next[0] - pts[i][0];
    const dz2 = next[1] - pts[i][1];
    const l1 = Math.hypot(dx1, dz1);
    const l2 = Math.hypot(dx2, dz2);

    let nx = 0;
    let nz = 1;
    let miter = 1;

    if (l1 < 0.001 && l2 > 0.001) {
      nx = -dz2 / l2;
      nz = dx2 / l2;
    } else if (l2 < 0.001 && l1 > 0.001) {
      nx = -dz1 / l1;
      nz = dx1 / l1;
    } else if (l1 >= 0.001 && l2 >= 0.001) {
      const n1x = -dz1 / l1;
      const n1z = dx1 / l1;
      const n2x = -dz2 / l2;
      const n2z = dx2 / l2;
      let bx = n1x + n2x;
      let bz = n1z + n2z;
      const bl = Math.hypot(bx, bz);
      if (bl > 0.001) {
        bx /= bl;
        bz /= bl;
        const dot = Math.max(0.55, bx * n1x + bz * n1z); // Clamp miter so tight bends never spike!
        miter = Math.min(1.55, 1 / dot);
        nx = bx;
        nz = bz;
      } else {
        nx = n1x;
        nz = n1z;
      }
    }
    offsets.push([nx * hw * miter, nz * hw * miter]);
  }

  let dist = 0;
  for (let i = 0; i < n; i++) {
    const [px, pz] = pts[i];
    if (i > 0) dist += dist2D(pts[i - 1], pts[i]);
    const [ox, oz] = offsets[i];
    positions.push(px - ox, y, pz - oz, px + ox, y, pz + oz);
    normals.push(0, 1, 0, 0, 1, 0);
    uvs.push(0, dist / 16, 1, dist / 16);
    if (i < n - 1) {
      const b = i * 2;
      indices.push(b, b + 1, b + 2, b + 1, b + 3, b + 2);
    }
  }

  // Add smooth rounded semicircular caps at open endpoints (closes T-junctions & gaps!)
  if (!closed) {
    const capSteps = 7;
    const addCap = (endIdx: number, dirSign: 1 | -1) => {
      const [cx, cz] = pts[endIdx];
      const refIdx = dirSign > 0 ? Math.min(n - 1, endIdx + 1) : Math.max(0, endIdx - 1);
      const tx = (pts[endIdx][0] - pts[refIdx][0]) || 0;
      const tz = (pts[endIdx][1] - pts[refIdx][1]) || 1;
      const tl = Math.hypot(tx, tz) || 1;
      const ux = tx / tl;
      const uz = tz / tl;
      const baseAngle = Math.atan2(uz, ux);
      const centerVert = positions.length / 3;
      positions.push(cx, y, cz);
      normals.push(0, 1, 0);
      uvs.push(0.5, 0);

      for (let s = 0; s <= capSteps; s++) {
        const a = baseAngle - Math.PI / 2 + (s / capSteps) * Math.PI;
        const vx = cx + Math.cos(a) * hw;
        const vz = cz + Math.sin(a) * hw;
        positions.push(vx, y, vz);
        normals.push(0, 1, 0);
        uvs.push(0.5 + Math.cos(a) * 0.5, Math.sin(a) * 0.5);
        if (s > 0) {
          // Upward (+Y) winding in Three.js XZ plane
          indices.push(centerVert, centerVert + s + 1, centerVert + s);
        }
      }
    };
    addCap(0, 1);
    addCap(n - 1, -1);
  }

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  return g;
}

/** Build dashed yellow centerline stripes along smoothed Catmull-Rom OSM roads (1 merged draw call!) */
export function buildRoadCenterlines(
  roads: OsmRoad[],
  minWidth = 9.0,
  yMajor = 0.036,
  yMinor = 0.032
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  let vc = 0;
  const hw = 0.14;
  const dashLen = 3.2;
  const gapLen = 3.4;

  // Skip short link stubs from yellow centerlines so intersections stay crisp & untangled
  for (const r of roads) {
    if (r.width < minWidth || r.pts.length < 2 || r.highway === "secondary_link") continue;
    const closed = isClosedPolyline(r.pts);
    const pts = smoothRoadPolyline(r.pts, closed);
    const y = r.roundabout ? yMajor : yMinor;
    let acc = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i];
      const [bx, bz] = pts[i + 1];
      const segLen = Math.hypot(bx - ax, bz - az);
      if (segLen < 0.4) continue;
      const dx = (bx - ax) / segLen;
      const dz = (bz - az) / segLen;
      const nx = -dz;
      const nz = dx;

      let s = 0;
      while (s < segLen) {
        const mod = (acc + s) % (dashLen + gapLen);
        const rem = Math.min(segLen - s, mod < dashLen ? dashLen - mod : dashLen + gapLen - mod);
        if (mod < dashLen && rem > 0.35) {
          const x0 = ax + dx * s;
          const z0 = az + dz * s;
          const x1 = ax + dx * (s + rem);
          const z1 = az + dz * (s + rem);
          positions.push(
            x0 - nx * hw, y, z0 - nz * hw,
            x0 + nx * hw, y, z0 + nz * hw,
            x1 - nx * hw, y, z1 - nz * hw,
            x1 + nx * hw, y, z1 + nz * hw
          );
          normals.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
          indices.push(vc, vc + 1, vc + 2, vc + 1, vc + 3, vc + 2);
          vc += 4;
        }
        s += Math.max(0.2, rem);
      }
      acc += segLen;
    }
  }

  if (vc === 0) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

/**
 * Fillet sharp corners in an AI pathfinding waypoint list into smooth quadratic Bézier arcs.
 * Prevents bots from cutting 90-degree corners onto curbs/sidewalks!
 */
export function filletPathWaypoints(
  pts: [number, number][],
  cornerRadius = 5.0
): [number, number][] {
  if (pts.length < 3) return pts;
  const out: [number, number][] = [pts[0]];
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const curr = pts[i];
    const next = pts[i + 1];
    const d1 = dist2D(prev, curr);
    const d2 = dist2D(curr, next);
    if (d1 < 2.0 || d2 < 2.0) {
      out.push(curr);
      continue;
    }
    const u1x = (curr[0] - prev[0]) / d1;
    const u1z = (curr[1] - prev[1]) / d1;
    const u2x = (next[0] - curr[0]) / d2;
    const u2z = (next[1] - curr[1]) / d2;
    const dot = Math.max(-1, Math.min(1, u1x * u2x + u1z * u2z));
    // Straight stretch -> keep lean!
    if (dot > 0.94) {
      out.push(curr);
      continue;
    }
    const cut = Math.min(cornerRadius, d1 * 0.36, d2 * 0.36);
    const pStart: [number, number] = [curr[0] - u1x * cut, curr[1] - u1z * cut];
    const pEnd: [number, number] = [curr[0] + u2x * cut, curr[1] + u2z * cut];
    const samples = 4;
    for (let s = 0; s <= samples; s++) {
      const t = s / samples;
      const omt = 1 - t;
      out.push([
        omt * omt * pStart[0] + 2 * omt * t * curr[0] + t * t * pEnd[0],
        omt * omt * pStart[1] + 2 * omt * t * curr[1] + t * t * pEnd[1],
      ]);
    }
  }
  out.push(pts[pts.length - 1]);
  return out;
}
