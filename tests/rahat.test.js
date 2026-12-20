import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

process.env.DB_PATH = ':memory:';
process.env.OPENWA_BASE_URL = '';
process.env.OPENWA_WEBHOOK_SECRET = '';

const { initDb, closeDb } = await import('../server/db.js');
const { formatChatId, verifyWebhookSignature, listOutbox, sendText } = await import('../server/services/openwaService.js');
const { planRoute } = await import('../server/services/routingEngine.js');
const { createApp } = await import('../server/index.js');
const cases = await import('../server/services/caseService.js');
const { LOCATION_PRESETS } = await import('../shared/domain.js');

const kathipara = () => {
  const p = LOCATION_PRESETS.find((x) => x.id === 'kathipara');
  return { lat: p.lat, lng: p.lng };
};

before(() => initDb(':memory:'));
after(() => closeDb());

test('pages allow an origin-only referrer on cross-origin map tile requests', async () => {
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await new Promise((resolve, reject) => {
      server.once('listening', resolve);
      server.once('error', reject);
    });
    const response = await fetch(`http://127.0.0.1:${server.address().port}/control-room`);
    assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
  } finally {
    await new Promise((resolve, reject) => server.close((err) => err ? reject(err) : resolve()));
  }
});

test('formatChatId normalises Indian numbers to OpenWA chat ids', () => {
  assert.equal(formatChatId('9840012345'), '919840012345@c.us');
  assert.equal(formatChatId('09840012345'), '919840012345@c.us');
  assert.equal(formatChatId('+91 98400-12345'), '919840012345@c.us');
  assert.equal(formatChatId('919840012345'), '919840012345@c.us');
  assert.equal(formatChatId('919840012345@c.us'), '919840012345@c.us');
  assert.throws(() => formatChatId('12345'));
  assert.throws(() => formatChatId(''));
});

test('outbound WhatsApp falls back to SIMULATED_OUTBOX when OpenWA is not configured', async () => {
  const r = await sendText('9840012345', 'hello from test', { role: 'TEST' });
  assert.equal(r.mode ?? r.deliveryMode, 'SIMULATED_OUTBOX');
  const row = listOutbox(5).find((m) => m.text === 'hello from test');
  assert.ok(row, 'message persisted to outbox');
  assert.equal(row.chatId ?? row.chat_id, '919840012345@c.us');
});

test('webhook HMAC signature is enforced when a secret is configured', () => {
  const body = Buffer.from(JSON.stringify({ event: 'message.received' }));
  process.env.OPENWA_WEBHOOK_SECRET = 's3cret';
  try {
    const sig = crypto.createHmac('sha256', 's3cret').update(body).digest('hex');
    assert.equal(verifyWebhookSignature(body, `sha256=${sig}`), true);
    assert.equal(verifyWebhookSignature(body, 'sha256=deadbeef'), false);
    assert.equal(verifyWebhookSignature(body, undefined), false);
  } finally {
    process.env.OPENWA_WEBHOOK_SECRET = '';
  }
  assert.equal(verifyWebhookSignature(body, undefined), true);
});

test('moderate injury routes directly to an empanelled, CT-capable hospital', () => {
  const hospitals = cases.listHospitals();
  const plan = planRoute({ scene: kathipara(), severity: 'MODERATE', traffic: 'normal', hospitals });
  assert.equal(plan.mode, 'DIRECT_TO_HOSPITAL');
  const chosen = hospitals.find((h) => h.id === plan.hospital.id);
  assert.ok(chosen.schemeEmpanelled, 'chosen hospital is cashless-empanelled');
  assert.ok(chosen.ctOperational, 'chosen hospital has a working CT');
  assert.ok(plan.excluded.length > 0, 'non-capable facilities were filtered out');
});

test('critical injury in heavy traffic produces a midway rendezvous that saves time', () => {
  const plan = planRoute({ scene: kathipara(), severity: 'CRITICAL_HEAD', traffic: 'heavy', hospitals: cases.listHospitals() });
  assert.equal(plan.mode, 'MIDWAY_RENDEZVOUS');
  assert.ok(plan.rendezvous && Number.isFinite(plan.rendezvous.lat));
  assert.ok(plan.savedMinutes > 0);
  assert.ok(plan.pickupMinutes < plan.ambulanceOnlyPickupMinutes);
});

test('catastrophic polytrauma prioritises a Level-1 Govt trauma centre within the Golden Hour', () => {
  const plan = planRoute({ scene: kathipara(), severity: 'CRITICAL_BLEED', polytrauma: true, traffic: 'normal', hospitals: cases.listHospitals() });
  assert.equal(plan.govtPriority, true);
  const chosen = cases.listHospitals().find((h) => h.id === plan.hospital.id);
  assert.equal(chosen.type, 'GOVT_TRAUMA_L1');
});

test('hospital capability toggles change routing eligibility', () => {
  const hospitals = cases.listHospitals();
  const first = planRoute({ scene: kathipara(), severity: 'MODERATE', hospitals });
  const degraded = hospitals.map((h) => (h.id === first.hospital.id ? { ...h, ctOperational: false } : h));
  const second = planRoute({ scene: kathipara(), severity: 'MODERATE', hospitals: degraded });
  assert.notEqual(second.hospital.id, first.hospital.id);
});

test('112 call → triage → WhatsApp "VERIFY" reply issues eDAR and flips cashless GREEN', async () => {
  const call = await cases.handleIncomingCall({ callerPhone: '9840012345', presetId: 'kathipara', terminal: { operator: 'Test', terminal: 'TEST' } });
  assert.equal(call.matched, true);
  assert.equal(call.profile.bloodGroup, 'B+');
  const id = call.case.id;

  const { lat, lng } = kathipara();
  cases.updateLocation(id, { lat, lng, accuracy: 8 });
  await cases.submitTriage(id, { severity: 'CRITICAL_HEAD', traffic: 'heavy', transcript: 'unconscious head injury' });
  const triaged = cases.getCase(id);
  assert.equal(triaged.status, 'TRIAGED');
  assert.ok(triaged.officer, 'beat officer assigned');

  cases.markArrived(id);
  assert.equal(cases.getCase(id).cashless.status, 'AMBER', 'stabilisation starts at T=0 without deposit');

  const policeMsgs = listOutbox(100).filter((m) => m.caseId === id && /police-edar\?caseId=/.test(m.text || ''));
  assert.ok(policeMsgs.length > 0, 'police deep link dispatched on WhatsApp');

  const rogue = await cases.handleInboundEvent({ event: 'message.received', idempotencyKey: 'k-rogue', data: { from: '919000000001@c.us', body: `VERIFY ${id}` } });
  assert.equal(rogue.handled, false);
  assert.equal(cases.getCase(id).cashless.status, 'AMBER');

  const officerPhone = triaged.officer.phone;
  const ok = await cases.handleInboundEvent({ event: 'message.received', idempotencyKey: 'k-ok', data: { from: formatChatId(officerPhone), body: `verify ${id}` } });
  assert.equal(ok.handled, true);
  assert.match(ok.token, /^eDAR-2026-\d{4}$/);
  const verified = cases.getCase(id);
  assert.equal(verified.cashless.status, 'GREEN');
  assert.equal(verified.edar.token, ok.token);

  const dup = await cases.handleInboundEvent({ event: 'message.received', idempotencyKey: 'k-ok', data: { from: formatChatId(officerPhone), body: `verify ${id}` } });
  assert.equal(dup.handled, false, 'duplicate webhook deliveries are ignored');
});
