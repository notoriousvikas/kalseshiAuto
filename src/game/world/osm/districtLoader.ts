"use client";

import { useEffect, useState } from "react";
import type { OsmDataset } from "./types";

const cache = new Map<string, OsmDataset>();
const inflight = new Map<string, Promise<OsmDataset>>();

/** Shared same-origin offline loader for any processed real-OSM Delhi district JSON */
export function loadDistrictOsmData(districtId: string): Promise<OsmDataset> {
  const hit = cache.get(districtId);
  if (hit) return Promise.resolve(hit);
  let p = inflight.get(districtId);
  if (!p) {
    p = fetch(`/data/map/${districtId}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<OsmDataset>;
      })
      .then((data) => {
        cache.set(districtId, data);
        return data;
      })
      .catch((err) => {
        inflight.delete(districtId);
        throw err;
      });
    inflight.set(districtId, p);
  }
  return p;
}

export function useDistrictOsmData(districtId: string): OsmDataset | null {
  const [data, setData] = useState<OsmDataset | null>(() => cache.get(districtId) ?? null);
  useEffect(() => {
    const hit = cache.get(districtId);
    if (hit) {
      setData(hit);
      return;
    }
    let alive = true;
    loadDistrictOsmData(districtId)
      .then((d) => {
        if (alive) setData(d);
      })
      .catch((err) => console.warn(`Failed to load OSM district ${districtId}:`, err));
    return () => {
      alive = false;
    };
  }, [districtId]);
  return data;
}
