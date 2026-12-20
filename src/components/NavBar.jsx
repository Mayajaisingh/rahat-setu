import { useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useLive } from '../lib/live.jsx';
import { api } from '../lib/api.js';

export const ROLES = [
  { path: '/onboarding', icon: '🪪', label: 'Rahat-Pass Onboarding', short: 'Onboarding', who: 'Citizen · Insurer · Institution' },
  { path: '/control-room', icon: '📞', label: '112 Control Room', short: '112 Control', who: '112 / 108 Dispatcher' },
  { path: '/triage', icon: '🦺', label: 'Bystander Triage (Rah-Veer)', short: 'Triage', who: 'Bystander / Rah-Veer' },
  { path: '/hospital-er', icon: '🏥', label: 'Hospital ER & Cashless', short: 'Hospital ER', who: 'Casualty Desk · Ayushman Mitra' },
  { path: '/police-edar', icon: '🚓', label: 'Beat Police eDAR', short: 'Police eDAR', who: 'Beat Traffic Police' },
];

export default function NavBar({ onToggleOutbox }) {
  const { connected, latencyMs, unreadOutbox, gateway, demoSteps, toast } = useLive();
  const navigate = useNavigate();
  const location = useLocation();
  const [starting, setStarting] = useState(false);
  const demoRunning = demoSteps.length > 0 && !demoSteps.some((s) => s.done || s.error);

  const startDemo = async () => {
    setStarting(true);
    try {
      const r = await api.post('/demo/simulate', {});
      if (!r.started) toast('A demo simulation is already running', 'info');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setStarting(false);
    }
  };

  const current = ROLES.find((r) => location.pathname.startsWith(r.path));

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800 bg-brand-900 text-white shadow-lg">
      <div className="mx-auto flex max-w-[1500px] flex-wrap items-center gap-2 px-3 py-2 sm:gap-3 sm:px-4">
        <NavLink to="/" className="flex items-center gap-2 font-black tracking-tight">
          <span className="grid h-8 w-8 place-items-center rounded-lg bg-red-600 text-lg">✚</span>
          <span className="text-lg">
            RAHAT<span className="text-red-400">-Setu</span>
          </span>
        </NavLink>

        <label className="sr-only" htmlFor="role-switcher">
          Switch stakeholder role
        </label>
        <select
          id="role-switcher"
          className="ml-auto rounded-lg border border-white/20 bg-white/10 px-2 py-1.5 text-sm font-semibold text-white focus:outline-none md:hidden"
          value={current?.path || ''}
          onChange={(e) => navigate(e.target.value || '/')}
        >
          <option value="" className="text-slate-900">
            🏠 Overview
          </option>
          {ROLES.map((r) => (
            <option key={r.path} value={r.path} className="text-slate-900">
              {r.icon} {r.short}
            </option>
          ))}
        </select>

        <nav className="hidden flex-1 items-center gap-1 md:flex" aria-label="Stakeholder dashboards">
          {ROLES.map((r) => (
            <NavLink
              key={r.path}
              to={r.path}
              className={({ isActive }) => `rounded-lg px-2.5 py-1.5 text-sm font-semibold transition ${isActive ? 'bg-white text-brand-900' : 'text-blue-100 hover:bg-white/10'}`}
              title={r.who}
            >
              <span aria-hidden>{r.icon}</span> <span className="hidden lg:inline">{r.short}</span>
            </NavLink>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <span
            className={`hidden items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold sm:inline-flex ${connected ? 'bg-emerald-500/20 text-emerald-200' : 'bg-red-500/20 text-red-200'}`}
            title="Socket.io real-time link"
          >
            <span className={`h-2 w-2 rounded-full ${connected ? 'bg-emerald-400' : 'bg-red-400'}`} />
            {connected ? `Live${latencyMs != null ? ` · ${latencyMs} ms` : ''}` : 'Offline'}
          </span>
          <button className="btn bg-red-600 px-3 py-1.5 text-white hover:bg-red-500" onClick={startDemo} disabled={starting || demoRunning} title="Runs the full 112 → triage → hospital → police → eDAR flow">
            ▶ <span className="hidden sm:inline">{demoRunning ? 'Demo running…' : '1-Click Demo Simulation'}</span>
            <span className="sm:hidden">Demo</span>
          </button>
          <button className="btn relative bg-[#25D366] px-3 py-1.5 text-white hover:bg-[#1ebe5b]" onClick={onToggleOutbox} title={gateway?.configured ? `OpenWA ${gateway.baseUrl}` : 'Simulated outbox mode'}>
            💬 <span className="hidden sm:inline">WhatsApp Outbox</span>
            {unreadOutbox > 0 && (
              <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-[1.25rem] place-items-center rounded-full bg-red-600 px-1 text-[11px] font-bold">{unreadOutbox > 99 ? '99+' : unreadOutbox}</span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
}
