import { Link } from 'react-router-dom';
import { ROLES } from '../components/NavBar.jsx';
import { useLive } from '../lib/live.jsx';
import { api } from '../lib/api.js';

const BLURBS = {
  '/onboarding': 'Issue a split-privacy Rahat-Pass QR during motor-insurance renewal, or in bulk for IT parks, colleges and gig fleets.',
  '/control-room': 'Auto-identify registered 112 callers, push a zero-install triage link over WhatsApp, and toggle live hospital readiness.',
  '/triage': 'Zero-install bystander web link: auto-GPS, 3 big injury buttons, camera, 10-second voice note and midway rendezvous routing.',
  '/hospital-er': 'Pre-arrival trauma tokens, audited break-glass, Snap-Any-Clue OCR and a live AMBER→GREEN cashless burn-rate monitor.',
  '/police-edar': 'Jurisdictional crash feed with 1-tap “Verify & Issue Digital eDAR” that unlocks cashless care and alerts the family.',
};

export default function Home() {
  const { cases, hospitals, outbox, gateway, toast, demoSteps } = useLive();
  const running = demoSteps.length > 0 && !demoSteps.some((s) => s.done || s.error);
  const stats = [
    { k: 'Active incidents', v: cases.length },
    { k: 'Network hospitals', v: hospitals.length },
    { k: 'Cashless-ready', v: hospitals.filter((h) => (h.schemeEmpanelled || h.type === 'GOVT_TRAUMA_L1') && h.ctOperational && h.icuBedsFree > 0).length },
    { k: 'WhatsApp messages', v: outbox.length },
  ];

  const reset = async () => {
    try {
      await api.post('/demo/reset');
      toast('Demo data reset — hospitals restored to seed state', 'success');
    } catch (e) {
      toast(e.message, 'error');
    }
  };

  return (
    <div>
      <section className="overflow-hidden rounded-3xl bg-gradient-to-br from-brand-900 via-brand-700 to-red-700 p-6 text-white shadow-xl sm:p-10">
        <div className="text-xs font-semibold uppercase tracking-widest text-blue-200">IIT Madras CoERS Road Safety Hackathon 2027 · Theme 03</div>
        <h1 className="mt-2 text-3xl font-black sm:text-5xl">RAHAT-Setu</h1>
        <p className="mt-3 max-w-3xl text-base text-blue-100 sm:text-lg">
          Emergency care that saves crash victims — a WhatsApp-orchestrated bridge from the first 112 ring to cashless trauma care, connecting bystanders, 112, hospitals, beat police and families
          in real time.
        </p>
        <div className="mt-6 flex flex-wrap gap-3">
          <button className="btn bg-white px-5 py-3 text-brand-900 hover:bg-blue-50" disabled={running} onClick={() => api.post('/demo/simulate', {}).catch((e) => toast(e.message, 'error'))}>
            ▶ Run 1-Click Demo Simulation
          </button>
          <Link to="/control-room" className="btn border border-white/40 px-5 py-3 text-white hover:bg-white/10">
            Open 112 Control Room →
          </Link>
          <button className="btn border border-white/20 px-4 py-3 text-blue-100 hover:bg-white/10" onClick={reset} disabled={running}>
            ↺ Reset demo data
          </button>
        </div>
        <div className="mt-6 text-xs text-blue-200">
          WhatsApp gateway:{' '}
          {gateway?.configured ? (
            <>
              <b>OpenWA live</b> · {gateway.baseUrl} · session <span className="font-mono">{gateway.sessionId}</span> (falls back to outbox if unreachable)
            </>
          ) : (
            <>
              <b>Simulated outbox</b> — set <span className="font-mono">OPENWA_BASE_URL</span> to send real messages via rmyndharis/OpenWA
            </>
          )}
        </div>
      </section>

      <section className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.k} className="card card-pad">
            <div className="text-3xl font-black text-slate-900">{s.v}</div>
            <div className="text-sm text-slate-500">{s.k}</div>
          </div>
        ))}
      </section>

      <section className="mt-5 grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        {ROLES.map((r) => (
          <Link key={r.path} to={r.path} className="card card-pad group transition hover:-translate-y-0.5 hover:shadow-lg">
            <div className="text-3xl">{r.icon}</div>
            <div className="mt-2 font-bold text-slate-900 group-hover:text-brand-600">{r.label}</div>
            <div className="text-xs font-semibold uppercase text-slate-400">{r.who}</div>
            <p className="mt-2 text-sm text-slate-600">{BLURBS[r.path]}</p>
            <div className="mt-3 font-mono text-xs text-brand-600">{r.path}</div>
          </Link>
        ))}
      </section>

      <section className="card card-pad mt-5">
        <h2 className="section-title">How the 1-Click Demo flows</h2>
        <ol className="mt-3 grid gap-2 text-sm text-slate-700 md:grid-cols-2">
          <li>1. Android ELS-assisted 112 call from a registered citizen → safety profile auto-loads.</li>
          <li>2. Dispatcher sends the zero-install triage link over WhatsApp (OpenWA).</li>
          <li>3. Link opens → browser GPS refines the coarse ELS circle into a pinpoint.</li>
          <li>4. Bystander taps “Critical: Head Trauma” + voice note → midway rendezvous plan.</li>
          <li>5. Beat police auto-receive crash summary + /police-edar deep link on WhatsApp.</li>
          <li>6. Patient arrives → AMBER stabilisation (no deposit) + audited break-glass.</li>
          <li>7. Officer replies “VERIFY CASE-x” on WhatsApp → eDAR issued → GREEN cashless.</li>
          <li>8. Hour-36 burn-rate alert (82%) → Ayushman Mitra continuity workflow.</li>
        </ol>
      </section>
    </div>
  );
}
