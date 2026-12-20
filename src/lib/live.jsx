import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './api.js';

const LiveContext = createContext(null);

export function LiveProvider({ children }) {
  const [state, setState] = useState({
    loaded: false,
    hospitals: [],
    cases: [],
    outbox: [],
    officers: [],
    institutions: [],
    presets: [],
    gateway: null,
    demo: null,
    appBaseUrl: window.location.origin,
  });
  const [connected, setConnected] = useState(false);
  const [latencyMs, setLatencyMs] = useState(null);
  const [demoSteps, setDemoSteps] = useState([]);
  const [unreadOutbox, setUnreadOutbox] = useState(0);
  const [toasts, setToasts] = useState([]);
  const socketRef = useRef(null);

  const toast = useCallback((text, tone = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, text, tone }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 4500);
  }, []);

  const reload = useCallback(async () => {
    const data = await api.get('/bootstrap');
    setState((s) => ({ ...s, ...data, loaded: true }));
  }, []);

  const upsertCase = useCallback((c) => {
    setState((s) => {
      const idx = s.cases.findIndex((x) => x.id === c.id);
      const cases = idx === -1 ? [c, ...s.cases] : s.cases.map((x) => (x.id === c.id ? c : x));
      return { ...s, cases };
    });
  }, []);

  const upsertHospital = useCallback((h) => {
    setState((s) => ({ ...s, hospitals: s.hospitals.map((x) => (x.id === h.id ? h : x)) }));
  }, []);

  useEffect(() => {
    reload().catch((e) => toast(`Failed to load data: ${e.message}`, 'error'));
    const socket = io({ transports: ['websocket', 'polling'] });
    socketRef.current = socket;
    socket.on('connect', () => setConnected(true));
    socket.on('disconnect', () => setConnected(false));
    socket.on('case:updated', upsertCase);
    socket.on('hospital:updated', upsertHospital);
    socket.on('outbox:new', (m) => {
      setState((s) => ({ ...s, outbox: [m, ...s.outbox].slice(0, 200) }));
      setUnreadOutbox((n) => n + 1);
    });
    socket.on('demo:step', (d) => {
      setDemoSteps((steps) => (d.step === 1 ? [d] : [...steps.filter((x) => x.step !== d.step), d]));
    });
    socket.on('data:reset', () => {
      setDemoSteps([]);
      reload();
    });
    const ping = setInterval(() => {
      const t0 = performance.now();
      socket.timeout(3000).emit('ping:rtt', () => setLatencyMs(Math.round(performance.now() - t0)));
    }, 5000);
    socket.io.on('reconnect', () => reload());
    return () => {
      clearInterval(ping);
      socket.disconnect();
    };
  }, [reload, upsertCase, upsertHospital, toast]);

  const value = useMemo(
    () => ({ ...state, connected, latencyMs, demoSteps, unreadOutbox, setUnreadOutbox, reload, upsertCase, upsertHospital, toast, toasts, socket: socketRef }),
    [state, connected, latencyMs, demoSteps, unreadOutbox, reload, upsertCase, upsertHospital, toast, toasts],
  );
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  const ctx = useContext(LiveContext);
  if (!ctx) throw new Error('useLive must be used inside LiveProvider');
  return ctx;
}

export function useCase(caseId) {
  const { cases } = useLive();
  return cases.find((c) => c.id === caseId) || null;
}
