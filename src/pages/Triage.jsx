import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api, byteSize } from '../lib/api.js';
import { useLive } from '../lib/live.jsx';
import { compressAndTag, fileToDataUrl, qrDataUrl, sampleSceneCanvas } from '../lib/media.js';
import { SEVERITIES, TRAFFIC_LEVELS, extractKeywords, suggestSeverity } from '../../shared/domain.js';
import QrScanner from '../components/QrScanner.jsx';
import RoutePlan from '../components/RoutePlan.jsx';
import { Badge, CallFamily, PageHeader, VictimCard } from '../components/ui.jsx';

const SEV_STYLE = {
  CRITICAL_HEAD: { icon: '🧠', cls: 'bg-red-600 hover:bg-red-700 text-white', ring: 'ring-red-300' },
  CRITICAL_BLEED: { icon: '🩸', cls: 'bg-red-600 hover:bg-red-700 text-white', ring: 'ring-red-300' },
  MODERATE: { icon: '🦴', cls: 'bg-amber-500 hover:bg-amber-600 text-white', ring: 'ring-amber-300' },
};

const VOICE_SECONDS = 10;

export default function Triage() {
  const { cases, presets, upsertCase, toast } = useLive();
  const [params, setParams] = useSearchParams();
  const caseId = params.get('caseId');
  const demoMode = params.get('demo') === '1';
  const c = cases.find((x) => x.id === caseId) || null;
  const creatingRef = useRef(false);
  const gpsDoneRef = useRef(null);

  const [geo, setGeo] = useState(null);
  const [gpsState, setGpsState] = useState('idle');
  const [presetId, setPresetId] = useState('kathipara');
  const [identity, setIdentity] = useState(null);
  const [severity, setSeverity] = useState(null);
  const [polytrauma, setPolytrauma] = useState(false);
  const [traffic, setTraffic] = useState('heavy');
  const [plate, setPlate] = useState('');
  const [transcript, setTranscript] = useState('');
  const [photo, setPhoto] = useState(null);
  const [lowBandwidth, setLowBandwidth] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [photoQueue, setPhotoQueue] = useState(null);

  // Create a case when the link was opened without one (walk-up bystander).
  useEffect(() => {
    if (caseId || creatingRef.current) return;
    creatingRef.current = true;
    api
      .post('/cases', { source: 'BYSTANDER' })
      .then((nc) => {
        upsertCase(nc);
        setParams((p) => {
          const n = new URLSearchParams(p);
          n.set('caseId', nc.id);
          return n;
        }, { replace: true });
      })
      .catch((e) => toast(e.message, 'error'));
  }, [caseId, setParams, toast, upsertCase]);

  // Hydrate the case if it isn't in the live list yet (e.g. opened from a WhatsApp link).
  useEffect(() => {
    if (!caseId || c) return;
    api
      .get(`/cases/${caseId}`)
      .then(upsertCase)
      .catch((e) => toast(e.message, 'error'));
  }, [caseId, c, upsertCase, toast]);

  const postLocation = useCallback(
    async (loc) => {
      if (!caseId) return;
      try {
        const updated = await api.post(`/cases/${caseId}/location`, { lat: loc.lat, lng: loc.lng, accuracy: loc.accuracy, source: loc.source, label: loc.label });
        upsertCase(updated);
      } catch (e) {
        toast(e.message, 'error');
      }
    },
    [caseId, upsertCase, toast],
  );

  const usePreset = useCallback(
    (id, source = 'PRESET') => {
      const p = presets.find((x) => x.id === id);
      if (!p) return;
      setPresetId(id);
      setTraffic(p.traffic);
      const loc = { lat: p.lat, lng: p.lng, accuracy: 15, source, label: p.label };
      setGeo(loc);
      postLocation(loc);
    },
    [presets, postLocation],
  );

  // Zero-click GPS: fire the instant the link opens — no form submission needed.
  useEffect(() => {
    if (!caseId || gpsDoneRef.current === caseId) return;
    gpsDoneRef.current = caseId;
    if (demoMode) {
      setGpsState('demo');
      return;
    }
    if (!('geolocation' in navigator)) {
      setGpsState('unsupported');
      usePreset(presetId, 'PRESET_FALLBACK');
      return;
    }
    setGpsState('locating');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), source: 'BROWSER_GPS', label: 'Bystander phone GPS' };
        setGeo(loc);
        setGpsState('ok');
        postLocation(loc);
      },
      (err) => {
        setGpsState(err.code === 1 ? 'denied' : 'failed');
        usePreset(presetId, 'PRESET_FALLBACK');
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }, [caseId, demoMode, postLocation, usePreset, presetId]);

  // Pick up location / identity pushed by the server (demo or dispatcher).
  useEffect(() => {
    if (c?.pinpoint && !geo) setGeo({ lat: c.pinpoint.lat, lng: c.pinpoint.lng, accuracy: c.pinpoint.accuracyM, source: c.pinpoint.source, label: c.pinpoint.label });
    if (c?.traffic && !severity) setTraffic(c.traffic);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.pinpoint?.lat, c?.pinpoint?.lng, c?.traffic]);

  const citizen = c?.citizen || identity;
  const keywords = useMemo(() => extractKeywords(transcript), [transcript]);
  useEffect(() => {
    if (keywords.plate && !plate) setPlate(keywords.plate);
    if (!severity) {
      const s = suggestSeverity(keywords);
      if (s) setSeverity(s);
    }
    if (keywords.polytraumaHint) setPolytrauma(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keywords]);

  const packet = useMemo(
    () => ({
      severity,
      lat: geo ? Number(geo.lat.toFixed(6)) : null,
      lng: geo ? Number(geo.lng.toFixed(6)) : null,
      accuracy: geo?.accuracy,
      locationSource: geo?.source,
      locationLabel: geo?.label,
      traffic,
      polytrauma,
      vehiclePlate: plate || citizen?.vehiclePlate || undefined,
      rahatId: citizen?.rahatId,
      transcript: lowBandwidth ? transcript.slice(0, 200) : transcript,
    }),
    [severity, geo, traffic, polytrauma, plate, citizen, transcript, lowBandwidth],
  );
  const packetBytes = byteSize(packet);
  const photoBytes = photo ? Math.round((photo.length * 3) / 4) : 0;

  const submit = async () => {
    if (!severity) return toast('Tap one of the 3 injury buttons first', 'error');
    setSubmitting(true);
    try {
      const body = { ...packet, lowBandwidth, payloadBytes: packetBytes };
      if (!lowBandwidth && photo) {
        body.photo = photo;
        body.photoMeta = { capturedAt: new Date().toISOString(), lat: geo?.lat, lng: geo?.lng };
      }
      const updated = await api.post(`/cases/${caseId}/triage`, body);
      upsertCase(updated);
      toast(`Routed → ${updated.hospital?.shortName || 'n/a'} · Beat police alerted on WhatsApp`, 'success');
      if (lowBandwidth && photo) {
        setPhotoQueue('uploading');
        api
          .post(`/cases/${caseId}/photo`, { photo, deferred: true, meta: { capturedAt: new Date().toISOString(), lat: geo?.lat, lng: geo?.lng } })
          .then((u) => {
            upsertCase(u);
            setPhotoQueue('done');
          })
          .catch(() => setPhotoQueue('failed'));
      }
      setTimeout(() => document.getElementById('route-result')?.scrollIntoView({ behavior: 'smooth' }), 150);
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl">
      <PageHeader
        icon="🦺"
        title="Rah-Veer Scene Triage"
        subtitle="Zero-install web link for bystanders. Your location was shared the moment this page opened. Three taps get the right ambulance and hospital moving."
        right={caseId && <span className="rounded-lg bg-slate-900 px-3 py-1.5 font-mono text-sm font-bold text-white">{caseId}</span>}
      />

      <GpsBanner state={gpsState} geo={geo} c={c} />

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Step n={1} title="Who is the victim? (optional)">
          <IdentityStep caseId={caseId} citizen={citizen} onIdentified={(ident) => setIdentity(ident)} />
        </Step>

        <Step n={2} title="Where is the crash?">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button key={p.id} className={`chip ${presetId === p.id && geo?.source?.startsWith('PRESET') ? 'bg-brand-600 text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'}`} onClick={() => usePreset(p.id)}>
                📍 {p.label}
              </button>
            ))}
          </div>
          <button
            className="btn-ghost mt-2 w-full"
            onClick={() => {
              gpsDoneRef.current = null;
              setGpsState('locating');
              navigator.geolocation?.getCurrentPosition(
                (pos) => {
                  const loc = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), source: 'BROWSER_GPS', label: 'Bystander phone GPS' };
                  setGeo(loc);
                  setGpsState('ok');
                  postLocation(loc);
                },
                () => setGpsState('failed'),
                { enableHighAccuracy: true, timeout: 12000 },
              );
            }}
          >
            🎯 Re-capture my phone GPS
          </button>
          <label className="mt-3 block">
            <span className="label">Traffic / distance on the way</span>
            <select className="input" value={traffic} onChange={(e) => setTraffic(e.target.value)}>
              {Object.entries(TRAFFIC_LEVELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
          </label>
        </Step>
      </div>

      <Step n={3} title="How badly hurt? (tap one)" className="mt-4">
        <div className="grid gap-3 md:grid-cols-3">
          {Object.values(SEVERITIES).map((s) => (
            <button
              key={s.code}
              onClick={() => setSeverity(s.code)}
              aria-pressed={severity === s.code}
              className={`flex min-h-[96px] flex-col items-center justify-center rounded-2xl p-4 text-center text-base font-extrabold shadow-md transition ${SEV_STYLE[s.code].cls} ${severity === s.code ? `scale-[1.02] ring-4 ${SEV_STYLE[s.code].ring}` : severity ? 'opacity-50' : ''}`}
            >
              <span className="text-3xl">{SEV_STYLE[s.code].icon}</span>
              <span className="mt-1 leading-tight">{s.label}</span>
            </button>
          ))}
        </div>
        <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" className="h-5 w-5" checked={polytrauma} onChange={(e) => setPolytrauma(e.target.checked)} />
          Multiple serious injuries (polytrauma) — prioritise Level-1 Govt Trauma Centre
        </label>
      </Step>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <Step n={4} title="Snap a scene photo">
          <CameraCapture geo={geo} photo={photo} setPhoto={setPhoto} caseId={caseId} />
        </Step>
        <Step n={5} title="10-second voice note">
          <VoiceNote transcript={transcript} setTranscript={setTranscript} keywords={keywords} />
          <label className="mt-3 block">
            <span className="label">Vehicle plate (if visible)</span>
            <input className="input font-mono uppercase" value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="TN-09-AB-1234" />
          </label>
        </Step>
      </div>

      <div className="card card-pad mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <label className="flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" className="h-5 w-5" checked={lowBandwidth} onChange={(e) => setLowBandwidth(e.target.checked)} />
            📶 Low-Bandwidth Mode (2G / weak signal)
          </label>
          <div className="flex gap-2 text-xs">
            <Badge tone={packetBytes < 2048 ? 'green' : 'amber'}>JSON packet {packetBytes} B {packetBytes < 2048 ? '< 2 KB ✓' : ''}</Badge>
            {photo && <Badge tone={lowBandwidth ? 'blue' : 'slate'}>Photo {(photoBytes / 1024).toFixed(0)} KB {lowBandwidth ? '→ queued async' : 'inline'}</Badge>}
          </div>
        </div>
        {lowBandwidth && <pre className="mt-2 max-h-32 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-[11px] text-emerald-200">{JSON.stringify(packet)}</pre>}
        <button className="btn-danger mt-3 w-full py-4 text-lg" onClick={submit} disabled={submitting || !caseId || !severity}>
          {submitting ? 'Routing…' : c?.plan ? '🔁 Update triage & re-route' : '🚑 Send triage & get route'}
        </button>
        {photoQueue && <div className="mt-2 text-center text-xs text-slate-600">Queued photo: {photoQueue === 'uploading' ? '⏳ uploading in background…' : photoQueue === 'done' ? '✅ delivered' : '⚠️ failed — will retry when signal improves'}</div>}
      </div>

      {c?.plan && (
        <div id="route-result" className="mt-4 space-y-4">
          <div className="card card-pad">
            <h2 className="section-title">🧭 Smart Capability & Rendezvous Routing</h2>
            <div className="mt-3">
              <RoutePlan c={c} mapHeight={380} />
            </div>
            {c.officer && (
              <div className="mt-3 rounded-lg bg-blue-50 p-2 text-sm text-blue-900">
                🚓 Beat officer <b>{c.officer.name}</b> ({c.officer.station}) has been sent the crash summary and eDAR link on WhatsApp.
              </div>
            )}
          </div>
          {c.rahveerPassId && <RahVeerPass c={c} />}
        </div>
      )}
    </div>
  );
}

