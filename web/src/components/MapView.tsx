import { useEffect } from 'react'
import { CircleMarker, MapContainer, Polygon, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet'
import { isImpassable, type HazardCluster, type HazardReport, type Region } from '../shared/types'
import { SEVERITY_COLORS, hazardIcon, hazardLabel } from './Badges'

interface Props {
  reports: HazardReport[]
  clusters: HazardCluster[]
  region: Region
  selectedId: string | null
  onSelect: (id: string) => void
}

function FitView({ reports, region }: { reports: HazardReport[]; region: Region }) {
  const map = useMap()
  useEffect(() => {
    if (region.id === 'anywhere' && reports.length > 0) {
      map.fitBounds(reports.map((r) => [r.lat, r.lng] as [number, number]), { padding: [40, 40] })
    } else {
      map.setView([region.center.lat, region.center.lng], region.zoom)
    }
    // Only refit when the region changes or the dataset size changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [region.id, reports.length])
  return null
}

function FlyToSelected({ report }: { report: HazardReport | undefined }) {
  const map = useMap()
  useEffect(() => {
    if (report) map.flyTo([report.lat, report.lng], Math.max(map.getZoom(), 14), { duration: 0.6 })
  }, [report, map])
  return null
}

export function MapView({ reports, clusters, region, selectedId, onSelect }: Props) {
  const selected = reports.find((r) => r.id === selectedId)
  const byId = new Map(reports.map((r) => [r.id, r]))
  return (
    <MapContainer center={[region.center.lat, region.center.lng]} zoom={region.zoom} className="h-full w-full" preferCanvas>
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <FitView reports={reports} region={region} />
      <FlyToSelected report={selected} />

      {clusters
        .filter((c) => c.reportIds.length > 1)
        .map((c) => {
          const pts = c.reportIds.map((id) => byId.get(id)).filter(Boolean) as HazardReport[]
          if (pts.length < 2) return null
          return (
            <Polygon
              key={c.id}
              positions={pts.map((r) => [r.lat, r.lng] as [number, number])}
              pathOptions={{ color: '#818cf8', weight: 2, dashArray: '4 4', fillOpacity: 0.1 }}
            >
              <Tooltip sticky>
                Cluster #{c.priorityRank} · {c.reportIds.length} reports
              </Tooltip>
            </Polygon>
          )
        })}

      {reports.map((r) => {
        const isSel = r.id === selectedId
        const color = r.status === 'repaired' ? '#64748b' : SEVERITY_COLORS[r.severity]
        return (
          <CircleMarker
            key={r.id}
            center={[r.lat, r.lng]}
            radius={isSel ? 12 : 6 + r.severity}
            pathOptions={{
              color: isSel ? '#ffffff' : r.status === 'queued' ? '#fbbf24' : '#0f172a',
              weight: isSel ? 3 : 2,
              dashArray: r.status === 'queued' ? '3 3' : undefined,
              fillColor: color,
              fillOpacity: 0.9,
            }}
            eventHandlers={{ click: () => onSelect(r.id) }}
          >
            <Popup>
              <div className="min-w-48 space-y-1 text-xs">
                <div className="flex items-center gap-1 text-sm font-semibold text-white">
                  <span>{hazardIcon[r.hazardType]}</span> {hazardLabel(r.hazardType)} · sev {r.severity}
                </div>
                <div className="text-slate-300">{r.summary}</div>
                <div className="text-slate-400">
                  {r.locationLabel}, {r.city}
                </div>
                <div className="text-slate-400">
                  {isImpassable(r) ? '⛔ Impassable' : 'Passable'} · {r.status.replace('_', ' ')} · triage {r.triageSource.replace('_', '-')}
                </div>
              </div>
            </Popup>
          </CircleMarker>
        )
      })}
    </MapContainer>
  )
}
