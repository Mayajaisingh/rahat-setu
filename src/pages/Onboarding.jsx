import { useEffect, useMemo, useState } from 'react';
import { api } from '../lib/api.js';
import { useLive } from '../lib/live.jsx';
import { downloadDataUrl, qrDataUrl, renderRahatCard } from '../lib/media.js';
import { Badge, KV, PageHeader, VictimCard } from '../components/ui.jsx';

const BLOOD = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const SCHEMES = ['AB PM-JAY', 'CMCHIS', 'BSKY (Odisha)', 'Private TPA', 'ESIC', 'None'];
const RELATIONS = ['Spouse', 'Father', 'Mother', 'Brother', 'Sister', 'Son', 'Daughter', 'Friend', 'Guardian'];

const RENEWAL_DEFAULT = {
  name: 'Arun Prakash',
  phone: '9840055501',
  vehiclePlate: 'TN-10-BK-7788',
  motorPolicy: 'TATA AIG 2W · TAIG/2W/2027/556812',
  bloodGroup: 'O+',
  allergies: 'Penicillin',
  nok1Name: 'Meena Prakash',
  nok1Relation: 'Spouse',
  nok1Phone: '9840055502',
  nok2Name: 'Ravi Shankar',
  nok2Relation: 'Brother',
  nok2Phone: '9444055503',
  insuranceScheme: 'CMCHIS',
  insuranceId: 'CMCHIS-TN-33-0098812',
  tpaName: 'Medi Assist TPA',
};

const MEMBER_DEFAULT = {
  name: 'Divya Raghunathan',
  memberId: 'SWG-CHN-51230',
  phone: '9500012301',
  bloodGroup: 'A+',
  allergies: 'None known',
  nok1Name: 'Raghunathan K',
  nok1Relation: 'Father',
  nok1Phone: '9500012302',
  nok2Name: 'Lakshmi R',
  nok2Relation: 'Mother',
  nok2Phone: '9500012303',
  vehiclePlate: 'TN-22-CK-4410',
  insuranceScheme: 'AB PM-JAY',
  insuranceId: 'PMJAY-TN-7741-2209',
  tpaName: '',
};

const BULK_SAMPLE = `name,memberId,phone,bloodGroup,allergies,nok1Name,nok1Phone,nok2Name,nok2Phone,vehiclePlate,insuranceScheme,insuranceId
Mohammed Faizal,SWG-CHN-51231,9500012311,B+,None known,Ayesha Faizal,9500012312,Imran Faizal,9500012313,TN-07-BX-2231,AB PM-JAY,PMJAY-TN-7741-2210
Keerthana S,SWG-CHN-51232,9500012321,O-,Sulfa drugs,Sundar S,9500012322,Vani S,9500012323,TN-10-AZ-9087,CMCHIS,CMCHIS-TN-33-0098813
Bikash Nayak,SWG-BBS-51233,9437012331,AB+,None known,Sabita Nayak,9437012332,Prakash Nayak,9437012333,OD-02-AK-5521,BSKY (Odisha),BSKY-OD-2027-55120`;

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const head = lines[0].split(',').map((h) => h.trim());
  return lines.slice(1).map((l) => {
    const cells = l.split(',').map((c) => c.trim());
    return Object.fromEntries(head.map((h, i) => [h, cells[i] || '']));
  });
}

export default function Onboarding() {
  const [mode, setMode] = useState('renewal');
  const [result, setResult] = useState(null);
  return (
    <div>
      <PageHeader
        icon="🪪"
        title="Rahat-Pass Onboarding"
        subtitle="Two zero-friction enrolment channels: the 15-second screen after motor insurance / PUC renewal, and institutional ID-card QR passes for IT parks, colleges and gig-worker fleets."
      />
      <div className="mb-4 inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm" role="tablist">
        {[
          ['renewal', '🛵 Motor Insurance / PUC Renewal'],
          ['institution', '🏢 Company / College / Gig ID QR'],
        ].map(([k, l]) => (
          <button
            key={k}
            role="tab"
            aria-selected={mode === k}
            className={`rounded-lg px-3 py-2 text-sm font-semibold ${mode === k ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-slate-100'}`}
            onClick={() => {
              setMode(k);
              setResult(null);
            }}
          >
            {l}
          </button>
        ))}
      </div>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div>{mode === 'renewal' ? <RenewalWidget onIssued={setResult} /> : <InstitutionPanel onIssued={setResult} />}</div>
        <div>{result ? <PassResult result={result} /> : <PrivacyExplainer />}</div>
      </div>
    </div>
  );
}

