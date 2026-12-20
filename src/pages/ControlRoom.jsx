import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.jsx';
import TerminalGate from '../components/TerminalGate.jsx';
import MapView from '../components/MapView.jsx';
import { caseMapLayers } from '../components/RoutePlan.jsx';
import { Badge, CashlessBanner, Empty, KV, PageHeader, SeverityBadge, Stepper, Toggle, timeAgo } from '../components/ui.jsx';

export default function ControlRoom() {
  return (
    <div>
      <PageHeader
        icon="📞"
        title="112 Control Room & Hospital Readiness Registry"
        subtitle="Auto-identify registered callers, refine Android ELS coarse fixes into pinpoints via the zero-install WhatsApp link, dispatch 108 ALS and keep the trauma network’s live capability honest."
      />
      <TerminalGate title="112 Control Room Terminal" defaultOperator="Dispatcher Priya (112 Chennai)">
        <ControlRoomInner />
      </TerminalGate>
    </div>
  );
}

function ControlRoomInner() {
  const { cases, hospitals, presets, demo, toast, upsertCase, socket } = useLive();
  const [params, setParams] = useSearchParams();
  const [selectedId, setSelectedId] = useState(params.get('caseId') || null);
  const [callResult, setCallResult] = useState(null);
  const selected = cases.find((c) => c.id === selectedId) || null;

  useEffect(() => {
    const q = params.get('caseId');
    if (q && q !== selectedId) setSelectedId(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  useEffect(() => {
    const s = socket.current;
    if (!s) return;
    const onPin = (p) => toast(`📍 ${p.caseId}: pinpoint GPS received (±${p.accuracyM ?? '?'} m)`, 'success');
    s.on('case:pinpoint', onPin);
    return () => s.off('case:pinpoint', onPin);
  }, [socket, toast]);

  const select = (id) => {
    setSelectedId(id);
    setParams(id ? { caseId: id } : {}, { replace: true });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
      <div className="min-w-0 space-y-5">
        <CallSimulator
          presets={presets}
          demo={demo}
          onResult={(r) => {
            setCallResult(r);
            upsertCase(r.case);
            select(r.case.id);
          }}
        />
        {callResult && selected?.id === callResult.case.id && <CallerProfile result={callResult} c={selected} />}
        <IncidentMonitor cases={cases} selectedId={selectedId} onSelect={select} />
      </div>
      <div className="min-w-0 space-y-5">
        <LiveMap c={selected} hospitals={hospitals} />
        {selected && <CaseActions c={selected} hospitals={hospitals} toast={toast} />}
        <HospitalRegistry hospitals={hospitals} toast={toast} />
      </div>
    </div>
  );
}

function CallSimulator({ presets, demo, onResult }) {
  const { toast } = useLive();
  const [phone, setPhone] = useState(demo?.registeredCaller || '9840012345');
  const [presetId, setPresetId] = useState('kathipara');
  const [busy, setBusy] = useState(false);

  const call = async () => {
    setBusy(true);
    try {
      const r = await api.post('/calls/incoming', { callerPhone: phone, presetId });
      onResult(r);
      toast(r.matched ? `☎️ ${r.case.id}: registered citizen ${r.profile.name} identified` : `☎️ ${r.case.id}: unregistered caller — bystander flow`, r.matched ? 'success' : 'info');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card card-pad">
      <h2 className="section-title">☎️ Incoming 112 Call Simulator</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className={`chip ${phone === demo?.registeredCaller ? 'bg-emerald-600 text-white' : 'bg-emerald-50 text-emerald-700'}`} onClick={() => setPhone(demo?.registeredCaller)}>
          👤 Registered Citizen · {demo?.registeredCaller}
        </button>
        <button className={`chip ${phone === demo?.unregisteredCaller ? 'bg-slate-700 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setPhone(demo?.unregisteredCaller)}>
          ❔ Unregistered Bystander · {demo?.unregisteredCaller}
        </button>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <label>
          <span className="label">Caller phone (CLI)</span>
          <input className="input font-mono" value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="numeric" />
        </label>
        <label>
          <span className="label">Android ELS cell sector</span>
          <select className="input" value={presetId} onChange={(e) => setPresetId(e.target.value)}>
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <button className="btn-danger mt-3 w-full py-3 text-base" onClick={call} disabled={busy}>
        {busy ? 'Ringing…' : '📲 Trigger incoming 112 call'}
      </button>
    </div>
  );
}

function CallerProfile({ result, c }) {
  const { toast } = useLive();
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      const r = await api.post(`/cases/${c.id}/send-triage-link`);
      toast(`Triage link sent via WhatsApp (${r.message.deliveryMode})`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };
  const p = result.profile;
  const prot = result.protectedProfile;
  return (
    <div className={`card card-pad border-2 ${result.matched ? 'border-emerald-400' : 'border-slate-300'}`}>
      <div className="flex items-center justify-between">
        <h2 className="section-title">{result.matched ? '🛡️ 112 Safety Profile — auto-identified' : '❔ Unregistered caller'}</h2>
        <span className="font-mono text-sm font-bold">{c.id}</span>
      </div>
      {result.matched ? (
        <div className="mt-3 space-y-2">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-lg font-extrabold">{p.name}</div>
              <div className="text-xs text-slate-500">
                {p.rahatId} · caller +91 {c.callerPhone}
              </div>
            </div>
            <div className="rounded-xl bg-red-600 px-3 py-1 text-center text-white">
              <div className="text-[10px] uppercase">Blood</div>
              <div className="text-xl font-black">{p.bloodGroup}</div>
            </div>
          </div>
          <KV k="Allergies" v={p.allergies} />
          <KV k="Vehicle plate" v={p.vehiclePlate} mono />
          <KV k="Health scheme" v={prot?.insuranceScheme} />
          <KV k="Insurance / PM-JAY ID" v={prot?.insuranceId} mono />
          {prot?.tpaName && <KV k="TPA" v={prot.tpaName} />}
          {p.nok.map((n, i) => (
            <KV key={n.phone} k={`Next-of-Kin ${i + 1}`} v={`${n.name} (${n.relation || '—'}) · +91 ${n.phone}`} />
          ))}
          <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">🔓 Break-glass audited · both NOK notified on WhatsApp that the 112 profile was opened.</div>
        </div>
      ) : (
        <p className="mt-2 text-sm text-slate-600">No Rahat-Pass linked to +91 {c.callerPhone}. Send the triage link — the bystander can scan the victim’s QR or enter the plate to identify them.</p>
      )}
      <div className="mt-3 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
        📡 Android ELS coarse fix: {result.els.lat.toFixed(5)}, {result.els.lng.toFixed(5)} · ±{result.els.accuracyM} m · {result.els.label}
        {c.pinpoint && (
          <div className="mt-1 font-semibold text-emerald-700">
            ✅ Refined to pinpoint {c.pinpoint.lat.toFixed(5)}, {c.pinpoint.lng.toFixed(5)} (±{c.pinpoint.accuracyM ?? '?'} m) {timeAgo(c.pinpoint.at)}
          </div>
        )}
      </div>
      <button className="btn-whatsapp mt-3 w-full py-3" onClick={send} disabled={busy}>
        {c.triageLinkSentAt ? '✓ Re-send' : '💬 Send'} Pinpoint & Triage Link via WhatsApp
      </button>
      <div className="mt-2 flex items-center gap-2 text-xs">
        <a href={`/triage?caseId=${c.id}`} target="_blank" rel="noreferrer" className="truncate font-mono text-brand-600 underline">
          {c.triageUrl}
        </a>
        <button className="shrink-0 text-slate-500 underline" onClick={() => navigator.clipboard?.writeText(c.triageUrl).then(() => toast('Link copied', 'success'))}>
          copy
        </button>
      </div>
    </div>
  );
}

const STATUS_TONE = { NEW: 'amber', LINK_SENT: 'amber', PINPOINTED: 'blue', TRIAGED: 'red', ARRIVED: 'green', VERIFIED: 'green' };

function IncidentMonitor({ cases, selectedId, onSelect }) {
  return (
    <div className="card card-pad">
      <div className="flex items-center justify-between">
        <h2 className="section-title">🚨 Active Incident Monitor</h2>
        <Badge>{cases.length}</Badge>
      </div>
      <div className="mt-3 max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {!cases.length && <Empty icon="🟢" title="No active incidents">Trigger a 112 call or run the 1-Click Demo.</Empty>}
        {cases.map((c) => (
          <button
            key={c.id}
            onClick={() => onSelect(c.id)}
            className={`w-full rounded-xl border p-3 text-left transition ${selectedId === c.id ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' : 'border-slate-200 bg-white hover:bg-slate-50'}`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-bold">{c.id}</span>
              <Badge tone={STATUS_TONE[c.status] || 'slate'}>{c.status.replace(/_/g, ' ')}</Badge>
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
              <SeverityBadge c={c} />
              <span>{c.source.replace('_', ' ')}</span>
              {c.citizen && <span>· {c.citizen.name}</span>}
              <span>· {timeAgo(c.createdAt)}</span>
            </div>
            <div className="mt-1 text-xs text-slate-500">
              {c.pinpoint ? `📍 Pinpoint ±${c.pinpoint.accuracyM ?? '?'} m` : c.coarse ? `📡 ELS ±${c.coarse.accuracyM} m` : 'Location pending'}
              {c.hospital ? ` → ${c.hospital.shortName}` : ''}
              {c.edar ? ` · ${c.edar.token}` : ''}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}

function LiveMap({ c, hospitals }) {
  const layers = useMemo(() => caseMapLayers(c, { showHospitals: hospitals }), [c, hospitals]);
  const fit = layers.fit.length ? layers.fit : hospitals.filter((h) => h.city === 'Chennai').map((h) => [h.lat, h.lng]);
  return (
    <div className="card card-pad">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">🗺️ Live Trauma Network Map {c && <span className="font-mono text-sm text-slate-500">· {c.id}</span>}</h2>
        <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
          <span>🟢 cashless-ready</span>
          <span>🟣 Govt L1</span>
          <span>🟠 degraded</span>
          <span>⚪ not empanelled</span>
          <span className="text-amber-600">◌ ELS coarse</span>
          <span className="text-red-600">✚ pinpoint</span>
        </div>
      </div>
      <MapView {...layers} fit={fit} height={420} />
    </div>
  );
}

function CaseActions({ c, hospitals, toast }) {
  const bases = hospitals.filter((h) => h.ambulancesAvailable > 0);
  const [base, setBase] = useState('');
  const sendLink = async () => {
    try {
      const r = await api.post(`/cases/${c.id}/send-triage-link`);
      toast(`Triage link sent (${r.message.deliveryMode})`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const assign = async () => {
    try {
      await api.post(`/cases/${c.id}/assign-ambulance`, { hospitalId: Number(base) });
      toast('108 ALS ambulance assigned', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  return (
    <div className="card card-pad">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">🎛️ Dispatch · {c.id}</h2>
        <SeverityBadge c={c} />
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <KV k="Caller" v={c.callerPhone ? `+91 ${c.callerPhone}` : 'Bystander link'} mono />
          <KV k="Victim" v={c.citizen ? `${c.citizen.name} · ${c.citizen.bloodGroup}` : 'Unidentified'} />
          <KV k="Destination" v={c.hospital ? `${c.hospital.shortName} · ETA ${c.etaMinutes} min` : '—'} />
          <KV k="Mode" v={c.plan?.mode?.replace(/_/g, ' ')} />
          <KV k="Ambulance" v={c.ambulanceStatus?.replace(/_/g, ' ')} />
          <KV k="Beat police" v={c.officer ? `${c.officer.rank} ${c.officer.name}` : '—'} />
          <CashlessBanner cashless={c.cashless} />
        </div>
        <div className="space-y-3">
          <button className="btn-whatsapp w-full" onClick={sendLink} disabled={!c.callerPhone}>
            💬 Send Zero-Install Bystander Triage Link
          </button>
          <div className="flex gap-2">
            <select className="input" value={base} onChange={(e) => setBase(e.target.value)} aria-label="Ambulance base">
              <option value="">Choose 108 ALS base…</option>
              {bases.map((h) => (
                <option key={h.id} value={h.id}>
                  {h.shortName} ({h.ambulancesAvailable} free)
                </option>
              ))}
            </select>
            <button className="btn-primary shrink-0" onClick={assign} disabled={!base}>
              🚑 Assign
            </button>
          </div>
          {c.voiceTranscript && <div className="rounded-lg bg-slate-50 p-2 text-xs italic text-slate-700">🎙️ “{c.voiceTranscript}”</div>}
          <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-100 p-2 text-xs">
            {c.events.map((e, i) => (
              <div key={i} className="border-b border-slate-50 py-0.5 last:border-0">
                <span className="text-slate-400">{new Date(e.at).toLocaleTimeString('en-IN')}</span> <b>{e.type.replace(/_/g, ' ')}</b> — {e.message}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

const TOGGLES = [
  ['schemeEmpanelled', 'Scheme Empanelled (PM-RAHAT / IK-NK48)'],
  ['ctOperational', 'CT Scanner Operational'],
  ['bloodBankActive', 'Blood Bank Active'],
  ['neuroOrthoOnDuty', 'Neuro/Ortho On-Duty'],
];

function HospitalRegistry({ hospitals, toast }) {
  const [city, setCity] = useState('All');
  const patch = async (h, body) => {
    try {
      await api.patch(`/hospitals/${h.id}`, body);
    } catch (e) {
      toast(e.message, 'error');
    }
  };
  const shown = hospitals.filter((h) => city === 'All' || h.city === city);
  return (
    <div className="card card-pad">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">🏥 Live Hospital Trauma Network Registry</h2>
        <div className="flex gap-1">
          {['All', 'Chennai', 'Bhubaneswar'].map((c) => (
            <button key={c} className={`chip ${city === c ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setCity(c)}>
              {c}
            </button>
          ))}
        </div>
      </div>
      <p className="mt-1 text-xs text-slate-500">Every toggle broadcasts over Socket.io and instantly changes bystander routing eligibility.</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="text-[11px] uppercase text-slate-500">
            <tr>
              <th className="py-2">Hospital</th>
              {TOGGLES.map(([k, l]) => (
                <th key={k} className="px-1 text-center">
                  {l}
                </th>
              ))}
              <th className="px-1 text-center">ICU Beds Free</th>
              <th className="px-1 text-center">108 Ambulances</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((h) => (
              <tr key={h.id} className="border-t border-slate-100">
                <td className="py-2 pr-2">
                  <div className="font-semibold text-slate-800">{h.shortName}</div>
                  <div className="flex flex-wrap gap-1 text-[11px] text-slate-500">
                    <Badge tone={h.type === 'GOVT_TRAUMA_L1' ? 'purple' : h.type === 'CLINIC' ? 'slate' : 'blue'}>{h.type.replace(/_/g, ' ')}</Badge>
                    <span>{h.city}</span>
                    <span>· {h.schemeName}</span>
                  </div>
                </td>
                {TOGGLES.map(([k, l]) => (
                  <td key={k} className="px-1 text-center">
                    <Toggle checked={h[k]} label={`${l} — ${h.shortName}`} onChange={(v) => patch(h, { [k]: v })} />
                  </td>
                ))}
                <td className="px-1 text-center">
                  <Stepper value={h.icuBedsFree} label={`ICU beds ${h.shortName}`} onChange={(v) => patch(h, { icuBedsFree: v })} />
                </td>
                <td className="px-1 text-center">
                  <Stepper value={h.ambulancesAvailable} label={`Ambulances ${h.shortName}`} onChange={(v) => patch(h, { ambulancesAvailable: v })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
