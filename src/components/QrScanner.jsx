import { useEffect, useRef, useState } from 'react';

/** Camera QR scanner (html5-qrcode). Calls onResult(decodedText) once and stops. */
export default function QrScanner({ onResult, onClose }) {
  const ref = useRef(null);
  const [error, setError] = useState(null);
  const doneRef = useRef(false);

  useEffect(() => {
    let scanner;
    let cancelled = false;
    (async () => {
      try {
        const { Html5Qrcode } = await import('html5-qrcode');
        if (cancelled) return;
        scanner = new Html5Qrcode('qr-reader', { verbose: false });
        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 240, height: 240 } },
          (text) => {
            if (doneRef.current) return;
            doneRef.current = true;
            scanner
              .stop()
              .catch(() => {})
              .finally(() => onResult(text));
          },
          () => {},
        );
      } catch (e) {
        setError(e?.message || String(e));
      }
    })();
    return () => {
      cancelled = true;
      if (scanner?.isScanning) scanner.stop().catch(() => {});
    };
  }, [onResult]);

  const scanFile = async (file) => {
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      const s = new Html5Qrcode('qr-file-reader', { verbose: false });
      const text = await s.scanFile(file, false);
      onResult(text);
    } catch {
      setError('No QR code found in that image.');
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-900 p-3 text-white" ref={ref}>
      <div className="mb-2 flex items-center justify-between text-sm font-semibold">
        <span>📷 Point camera at Rahat-Pass QR (lock-screen / helmet sticker / ID card)</span>
        <button className="rounded px-2 hover:bg-white/10" onClick={onClose} aria-label="Close scanner">
          ✕
        </button>
      </div>
      <div id="qr-reader" className="overflow-hidden rounded-lg bg-black" />
      <div id="qr-file-reader" className="hidden" />
      {error && <div className="mt-2 rounded bg-red-500/20 p-2 text-xs text-red-100">Camera unavailable: {error}</div>}
      <label className="mt-2 block text-xs text-slate-300">
        Or scan from an image file:
        <input type="file" accept="image/*" className="mt-1 block w-full text-xs" onChange={(e) => e.target.files?.[0] && scanFile(e.target.files[0])} />
      </label>
    </div>
  );
}
