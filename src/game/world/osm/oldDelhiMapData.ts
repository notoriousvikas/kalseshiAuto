"use client";

import { useEffect, useState } from "react";
import type { OsmDataset, OsmNavEdge, OsmNavNode } from "./types";

let cachedOdData: OsmDataset | null = null;
let inflightOdPromise: Promise<OsmDataset> | null = null;
let cachedOdAdj: Map<number, OsmNavEdge[]> | null = null;
let cachedOdNodes: Map<number, OsmNavNode> | null = null;

/** Load locally cached Old Delhi OSM dataset (same-origin JSON; zero runtime external API calls) */
export function loadOldDelhiOsmData(): Promise<OsmDataset> {
  if (cachedOdData) return Promise.resolve(cachedOdData);
  if (!inflightOdPromise) {
    inflightOdPromise = fetch("/data/map/old-delhi.json")
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<OsmDataset>;
      })
      .then((data) => {
        cachedOdData = data;
        const nMap = new Map<number, OsmNavNode>();
        const adj = new Map<number, OsmNavEdge[]>();
        for (const n of data.navGraph.nodes) nMap.set(n.id, n);
        for (const e of data.navGraph.edges) {
          let list = adj.get(e.from);
          if (!list) {
            list = [];
            adj.set(e.from, list);
          }
          list.push(e);
        }
        cachedOdNodes = nMap;
        cachedOdAdj = adj;
        return data;
      })
      .catch((err) => {
        inflightOdPromise = null;
        throw err;
      });
  }
  return inflightOdPromise;
}

export function useOldDelhiOsmData(): OsmDataset | null {
  const [data, setData] = useState<OsmDataset | null>(cachedOdData);
  useEffect(() => {
    if (cachedOdData) {
      setData(cachedOdData);
      return;
    }
    let alive = true;
    loadOldDelhiOsmData()
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((err) => console.warn("Failed to load local Old Delhi OSM map:", err));
    return () => {
      alive = false;
    };
  }, []);
  return data;
}

export function findOldDelhiRoute(
  start: [number, number],
  goal: [number, number]
): [number, number][] | null {
  const data = cachedOdData;
  if (!data || !cachedOdAdj || !cachedOdNodes) return null;
  const nearest = (x: number, z: number) => {
    let best: OsmNavNode | null = null;
    let bestD = Infinity;
    for (const n of data.navGraph.nodes) {
      const d = (n.x - x) ** 2 + (n.z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = n;
      }
    }
    return best;
  };
  const s = nearest(start[0], start[1]);
  const g = nearest(goal[0], goal[1]);
  if (!s || !g) return null;
  if (s.id === g.id) return [[s.x, s.z]];
  const gScore = new Map([[s.id, 0]]);
  const fScore = new Map([[s.id, Math.hypot(g.x - s.x, g.z - s.z)]]);
  const came = new Map<number, number>();
  const open = new Set([s.id]);
  const closed = new Set<number>();
  let it = 0;
  while (open.size > 0 && it++ < 2200) {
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
    if (cur === g.id) {
      const out: [number, number][] = [];
      let k: number | undefined = cur;
      while (k !== undefined) {
        const nd = cachedOdNodes.get(k);
        if (nd) out.push([nd.x, nd.z]);
        k = came.get(k);
      }
      return out.reverse();
    }
    open.delete(cur);
    closed.add(cur);
    const edges = cachedOdAdj.get(cur) || [];
    const cg = gScore.get(cur) ?? Infinity;
    for (const e of edges) {
      if (closed.has(e.to)) continue;
      const t = cg + e.dist;
      if (t < (gScore.get(e.to) ?? Infinity)) {
        came.set(e.to, cur);
        gScore.set(e.to, t);
        const nb = cachedOdNodes.get(e.to);
        fScore.set(e.to, t + (nb ? Math.hypot(g.x - nb.x, g.z - nb.z) : 0));
        open.add(e.to);
      }
    }
  }
  return null;
}

export const OLD_DELHI_CENTER: [number, number] = [1115.98, -3177.86];
export const RED_FORT_POS: [number, number] = [1718.0, -3156.0];
export const JAMA_MASJID_POS: [number, number] = [1357.0, -2568.0];
