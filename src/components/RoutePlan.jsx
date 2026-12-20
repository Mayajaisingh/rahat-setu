import MapView from './MapView.jsx';
import { Badge } from './ui.jsx';

const MODE_META = {
  MIDWAY_RENDEZVOUS: { tone: 'red', title: 'Midway Rendezvous with 108 ALS', icon: '🤝' },
  AMBULANCE_TO_SCENE: { tone: 'blue', title: '108 ALS Ambulance to Scene', icon: '🚑' },
  DIRECT_TO_HOSPITAL: { tone: 'green', title: 'Bystander Vehicle → Cashless Hospital', icon: '🛺' },
  NO_CAPABLE_FACILITY: { tone: 'slate', title: 'No capable facility in range', icon: '⚠️' },
};

/** Builds map layers (scene, coarse ELS circle, rendezvous, base, hospital, routes) for a case. */
export function caseMapLayers(c, { showHospitals = [] } = {}) {
  const markers = [];
  const circles = [];
  const routes = [];
  const fit = [];
  if (!c) return { markers, circles, routes, fit, hospitals: showHospitals };
  if (c.coarse) {
    circles.push({ id: 'coarse', lat: c.coarse.lat, lng: c.coarse.lng, radius: c.coarse.accuracyM, color: '#f59e0b', label: `Android ELS coarse fix ±${c.coarse.accuracyM} m` });
    if (!c.pinpoint) {
      markers.push({ id: 'coarse-dot', lat: c.coarse.lat, lng: c.coarse.lng, color: '#f59e0b', label: '?', title: 'ELS coarse', pulse: true });
      fit.push([c.coarse.lat, c.coarse.lng]);
    }
  }
  const scene = c.pinpoint || null;
  if (scene) {
    markers.push({ id: 'scene', lat: scene.lat, lng: scene.lng, color: '#dc2626', label: '✚', title: `Crash ${c.id} · ±${Math.round(scene.accuracyM || 0)} m`, pulse: true, size: 32 });
    fit.push([scene.lat, scene.lng]);
  }
  const p = c.plan;
  if (p?.hospital) {
    markers.push({ id: 'dest', lat: p.hospital.lat, lng: p.hospital.lng, color: '#059669', label: 'H', title: p.hospital.shortName, size: 32 });
    fit.push([p.hospital.lat, p.hospital.lng]);
  }
  if (p?.ambulanceBase) {
    markers.push({ id: 'base', lat: p.ambulanceBase.lat, lng: p.ambulanceBase.lng, color: '#2563eb', label: '🚑', title: `108 base · ${p.ambulanceBase.shortName}` });
    fit.push([p.ambulanceBase.lat, p.ambulanceBase.lng]);
  }
  if (p?.rendezvous) {
    markers.push({ id: 'rv', lat: p.rendezvous.lat, lng: p.rendezvous.lng, color: '#7c3aed', label: '🤝', title: `Rendezvous · ${p.pickupMinutes} min`, size: 34, permanent: true });
    fit.push([p.rendezvous.lat, p.rendezvous.lng]);
  }
  const point = (x) => ({ lat: x.lat, lng: x.lng });
  if (scene && p) {
    if (p.mode === 'MIDWAY_RENDEZVOUS') {
      routes.push({ id: 'by', from: point(scene), to: point(p.rendezvous), color: '#dc2626', label: 'Bystander vehicle → rendezvous' });
      routes.push({ id: 'amb', from: point(p.ambulanceBase), to: point(p.rendezvous), color: '#2563eb', dashed: true, label: '108 ALS → rendezvous' });
      routes.push({ id: 'h', from: point(p.rendezvous), to: point(p.hospital), color: '#059669', label: 'ALS → trauma hospital' });
    } else if (p.mode === 'AMBULANCE_TO_SCENE') {
      routes.push({ id: 'amb', from: point(p.ambulanceBase), to: point(scene), color: '#2563eb', dashed: true, label: '108 ALS → scene' });
      routes.push({ id: 'h', from: point(scene), to: point(p.hospital), color: '#059669', label: 'ALS → trauma hospital' });
    } else if (p.hospital) {
      routes.push({ id: 'h', from: point(scene), to: point(p.hospital), color: '#059669', label: 'Bystander vehicle → cashless hospital' });
    }
  }
  return { markers, circles, routes, fit, hospitals: showHospitals };
}

export default function RoutePlan({ c, showMap = true, mapHeight = 340, hospitals = [] }) {
  const p = c?.plan;
  if (!p) return null;
  const meta = MODE_META[p.mode] || MODE_META.NO_CAPABLE_FACILITY;
  const layers = caseMapLayers(c, { showHospitals: hospitals });
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone={meta.tone} className="text-sm">
          {meta.icon} {meta.title}
        </Badge>
        {p.govtPriority && <Badge tone="purple">Polytrauma → Level-1 Govt priority</Badge>}
        <Badge tone={p.withinGoldenHour ? 'green' : 'red'}>{p.withinGoldenHour ? 'Within Golden Hour' : 'Golden Hour at risk'}</Badge>
      </div>
      {p.hospital && (
        <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
          <Metric k="Destination" v={p.hospital.shortName} />
          <Metric k="Total ETA" v={`${p.totalEtaMinutes} min`} />
          <Metric k="Pickup" v={p.pickupMinutes ? `${p.pickupMinutes} min` : 'Immediate'} />
          <Metric k="Saved vs ambulance-only" v={p.savedMinutes ? `${p.savedMinutes} min` : '—'} accent={p.savedMinutes > 0} />
        </div>
      )}
      {showMap && <MapView {...layers} height={mapHeight} />}
      <ul className="space-y-1 text-sm text-slate-700">
        {p.rationale?.map((r, i) => (
          <li key={i}>• {r}</li>
        ))}
      </ul>
      {p.excluded?.length > 0 && (
        <details className="text-xs text-slate-500">
          <summary className="cursor-pointer font-semibold">Filtered out {p.excluded.length} facilities (capability check)</summary>
          <ul className="mt-1 space-y-0.5">
            {p.excluded.map((e) => (
              <li key={e.id}>
                ✕ {e.shortName} ({e.distanceKm} km) — {e.reasons.join(', ')}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function Metric({ k, v, accent }) {
  return (
    <div className={`rounded-xl border p-2 ${accent ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200 bg-white'}`}>
      <div className="text-[11px] uppercase text-slate-500">{k}</div>
      <div className="truncate text-sm font-extrabold text-slate-900">{v}</div>
    </div>
  );
}
