import type { Region } from './types'

/**
 * RoadGuard Hybrid is region-agnostic — any GPS coordinate works.
 * Regions only control the dashboard's default map view and demo seed data.
 */
export const REGIONS: Region[] = [
  {
    id: 'central-florida',
    name: 'Greater Orlando / Central Florida',
    center: { lat: 28.62, lng: -81.5 },
    zoom: 9,
  },
  {
    id: 'anywhere',
    name: 'Anywhere (fit to reports)',
    center: { lat: 28.62, lng: -81.5 },
    zoom: 9,
  },
]

export const DEFAULT_REGION_ID = 'central-florida'
