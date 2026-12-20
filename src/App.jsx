import { useCallback, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import NavBar from './components/NavBar.jsx';
import OutboxDrawer from './components/OutboxDrawer.jsx';
import DemoPanel from './components/DemoPanel.jsx';
import Home from './pages/Home.jsx';
import Onboarding from './pages/Onboarding.jsx';
import ControlRoom from './pages/ControlRoom.jsx';
import Triage from './pages/Triage.jsx';
import HospitalER from './pages/HospitalER.jsx';
import PoliceEDAR from './pages/PoliceEDAR.jsx';
import { useLive } from './lib/live.jsx';

export default function App() {
  const [outboxOpen, setOutboxOpen] = useState(false);
  const toggle = useCallback(() => setOutboxOpen((o) => !o), []);
  const close = useCallback(() => setOutboxOpen(false), []);
  const { loaded } = useLive();

  return (
    <div className="min-h-screen bg-slate-50">
      <NavBar onToggleOutbox={toggle} />
      <main className="mx-auto max-w-[1500px] px-3 py-4 pb-40 sm:px-4">
        {!loaded ? (
          <div className="mt-24 text-center text-slate-500">Connecting to RAHAT-Setu…</div>
        ) : (
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/control-room" element={<ControlRoom />} />
            <Route path="/triage" element={<Triage />} />
            <Route path="/hospital-er" element={<HospitalER />} />
            <Route path="/police-edar" element={<PoliceEDAR />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </main>
      <OutboxDrawer open={outboxOpen} onClose={close} />
      <DemoPanel />
    </div>
  );
}
