import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLive } from '../lib/live.jsx';
import { getTerminal, setTerminal } from '../lib/api.js';

export default function DemoPanel() {
  const { demoSteps, toasts } = useLive();
  const navigate = useNavigate();
  const [follow, setFollow] = useState(true);
  const [hidden, setHidden] = useState(false);
  const lastRoute = useRef(null);
  const latest = demoSteps[demoSteps.length - 1];

  useEffect(() => {
    if (latest?.step === 1) {
      setHidden(false);
      // Judges shouldn't hit a PIN prompt mid-demo; uses the documented default demo PIN.
      if (!getTerminal()) setTerminal({ operator: 'Demo Judge (1-Click Simulation)', pin: '2027' });
    }
    if (follow && latest?.route && latest.route !== lastRoute.current) {
      lastRoute.current = latest.route;
      navigate(latest.route);
    }
  }, [latest, follow, navigate]);

  return (
    <div className="pointer-events-none fixed bottom-3 left-3 right-3 z-30 flex flex-col items-start gap-2 sm:right-auto sm:max-w-md">
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className={`pointer-events-auto rounded-xl px-4 py-2 text-sm font-semibold shadow-lg ${t.tone === 'error' ? 'bg-red-600 text-white' : t.tone === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white'}`}
        >
          {t.text}
        </div>
      ))}
      {demoSteps.length > 0 && !hidden && (
        <div className="pointer-events-auto w-full rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-2xl backdrop-blur">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="text-sm font-bold">
              ▶ 1-Click Demo {latest?.caseId ? <span className="font-mono text-slate-500">· {latest.caseId}</span> : null}
            </div>
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1 text-xs text-slate-600">
                <input type="checkbox" checked={follow} onChange={(e) => setFollow(e.target.checked)} /> Auto-follow dashboards
              </label>
              <button className="text-slate-400 hover:text-slate-700" onClick={() => setHidden(true)} aria-label="Hide demo panel">
                ✕
              </button>
            </div>
          </div>
          <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full bg-red-600 transition-all" style={{ width: `${((latest?.step || 0) / (latest?.total || 8)) * 100}%` }} />
          </div>
          <ol className="max-h-48 space-y-1 overflow-y-auto text-xs">
            {demoSteps.map((s) => (
              <li key={s.step} className={`flex gap-2 ${s.error ? 'text-red-600' : s === latest && !s.done ? 'font-semibold text-slate-900' : 'text-slate-600'}`}>
                <span className="w-4 shrink-0 text-right tabular-nums">{s.step > 0 ? s.step : '!'}</span>
                <button className="text-left hover:underline" onClick={() => s.route && navigate(s.route)}>
                  {s.label}
                </button>
              </li>
            ))}
          </ol>
          {latest?.done && <div className="mt-2 rounded-lg bg-emerald-50 p-2 text-xs font-semibold text-emerald-800">✅ Demo complete — open the WhatsApp Outbox to inspect every message.</div>}
        </div>
      )}
    </div>
  );
}
