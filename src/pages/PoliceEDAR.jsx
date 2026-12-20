import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.jsx';
import MapView from '../components/MapView.jsx';
import { caseMapLayers } from '../components/RoutePlan.jsx';
import { Badge, CashlessBanner, Empty, KV, PageHeader, SeverityBadge, fmtClock, timeAgo } from '../components/ui.jsx';

const toRad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const h = Math.sin(toRad(b.lat - a.lat) / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(toRad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export default function PoliceEDAR() {
  const { cases, officers } = useLive();
  const [params, setParams] = useSearchParams();
  const linked = cases.find((c) => c.id === params.get('caseId'));
  const [officerId, setOfficerId] = useState(() => linked?.officer?.id || officers[0]?.id);
  const officer = officers.find((o) => o.id === Number(officerId)) || officers[0];

  const feed = useMemo(
    () =>
      cases
        .filter((c) => c.severity || c.pinpoint || c.coarse)
        .map((c) => {
          const p = c.pinpoint || c.coarse;
          return { c, dist: officer && p ? km(officer, p) : null };
        })
        .sort((a, b) => (a.c.officer?.id === officer?.id ? -1 : 0) - (b.c.officer?.id === officer?.id ? -1 : 0) || (a.dist ?? 1e9) - (b.dist ?? 1e9)),
    [cases, officer],
  );
  const selectedId = params.get('caseId') || feed[0]?.c.id;
  const c = cases.find((x) => x.id === selectedId) || null;

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        icon="🚓"
        title="Beat Traffic Police — Mobile eDAR Terminal"
        subtitle="Jurisdictional crash feed with geo-tagged evidence. One tap verifies the road accident, issues a digital eDAR and unlocks full cashless treatment at the hospital."
        right={
          <label className="text-sm">
            <span className="label">On-duty officer</span>
            <select className="input" value={officer?.id || ''} onChange={(e) => setOfficerId(Number(e.target.value))}>
              {officers.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.rank} {o.name} — {o.station}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)]">
        <div className="card card-pad">
          <h2 className="section-title">📋 Jurisdictional Alert Feed</h2>
          <div className="mt-3 max-h-[640px] space-y-2 overflow-y-auto">
            {!feed.length && <Empty icon="🛣️" title="No crashes nearby" />}
            {feed.map(({ c: x, dist }) => (
              <button
                key={x.id}
                onClick={() => setParams({ caseId: x.id }, { replace: true })}
                className={`w-full rounded-xl border p-3 text-left ${x.id === selectedId ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{x.id}</span>
                  {x.edar ? <Badge tone="green">eDAR ✓</Badge> : <Badge tone="amber">Pending</Badge>}
                </div>
                <div className="mt-1">
                  <SeverityBadge c={x} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {dist != null ? `${dist.toFixed(1)} km away` : '—'} · {x.vehiclePlate || 'plate n/a'} · {timeAgo(x.createdAt)}
                  {x.officer?.id === officer?.id && <span className="ml-1 font-semibold text-blue-700">· assigned to you</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
        <div className="min-w-0">{c ? <CaseDetail c={c} officer={officer} /> : <Empty icon="🚓" title="Select a crash" />}</div>
      </div>
    </div>
  );
}

function CaseDetail({ c, officer }) {
  const { toast } = useLive();
  const [busy, setBusy] = useState(false);
  const layers = useMemo(() => caseMapLayers(c), [c]);
  const point = c.pinpoint || c.coarse;

  const verify = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/cases/${c.id}/verify-edar`, { officerId: officer?.id });
      toast(r.alreadyVerified ? 'Already verified' : `${r.token} issued — hospital flipped to GREEN cashless`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const waReply = async () => {
    setBusy(true);
    try {
      const r = await api.post('/demo/whatsapp-reply', { caseId: c.id, officerId: officer?.id, command: 'VERIFY' });
      toast(r.handled ? `WhatsApp “VERIFY ${c.id}” processed → ${r.token}` : `Webhook: ${r.reason}`, r.handled ? 'success' : 'error');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="grid gap-0 md:grid-cols-2">
          {c.photoUrl ? (
            <img src={c.photoUrl} alt="Geo-tagged scene evidence" className="h-full max-h-80 w-full object-cover" />
          ) : (
            <div className="grid min-h-[200px] place-items-center bg-slate-100 text-sm text-slate-500">No scene photo</div>
          )}
          <div className="card-pad space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-mono text-lg font-black">{c.id}</span>
              <SeverityBadge c={c} />
            </div>
            <KV k="Reported" v={`${fmtClock(c.createdAt)} (${timeAgo(c.createdAt)})`} />
            <KV k="GPS" v={point ? `${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}` : '—'} mono />
            <KV k="Location source" v={c.pinpoint?.source?.replace(/_/g, ' ') || 'ELS coarse'} />
            <KV k="Vehicle plate" v={c.vehiclePlate} mono />
            <KV k="Victim" v={c.citizen ? `${c.citizen.name} (${c.citizen.rahatId})` : 'Unidentified'} />
            <KV k="Hospital" v={c.hospital?.name} />
            <KV k="Assigned beat" v={c.officer ? `${c.officer.name} · ${c.officer.station}` : '—'} />
            {point && (
              <a className="text-xs text-brand-600 underline" href={`https://maps.google.com/?q=${point.lat},${point.lng}`} target="_blank" rel="noreferrer">
                Open scene in Google Maps
              </a>
            )}
          </div>
        </div>
        {c.voiceTranscript && <div className="border-t bg-slate-50 p-3 text-sm italic">🎙️ “{c.voiceTranscript}”</div>}
      </div>

      {c.edar ? (
        <div className="rounded-2xl border-2 border-emerald-500 bg-emerald-50 p-5">
          <div className="text-xs font-semibold uppercase text-emerald-700">Digital Electronic Detailed Accident Report</div>
          <div className="mt-1 font-mono text-3xl font-black text-emerald-800">{c.edar.token}</div>
          <div className="mt-1 text-sm text-emerald-900">
            Verified {fmtClock(c.edar.verifiedAt)} via {c.edar.via?.replace(/_/g, ' ')}. Hospital flipped to GREEN cashless; verified anti-scam WhatsApp sent to the victim’s Next-of-Kin with hospital, casualty
            callback, map pin and eDAR token.
          </div>
          <div className="mt-3">
            <CashlessBanner cashless={c.cashless} />
          </div>
        </div>
      ) : (
        <div className="card card-pad space-y-3">
          <button className="btn-success w-full py-5 text-lg" onClick={verify} disabled={busy || !c.severity}>
            ✅ Verify Road Accident & Issue Digital eDAR
          </button>
          {!c.severity && <div className="text-center text-xs text-slate-500">Waiting for bystander triage before verification.</div>}
          <button className="btn-whatsapp w-full" onClick={waReply} disabled={busy || !c.severity}>
            💬 Simulate my WhatsApp reply “VERIFY {c.id}” (OpenWA webhook)
          </button>
          <p className="text-xs text-slate-500">Either path issues an eDAR-2026-XXXX token, flips the Hospital ER to GREEN in real time and sends the verified anti-scam alert to the family.</p>
        </div>
      )}

      {point && <MapView {...layers} height={320} />}
    </div>
  );
}
