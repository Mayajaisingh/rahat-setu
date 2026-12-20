import { useEffect, useState } from 'react';
import { Circle, MapContainer, Marker, Polyline, Popup, TileLayer, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const iconCache = new Map();
export function dotIcon({ color = '#2563eb', label = '', size = 26, pulse = false }) {
  const key = `${color}|${label}|${size}|${pulse}`;
  if (!iconCache.has(key)) {
    iconCache.set(
      key,
      L.divIcon({
        className: '',
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
        popupAnchor: [0, -size / 2],
        html: `<div style="position:relative;width:${size}px;height:${size}px">${pulse ? `<span class="rs-pulse" style="background:${color}"></span>` : ''}<div class="rs-marker" style="position:relative;width:${size}px;height:${size}px;background:${color};font-size:${Math.round(size * 0.5)}px">${label}</div></div>`,
      }),
    );
  }
  return iconCache.get(key);
}

export function hospitalColor(h) {
  if (h.type === 'CLINIC' || !h.schemeEmpanelled) return '#94a3b8';
  const ready = h.ctOperational && h.icuBedsFree > 0 && h.neuroOrthoOnDuty && h.bloodBankActive;
  if (h.type === 'GOVT_TRAUMA_L1') return ready ? '#7c3aed' : '#a78bfa';
  return ready ? '#059669' : '#f59e0b';
}

function FitBounds({ points, padding = 40, maxZoom = 15 }) {
  const map = useMap();
  const key = points.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('|');
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 14, { animate: true });
    else map.fitBounds(points, { padding: [padding, padding], maxZoom, animate: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, map]);
  return null;
}

/** Fetches a road-following polyline from the public OSRM demo server; falls back to a straight line. */
export function useRoadRoute(from, to) {
  const [line, setLine] = useState(null);
  const key = from && to ? `${from.lat},${from.lng};${to.lat},${to.lng}` : null;
  useEffect(() => {
    if (!key) return setLine(null);
    const straight = [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ];
    setLine({ points: straight, road: false });
    const ctrl = new AbortController();
    fetch(`https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        const coords = j?.routes?.[0]?.geometry?.coordinates;
        if (coords?.length) setLine({ points: coords.map(([lng, lat]) => [lat, lng]), road: true });
      })
      .catch(() => {});
    const t = setTimeout(() => ctrl.abort(), 5000);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return line;
}

export function RouteLine({ from, to, color = '#2563eb', dashed = false, label }) {
  const line = useRoadRoute(from, to);
  if (!line) return null;
  return (
    <Polyline positions={line.points} pathOptions={{ color, weight: 5, opacity: 0.85, dashArray: dashed ? '8 10' : undefined }}>
      {label && <Tooltip sticky>{label}{line.road ? '' : ' (approx. straight line)'}</Tooltip>}
    </Polyline>
  );
}

/**
 * Generic map. Props:
 * - hospitals: hospital objects (rendered with readiness colours)
 * - markers: [{ id, lat, lng, color, label, title, popup, pulse, size }]
 * - circles: [{ id, lat, lng, radius, color }]
 * - routes: [{ id, from, to, color, dashed, label }]
 * - fit: [[lat,lng], ...] points to fit
 */
export default function MapView({ hospitals = [], markers = [], circles = [], routes = [], fit = [], height = 380, onHospitalClick, className = '' }) {
  const center = fit[0] || (markers[0] ? [markers[0].lat, markers[0].lng] : hospitals[0] ? [hospitals[0].lat, hospitals[0].lng] : [13.0067, 80.2006]);
  return (
    <div className={`overflow-hidden rounded-2xl border border-slate-200 ${className}`} style={{ height }}>
      <MapContainer center={center} zoom={12} style={{ height: '100%', width: '100%' }} scrollWheelZoom>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {circles.map((c) => (
          <Circle key={c.id} center={[c.lat, c.lng]} radius={c.radius} pathOptions={{ color: c.color || '#f59e0b', fillOpacity: 0.12, weight: 2, dashArray: '6 6' }}>
            {c.label && <Tooltip>{c.label}</Tooltip>}
          </Circle>
        ))}
        {routes.map((r) => (
          <RouteLine key={r.id} {...r} />
        ))}
        {hospitals.map((h) => (
          <Marker
            key={`h-${h.id}`}
            position={[h.lat, h.lng]}
            icon={dotIcon({ color: hospitalColor(h), label: h.type === 'GOVT_TRAUMA_L1' ? 'G' : h.type === 'CLINIC' ? 'c' : 'H', size: 24 })}
            eventHandlers={onHospitalClick ? { click: () => onHospitalClick(h) } : undefined}
          >
            <Popup>
              <div className="text-xs">
                <div className="font-bold">{h.name}</div>
                <div>
                  {h.type.replace(/_/g, ' ')} · {h.schemeEmpanelled ? `${h.schemeName} empanelled` : 'Not empanelled'}
                </div>
                <div>
                  CT {h.ctOperational ? '✅' : '❌'} · ICU {h.icuBedsFree} · Blood {h.bloodBankActive ? '✅' : '❌'} · Neuro/Ortho {h.neuroOrthoOnDuty ? '✅' : '❌'} · 🚑 {h.ambulancesAvailable}
                </div>
              </div>
            </Popup>
          </Marker>
        ))}
        {markers.map((m) => (
          <Marker key={m.id} position={[m.lat, m.lng]} icon={dotIcon({ color: m.color, label: m.label, size: m.size || 30, pulse: m.pulse })} zIndexOffset={1000}>
            {m.title && <Tooltip direction="top" offset={[0, -12]} permanent={m.permanent}>{m.title}</Tooltip>}
            {m.popup && <Popup>{m.popup}</Popup>}
          </Marker>
        ))}
        <FitBounds points={fit} />
      </MapContainer>
    </div>
  );
}
