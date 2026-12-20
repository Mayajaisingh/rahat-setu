import { useEffect, useMemo, useState } from 'react';
import { useLive } from '../lib/live.jsx';
import { Badge, DeliveryBadge, fmtClock } from './ui.jsx';

const ROLE_TONES = {
  NEXT_OF_KIN: 'purple',
  BEAT_POLICE: 'blue',
  HOSPITAL_CASUALTY: 'green',
  BYSTANDER_CALLER: 'amber',
  AYUSHMAN_MITRA: 'green',
  INSTITUTION_SOS_DESK: 'red',
  CITIZEN: 'slate',
};

export default function OutboxDrawer({ open, onClose }) {
  const { outbox, gateway, setUnreadOutbox } = useLive();
  const [filter, setFilter] = useState('ALL');
  const [caseFilter, setCaseFilter] = useState('');

  useEffect(() => {
    if (open) setUnreadOutbox(0);
  }, [open, outbox.length, setUnreadOutbox]);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const roles = useMemo(() => ['ALL', ...new Set(outbox.map((m) => m.recipientRole))], [outbox]);
  const shown = outbox.filter((m) => (filter === 'ALL' || m.recipientRole === filter) && (!caseFilter || m.caseId === caseFilter));
  const caseIds = [...new Set(outbox.map((m) => m.caseId).filter(Boolean))];

  return (
    <>
      <div className={`fixed inset-0 z-40 bg-slate-900/40 transition-opacity ${open ? 'opacity-100' : 'pointer-events-none opacity-0'}`} onClick={onClose} aria-hidden />
      <aside
        className={`fixed right-0 top-0 z-50 flex h-full w-full max-w-md flex-col bg-[#ece5dd] shadow-2xl transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
        aria-label="Live WhatsApp Gateway Outbox"
        aria-hidden={!open}
      >
        <div className="bg-[#075e54] px-4 py-3 text-white">
          <div className="flex items-center justify-between">
            <div>
              <div className="text-base font-bold">💬 Live WhatsApp Gateway Outbox</div>
              <div className="text-xs text-emerald-100">
                {gateway?.configured ? `OpenWA · ${gateway.baseUrl} · session ${gateway.sessionId}` : 'OPENWA_BASE_URL not set → every message persisted as SIMULATED_OUTBOX'}
              </div>
            </div>
            <button className="rounded-lg px-2 py-1 text-xl hover:bg-white/10" onClick={onClose} aria-label="Close outbox">
              ✕
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <select className="flex-1 rounded-md bg-white/15 px-2 py-1 text-xs" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter by recipient role">
              {roles.map((r) => (
                <option key={r} value={r} className="text-slate-900">
                  {r === 'ALL' ? 'All recipients' : r.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
            <select className="flex-1 rounded-md bg-white/15 px-2 py-1 text-xs" value={caseFilter} onChange={(e) => setCaseFilter(e.target.value)} aria-label="Filter by case">
              <option value="" className="text-slate-900">
                All cases
              </option>
              {caseIds.map((id) => (
                <option key={id} value={id} className="text-slate-900">
                  {id}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          {!shown.length && <div className="mt-10 text-center text-sm text-slate-600">No WhatsApp messages yet. Trigger a 112 call or run the 1-Click Demo.</div>}
          {shown.map((m) => (
            <div key={m.id} className="rounded-lg bg-white p-3 shadow-sm">
              <div className="mb-1 flex flex-wrap items-center gap-1.5">
                <Badge tone={ROLE_TONES[m.recipientRole] || 'slate'}>{m.recipientRole.replace(/_/g, ' ')}</Badge>
                <DeliveryBadge mode={m.deliveryMode} />
                <Badge>{m.type}</Badge>
                {m.caseId && <span className="font-mono text-[11px] text-slate-500">{m.caseId}</span>}
              </div>
              <div className="text-xs text-slate-500">
                → {m.recipientName || 'Recipient'} · <span className="font-mono">{m.chatId || m.phone}</span> · {fmtClock(m.createdAt)}
              </div>
              {m.type === 'LOCATION' && (
                <a className="mt-2 block rounded-md bg-emerald-50 p-2 text-sm text-emerald-800 underline" href={`https://maps.google.com/?q=${m.latitude},${m.longitude}`} target="_blank" rel="noreferrer">
                  📍 {m.locationTitle || 'Location'} — {m.latitude?.toFixed(5)}, {m.longitude?.toFixed(5)}
                </a>
              )}
              {m.type === 'IMAGE' && m.mediaRef && (
                <div className="mt-2">
                  {/^https?:|^\//.test(m.mediaRef) ? (
                    <img src={m.mediaRef.replace(/^https?:\/\/[^/]+/, '')} alt="WhatsApp attachment" className="max-h-40 rounded-md border" loading="lazy" />
                  ) : (
                    <span className="text-xs text-slate-500">🖼️ {m.mediaRef}</span>
                  )}
                </div>
              )}
              {m.text && <pre className="mt-2 whitespace-pre-wrap break-words font-sans text-[13px] leading-snug text-slate-800">{m.text}</pre>}
              {m.error && m.status !== 'SIMULATED' && <div className="mt-1 text-[11px] text-red-600">⚠ {m.status}: {m.error}</div>}
              {m.latencyMs != null && m.deliveryMode === 'LIVE_OPENWA' && <div className="mt-1 text-[11px] text-slate-500">Gateway latency {m.latencyMs} ms</div>}
            </div>
          ))}
        </div>
      </aside>
    </>
  );
}
