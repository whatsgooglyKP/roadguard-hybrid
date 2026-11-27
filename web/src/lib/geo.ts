import type { HazardReport, LatLng } from '../shared/types'

const EARTH_RADIUS_M = 6_371_000
const toRad = (d: number) => (d * Math.PI) / 180

/** Great-circle distance in meters. */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

export function centroid(points: LatLng[]): LatLng {
  const n = points.length || 1
  return {
    lat: points.reduce((s, p) => s + p.lat, 0) / n,
    lng: points.reduce((s, p) => s + p.lng, 0) / n,
  }
}

/**
 * Single-link grouping (union-find): any two reports within `radiusMeters`
 * end up in the same candidate group. Runs locally in TS so the cloud only
 * sees small, compact groups — never the whole raw dataset.
 */
export function preGroupByDistance(reports: HazardReport[], radiusMeters = 250): HazardReport[][] {
  const parent = reports.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  for (let i = 0; i < reports.length; i++) {
    for (let j = i + 1; j < reports.length; j++) {
      if (haversineMeters(reports[i], reports[j]) <= radiusMeters) {
        parent[find(i)] = find(j)
      }
    }
  }
  const groups = new Map<number, HazardReport[]>()
  reports.forEach((r, i) => {
    const root = find(i)
    groups.set(root, [...(groups.get(root) ?? []), r])
  })
  return [...groups.values()]
}