function Step({ n, title, children, className = '' }) {
  return (
    <section className={`card card-pad ${className}`}>
      <h2 className="mb-3 flex items-center gap-2 font-bold text-slate-900">
        <span className="grid h-7 w-7 place-items-center rounded-full bg-slate-900 text-sm text-white">{n}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}

function GpsBanner({ state, geo, c }) {
  const msg = {
    idle: ['bg-slate-100 text-slate-700', '⏳ Preparing location…'],
    locating: ['bg-blue-50 text-blue-800', '📡 Fetching your exact GPS location automatically…'],
    ok: ['bg-emerald-50 text-emerald-800', '✅ Exact location shared with 112 automatically'],
    denied: ['bg-amber-50 text-amber-900', '⚠️ Location permission denied — using the selected landmark. Tap a preset below if it is wrong.'],
    failed: ['bg-amber-50 text-amber-900', '⚠️ GPS unavailable — using the selected landmark.'],
    unsupported: ['bg-amber-50 text-amber-900', '⚠️ This browser has no GPS — using the selected landmark.'],
    demo: ['bg-violet-50 text-violet-800', '🎬 Demo mode — location is driven by the 1-Click Simulation'],
  }[state] || ['bg-slate-100', ''];
  return (
    <div className={`rounded-xl p-3 text-sm font-semibold ${msg[0]}`} role="status">
      {msg[1]}
      {geo && (
        <div className="mt-0.5 font-mono text-xs font-normal">
          {geo.lat.toFixed(5)}, {geo.lng.toFixed(5)} · ±{geo.accuracy ?? '?'} m · {geo.label || geo.source}
        </div>
      )}
      {c?.coarse && c?.pinpoint && <div className="mt-0.5 text-xs font-normal">Refined from Android ELS ±{c.coarse.accuracyM} m → ±{c.pinpoint.accuracyM ?? '?'} m</div>}
    </div>
  );
}

function IdentityStep({ caseId, citizen, onIdentified }) {
  const { upsertCase, toast } = useLive();
  const [scan, setScan] = useState(false);
  const [q, setQ] = useState('');
  const [offline, setOffline] = useState(null);
  const [busy, setBusy] = useState(false);

  const lookup = async (query) => {
    if (!query) return;
    setBusy(true);
    try {
      if (caseId) {
        const updated = await api.post(`/cases/${caseId}/link-citizen`, { query });
        upsertCase(updated);
        onIdentified(updated.citizen);
      } else {
        const r = await api.get(`/citizens/lookup?q=${encodeURIComponent(query)}`);
        onIdentified(r.citizen);
      }
      toast('Victim identified — family contacts loaded', 'success');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const onScan = useCallback(
    (text) => {
      setScan(false);
      try {
        const p = JSON.parse(text);
        if (p.rid) {
          // Public payload works offline: show blood group & NOK immediately, then link server-side.
          setOffline(p);
          lookup(p.rid);
          return;
        }
      } catch {
        /* not JSON — treat as ID/plate */
      }
      lookup(text.trim());
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [caseId],
  );

  if (citizen) {
    return (
      <div className="space-y-3">
        <VictimCard citizen={citizen} compact />
        <CallFamily citizen={citizen} />
      </div>
    );
  }
  return (
    <div className="space-y-3">
      {offline && (
        <div className="rounded-xl border-2 border-red-200 bg-red-50 p-3">
          <div className="text-xs font-semibold text-red-700">Offline QR payload · {offline.rid}</div>
          <div className="font-bold">
            {offline.n} · Blood {offline.bg} · Allergies {offline.al}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {offline.nok?.map((p) => (
              <a key={p} href={`tel:+91${p}`} className="btn-success">
                📞 Call Family +91 {p}
              </a>
            ))}
          </div>
        </div>
      )}
      {scan ? (
        <QrScanner onResult={onScan} onClose={() => setScan(false)} />
      ) : (
        <button className="btn-primary w-full py-3" onClick={() => setScan(true)}>
          📷 Scan Rahat-Pass QR (helmet / phone lock-screen / ID card)
        </button>
      )}
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          lookup(q.trim());
        }}
      >
        <input className="input font-mono uppercase" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rahat-ID or vehicle plate" aria-label="Rahat-ID or vehicle plate" />
        <button className="btn-ghost shrink-0" disabled={busy || !q.trim()}>
          Look up
        </button>
      </form>
      <button className="text-xs text-brand-600 underline" onClick={() => lookup('TN-09-AB-1234')}>
        Try sample plate TN-09-AB-1234
      </button>
    </div>
  );
}

function CameraCapture({ geo, photo, setPhoto, caseId }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [live, setLive] = useState(false);
  const [err, setErr] = useState(null);

  const stop = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setLive(false);
  };
  useEffect(() => stop, []);

  const start = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      streamRef.current = stream;
      setLive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      });
    } catch (e) {
      setErr(e?.name === 'NotAllowedError' ? 'Camera permission denied' : 'No camera available on this device');
    }
  };
  const tag = { lat: geo?.lat, lng: geo?.lng, label: caseId };
  const snap = async () => {
    setPhoto(await compressAndTag(videoRef.current, tag));
    stop();
  };
  const upload = async (file) => setPhoto(await compressAndTag(await fileToDataUrl(file), tag));
  const sample = async () => setPhoto(await compressAndTag(sampleSceneCanvas().toDataURL('image/png'), tag));

  return (
    <div className="space-y-2">
      {live ? (
        <div className="relative overflow-hidden rounded-xl bg-black">
          <video ref={videoRef} playsInline muted className="w-full" />
          <div className="absolute bottom-2 left-0 right-0 flex justify-center gap-2">
            <button className="btn bg-white px-6 py-3 text-slate-900" onClick={snap}>
              📸 Snap
            </button>
            <button className="btn bg-black/60 text-white" onClick={stop}>
              Cancel
            </button>
          </div>
        </div>
      ) : photo ? (
        <div className="relative">
          <img src={photo} alt="Geo-tagged scene" className="w-full rounded-xl border" />
          <button className="absolute right-2 top-2 rounded-full bg-black/60 px-2 py-1 text-xs text-white" onClick={() => setPhoto(null)}>
            ✕ Retake
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <button className="btn-primary py-3" onClick={start}>
            📷 Camera
          </button>
          <label className="btn-ghost cursor-pointer py-3">
            ⬆ Upload
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
          </label>
          <button className="btn-ghost py-3" onClick={sample}>
            🖼️ Sample photo
          </button>
        </div>
      )}
      {err && <div className="text-xs text-amber-700">⚠️ {err} — use Upload or Sample photo.</div>}
      <p className="text-xs text-slate-500">Photos are compressed to ≤960 px JPEG and stamped with GPS + time for police eDAR evidence.</p>
    </div>
  );
}

