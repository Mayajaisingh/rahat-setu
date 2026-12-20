// Scripted end-to-end walkthrough so judges can watch every dashboard react without moving a GPS device.
import { emit } from '../realtime.js';
import { DEMO_REGISTERED_CALLER } from '../seed.js';
import { LOCATION_PRESETS } from '../../shared/domain.js';
import * as cases from './caseService.js';

let running = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function sampleScenePhotoDataUrl(label = 'Kathipara Jn, Chennai', lat = 13.0067, lng = 80.2006) {
  const ts = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="420" viewBox="0 0 640 420">
  <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#94a3b8"/><stop offset="1" stop-color="#cbd5e1"/></linearGradient></defs>
  <rect width="640" height="420" fill="url(#sky)"/>
  <polygon points="0,420 640,420 420,180 220,180" fill="#334155"/>
  <g stroke="#f8fafc" stroke-width="6" stroke-dasharray="26 22"><line x1="320" y1="420" x2="320" y2="185"/></g>
  <rect x="380" y="250" width="150" height="70" rx="14" fill="#dc2626" transform="rotate(-12 455 285)"/>
  <circle cx="400" cy="330" r="24" fill="#0f172a"/><circle cx="510" cy="305" r="24" fill="#0f172a"/>
  <g transform="translate(160 300) rotate(62)"><rect x="-70" y="-10" width="140" height="20" rx="10" fill="#1e293b"/><circle cx="-60" cy="0" r="26" fill="none" stroke="#0f172a" stroke-width="9"/><circle cx="60" cy="0" r="26" fill="none" stroke="#0f172a" stroke-width="9"/></g>
  <ellipse cx="250" cy="360" rx="60" ry="16" fill="#7f1d1d" opacity="0.55"/>
  <circle cx="225" cy="345" r="15" fill="#facc15"/><rect x="235" y="338" width="70" height="20" rx="9" fill="#2563eb"/>
  <rect x="0" y="0" width="640" height="44" fill="#0f172a" opacity="0.8"/>
  <text x="14" y="28" font-family="monospace" font-size="17" fill="#f8fafc">RAHAT-Setu scene · ${ts}</text>
  <rect x="0" y="380" width="640" height="40" fill="#0f172a" opacity="0.8"/>
  <text x="14" y="406" font-family="monospace" font-size="16" fill="#fde68a">GPS ${lat.toFixed(5)}, ${lng.toFixed(5)} · ${label}</text>
</svg>`;
  return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
}

export function demoStatus() {
  return running ? { running: true, ...running } : { running: false };
}

export function startDemo({ stepDelayMs = 3200 } = {}) {
  if (running) return { started: false, ...demoStatus() };
  running = { startedAt: new Date().toISOString(), caseId: null, step: 0 };
  runScript(stepDelayMs)
    .catch((err) => {
      console.error('[demo] failed:', err);
      emit('demo:step', { step: -1, total: STEPS, label: `Demo failed: ${err.message}`, error: true });
    })
    .finally(() => {
      running = null;
    });
  return { started: true, ...demoStatus() };
}

const STEPS = 8;

async function runScript(delay) {
  const preset = LOCATION_PRESETS[0];
  const step = (n, label, extra = {}) => {
    running.step = n;
    emit('demo:step', { step: n, total: STEPS, label, caseId: running.caseId, ...extra });
  };

  step(1, '📞 Android ELS auto-dials 112 from a registered rider’s phone (Kathipara Junction)', { route: '/control-room' });
  const call = await cases.handleIncomingCall({ callerPhone: DEMO_REGISTERED_CALLER, presetId: preset.id, terminal: { operator: '112 Demo Dispatcher' } });
  running.caseId = call.case.id;
  const id = call.case.id;
  await sleep(delay);

  step(2, '💬 Dispatcher sends the zero-install pinpoint & triage link via OpenWA WhatsApp', { route: '/control-room' });
  await cases.sendTriageLink(id);
  await sleep(delay);

  step(3, '📍 Bystander opens link → browser GPS refines the coarse ELS dot to a pinpoint', { route: `/triage?caseId=${id}&demo=1` });
  cases.updateLocation(id, { lat: preset.lat, lng: preset.lng, accuracy: 9, source: 'BROWSER_GPS', label: preset.label });
  await sleep(delay);

  step(4, '🩸 Bystander taps CRITICAL head trauma + photo + voice note → midway rendezvous computed, Beat Police alerted', {
    route: `/triage?caseId=${id}&demo=1`,
  });
  await cases.submitTriage(id, {
    severity: 'CRITICAL_HEAD',
    traffic: 'heavy',
    transcript: 'Bike rider hit by a car near Kathipara flyover, he is unconscious, bleeding from the head, helmet cracked. Vehicle TN 09 AB 1234.',
    vehiclePlate: 'TN-09-AB-1234',
    lowBandwidth: true,
    payloadBytes: 612,
    photo: sampleScenePhotoDataUrl(preset.label, preset.lat, preset.lng),
    photoMeta: { mime: 'image/svg+xml', source: 'DEMO_SAMPLE' },
  });
  await sleep(delay);

  const c = cases.getCase(id);
  step(5, `🏥 Patient handed over at ${c.hospital?.shortName} → ER starts at T=0 (AMBER, no deposit)`, {
    route: `/hospital-er?hospitalId=${c.hospital?.id}&caseId=${id}`,
  });
  cases.markArrived(id);
  await sleep(delay);

  step(6, '🔐 Casualty Medical Officer break-glass unlocks insurance → family gets audit WhatsApp', {
    route: `/hospital-er?hospitalId=${c.hospital?.id}&caseId=${id}`,
  });
  await cases.breakGlass(id, { operator: 'Dr. Demo (CMO)', terminal: `${c.hospital?.shortName} ER Terminal` });
  await sleep(delay);

  const officer = cases.getCase(id).officer;
  step(7, `🚓 ${officer?.name || 'Beat officer'} replies "VERIFY ${id}" on WhatsApp → eDAR issued, cashless GREEN, verified NOK alert`, {
    route: `/police-edar?caseId=${id}`,
  });
  await cases.handleInboundEvent({
    event: 'message.received',
    timestamp: new Date().toISOString(),
    sessionId: process.env.OPENWA_SESSION_ID || 'rahat-setu-bot',
    idempotencyKey: `demo_${id}_${Date.now()}`,
    data: { from: `91${officer?.phone}@c.us`, body: `VERIFY ${id}`, type: 'text', fromMe: false },
  });
  await sleep(delay);

  step(8, '⏱️ Hour-36: 82% of package used → Ayushman Mitra continuity alert before Hour 49', {
    route: `/hospital-er?hospitalId=${c.hospital?.id}&caseId=${id}`,
    done: true,
  });
  await cases.simulateHour36(id);
}
