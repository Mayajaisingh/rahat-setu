export function timeAgo(iso) {
  if (!iso) return '';
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString('en-IN');
}

export const fmtClock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : '—');

export function Badge({ tone = 'slate', children, className = '' }) {
  const tones = {
    slate: 'bg-slate-100 text-slate-700',
    red: 'bg-red-100 text-red-700',
    amber: 'bg-amber-100 text-amber-800',
    green: 'bg-emerald-100 text-emerald-700',
    blue: 'bg-blue-100 text-blue-700',
    purple: 'bg-violet-100 text-violet-700',
    wa: 'bg-[#dcf8c6] text-[#075e54]',
  };
  return <span className={`chip ${tones[tone] || tones.slate} ${className}`}>{children}</span>;
}

export function SeverityBadge({ c }) {
  if (!c?.severity) return <Badge>Awaiting triage</Badge>;
  return <Badge tone={c.severityLevel === 'CRITICAL' ? 'red' : 'amber'}>{c.severityLabel}{c.polytrauma ? ' · POLYTRAUMA' : ''}</Badge>;
}

export function Toggle({ checked, onChange, label, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition ${checked ? 'bg-emerald-500' : 'bg-slate-300'} disabled:opacity-50`}
    >
      <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition ${checked ? 'translate-x-5' : 'translate-x-0.5'}`} />
    </button>
  );
}

export function Stepper({ value, onChange, min = 0, max = 99, label }) {
  return (
    <div className="inline-flex items-center rounded-lg border border-slate-300 bg-white" aria-label={label}>
      <button type="button" className="px-2 py-0.5 text-slate-600 hover:bg-slate-100" onClick={() => onChange(Math.max(min, value - 1))} aria-label={`Decrease ${label}`}>
        −
      </button>
      <span className="min-w-[1.75rem] text-center text-sm font-bold tabular-nums">{value}</span>
      <button type="button" className="px-2 py-0.5 text-slate-600 hover:bg-slate-100" onClick={() => onChange(Math.min(max, value + 1))} aria-label={`Increase ${label}`}>
        +
      </button>
    </div>
  );
}

export function Empty({ icon = '🗂️', title, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
      <div className="text-3xl">{icon}</div>
      <div className="mt-2 font-semibold text-slate-700">{title}</div>
      {children && <div className="mt-1 text-sm text-slate-500">{children}</div>}
    </div>
  );
}

export function CashlessBanner({ cashless, big = false }) {
  if (!cashless) return null;
  const tone = {
    NONE: 'border-slate-300 bg-slate-100 text-slate-700',
    AMBER: 'border-amber-400 bg-amber-50 text-amber-900',
    GREEN: 'border-emerald-500 bg-emerald-50 text-emerald-900',
    NOT_ELIGIBLE: 'border-red-400 bg-red-50 text-red-800',
  }[cashless.status];
  const dot = { NONE: 'bg-slate-400', AMBER: 'bg-amber-500', GREEN: 'bg-emerald-500', NOT_ELIGIBLE: 'bg-red-500' }[cashless.status];
  return (
    <div className={`flex items-center gap-3 rounded-xl border-2 ${tone} ${big ? 'p-4' : 'p-3'}`} role="status">
      <span className={`relative flex ${big ? 'h-4 w-4' : 'h-3 w-3'}`}>
        <span className={`absolute inline-flex h-full w-full animate-ping rounded-full ${dot} opacity-60`} />
        <span className={`relative inline-flex h-full w-full rounded-full ${dot}`} />
      </span>
      <div>
        <div className={`font-extrabold ${big ? 'text-lg' : 'text-sm'}`}>
          {cashless.status === 'NONE' ? 'PRE-ARRIVAL' : cashless.status} · {cashless.label}
        </div>
        {cashless.schemeFull && <div className="text-xs opacity-80">{cashless.schemeFull}</div>}
      </div>
    </div>
  );
}

export function DeliveryBadge({ mode }) {
  return mode === 'LIVE_OPENWA' ? <Badge tone="green">● LIVE_OPENWA</Badge> : <Badge tone="slate">◌ SIMULATED_OUTBOX</Badge>;
}

export function PageHeader({ icon, title, subtitle, right }) {
  return (
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-extrabold text-slate-900 sm:text-2xl">
          <span aria-hidden>{icon}</span>
          {title}
        </h1>
        {subtitle && <p className="mt-1 max-w-3xl text-sm text-slate-600">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

export function KV({ k, v, mono }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-100 py-1.5 text-sm last:border-0">
      <span className="text-slate-500">{k}</span>
      <span className={`text-right font-semibold text-slate-800 ${mono ? 'font-mono' : ''}`}>{v ?? '—'}</span>
    </div>
  );
}

export function CallFamily({ citizen }) {
  if (!citizen) return null;
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {citizen.nok.map((n) => (
        <a key={n.phone} href={`tel:+91${n.phone}`} className="btn-success py-3 text-base">
          📞 Call {n.relation || 'Family'} · {n.name?.split(' ')[0]}
        </a>
      ))}
      {citizen.institution && (
        <a href={`tel:+91${citizen.institution.sosDeskPhone}`} className="btn-ghost sm:col-span-2">
          🏢 {citizen.institution.sosDeskName || citizen.institution.name} (24x7)
        </a>
      )}
    </div>
  );
}

export function VictimCard({ citizen, compact = false }) {
  if (!citizen) return null;
  return (
    <div className="rounded-xl border-2 border-red-200 bg-gradient-to-br from-red-50 to-white p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase text-red-700">Rahat-Pass · {citizen.rahatId}</div>
          <div className="text-lg font-extrabold">{citizen.name}</div>
          <div className="text-sm text-slate-600">
            {citizen.vehiclePlate || 'No vehicle'} {citizen.institution ? `· ${citizen.institution.name}` : ''}
          </div>
        </div>
        <div className="rounded-xl bg-red-600 px-3 py-2 text-center text-white">
          <div className="text-[10px] font-semibold uppercase">Blood</div>
          <div className="text-2xl font-black leading-none">{citizen.bloodGroup}</div>
        </div>
      </div>
      <div className="mt-2 text-sm">
        <span className="font-semibold text-red-700">Allergies:</span> {citizen.allergies || 'None known'}
      </div>
      {!compact && (
        <div className="mt-2 text-xs text-slate-500">
          NOK: {citizen.nok.map((n) => `${n.name} (${n.relation || 'family'}) +91 ${n.phone}`).join(' · ')}
        </div>
      )}
    </div>
  );
}
