import { describe, expect, it } from 'vitest'
import { centroid, haversineMeters, preGroupByDistance } from './geo'
import type { HazardReport } from '../shared/types'

const stub = (id: string, lat: number, lng: number): HazardReport =>
  ({
    id,
    lat,
    lng,
  }) as HazardReport

describe('haversineMeters', () => {
  it('is ~0 for the same point', () => {
    expect(haversineMeters({ lat: 28.56, lng: -81.37 }, { lat: 28.56, lng: -81.37 })).toBeLessThan(0.001)
  })

  it('matches a known Orlando-scale distance within 2%', () => {
    // 0.001 deg latitude ≈ 111.2 m
    const d = haversineMeters({ lat: 28.56, lng: -81.37 }, { lat: 28.561, lng: -81.37 })
    expect(d).toBeGreaterThan(109)
    expect(d).toBeLessThan(113)
  })
})

describe('centroid', () => {
  it('averages coordinates', () => {
    expect(centroid([{ lat: 0, lng: 0 }, { lat: 2, lng: 4 }])).toEqual({ lat: 1, lng: 2 })
  })
})

describe('preGroupByDistance', () => {
  it('puts reports within 250 m in one group and leaves a far report alone', () => {
    const a = stub('a', 28.5641, -81.3742)
    const b = stub('b', 28.5648, -81.3735) // ~100 m from a
    const far = stub('c', 28.854, -81.6854) // Eustis, tens of km away
    const groups = preGroupByDistance([a, b, far], 250)
    const sizes = groups.map((g) => g.map((r) => r.id).sort().join(',')).sort()
    expect(sizes).toEqual(['a,b', 'c'])
  })

  it('single-link chains A-B and B-C even if A-C is slightly over the radius', () => {
    const a = stub('a', 28.56, -81.37)
    const b = stub('b', 28.5618, -81.37) // ~200 m north
    const c = stub('c', 28.5636, -81.37) // ~200 m north of b, ~400 m from a
    const groups = preGroupByDistance([a, b, c], 250)
    expect(groups).toHaveLength(1)
    expect(groups[0].map((r) => r.id).sort()).toEqual(['a', 'b', 'c'])
  })

  it('returns an empty list for no reports', () => {
    expect(preGroupByDistance([])).toEqual([])
  })
})