function VoiceNote({ transcript, setTranscript, keywords }) {
  const SR = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
  const recRef = useRef(null);
  const [left, setLeft] = useState(0);
  const [interim, setInterim] = useState('');
  const [err, setErr] = useState(null);
  const baseRef = useRef('');

  useEffect(() => {
    if (left <= 0) return;
    const t = setTimeout(() => {
      if (left === 1) recRef.current?.stop();
      setLeft((s) => s - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [left]);
  useEffect(() => () => recRef.current?.abort?.(), []);

  const start = () => {
    if (!SR) return;
    setErr(null);
    const rec = new SR();
    rec.lang = 'en-IN';
    rec.continuous = true;
    rec.interimResults = true;
    baseRef.current = transcript ? `${transcript.trim()} ` : '';
    let finals = '';
    rec.onresult = (ev) => {
      let tmp = '';
      for (let i = ev.resultIndex; i < ev.results.length; i++) {
        if (ev.results[i].isFinal) finals += `${ev.results[i][0].transcript} `;
        else tmp += ev.results[i][0].transcript;
      }
      setTranscript((baseRef.current + finals).trim());
      setInterim(tmp);
    };
    rec.onerror = (e) => setErr(e.error === 'not-allowed' ? 'Microphone permission denied' : `Speech error: ${e.error}`);
    rec.onend = () => {
      setLeft(0);
      setInterim('');
    };
    recRef.current = rec;
    rec.start();
    setLeft(VOICE_SECONDS);
  };

  const chips = [...keywords.injuries.map((k) => ['red', k]), ...keywords.vehicles.map((k) => ['blue', k]), ...(keywords.plate ? [['purple', keywords.plate]] : [])];

  return (
    <div className="space-y-2">
      {SR ? (
        left > 0 ? (
          <button className="btn-danger w-full animate-pulse py-3" onClick={() => recRef.current?.stop()}>
            🔴 Listening… {left}s (tap to stop)
          </button>
        ) : (
          <button className="btn-primary w-full py-3" onClick={start}>
            🎙️ Record 10-second voice note
          </button>
        )
      ) : (
        <div className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Speech recognition isn’t supported in this browser — type what you see instead.</div>
      )}
      {err && <div className="text-xs text-amber-700">⚠️ {err} — type instead.</div>}
      <textarea
        className="input h-24"
        value={transcript + (interim ? ` ${interim}` : '')}
        onChange={(e) => setTranscript(e.target.value)}
        placeholder="e.g. Bike rider hit by lorry, unconscious, bleeding from head, number TN 09 AB 1234"
        aria-label="Voice transcript"
      />
      <div className="flex flex-wrap gap-1">
        <button
          type="button"
          className="text-xs text-brand-600 underline"
          onClick={() => setTranscript('Two-wheeler rider hit by a lorry near the flyover, he is unconscious and bleeding from the head, helmet cracked, vehicle number TN 09 AB 1234')}
        >
          Use sample transcript
        </button>
      </div>
      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          <span className="text-xs text-slate-500">Extracted:</span>
          {chips.map(([tone, k]) => (
            <Badge key={k} tone={tone}>
              {k}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}

function RahVeerPass({ c }) {
  const [qr, setQr] = useState(null);
  useEffect(() => {
    qrDataUrl({ pass: c.rahveerPassId, case: c.id, hospital: c.hospital?.shortName, at: c.triagedAt }, 220).then(setQr);
  }, [c.rahveerPassId, c.id, c.hospital?.shortName, c.triagedAt]);
  return (
    <div className="overflow-hidden rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-xl">
      <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center">
        <div className="flex-1">
          <div className="text-xs font-semibold uppercase tracking-widest text-emerald-100">Digital Good Samaritan Pass</div>
          <div className="text-2xl font-black">🦸 Rah-Veer · {c.rahveerPassId}</div>
          <p className="mt-2 text-sm text-emerald-50">
            You are protected under Sec. 134A Motor Vehicles Act & MoRTH Good Samaritan rules: no police questioning, no hospital deposit, no obligation to share your identity. Eligible for the
            ₹25,000 Rah-Veer reward.
          </p>
          {c.plan?.rendezvous ? (
            <div className="mt-3 rounded-xl bg-white/15 p-3 text-sm">
              🤝 Drive to the purple rendezvous pin — the 108 ALS ambulance from <b>{c.plan.ambulanceBase?.shortName}</b> meets you in <b>~{c.plan.pickupMinutes} min</b> (saves {c.plan.savedMinutes} min).{' '}
              <a className="underline" href={`https://maps.google.com/?q=${c.plan.rendezvous.lat},${c.plan.rendezvous.lng}`} target="_blank" rel="noreferrer">
                Open in Google Maps
              </a>
            </div>
          ) : (
            c.hospital && (
              <div className="mt-3 rounded-xl bg-white/15 p-3 text-sm">
                🏥 Drive directly to <b>{c.hospital.name}</b> casualty — they are expecting you (cashless, no deposit).{' '}
                <a className="underline" href={`https://maps.google.com/?q=${c.hospital.lat},${c.hospital.lng}`} target="_blank" rel="noreferrer">
                  Navigate
                </a>
              </div>
            )
          )}
        </div>
        {qr && <img src={qr} alt="Rah-Veer pass QR" className="h-36 w-36 self-center rounded-xl bg-white p-1" />}
      </div>
    </div>
  );
}
