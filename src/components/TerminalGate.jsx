import { useEffect, useState } from 'react';
import { getTerminal, setTerminal } from '../lib/api.js';

export function useTerminal() {
  const [t, setT] = useState(getTerminal());
  useEffect(() => {
    const h = () => setT(getTerminal());
    window.addEventListener('rahat-terminal', h);
    return () => window.removeEventListener('rahat-terminal', h);
  }, []);
  return t;
}

/** Authenticated-terminal sign-in for 112 and Hospital ER consoles (PoC: shared PIN from TERMINAL_PIN env). */
export default function TerminalGate({ title, defaultOperator, children }) {
  const terminal = useTerminal();
  const [operator, setOperator] = useState(defaultOperator);
  const [pin, setPin] = useState('2027');

  if (terminal?.pin) {
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-end gap-2 text-xs text-slate-500">
          🔒 Authenticated terminal · <span className="font-semibold text-slate-700">{terminal.operator}</span>
          <button className="underline" onClick={() => setTerminal(null)}>
            Sign out
          </button>
        </div>
        {children}
      </>
    );
  }
  return (
    <div className="mx-auto mt-10 max-w-md">
      <form
        className="card card-pad"
        onSubmit={(e) => {
          e.preventDefault();
          setTerminal({ operator: operator.trim() || defaultOperator, pin: pin.trim() });
        }}
      >
        <div className="text-3xl">🔐</div>
        <h2 className="mt-2 text-lg font-bold">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">
          Protected health-insurance data is only unlocked on authenticated terminals. Every unlock is audited and triggers a Break-Glass WhatsApp alert to the victim’s family.
        </p>
        <label className="label mt-4" htmlFor="op">
          Operator name
        </label>
        <input id="op" className="input" value={operator} onChange={(e) => setOperator(e.target.value)} required />
        <label className="label mt-3" htmlFor="pin">
          Terminal PIN
        </label>
        <input id="pin" className="input font-mono" type="password" value={pin} onChange={(e) => setPin(e.target.value)} required />
        <p className="mt-1 text-xs text-slate-500">Demo PIN is pre-filled (default 2027, set via TERMINAL_PIN).</p>
        <button className="btn-primary mt-4 w-full" type="submit">
          Sign in to terminal
        </button>
      </form>
    </div>
  );
}