function Field({ label, children, className = '' }) {
  return (
    <label className={`block ${className}`}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

function CitizenFields({ form, set, requireVehicle }) {
  const on = (k) => (e) => set({ ...form, [k]: e.target.value });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="Full name *">
        <input className="input" value={form.name} onChange={on('name')} required />
      </Field>
      <Field label="Mobile (WhatsApp) *">
        <input className="input" value={form.phone} onChange={on('phone')} inputMode="numeric" required />
      </Field>
      <Field label={`Vehicle plate ${requireVehicle ? '*' : '(optional)'}`}>
        <input className="input font-mono uppercase" value={form.vehiclePlate} onChange={on('vehiclePlate')} placeholder="TN-09-AB-1234" required={requireVehicle} />
      </Field>
      <Field label="Blood group *">
        <select className="input" value={form.bloodGroup} onChange={on('bloodGroup')}>
          {BLOOD.map((b) => (
            <option key={b}>{b}</option>
          ))}
        </select>
      </Field>
      <Field label="Critical allergies" className="sm:col-span-2">
        <input className="input" value={form.allergies} onChange={on('allergies')} placeholder="e.g. Penicillin, latex" />
      </Field>
      {[1, 2].map((n) => (
        <div key={n} className="rounded-xl border border-purple-200 bg-purple-50/50 p-3 sm:col-span-2">
          <div className="mb-2 text-xs font-bold uppercase text-purple-700">Next-of-Kin {n} *</div>
          <div className="grid gap-2 sm:grid-cols-3">
            <input className="input" aria-label={`NOK ${n} name`} value={form[`nok${n}Name`]} onChange={on(`nok${n}Name`)} placeholder="Name" />
            <select className="input" aria-label={`NOK ${n} relation`} value={form[`nok${n}Relation`]} onChange={on(`nok${n}Relation`)}>
              {RELATIONS.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </select>
            <input className="input" aria-label={`NOK ${n} mobile`} value={form[`nok${n}Phone`]} onChange={on(`nok${n}Phone`)} placeholder="10-digit mobile" inputMode="numeric" required />
          </div>
        </div>
      ))}
      <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 sm:col-span-2">
        <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase text-slate-700">🔒 Protected — server-side only (never in QR)</div>
        <div className="grid gap-2 sm:grid-cols-3">
          <select className="input" aria-label="Health scheme" value={form.insuranceScheme} onChange={on('insuranceScheme')}>
            {SCHEMES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <input className="input font-mono" aria-label="Policy / PM-JAY ID" value={form.insuranceId} onChange={on('insuranceId')} placeholder="Policy / PM-JAY / CMCHIS ID" />
          <input className="input" aria-label="TPA" value={form.tpaName} onChange={on('tpaName')} placeholder="TPA (optional)" />
        </div>
      </div>
    </div>
  );
}

function RenewalWidget({ onIssued }) {
  const { toast } = useLive();
  const [form, setForm] = useState(RENEWAL_DEFAULT);
  const [left, setLeft] = useState(15);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => setLeft((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [left]);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post('/citizens', { ...form, channel: 'INSURANCE_RENEWAL' });
      onIssued(r);
      toast(`Rahat-Pass ${r.citizen.rahatId} issued`, 'success');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="card overflow-hidden">
      <div className="bg-gradient-to-r from-emerald-600 to-teal-600 p-4 text-white">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-xs font-semibold uppercase opacity-80">InsureKart · Policy renewed ✓</div>
            <div className="text-lg font-bold">Two-wheeler policy renewed successfully</div>
            <div className="text-xs opacity-90">{form.motorPolicy}</div>
          </div>
          <div className="grid h-14 w-14 place-items-center rounded-full border-4 border-white/40 text-xl font-black tabular-nums" aria-label={`${left} seconds left`}>
            {left}s
          </div>
        </div>
        <div className="mt-3 rounded-lg bg-white/15 p-2 text-sm">
          🛟 <b>One more thing (15 seconds):</b> add a free Rahat-Pass so bystanders and ER doctors can see your blood group and call your family if you’re ever in a crash.
        </div>
      </div>
      <div className="card-pad">
        <CitizenFields form={form} set={setForm} requireVehicle />
        {err && <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
        <div className="mt-4 flex flex-wrap gap-2">
          <button className="btn-success flex-1 py-3" disabled={busy}>
            {busy ? 'Issuing…' : '✅ Activate my free Rahat-Pass'}
          </button>
          <button type="button" className="btn-ghost" onClick={() => setLeft(15)}>
            Skip for now
          </button>
        </div>
        <p className="mt-2 text-xs text-slate-500">Consent: data is used only for emergency response. Insurance IDs are unlocked only on audited 112 / Hospital ER terminals and your family is alerted every time.</p>
      </div>
    </form>
  );
}

function InstitutionPanel({ onIssued }) {
  const { institutions, reload, toast } = useLive();
  const [instId, setInstId] = useState(() => institutions.find((i) => i.code?.includes('SWIGGY'))?.id || institutions[0]?.id);
  const [tab, setTab] = useState('single');
  const [form, setForm] = useState(MEMBER_DEFAULT);
  const [csv, setCsv] = useState(BULK_SAMPLE);
  const [bulk, setBulk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const [newInst, setNewInst] = useState(null);
  const inst = institutions.find((i) => i.id === Number(instId));

  const issueSingle = async (e) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    try {
      const r = await api.post(`/institutions/${instId}/passes`, { members: [form] });
      if (r.failed.length) throw new Error(r.failed[0].error);
      onIssued(r.issued[0]);
      toast(`ID-card pass ${r.issued[0].citizen.rahatId} issued for ${inst?.name}`, 'success');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const issueBulk = async () => {
    setBusy(true);
    setErr(null);
    try {
      const members = parseCsv(csv);
      if (!members.length) throw new Error('CSV needs a header row and at least one member');
      const r = await api.post(`/institutions/${instId}/passes`, { members });
      setBulk(r);
      if (r.issued[0]) onIssued(r.issued[0]);
      toast(`${r.issued.length} passes issued, ${r.failed.length} failed`, r.failed.length ? 'info' : 'success');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  };

  const createInst = async (e) => {
    e.preventDefault();
    try {
      const i = await api.post('/institutions', newInst);
      await reload();
      setInstId(i.id);
      setNewInst(null);
      toast(`${i.name} registered with 24x7 SOS desk`, 'success');
    } catch (e2) {
      toast(e2.message, 'error');
    }
  };

  return (
    <div className="card card-pad">
      <div className="flex flex-wrap items-end gap-2">
        <Field label="Institution / fleet" className="min-w-[220px] flex-1">
          <select className="input" value={instId} onChange={(e) => setInstId(Number(e.target.value))}>
            {['IT_PARK', 'COLLEGE', 'GIG_FLEET'].map((t) => (
              <optgroup key={t} label={t.replace('_', ' ')}>
                {institutions
                  .filter((i) => i.type === t)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.name} — {i.city}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
        </Field>
        <button type="button" className="btn-ghost" onClick={() => setNewInst(newInst ? null : { name: '', type: 'IT_PARK', city: 'Chennai', sosDeskPhone: '', keywords: '' })}>
          ＋ New institution
        </button>
      </div>
      {inst && (
        <div className="mt-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-600">
          24x7 SOS desk: <b>{inst.sosDeskName}</b> · +91 {inst.sosDeskPhone} · OCR keywords: {inst.keywords.join(', ')}
        </div>
      )}
      {newInst && (
        <form onSubmit={createInst} className="mt-3 grid gap-2 rounded-xl border border-dashed border-slate-300 p-3 sm:grid-cols-2">
          <input className="input" placeholder="Institution name" value={newInst.name} onChange={(e) => setNewInst({ ...newInst, name: e.target.value })} required />
          <select className="input" value={newInst.type} onChange={(e) => setNewInst({ ...newInst, type: e.target.value })}>
            <option value="IT_PARK">IT park / company</option>
            <option value="COLLEGE">College / university</option>
            <option value="GIG_FLEET">Gig-worker fleet</option>
          </select>
          <input className="input" placeholder="City" value={newInst.city} onChange={(e) => setNewInst({ ...newInst, city: e.target.value })} />
          <input className="input" placeholder="24x7 SOS desk mobile" value={newInst.sosDeskPhone} onChange={(e) => setNewInst({ ...newInst, sosDeskPhone: e.target.value })} required />
          <input className="input sm:col-span-2" placeholder="OCR keywords, comma separated (e.g. ZOHO, ZOHO CORP)" value={newInst.keywords} onChange={(e) => setNewInst({ ...newInst, keywords: e.target.value })} />
          <button className="btn-primary sm:col-span-2">Register institution</button>
        </form>
      )}

      <div className="mt-4 flex gap-2 border-b border-slate-200">
        {[
          ['single', 'Single ID-card pass'],
          ['bulk', 'Bulk CSV issue'],
        ].map(([k, l]) => (
          <button key={k} className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${tab === k ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500'}`} onClick={() => setTab(k)}>
            {l}
          </button>
        ))}
      </div>

      {tab === 'single' ? (
        <form onSubmit={issueSingle} className="mt-4">
          <Field label="Employee / Student / Rider ID" className="mb-3">
            <input className="input font-mono" value={form.memberId} onChange={(e) => setForm({ ...form, memberId: e.target.value })} />
          </Field>
          <CitizenFields form={form} set={setForm} />
          <button className="btn-primary mt-4 w-full py-3" disabled={busy || !instId}>
            {busy ? 'Issuing…' : '🪪 Issue ID-card QR pass'}
          </button>
        </form>
      ) : (
        <div className="mt-4">
          <p className="text-sm text-slate-600">Paste an HR / fleet roster (max 200 rows). Columns: name, memberId, phone, bloodGroup, allergies, nok1Name, nok1Phone, nok2Name, nok2Phone, vehiclePlate, insuranceScheme, insuranceId.</p>
          <textarea className="input mt-2 h-40 font-mono text-xs" value={csv} onChange={(e) => setCsv(e.target.value)} aria-label="Bulk CSV" />
          <button className="btn-primary mt-3 w-full py-3" onClick={issueBulk} disabled={busy || !instId}>
            {busy ? 'Issuing…' : `📦 Bulk issue ${parseCsv(csv).length} passes`}
          </button>
          {bulk && (
            <div className="mt-3 overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-1">Rahat-ID</th>
                    <th>Name</th>
                    <th>Member ID</th>
                    <th>Blood</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {bulk.issued.map((r) => (
                    <tr key={r.citizen.rahatId} className="border-t">
                      <td className="py-1 font-mono">{r.citizen.rahatId}</td>
                      <td>{r.citizen.name}</td>
                      <td className="font-mono">{r.citizen.memberId}</td>
                      <td>{r.citizen.bloodGroup}</td>
                      <td>
                        <button className="text-brand-600 underline" onClick={() => onIssued(r)}>
                          View card
                        </button>
                      </td>
                    </tr>
                  ))}
                  {bulk.failed.map((f) => (
                    <tr key={`f${f.row}`} className="border-t text-red-600">
                      <td className="py-1">Row {f.row}</td>
                      <td colSpan={4}>
                        {f.name}: {f.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
      {err && <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-700">{err}</div>}
    </div>
  );
}

function PassResult({ result }) {
  const { toast } = useLive();
  const { citizen, qrPayload, protectedStored } = result;
  const [qr, setQr] = useState(null);
  const [card, setCard] = useState(null);
  const [variant, setVariant] = useState('lockscreen');
  const json = useMemo(() => JSON.stringify(qrPayload), [qrPayload]);

  useEffect(() => {
    let live = true;
    qrDataUrl(qrPayload, 320).then((u) => live && setQr(u));
    renderRahatCard(citizen, qrPayload, variant).then((u) => live && setCard(u));
    return () => {
      live = false;
    };
  }, [citizen, qrPayload, variant]);

  const send = async () => {
    try {
      await api.post(`/citizens/${citizen.rahatId}/send-pass`);
      toast('Rahat-Pass sent to WhatsApp (see outbox)', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div className="card card-pad space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="section-title">✅ Rahat-Pass issued</h2>
        <Badge tone="green">{citizen.enrollmentChannel?.replace('_', ' ')}</Badge>
      </div>
      <VictimCard citizen={citizen} />
      <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
        {qr && <img src={qr} alt={`Rahat-Pass QR for ${citizen.name}`} className="h-40 w-40 rounded-xl border bg-white p-1" />}
        <div className="min-w-0 text-xs">
          <div className="font-bold text-emerald-700">🌐 Public payload — inside QR ({new Blob([json]).size} bytes, works offline)</div>
          <pre className="mt-1 max-h-28 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-slate-900 p-2 font-mono text-[11px] text-emerald-200">{JSON.stringify(qrPayload, null, 1)}</pre>
          <div className="mt-2 font-bold text-slate-700">🔒 Protected payload — server-side behind {citizen.rahatId}</div>
          <KV k="Scheme" v={protectedStored?.insuranceScheme || '—'} />
          <KV k="Policy / PM-JAY ID" v={protectedStored?.insuranceMasked || '—'} mono />
          <KV k="TPA" v={protectedStored?.tpaName || '—'} />
          <div className="mt-1 text-[11px] text-slate-500">Unlocks only on authenticated Hospital ER / 112 terminals → audited + Break-Glass WhatsApp to both NOK.</div>
        </div>
      </div>
      <div>
        <div className="mb-2 flex gap-2">
          {[
            ['lockscreen', '📱 Lock-screen wallpaper'],
            ['sticker', '⛑️ Helmet sticker'],
          ].map(([k, l]) => (
            <button key={k} className={`chip ${variant === k ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setVariant(k)}>
              {l}
            </button>
          ))}
        </div>
        {card && <img src={card} alt="Rahat-Pass card preview" className={`mx-auto rounded-xl border shadow ${variant === 'lockscreen' ? 'max-h-96' : 'max-h-56'}`} />}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button className="btn-primary" disabled={!card} onClick={() => downloadDataUrl(card, `${citizen.rahatId}-${variant}.png`)}>
          ⬇ Download {variant === 'lockscreen' ? 'lock-screen' : 'sticker'} PNG
        </button>
        <button className="btn-whatsapp" onClick={send}>
          💬 Send pass to my WhatsApp
        </button>
      </div>
    </div>
  );
}

function PrivacyExplainer() {
  return (
    <div className="card card-pad">
      <h2 className="section-title">🔐 Split-privacy QR design</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
          <div className="font-bold text-emerald-800">Public (in QR, offline)</div>
          <ul className="mt-1 list-disc pl-5 text-emerald-900">
            <li>Rahat-ID, name</li>
            <li>Blood group & allergies</li>
            <li>Vehicle plate</li>
            <li>2 Next-of-Kin numbers</li>
          </ul>
          <p className="mt-2 text-xs text-emerald-700">Any phone camera reads it — no app, no network needed at the roadside.</p>
        </div>
        <div className="rounded-xl border border-slate-300 bg-slate-50 p-3 text-sm">
          <div className="font-bold text-slate-800">Protected (server-side)</div>
          <ul className="mt-1 list-disc pl-5 text-slate-700">
            <li>Health insurance policy</li>
            <li>TPA, AB PM-JAY / CMCHIS ID</li>
            <li>Motor policy number</li>
          </ul>
          <p className="mt-2 text-xs text-slate-600">Only authenticated 112 / Hospital ER terminals can break-glass; every unlock is audited and the family is notified on WhatsApp.</p>
        </div>
      </div>
      <p className="mt-4 text-sm text-slate-600">
        Fill the form on the left to issue a pass. You’ll get a QR, a downloadable lock-screen / helmet-sticker PNG and a WhatsApp copy via OpenWA.
      </p>
    </div>
  );
}
