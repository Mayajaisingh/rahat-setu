import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.jsx';
import { CLUE_SAMPLES, fileToDataUrl, sampleClueDataUrl } from '../lib/media.js';
import { formatINR } from '../../shared/domain.js';
import TerminalGate from '../components/TerminalGate.jsx';
import RoutePlan from '../components/RoutePlan.jsx';
import { Badge, CashlessBanner, Empty, KV, PageHeader, SeverityBadge, VictimCard, fmtClock, timeAgo } from '../components/ui.jsx';

export default function HospitalER() {
  return (
    <div>
      <PageHeader
        icon="🏥"
        title="Hospital Casualty Desk — ER & Cashless Tracker"
        subtitle="Pre-verified trauma tokens arrive before the patient. Care starts at T=0 with zero deposit; cashless flips GREEN the moment beat police verify the eDAR."
      />
      <TerminalGate title="Hospital ER Terminal" defaultOperator="Dr. Anitha (Casualty CMO)">
        <HospitalInner />
      </TerminalGate>
    </div>
  );
}

function HospitalInner() {
  const { hospitals, cases } = useLive();
  const [params, setParams] = useSearchParams();
  const network = hospitals.filter((h) => h.type !== 'CLINIC');
  const hospitalId = Number(params.get('hospitalId')) || network.find((h) => cases.some((c) => c.hospital?.id === h.id))?.id || network[0]?.id;
  const hospital = hospitals.find((h) => h.id === hospitalId);
  const tokens = useMemo(() => cases.filter((c) => c.hospital?.id === hospitalId), [cases, hospitalId]);
  const caseId = params.get('caseId') && tokens.some((t) => t.id === params.get('caseId')) ? params.get('caseId') : tokens[0]?.id;
  const c = tokens.find((t) => t.id === caseId) || null;

  const setQ = (patch) => {
    const n = new URLSearchParams(params);
    Object.entries(patch).forEach(([k, v]) => (v == null ? n.delete(k) : n.set(k, String(v))));
    setParams(n, { replace: true });
  };

  return (
    <div className="grid gap-5 xl:grid-cols-[340px_minmax(0,1fr)]">
      <aside className="space-y-4">
        <div className="card card-pad">
          <label className="label" htmlFor="hsel">
            Casualty desk
          </label>
          <select id="hsel" className="input" value={hospitalId || ''} onChange={(e) => setQ({ hospitalId: e.target.value, caseId: null })}>
            {['Chennai', 'Bhubaneswar'].map((city) => (
              <optgroup key={city} label={city}>
                {network
                  .filter((h) => h.city === city)
                  .map((h) => (
                    <option key={h.id} value={h.id}>
                      {h.shortName} {cases.some((c) => c.hospital?.id === h.id) ? '•' : ''}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          {hospital && (
            <div className="mt-3 space-y-1 text-xs text-slate-600">
              <div className="font-semibold text-slate-800">{hospital.name}</div>
              <div>
                {hospital.schemeEmpanelled || hospital.type === 'GOVT_TRAUMA_L1' ? <Badge tone="green">{hospital.schemeLabel} empanelled</Badge> : <Badge tone="red">Not empanelled</Badge>}
              </div>
              <div>
                Casualty ☎ +91 {hospital.casualtyPhone} · Ayushman Mitra: {hospital.mitraName}
              </div>
              <div>
                CT {hospital.ctOperational ? '✅' : '❌'} · ICU {hospital.icuBedsFree} · Blood {hospital.bloodBankActive ? '✅' : '❌'} · Neuro/Ortho {hospital.neuroOrthoOnDuty ? '✅' : '❌'}
              </div>
            </div>
          )}
        </div>
        <div className="card card-pad">
          <h2 className="section-title">🎫 Incoming Pre-Verified Trauma Tokens</h2>
          <div className="mt-3 space-y-2">
            {!tokens.length && <Empty icon="🛏️" title="No incoming tokens">Run the 1-Click Demo or submit a bystander triage routed here.</Empty>}
            {tokens.map((t) => (
              <button
                key={t.id}
                onClick={() => setQ({ caseId: t.id })}
                className={`w-full rounded-xl border p-3 text-left ${t.id === caseId ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-200' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold">{t.id}</span>
                  <Badge tone={t.cashless.status === 'GREEN' ? 'green' : t.cashless.status === 'AMBER' ? 'amber' : 'slate'}>{t.arrivedAt ? t.cashless.status : 'EN ROUTE'}</Badge>
                </div>
                <div className="mt-1">
                  <SeverityBadge c={t} />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  {t.citizen ? `${t.citizen.name} · ${t.citizen.bloodGroup}` : 'Unidentified patient'} · {timeAgo(t.triagedAt)}
                </div>
              </button>
            ))}
          </div>
        </div>
      </aside>
      <div className="min-w-0 space-y-5">{c ? <TraumaCard key={c.id} c={c} /> : <Empty icon="🏥" title="Select a trauma token" />}</div>
    </div>
  );
}

function useCountdown(iso) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!iso) return null;
  return Math.round((new Date(iso).getTime() - now) / 1000);
}

function TraumaCard({ c }) {
  const { toast } = useLive();
  const [prot, setProt] = useState(null);
  const [busy, setBusy] = useState(null);
  const secs = useCountdown(c.etaAt);

  const act = async (key, fn, ok) => {
    setBusy(key);
    try {
      const r = await fn();
      if (ok) toast(ok, 'success');
      return r;
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const breakGlass = () =>
    act('bg', async () => {
      const r = await api.post(`/cases/${c.id}/break-glass`, { terminal: 'Hospital ER Terminal' });
      setProt(r.protectedProfile);
      return r;
    }, 'Break-glass unlock audited · family alerted on WhatsApp');

  return (
    <>
      <div className="card overflow-hidden">
        <div className={`flex flex-wrap items-center justify-between gap-3 p-4 text-white ${c.severityLevel === 'CRITICAL' ? 'bg-red-600' : 'bg-amber-500'}`}>
          <div>
            <div className="text-xs font-semibold uppercase opacity-90">Pre-Arrival Trauma Card · {c.id}</div>
            <div className="text-xl font-black">{c.severityLabel || 'Awaiting triage'}{c.polytrauma ? ' + POLYTRAUMA' : ''}</div>
            <div className="text-xs opacity-90">
              {c.plan?.mode?.replace(/_/g, ' ')} · {c.ambulanceStatus?.replace(/_/g, ' ') || 'bystander vehicle'}
            </div>
          </div>
          <div className="text-right">
            {c.arrivedAt ? (
              <div className="text-2xl font-black">ARRIVED {fmtClock(c.arrivedAt)}</div>
            ) : (
              <>
                <div className="text-xs uppercase opacity-90">Live ETA</div>
                <div className="text-4xl font-black tabular-nums">{secs == null ? '—' : secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : 'Due now'}</div>
              </>
            )}
          </div>
        </div>
        <div className="grid gap-4 p-4 lg:grid-cols-2">
          <div className="space-y-3">
            {c.photoUrl ? (
              <img src={c.photoUrl} alt="Geo-tagged scene" className="w-full rounded-xl border" />
            ) : (
              <div className="grid h-40 place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">No scene photo yet{c.lowBandwidth ? ' (queued — low-bandwidth mode)' : ''}</div>
            )}
            {c.voiceTranscript && (
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                <div className="text-xs font-semibold text-slate-500">🎙️ Bystander voice note</div>
                <div className="italic">“{c.voiceTranscript}”</div>
                {c.keywords && (
                  <div className="mt-1 flex flex-wrap gap-1">
                    {c.keywords.injuries?.map((k) => (
                      <Badge key={k} tone="red">
                        {k}
                      </Badge>
                    ))}
                    {c.keywords.vehicles?.map((k) => (
                      <Badge key={k} tone="blue">
                        {k}
                      </Badge>
                    ))}
                  </div>
                )}
              </div>
            )}
            <div className="text-xs text-slate-500">
              Vehicle {c.vehiclePlate || '—'} · {c.lowBandwidth ? `Low-bandwidth packet ${c.payloadBytes} B` : 'Full payload'} · Scene {c.pinpoint ? `${c.pinpoint.lat.toFixed(4)}, ${c.pinpoint.lng.toFixed(4)}` : '—'}
            </div>
          </div>
          <div className="space-y-3">
            <h3 className="font-bold">🛡️ 112 Citizen Health & Insurance Profile</h3>
            {c.citizen ? (
              <>
                <VictimCard citizen={c.citizen} />
                <div className="rounded-xl border border-slate-300 p-3">
                  <div className="flex items-center justify-between">
                    <div className="text-sm font-bold">🔒 Protected insurance payload</div>
                    {!prot && (
                      <button className="btn-amber px-3 py-1.5 text-sm" onClick={breakGlass} disabled={busy === 'bg'}>
                        🔓 Break-Glass Unlock
                      </button>
                    )}
                  </div>
                  {prot ? (
                    <div className="mt-2">
                      <KV k="Scheme" v={prot.insuranceScheme} />
                      <KV k="Policy / PM-JAY ID" v={prot.insuranceId} mono />
                      <KV k="TPA" v={prot.tpaName} />
                      <KV k="Motor policy" v={prot.motorPolicy} />
                      <div className="mt-1 text-[11px] text-amber-700">Access logged to audit trail · Break-Glass WhatsApp sent to both Next-of-Kin.</div>
                    </div>
                  ) : (
                    <div className="mt-1 font-mono text-sm text-slate-500">{c.citizen.insuranceMasked || 'No insurance on file'}</div>
                  )}
                </div>
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-amber-400 bg-amber-50 p-3 text-sm text-amber-900">
                Unidentified patient. Use <b>Snap Any Clue</b> below — number plate, company badge, college ID or delivery uniform — to reach family within 5 minutes.
              </div>
            )}
            {!c.arrivedAt && (
              <button className="btn-primary w-full py-3" onClick={() => act('arr', () => api.post(`/cases/${c.id}/arrive`), 'Patient arrival logged — stabilisation started at T=0')} disabled={busy === 'arr'}>
                🛬 Mark patient arrived (start T=0 stabilisation)
              </button>
            )}
          </div>
        </div>
      </div>

      <CashlessPanel c={c} act={act} busy={busy} />
      <SnapAnyClue c={c} />
      {c.plan && (
        <details className="card card-pad">
          <summary className="cursor-pointer font-bold">🧭 Routing decision & map</summary>
          <div className="mt-3">
            <RoutePlan c={c} mapHeight={300} />
          </div>
        </details>
      )}
    </>
  );
}

const CONTINUITY = [
  ['FAMILY_OTP', '👪 Verify ₹5L AB PM-JAY / CMCHIS via family OTP'],
  ['BIOMETRIC_WAIVER', '🫆 ICU biometric waiver (patient unconscious)'],
  ['NHCX_PREAUTH', '🧾 Initiate ABHA / NHCX private TPA pre-auth'],
  ['GOVT_TRANSFER', '🚑 Schedule stabilised Govt transfer before Hour 49'],
];

function CashlessPanel({ c, act, busy }) {
  const cl = c.cashless;
  const pct = cl.usedPct || 0;
  const done = new Set(cl.continuityActions.map((a) => a.action));
  return (
    <div className="card card-pad space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="section-title">💳 Cashless Package & 36-Hour Burn-Rate Monitor</h2>
        {c.edar && <Badge tone="green">eDAR {c.edar.token}</Badge>}
      </div>
      <CashlessBanner cashless={cl} big />
      {cl.status === 'AMBER' && <p className="text-sm text-amber-800">Emergency care has started at T=0 with no deposit demand. Cashless authorisation unlocks automatically when the jurisdictional beat officer verifies the road accident (eDAR).</p>}
      <div>
        <div className="mb-1 flex justify-between text-xs text-slate-600">
          <span>
            Package used: <b>{formatINR(cl.usedAmount)}</b> of {cl.capLabel} ({cl.scheme || '—'})
          </span>
          <span className={pct >= 80 ? 'font-bold text-red-600' : ''}>{pct}%</span>
        </div>
        <div className="relative h-4 overflow-hidden rounded-full bg-slate-200">
          <div className={`h-full transition-all duration-700 ${pct >= 80 ? 'bg-red-500' : pct >= 50 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} />
          <div className="absolute inset-y-0 left-[80%] w-0.5 bg-slate-700" title="80% continuity threshold" />
        </div>
        <div className="mt-1 flex justify-between text-[11px] text-slate-500">
          <span>T=0</span>
          <span>80% cap / Hour-36 alert</span>
          <span>Hour 48 package limit</span>
        </div>
      </div>
      {!cl.hour36AlertAt ? (
        <button className="btn-ghost w-full border-red-300 text-red-700" onClick={() => act('h36', () => api.post(`/cases/${c.id}/hour36`), 'Hour-36 alert sent to Ayushman Mitra')} disabled={busy === 'h36' || !c.hospital}>
          ⏱️ Simulate Hour 36 (82% Cap Used)
        </button>
      ) : (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3">
          <div className="font-bold text-red-800">⚠️ Hour-36 Continuity Alert — {pct}% of package used. Act before Hour 49.</div>
          <div className="mt-2 grid gap-2 md:grid-cols-2">
            {CONTINUITY.map(([k, l]) => (
              <button
                key={k}
                className={`btn justify-start text-left text-sm ${done.has(k) ? 'bg-emerald-600 text-white' : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'}`}
                onClick={() => act(k, () => api.post(`/cases/${c.id}/continuity`, { action: k }), 'Continuity action logged')}
                disabled={busy === k}
              >
                {done.has(k) ? '✅ ' : ''}
                {l}
              </button>
            ))}
          </div>
          {cl.continuityActions.length > 0 && (
            <ul className="mt-2 space-y-0.5 text-xs text-slate-700">
              {cl.continuityActions.map((a, i) => (
                <li key={i}>
                  {fmtClock(a.at)} · {a.label} — {a.by}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function SnapAnyClue({ c }) {
  const { toast } = useLive();
  const [img, setImg] = useState(null);
  const [progress, setProgress] = useState(null);
  const [text, setText] = useState('');
  const [match, setMatch] = useState(null);
  const [busy, setBusy] = useState(false);

  const runOcr = async (dataUrl) => {
    setImg(dataUrl);
    setMatch(null);
    setText('');
    setProgress({ status: 'loading OCR engine', p: 0 });
    let worker;
    try {
      const { createWorker } = await import('tesseract.js');
      worker = await createWorker('eng', 1, {
        logger: (m) => m.status && setProgress({ status: m.status, p: m.progress || 0 }),
      });
      const { data } = await worker.recognize(dataUrl);
      const t = data.text.replace(/\s+\n/g, '\n').trim();
      setText(t);
      await doMatch(t);
    } catch (e) {
      toast(`OCR failed: ${e.message || e} — type the clue manually`, 'error');
    } finally {
      setProgress(null);
      worker?.terminate();
    }
  };

  const doMatch = async (t) => {
    const r = await api.post('/ocr/match', { text: t });
    setMatch(r);
    return r;
  };

  const escalate = async (body) => {
    setBusy(true);
    try {
      const r = await api.post(`/cases/${c.id}/escalate`, { ...body, clue: text.slice(0, 120) });
      toast(`Escalated · ${r.messages.length} WhatsApp message(s) sent`, 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card card-pad">
      <h2 className="section-title">🔎 “Snap Any Clue” In-Browser OCR</h2>
      <p className="mt-1 text-sm text-slate-600">Snap a number plate, company ID badge, college ID or delivery uniform. Tesseract.js reads it on this device and matches the 24x7 Institutional Escalation Directory.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <label className="btn-primary cursor-pointer">
          📷 Snap / upload clue
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={async (e) => e.target.files?.[0] && runOcr(await fileToDataUrl(e.target.files[0]))} />
        </label>
        {CLUE_SAMPLES.map((s) => (
          <button key={s.id} className="btn-ghost text-sm" onClick={() => runOcr(sampleClueDataUrl(s.id))} disabled={!!progress}>
            🧪 {s.title}
          </button>
        ))}
      </div>
      <div className="mt-3 grid gap-4 md:grid-cols-2">
        <div>
          {img ? <img src={img} alt="Clue" className="max-h-48 rounded-xl border" /> : <div className="grid h-32 place-items-center rounded-xl bg-slate-100 text-sm text-slate-500">No clue image yet</div>}
          {progress && (
            <div className="mt-2">
              <div className="text-xs text-slate-600">
                {progress.status} {Math.round(progress.p * 100)}%
              </div>
              <div className="h-1.5 overflow-hidden rounded bg-slate-200">
                <div className="h-full bg-brand-500 transition-all" style={{ width: `${Math.round(progress.p * 100)}%` }} />
              </div>
            </div>
          )}
        </div>
        <div>
          <label className="label" htmlFor="ocrtext">
            Extracted text (editable)
          </label>
          <textarea id="ocrtext" className="input h-24 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder="OCR output appears here — or type e.g. SWIGGY / INFOSYS / TN 09 AB 1234" />
          <button className="btn-ghost mt-2 w-full text-sm" onClick={() => doMatch(text).catch((e) => toast(e.message, 'error'))} disabled={!text.trim()}>
            Match against directory
          </button>
        </div>
      </div>
      {match && (
        <div className="mt-3 space-y-2">
          {!match.institutions.length && !match.citizens.length && <div className="rounded-lg bg-slate-50 p-2 text-sm text-slate-600">No directory match{match.plate ? ` (plate ${match.plate} not registered)` : ''}. Try another clue.</div>}
          {match.citizens.map((m) => (
            <div key={m.rahatId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-purple-200 bg-purple-50 p-3">
              <div className="text-sm">
                <b>{m.name}</b> · {m.rahatId} · Blood {m.bloodGroup} <span className="text-xs text-slate-500">(matched by {m.matchedBy})</span>
              </div>
              <button className="btn-whatsapp text-sm" onClick={() => escalate({ rahatId: m.rahatId })} disabled={busy}>
                💬 Link & alert Next-of-Kin
              </button>
            </div>
          ))}
          {match.institutions.map((i) => (
            <div key={i.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 p-3">
              <div className="text-sm">
                <b>{i.name}</b> <Badge>{i.type.replace('_', ' ')}</Badge> · {i.sosDeskName} +91 {i.sosDeskPhone} <span className="text-xs text-slate-500">(keyword “{i.matchedKeyword}”)</span>
              </div>
              <button className="btn-whatsapp text-sm" onClick={() => escalate({ institutionId: i.id })} disabled={busy}>
                💬 Escalate to 24x7 SOS desk
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
