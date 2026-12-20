// Case lifecycle orchestration: 112 call → triage link → pinpoint → triage/routing → police → eDAR → cashless → continuity.
import crypto from 'node:crypto';
import { getDb, nowIso, nextCounter, phoneKey, insertCitizen } from '../db.js';
import { emit } from '../realtime.js';
import { appBaseUrl } from '../config.js';
import * as wa from './openwaService.js';
import { planRoute, nearestOfficer, haversineKm } from './routingEngine.js';
import { extractKeywords, normalizePlate, plateKey, schemeForState, SEVERITIES, formatINR, LOCATION_PRESETS } from '../../shared/domain.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const EDAR_YEAR = 2026;
const mapsLink = (lat, lng) => `https://maps.google.com/?q=${Number(lat).toFixed(6)},${Number(lng).toFixed(6)}`;
const safeJson = (s, fallback) => {
  try {
    return s ? JSON.parse(s) : fallback;
  } catch {
    return fallback;
  }
};
const fmtTime = (iso) =>
  new Date(iso || Date.now()).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', day: '2-digit', month: 'short' });

// ------------------------------------------------------------------ mappers

export function hospitalOut(r) {
  if (!r) return null;
  const scheme = schemeForState(r.state);
  return {
    id: r.id,
    code: r.code,
    name: r.name,
    shortName: r.short_name,
    city: r.city,
    state: r.state,
    type: r.type,
    lat: r.lat,
    lng: r.lng,
    address: r.address,
    casualtyPhone: r.casualty_phone,
    mitraName: r.mitra_name,
    mitraPhone: r.mitra_phone,
    schemeName: scheme.scheme,
    schemeLabel: scheme.label,
    schemeEmpanelled: !!r.scheme_empanelled,
    ctOperational: !!r.ct_operational,
    icuBedsFree: r.icu_beds_free,
    bloodBankActive: !!r.blood_bank_active,
    neuroOrthoOnDuty: !!r.neuro_ortho_on_duty,
    ambulancesAvailable: r.ambulances_available,
    updatedAt: r.updated_at,
  };
}

export function officerOut(r) {
  return r ? { id: r.id, name: r.name, rank: r.rank, station: r.station, city: r.city, phone: r.phone, lat: r.lat, lng: r.lng } : null;
}

export function institutionOut(r) {
  return r
    ? { id: r.id, code: r.code, name: r.name, type: r.type, city: r.city, sosDeskName: r.sos_desk_name, sosDeskPhone: r.sos_desk_phone, keywords: safeJson(r.keywords, []) }
    : null;
}

const mask = (s) => (s ? `${s.slice(0, 4)}${'•'.repeat(Math.max(3, s.length - 7))}${s.slice(-3)}` : null);

export function citizenPublic(r) {
  if (!r) return null;
  const inst = r.institution_id ? institutionOut(getDb().prepare('SELECT * FROM institutions WHERE id = ?').get(r.institution_id)) : null;
  return {
    rahatId: r.rahat_id,
    name: r.name,
    phone: r.phone,
    bloodGroup: r.blood_group,
    allergies: r.allergies,
    vehiclePlate: r.vehicle_plate,
    nok: [
      r.nok1_phone && { name: r.nok1_name, relation: r.nok1_relation, phone: r.nok1_phone },
      r.nok2_phone && { name: r.nok2_name, relation: r.nok2_relation, phone: r.nok2_phone },
    ].filter(Boolean),
    institution: inst ? { name: inst.name, type: inst.type, sosDeskName: inst.sosDeskName, sosDeskPhone: inst.sosDeskPhone } : null,
    memberId: r.member_id,
    enrollmentChannel: r.enrollment_channel,
    insuranceOnFile: Boolean(r.insurance_id),
    insuranceMasked: mask(r.insurance_id),
  };
}

export function citizenProtected(r) {
  return r ? { insuranceScheme: r.insurance_scheme, insuranceId: r.insurance_id, tpaName: r.tpa_name, motorPolicy: r.motor_policy } : null;
}

export function qrPayloadFor(r) {
  const pub = citizenPublic(r);
  return {
    v: 1,
    rid: pub.rahatId,
    n: pub.name,
    bg: pub.bloodGroup,
    al: pub.allergies || 'None',
    vp: pub.vehiclePlate || '',
    nok: pub.nok.map((n) => n.phone),
    ...(pub.institution ? { sos: pub.institution.sosDeskPhone, org: pub.institution.name } : {}),
  };
}

// ------------------------------------------------------------------ lookups

const db = () => getDb();
export const listHospitals = () => db().prepare('SELECT * FROM hospitals ORDER BY city, id').all().map(hospitalOut);
export const getHospital = (id) => hospitalOut(db().prepare('SELECT * FROM hospitals WHERE id = ?').get(id));
export const listOfficers = () => db().prepare('SELECT * FROM police_officers ORDER BY city, id').all().map(officerOut);
export const listInstitutions = () => db().prepare('SELECT * FROM institutions ORDER BY type, name').all().map(institutionOut);

function citizenRowById(id) {
  return id ? db().prepare('SELECT * FROM citizens WHERE id = ?').get(id) : null;
}

export function findCitizen(query) {
  const q = String(query || '').trim();
  if (!q) return null;
  const d = db();
  const byRid = d.prepare('SELECT * FROM citizens WHERE upper(rahat_id) = upper(?)').get(q);
  if (byRid) return byRid;
  const pk = plateKey(q);
  if (pk) {
    const byPlate = d.prepare('SELECT * FROM citizens WHERE plate_key = ?').get(pk);
    if (byPlate) return byPlate;
  }
  const digits = q.replace(/\D/g, '');
  if (digits.length >= 10) return d.prepare('SELECT * FROM citizens WHERE phone_key = ? ORDER BY id DESC').get(phoneKey(digits)) || null;
  return null;
}

function caseRow(id) {
  const r = db().prepare('SELECT * FROM cases WHERE id = ?').get(id);
  if (!r) throw new HttpError(404, `Case ${id} not found`);
  return r;
}

function cashlessView(r, hospital) {
  const scheme = hospital ? schemeForState(hospital.state) : null;
  const empanelled = hospital ? hospital.schemeEmpanelled || hospital.type === 'GOVT_TRAUMA_L1' : false;
  const labels = {
    NONE: 'Pre-arrival — cashless lane reserved',
    AMBER: 'Stabilization Only — Awaiting Police eDAR Copy',
    GREEN: scheme ? `${scheme.label} Full Cashless Authorized` : 'Full Cashless Authorized',
    NOT_ELIGIBLE: 'Hospital not empanelled — stabilise & transfer',
  };
  const status = !empanelled && r.cashless_status !== 'NONE' ? 'NOT_ELIGIBLE' : r.cashless_status;
  const cap = r.package_cap || scheme?.cap || 0;
  return {
    status,
    label: labels[status] || status,
    scheme: r.package_scheme || scheme?.scheme || null,
    schemeFull: scheme?.full || null,
    cap,
    capLabel: formatINR(cap),
    usedPct: r.package_used_pct,
    usedAmount: Math.round((cap * r.package_used_pct) / 100),
    hour36AlertAt: r.hour36_alert_at,
    continuityActions: safeJson(r.continuity_actions, []),
  };
}

export function getCase(id) {
  const r = caseRow(id);
  const hospital = r.hospital_id ? getHospital(r.hospital_id) : null;
  const citizen = citizenPublic(citizenRowById(r.citizen_id));
  const officer = officerOut(r.police_officer_id ? db().prepare('SELECT * FROM police_officers WHERE id = ?').get(r.police_officer_id) : null);
  const events = db().prepare('SELECT type, message, created_at AS at FROM case_events WHERE case_id = ? ORDER BY id DESC LIMIT 40').all(id);
  const plan = safeJson(r.route_plan, null);
  const etaAt = r.routed_at && r.eta_minutes != null ? new Date(new Date(r.routed_at).getTime() + r.eta_minutes * 60000).toISOString() : null;
  return {
    id: r.id,
    source: r.source,
    status: r.status,
    callerPhone: r.caller_phone,
    citizen,
    coarse: r.coarse_lat != null ? { lat: r.coarse_lat, lng: r.coarse_lng, accuracyM: r.coarse_accuracy_m } : null,
    pinpoint: r.lat != null ? { lat: r.lat, lng: r.lng, accuracyM: r.accuracy_m, source: r.location_source, label: r.location_label, at: r.location_updated_at } : null,
    severity: r.severity,
    severityLabel: r.severity ? SEVERITIES[r.severity]?.label : null,
    severityLevel: r.severity ? SEVERITIES[r.severity]?.level : null,
    polytrauma: !!r.polytrauma,
    traffic: r.traffic,
    voiceTranscript: r.voice_transcript,
    keywords: safeJson(r.keywords, null),
    vehiclePlate: r.vehicle_plate || citizen?.vehiclePlate || null,
    lowBandwidth: !!r.low_bandwidth,
    payloadBytes: r.payload_bytes,
    hasPhoto: Boolean(r.photo_data),
    photoUrl: r.photo_data ? `/api/cases/${r.id}/photo?v=${encodeURIComponent(r.updated_at)}` : null,
    photoMeta: safeJson(r.photo_meta, null),
    hospital,
    plan,
    ambulanceStatus: r.ambulance_status,
    etaMinutes: r.eta_minutes,
    etaAt,
    routedAt: r.routed_at,
    rahveerPassId: r.rahveer_pass_id,
    officer,
    policeNotifiedAt: r.police_notified_at,
    edar: r.edar_token ? { token: r.edar_token, verifiedAt: r.edar_verified_at, via: r.edar_verified_via } : null,
    cashless: cashlessView(r, hospital),
    arrivedAt: r.arrived_at,
    triageLinkSentAt: r.triage_link_sent_at,
    triagedAt: r.triaged_at,
    triageUrl: `${appBaseUrl()}/triage?caseId=${r.id}`,
    policeUrl: `${appBaseUrl()}/police-edar?caseId=${r.id}`,
    events,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export function listCases(limit = 60) {
  return db()
    .prepare('SELECT id FROM cases ORDER BY created_at DESC LIMIT ?')
    .all(limit)
    .map((r) => getCase(r.id));
}

// ------------------------------------------------------------------ mutation helpers

function updateCase(id, fields) {
  const keys = Object.keys(fields);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = @${k}`).join(', ');
  db().prepare(`UPDATE cases SET ${sets}, updated_at = @__now WHERE id = @__id`).run({ ...fields, __now: nowIso(), __id: id });
}

function logEvent(caseId, type, message) {
  db().prepare('INSERT INTO case_events (case_id, type, message, created_at) VALUES (?, ?, ?, ?)').run(caseId, type, message, nowIso());
}

function audit({ caseId = null, citizenId = null, action, actor, terminal, details }) {
  const row = { case_id: caseId, citizen_id: citizenId, action, actor: actor || null, terminal: terminal || null, details: details ? JSON.stringify(details) : null, created_at: nowIso() };
  db()
    .prepare('INSERT INTO audit_log (case_id, citizen_id, action, actor, terminal, details, created_at) VALUES (@case_id, @citizen_id, @action, @actor, @terminal, @details, @created_at)')
    .run(row);
  emit('audit:new', { caseId, action, actor, terminal, at: row.created_at });
}

export function listAudit(limit = 100) {
  return db()
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT ?')
    .all(limit)
    .map((r) => ({ id: r.id, caseId: r.case_id, action: r.action, actor: r.actor, terminal: r.terminal, details: safeJson(r.details, null), at: r.created_at }));
}

function broadcast(id) {
  const c = getCase(id);
  emit('case:updated', c);
  return c;
}

function broadcastHospital(id) {
  const h = getHospital(id);
  emit('hospital:updated', h);
  return h;
}

const validCoord = (lat, lng) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

// ------------------------------------------------------------------ 112 call & case creation

export function createCase({ source = 'BYSTANDER', callerPhone = null, citizenId = null, coarse = null, label = null }) {
  const id = `CASE-${nextCounter('case', 1001)}`;
  const now = nowIso();
  db()
    .prepare(
      `INSERT INTO cases (id, source, status, caller_phone, citizen_id, coarse_lat, coarse_lng, coarse_accuracy_m, location_label, created_at, updated_at)
       VALUES (?, ?, 'NEW', ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(id, source, callerPhone, citizenId, coarse?.lat ?? null, coarse?.lng ?? null, coarse?.accuracyM ?? null, label, now, now);
  logEvent(id, 'CREATED', `Case opened via ${source.replace(/_/g, ' ')}${callerPhone ? ` (caller ${callerPhone})` : ''}`);
  return broadcast(id);
}

/** Simulates Android ELS: a coarse fix (≈300–900 m error) around the chosen cell sector. */
export function simulateElsFix(presetId = 'kathipara') {
  const p = LOCATION_PRESETS.find((x) => x.id === presetId) || LOCATION_PRESETS[0];
  const angle = Math.random() * Math.PI * 2;
  const meters = 350 + Math.random() * 450;
  const dLat = (meters * Math.cos(angle)) / 111320;
  const dLng = (meters * Math.sin(angle)) / (111320 * Math.cos((p.lat * Math.PI) / 180));
  return { lat: p.lat + dLat, lng: p.lng + dLng, accuracyM: Math.round(meters * 1.6), label: `ELS cell sector near ${p.short}`, preset: p };
}

export async function handleIncomingCall({ callerPhone, presetId, terminal }) {
  const digits = String(callerPhone || '').replace(/\D/g, '');
  if (digits.length < 10) throw new HttpError(400, 'A valid 10-digit caller phone number is required');
  const row = db().prepare('SELECT * FROM citizens WHERE phone_key = ? ORDER BY id DESC').get(phoneKey(digits));
  const els = simulateElsFix(presetId);
  const created = createCase({
    source: '112_CALL',
    callerPhone: digits.slice(-10),
    citizenId: row?.id ?? null,
    coarse: { lat: els.lat, lng: els.lng, accuracyM: els.accuracyM },
    label: els.label,
  });
  updateCase(created.id, { traffic: els.preset.traffic });
  let protectedProfile = null;
  if (row) {
    logEvent(created.id, 'PROFILE_MATCHED', `112 caller auto-identified as registered Rahat-Pass holder ${row.name} (${row.rahat_id})`);
    protectedProfile = citizenProtected(row);
    await breakGlassNotify(row, created.id, { operator: terminal?.operator || '112 Dispatcher', terminal: '112 Control Room Terminal', reason: 'Incoming 112 call auto-identification' });
  } else {
    logEvent(created.id, 'UNREGISTERED_CALLER', 'Caller not found in Rahat-Pass registry — bystander flow; identity discovery via QR/plate/OCR');
  }
  const c = broadcast(created.id);
  return { case: c, matched: Boolean(row), profile: c.citizen, protectedProfile, els: { lat: els.lat, lng: els.lng, accuracyM: els.accuracyM, label: els.label } };
}

export async function sendTriageLink(id, phoneOverride) {
  const r = caseRow(id);
  const phone = phoneOverride || r.caller_phone;
  if (!phone) throw new HttpError(400, 'No caller phone on this case — provide a phone number');
  const url = `${appBaseUrl()}/triage?caseId=${id}`;
  const text =
    `🚨 *112 RAHAT-Setu — Emergency Response*\n` +
    `Case *${id}*. Tap this secure link to share your *exact location* and the victim's injuries with the ambulance team (no app needed):\n\n${url}\n\n` +
    `• Switch on hazard lights & stay off the carriageway\n• Do NOT remove the helmet of an unconscious rider\n• You are protected under the Good Samaritan law (Sec. 134A MV Act)\n— 112 / 108 Control Room`;
  const msg = await wa.sendText(phone, text, { caseId: id, role: 'BYSTANDER_CALLER', name: 'Caller / Bystander' });
  updateCase(id, { status: r.status === 'NEW' ? 'LINK_SENT' : r.status, triage_link_sent_at: nowIso() });
  logEvent(id, 'TRIAGE_LINK_SENT', `Zero-install triage link sent via WhatsApp to ${phone} (${msg.deliveryMode})`);
  return { case: broadcast(id), message: msg };
}

// ------------------------------------------------------------------ bystander scene

export function updateLocation(id, { lat, lng, accuracy, source = 'BROWSER_GPS', label = null }) {
  lat = Number(lat);
  lng = Number(lng);
  if (!validCoord(lat, lng)) throw new HttpError(400, 'Valid latitude/longitude are required');
  const r = caseRow(id);
  updateCase(id, {
    lat,
    lng,
    accuracy_m: Number.isFinite(Number(accuracy)) ? Math.round(Number(accuracy)) : null,
    location_source: source,
    location_label: label || r.location_label,
    location_updated_at: nowIso(),
    status: ['NEW', 'LINK_SENT'].includes(r.status) ? 'PINPOINTED' : r.status,
  });
  const refine = r.coarse_lat != null ? ` — refined from ELS ±${Math.round(r.coarse_accuracy_m)} m (offset ${Math.round(haversineKm({ lat: r.coarse_lat, lng: r.coarse_lng }, { lat, lng }) * 1000)} m)` : '';
  logEvent(id, 'PINPOINT', `Pinpoint location received from ${source.replace(/_/g, ' ')} (±${Math.round(Number(accuracy) || 0)} m)${refine}`);
  const c = broadcast(id);
  emit('case:pinpoint', { caseId: id, lat, lng, accuracyM: c.pinpoint.accuracyM });
  return c;
}

export function linkCitizen(id, query) {
  caseRow(id);
  const row = findCitizen(query);
  if (!row) throw new HttpError(404, 'No Rahat-Pass found for that ID / plate / phone');
  updateCase(id, { citizen_id: row.id, vehicle_plate: row.vehicle_plate });
  logEvent(id, 'VICTIM_IDENTIFIED', `Victim identified as ${row.name} (${row.rahat_id}) via ${String(query).toUpperCase().startsWith('RHT') ? 'Rahat-Pass QR/ID' : 'plate/phone lookup'}`);
  return broadcast(id);
}

export function attachPhoto(id, dataUrl, meta = {}) {
  caseRow(id);
  const m = String(dataUrl || '').match(/^data:(image\/(?:jpeg|png|webp|svg\+xml));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) throw new HttpError(400, 'Photo must be a base64 data URL (jpeg/png/webp)');
  const bytes = Math.round((m[2].length * 3) / 4);
  if (bytes > 4 * 1024 * 1024) throw new HttpError(413, 'Photo too large (max 4 MB)');
  updateCase(id, { photo_data: dataUrl, photo_mime: m[1], photo_meta: JSON.stringify({ ...meta, bytes, receivedAt: nowIso() }) });
  logEvent(id, 'PHOTO', `Geo-tagged scene photo received (${Math.round(bytes / 1024)} KB${meta.deferred ? ', async after low-bandwidth packet' : ''})`);
  return broadcast(id);
}

export function getPhoto(id) {
  const r = caseRow(id);
  if (!r.photo_data) throw new HttpError(404, 'No photo for this case');
  const [, b64] = r.photo_data.split(',');
  return { mime: r.photo_mime, buffer: Buffer.from(b64, 'base64') };
}

export async function submitTriage(id, body) {
  const r = caseRow(id);
  const severity = body.severity;
  if (!SEVERITIES[severity]) throw new HttpError(400, 'Select an injury severity');
  let lat = Number(body.lat ?? r.lat);
  let lng = Number(body.lng ?? r.lng);
  if (!validCoord(lat, lng) && r.coarse_lat != null) {
    lat = r.coarse_lat;
    lng = r.coarse_lng;
  }
  if (!validCoord(lat, lng)) throw new HttpError(400, 'Scene location unknown — allow GPS or pick a preset location');
  if (body.lat != null && (r.lat == null || Math.abs(r.lat - lat) > 1e-6 || Math.abs(r.lng - lng) > 1e-6)) {
    updateLocation(id, { lat, lng, accuracy: body.accuracy, source: body.locationSource || 'TRIAGE_FORM', label: body.locationLabel });
  }

  const transcript = String(body.transcript || r.voice_transcript || '').slice(0, 2000);
  const keywords = extractKeywords(transcript);
  const plate = normalizePlate(body.vehiclePlate) || keywords.plate || r.vehicle_plate || null;
  if (plate && !r.citizen_id) {
    const owner = db().prepare('SELECT * FROM citizens WHERE plate_key = ?').get(plateKey(plate));
    if (owner) {
      updateCase(id, { citizen_id: owner.id });
      logEvent(id, 'VICTIM_IDENTIFIED', `Vehicle ${plate} matched Rahat-Pass holder ${owner.name}`);
    }
  }
  const polytrauma = Boolean(body.polytrauma) || (SEVERITIES[severity].level === 'CRITICAL' && keywords.polytraumaHint);
  const traffic = ['normal', 'heavy', 'rural'].includes(body.traffic) ? body.traffic : r.traffic || 'normal';
  const elapsedMin = Math.max(0, (Date.now() - new Date(r.created_at).getTime()) / 60000);
  const plan = planRoute({ scene: { lat, lng }, severity, polytrauma, traffic, hospitals: listHospitals(), elapsedMin });

  const fields = {
    severity,
    polytrauma: polytrauma ? 1 : 0,
    traffic,
    voice_transcript: transcript || null,
    keywords: JSON.stringify(keywords),
    vehicle_plate: plate,
    low_bandwidth: body.lowBandwidth ? 1 : 0,
    payload_bytes: Number(body.payloadBytes) || null,
    route_plan: JSON.stringify(plan),
    hospital_id: plan.hospital?.id ?? null,
    eta_minutes: plan.totalEtaMinutes ?? null,
    routed_at: nowIso(),
    triaged_at: r.triaged_at || nowIso(),
    status: 'TRIAGED',
  };
  if (plan.mode === 'MIDWAY_RENDEZVOUS' || plan.transport === 'BYSTANDER_VEHICLE') {
    fields.rahveer_pass_id = r.rahveer_pass_id || `RV-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
  }
  if (plan.ambulanceBase) {
    fields.ambulance_hospital_id = plan.ambulanceBase.id;
    fields.ambulance_status = plan.mode === 'MIDWAY_RENDEZVOUS' ? 'EN_ROUTE_TO_RENDEZVOUS' : 'EN_ROUTE_TO_SCENE';
  }
  updateCase(id, fields);
  if (plan.ambulanceBase && !r.ambulance_hospital_id) {
    db().prepare('UPDATE hospitals SET ambulances_available = MAX(0, ambulances_available - 1), updated_at = ? WHERE id = ?').run(nowIso(), plan.ambulanceBase.id);
    broadcastHospital(plan.ambulanceBase.id);
  }
  logEvent(
    id,
    'TRIAGED',
    `${SEVERITIES[severity].label}${polytrauma ? ' + polytrauma' : ''} → ${plan.mode.replace(/_/g, ' ')} to ${plan.hospital?.shortName || 'n/a'} (ETA ${plan.totalEtaMinutes ?? '?'} min)` +
      (body.lowBandwidth ? ` · low-bandwidth packet ${body.payloadBytes || '?'} B` : ''),
  );

  if (body.photo) attachPhoto(id, body.photo, { ...(body.photoMeta || {}), deferred: false });

  await notifyAfterTriage(id);
  return broadcast(id);
}

async function notifyAfterTriage(id) {
  const c = getCase(id);
  const point = c.pinpoint || c.coarse;
  const tasks = [];

  // 1) Nearest jurisdictional beat officer: crash summary + verification deep link + location pin.
  const officer = nearestOfficer(point, listOfficers());
  if (officer && !c.policeNotifiedAt) {
    updateCase(id, { police_officer_id: officer.id, police_notified_at: nowIso() });
    const text =
      `🚓 *Beat Alert — Road Crash ${id}*\n` +
      `Severity: *${c.severityLabel}*${c.polytrauma ? ' (polytrauma)' : ''}\n` +
      `Location: ${point.lat.toFixed(5)}, ${point.lng.toFixed(5)}${c.pinpoint?.label ? ` — ${c.pinpoint.label}` : ''}\n` +
      `Map: ${mapsLink(point.lat, point.lng)}\n` +
      `Vehicle: ${c.vehiclePlate || 'not captured'}\n` +
      (c.voiceTranscript ? `Bystander: "${c.voiceTranscript.slice(0, 180)}"\n` : '') +
      `Hospital: ${c.hospital?.name || 'routing…'} (ETA ${c.etaMinutes ?? '?'} min)\n\n` +
      `✅ 1-tap verify & issue digital eDAR:\n${c.policeUrl}\n\nOr reply: *VERIFY ${id}*`;
    tasks.push(wa.sendText(officer.phone, text, { caseId: id, role: 'BEAT_POLICE', name: officer.name }));
    tasks.push(wa.sendLocation(officer.phone, point.lat, point.lng, `Crash ${id}`, { caseId: id, role: 'BEAT_POLICE', name: officer.name }));
    if (c.hasPhoto && /jpeg|png/.test(c.photoMeta?.mime || 'image/jpeg')) {
      tasks.push(wa.sendImage(officer.phone, `${appBaseUrl()}/api/cases/${id}/photo`, `Scene photo — ${id}`, { caseId: id, role: 'BEAT_POLICE', name: officer.name }));
    }
    logEvent(id, 'POLICE_NOTIFIED', `Beat officer ${officer.name} (${officer.station}, ${officer.distanceKm} km) notified with eDAR verification link`);
  }

  // 2) Destination casualty desk pre-alert.
  if (c.hospital?.casualtyPhone) {
    const p = c.citizen;
    const text =
      `🏥 *Pre-Arrival Trauma Token ${id}* → ${c.hospital.shortName}\n` +
      `${c.severityLabel}${c.polytrauma ? ' + POLYTRAUMA' : ''} · ETA ${c.etaMinutes} min via ${c.plan?.mode?.replace(/_/g, ' ')}\n` +
      (p ? `Patient: ${p.name} · Blood ${p.bloodGroup} · Allergies: ${p.allergies || 'None'}\n` : 'Patient: unidentified — use Snap-Any-Clue OCR on arrival\n') +
      `Cashless: AMBER (stabilise from T=0, no deposit) until eDAR.\nDashboard: ${appBaseUrl()}/hospital-er?hospitalId=${c.hospital.id}&caseId=${id}`;
    tasks.push(wa.sendText(c.hospital.casualtyPhone, text, { caseId: id, role: 'HOSPITAL_CASUALTY', name: c.hospital.shortName }));
  }

  // 3) Rah-Veer pass + rendezvous pin back to the bystander.
  if (c.callerPhone && c.plan?.rendezvous) {
    tasks.push(
      wa.sendLocation(c.callerPhone, c.plan.rendezvous.lat, c.plan.rendezvous.lng, `Meet 108 ALS ambulance here — ${id}`, {
        caseId: id,
        role: 'BYSTANDER_CALLER',
        name: 'Rah-Veer bystander',
        address: `Rah-Veer pass ${c.rahveerPassId} · pickup in ~${c.plan.pickupMinutes} min`,
      }),
    );
  }
  await Promise.all(tasks);
}

// ------------------------------------------------------------------ dispatcher & hospital actions

export function assignAmbulance(id, hospitalId) {
  caseRow(id);
  const h = getHospital(hospitalId);
  if (!h) throw new HttpError(404, 'Ambulance base not found');
  if (h.ambulancesAvailable < 1) throw new HttpError(409, `${h.shortName} has no free 108 ambulance`);
  db().prepare('UPDATE hospitals SET ambulances_available = ambulances_available - 1, updated_at = ? WHERE id = ?').run(nowIso(), h.id);
  updateCase(id, { ambulance_hospital_id: h.id, ambulance_status: 'DISPATCHED_BY_112' });
  logEvent(id, 'AMBULANCE_ASSIGNED', `112 dispatcher assigned 108 ALS ambulance from ${h.shortName}`);
  broadcastHospital(h.id);
  return broadcast(id);
}

export function markArrived(id) {
  const r = caseRow(id);
  if (!r.hospital_id) throw new HttpError(409, 'Case has no destination hospital yet');
  const h = getHospital(r.hospital_id);
  const scheme = schemeForState(h.state);
  const next = r.edar_token ? 'GREEN' : 'AMBER';
  updateCase(id, {
    status: 'ARRIVED',
    arrived_at: r.arrived_at || nowIso(),
    ambulance_status: r.ambulance_hospital_id ? 'HANDED_OVER' : r.ambulance_status,
    cashless_status: next,
    package_scheme: scheme.scheme,
    package_cap: scheme.cap,
    package_used_pct: r.package_used_pct || 4,
  });
  logEvent(id, 'ARRIVED', `Patient arrived at ${h.shortName}. T=0 stabilisation started — ${next === 'GREEN' ? 'cashless already authorised' : 'no deposit demanded, awaiting eDAR'}`);
  return broadcast(id);
}

async function breakGlassNotify(row, caseId, { operator, terminal, reason }) {
  audit({ caseId, citizenId: row.id, action: 'BREAK_GLASS_UNLOCK', actor: operator, terminal, details: { reason, fields: ['insurance_scheme', 'insurance_id', 'tpa_name'] } });
  logEvent(caseId, 'BREAK_GLASS', `Protected insurance profile unlocked by ${operator} @ ${terminal} — NOK audit alert sent`);
  const text =
    `🔐 *RAHAT-Setu Break-Glass Audit*\n${row.name}'s protected health-insurance record was accessed by *${operator}* at *${terminal}* on ${fmtTime()} for emergency care (Case ${caseId}).\n` +
    `Reason: ${reason}.\nIf this is unexpected, call 112. Reference: ${caseId}`;
  const sends = [];
  for (const [phone, name] of [
    [row.nok1_phone, row.nok1_name],
    [row.nok2_phone, row.nok2_name],
  ]) {
    if (phone) sends.push(wa.sendText(phone, text, { caseId, role: 'NEXT_OF_KIN', name }));
  }
  await Promise.all(sends);
}

export async function breakGlass(id, { operator, terminal }) {
  const r = caseRow(id);
  const row = citizenRowById(r.citizen_id);
  if (!row) throw new HttpError(404, 'No registered citizen linked to this case — identify via QR, plate or OCR first');
  await breakGlassNotify(row, id, { operator: operator || 'Casualty Medical Officer', terminal: terminal || 'Hospital ER Terminal', reason: 'Cashless pre-authorisation at Casualty Desk' });
  return { case: broadcast(id), protectedProfile: citizenProtected(row) };
}

function nextEdarToken() {
  return `eDAR-${EDAR_YEAR}-${String(nextCounter('edar', 4101)).padStart(4, '0')}`;
}

export async function verifyEdar(id, { officerId, via = 'POLICE_TERMINAL' } = {}) {
  const r = caseRow(id);
  if (r.edar_token) return { case: getCase(id), alreadyVerified: true };
  let officer = officerId ? officerOut(db().prepare('SELECT * FROM police_officers WHERE id = ?').get(officerId)) : null;
  if (!officer && r.police_officer_id) officer = officerOut(db().prepare('SELECT * FROM police_officers WHERE id = ?').get(r.police_officer_id));
  if (!officer) {
    const point = r.lat != null ? { lat: r.lat, lng: r.lng } : r.coarse_lat != null ? { lat: r.coarse_lat, lng: r.coarse_lng } : null;
    if (point) officer = nearestOfficer(point, listOfficers());
  }
  if (!officer) throw new HttpError(400, 'Verifying officer is required');

  const token = nextEdarToken();
  const h = r.hospital_id ? getHospital(r.hospital_id) : null;
  const scheme = h ? schemeForState(h.state) : null;
  updateCase(id, {
    edar_token: token,
    edar_verified_at: nowIso(),
    edar_verified_via: via,
    police_officer_id: officer.id,
    cashless_status: 'GREEN',
    package_scheme: scheme?.scheme ?? r.package_scheme,
    package_cap: scheme?.cap ?? r.package_cap,
  });
  logEvent(id, 'EDAR_VERIFIED', `${officer.name} verified road accident via ${via.replace(/_/g, ' ')} → ${token}. Cashless ${scheme ? scheme.label : ''} authorised`);
  audit({ caseId: id, citizenId: r.citizen_id, action: 'EDAR_ISSUED', actor: officer.name, terminal: via, details: { token } });

  const row = citizenRowById(r.citizen_id);
  if (row && h) {
    const lines =
      `✅ *VERIFIED by ${h.state === 'TN' ? 'Tamil Nadu' : 'Odisha'} Police — RAHAT-Setu*\n` +
      `${row.name} met with a road accident and is receiving emergency care at *${h.name}*.\n\n` +
      `💳 Treatment is *CASHLESS* under ${scheme.full} (${scheme.label}). *Do not pay anyone* for admission.\n` +
      `📞 Casualty Desk: ${h.casualtyPhone}\n📍 ${mapsLink(h.lat, h.lng)}\n🧾 Official eDAR Token: *${token}*\n\n` +
      `⚠️ Anti-scam: police & hospital will NEVER ask for UPI/OTP transfers. Quote ${token} at the Casualty Desk to verify.`;
    const sends = [];
    for (const [phone, name] of [
      [row.nok1_phone, row.nok1_name],
      [row.nok2_phone, row.nok2_name],
    ]) {
      if (!phone) continue;
      sends.push(wa.sendText(phone, lines, { caseId: id, role: 'NEXT_OF_KIN', name }));
      sends.push(wa.sendLocation(phone, h.lat, h.lng, h.name, { caseId: id, role: 'NEXT_OF_KIN', name, address: h.address }));
    }
    await Promise.all(sends);
    logEvent(id, 'NOK_ALERTED', `Verified anti-scam WhatsApp alert sent to ${sends.length / 2} next-of-kin`);
  } else {
    logEvent(id, 'NOK_PENDING', 'Victim unidentified — NOK alert pending (use QR / plate / Snap-Any-Clue OCR)');
  }
  if (h?.casualtyPhone) {
    await wa.sendText(h.casualtyPhone, `🟢 ${id}: eDAR ${token} issued by ${officer.name}. Cashless ${scheme.label} AUTHORISED — proceed with full package.`, {
      caseId: id,
      role: 'HOSPITAL_CASUALTY',
      name: h.shortName,
    });
  }
  return { case: broadcast(id), token };
}

export async function simulateHour36(id) {
  const r = caseRow(id);
  if (!r.hospital_id) throw new HttpError(409, 'Case has no admitting hospital');
  if (!r.arrived_at) markArrived(id);
  const h = getHospital(r.hospital_id);
  const scheme = schemeForState(h.state);
  updateCase(id, { package_used_pct: 82, hour36_alert_at: nowIso(), package_cap: scheme.cap, package_scheme: scheme.scheme });
  logEvent(id, 'HOUR36_ALERT', `Hour-36 burn-rate alert: 82% of ${scheme.label} used (${formatINR(scheme.cap * 0.82)}). Continuity plan required before Hour 49`);
  const row = citizenRowById(r.citizen_id);
  const tasks = [];
  if (h.mitraPhone) {
    tasks.push(
      wa.sendText(
        h.mitraPhone,
        `⏱️ *Hour-36 Continuity Alert — ${id}*\n${row ? row.name : 'Unidentified patient'} has used *82%* of the ${scheme.label} trauma package.\n` +
          `Action before Hour 49:\n1) Verify ₹5L AB PM-JAY / CMCHIS (family OTP or ICU biometric waiver)\n2) Initiate ABHA/NHCX private TPA pre-auth\n3) Or schedule stabilised Govt transfer.\n` +
          `${appBaseUrl()}/hospital-er?hospitalId=${h.id}&caseId=${id}`,
        { caseId: id, role: 'AYUSHMAN_MITRA', name: h.mitraName },
      ),
    );
  }
  if (row?.nok1_phone) {
    tasks.push(
      wa.sendText(
        row.nok1_phone,
        `ℹ️ RAHAT-Setu update (${id}): ${row.name} is stable at ${h.shortName}. To continue *free* treatment beyond the emergency package, the Ayushman Mitra (${h.mitraName || 'hospital desk'}) will request a one-time OTP for ${row.insurance_scheme || 'AB PM-JAY'} verification. Share the OTP *only* at the hospital desk.`,
        { caseId: id, role: 'NEXT_OF_KIN', name: row.nok1_name },
      ),
    );
  }
  await Promise.all(tasks);
  return broadcast(id);
}

const CONTINUITY_ACTIONS = {
  FAMILY_OTP: 'AB PM-JAY / CMCHIS ₹5L verified via family OTP',
  BIOMETRIC_WAIVER: 'ICU biometric waiver logged — PM-JAY ₹5L verified',
  NHCX_PREAUTH: 'ABHA-linked NHCX private TPA pre-auth initiated',
  GOVT_TRANSFER: 'Stabilised transfer to Govt trauma centre scheduled before Hour 49',
};

export async function continuityAction(id, action, operator) {
  const r = caseRow(id);
  if (!CONTINUITY_ACTIONS[action]) throw new HttpError(400, 'Unknown continuity action');
  const list = safeJson(r.continuity_actions, []);
  list.push({ action, label: CONTINUITY_ACTIONS[action], by: operator || 'Ayushman Mitra', at: nowIso() });
  const fields = { continuity_actions: JSON.stringify(list) };
  if (action === 'GOVT_TRANSFER') {
    const govt = listHospitals()
      .filter((h) => h.type === 'GOVT_TRAUMA_L1' && h.city === getHospital(r.hospital_id)?.city)
      .sort((a, b) => b.icuBedsFree - a.icuBedsFree)[0];
    if (govt) list[list.length - 1].label += ` → ${govt.shortName}`;
    fields.continuity_actions = JSON.stringify(list);
  }
  updateCase(id, fields);
  logEvent(id, 'CONTINUITY', list[list.length - 1].label);
  audit({ caseId: id, citizenId: r.citizen_id, action: `CONTINUITY_${action}`, actor: operator || 'Ayushman Mitra', terminal: 'Hospital ER Terminal' });
  return broadcast(id);
}

// ------------------------------------------------------------------ OCR clue matching & escalation

export function matchClues(text) {
  const upper = String(text || '').toUpperCase().replace(/[^A-Z0-9\s-]/g, ' ');
  const squashed = upper.replace(/\s+/g, '');
  const institutions = listInstitutions()
    .map((i) => {
      const hit = i.keywords.find((k) => upper.includes(k) || squashed.includes(k.replace(/\s+/g, '')));
      return hit ? { ...i, matchedKeyword: hit } : null;
    })
    .filter(Boolean);
  const plate = normalizePlate(upper) || normalizePlate(squashed);
  const citizensMatched = [];
  if (plate) {
    const c = db().prepare('SELECT * FROM citizens WHERE plate_key = ?').get(plateKey(plate));
    if (c) citizensMatched.push({ ...citizenPublic(c), matchedBy: `plate ${plate}` });
  }
  const ids = upper.match(/\b[A-Z]{2,4}[-\s]?[A-Z]{0,3}[-\s]?\d{4,6}\b/g) || [];
  for (const raw of ids) {
    const c = db().prepare("SELECT * FROM citizens WHERE upper(replace(member_id,'-','')) = ?").get(raw.replace(/[\s-]/g, ''));
    if (c && !citizensMatched.some((x) => x.rahatId === c.rahat_id)) citizensMatched.push({ ...citizenPublic(c), matchedBy: `ID ${c.member_id}` });
  }
  return { text: String(text || '').trim(), plate, institutions, citizens: citizensMatched };
}

export async function escalateClue(id, { institutionId, rahatId, clue }) {
  const r = caseRow(id);
  const h = r.hospital_id ? getHospital(r.hospital_id) : null;
  const where = h ? `${h.name} (Casualty: ${h.casualtyPhone})` : 'a RAHAT-Setu network hospital';
  const sent = [];
  if (rahatId) {
    linkCitizen(id, rahatId);
    const row = findCitizen(rahatId);
    const msg =
      `🚑 *Urgent — RAHAT-Setu ${id}*\n${row.name} has been identified (via ${clue || 'ID clue'}) and is receiving emergency care at ${where}.\n` +
      `Please contact the Casualty Desk. Treatment is cashless — never pay anyone by UPI.`;
    for (const [phone, name] of [
      [row.nok1_phone, row.nok1_name],
      [row.nok2_phone, row.nok2_name],
    ]) {
      if (phone) sent.push(await wa.sendText(phone, msg, { caseId: id, role: 'NEXT_OF_KIN', name }));
    }
  }
  if (institutionId) {
    const inst = institutionOut(db().prepare('SELECT * FROM institutions WHERE id = ?').get(institutionId));
    if (!inst) throw new HttpError(404, 'Institution not found');
    const msg =
      `🚑 *RAHAT-Setu Institutional Escalation — ${id}*\nAn injured person carrying a *${inst.name}* identifier ("${String(clue || '').slice(0, 80)}") is under emergency care at ${where}.\n` +
      `Please identify the member and reach their next-of-kin within 5 minutes. Reply to this number or call the Casualty Desk.`;
    sent.push(await wa.sendText(inst.sosDeskPhone, msg, { caseId: id, role: 'INSTITUTION_SOS_DESK', name: inst.sosDeskName }));
    logEvent(id, 'OCR_ESCALATION', `Snap-Any-Clue OCR matched ${inst.name} → 24x7 SOS desk escalated on WhatsApp`);
  }
  if (!sent.length) throw new HttpError(400, 'Nothing to escalate — choose an institution or citizen match');
  return { case: broadcast(id), messages: sent };
}

// ------------------------------------------------------------------ onboarding

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function newRahatId(state = 'TN') {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(6);
  const suffix = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
  return `RHT-${state}-${suffix}`;
}

export function validateCitizenInput(input, { requireVehicle = false } = {}) {
  const errors = [];
  const name = String(input.name || '').trim();
  if (name.length < 2) errors.push('Name is required');
  const digits = (p) => String(p || '').replace(/\D/g, '').slice(-10);
  const phone = digits(input.phone);
  if (!/^[6-9]\d{9}$/.test(phone)) errors.push('Valid 10-digit mobile number is required');
  const nok1 = digits(input.nok1Phone);
  const nok2 = digits(input.nok2Phone);
  if (!/^[6-9]\d{9}$/.test(nok1)) errors.push('Next-of-Kin 1 mobile is required');
  if (!/^[6-9]\d{9}$/.test(nok2)) errors.push('Next-of-Kin 2 mobile is required');
  if (nok1 && nok1 === phone) errors.push('Next-of-Kin number must differ from your own number');
  if (!BLOOD_GROUPS.includes(input.bloodGroup)) errors.push('Select a valid blood group');
  const plate = input.vehiclePlate ? normalizePlate(input.vehiclePlate) : null;
  if (input.vehiclePlate && !plate) errors.push('Vehicle plate format looks invalid (e.g. TN-09-AB-1234)');
  if (requireVehicle && !plate) errors.push('Vehicle plate is required');
  if (errors.length) throw new HttpError(422, errors.join('; '));
  return {
    name: name.slice(0, 80),
    phone,
    vehicle_plate: plate,
    blood_group: input.bloodGroup,
    allergies: String(input.allergies || 'None known').slice(0, 120),
    nok1_name: String(input.nok1Name || 'Next-of-Kin 1').slice(0, 60),
    nok1_relation: String(input.nok1Relation || '').slice(0, 30) || null,
    nok1_phone: nok1,
    nok2_name: String(input.nok2Name || 'Next-of-Kin 2').slice(0, 60),
    nok2_relation: String(input.nok2Relation || '').slice(0, 30) || null,
    nok2_phone: nok2,
    insurance_scheme: input.insuranceScheme || null,
    insurance_id: String(input.insuranceId || '').trim().slice(0, 60) || null,
    tpa_name: String(input.tpaName || '').trim().slice(0, 80) || null,
    motor_policy: String(input.motorPolicy || '').trim().slice(0, 100) || null,
    member_id: String(input.memberId || '').trim().slice(0, 40) || null,
  };
}

export function registerCitizen(input, { channel, institutionId = null }) {
  const data = validateCitizenInput(input, { requireVehicle: channel === 'INSURANCE_RENEWAL' });
  const state = data.vehicle_plate?.slice(0, 2) || (input.state === 'OD' ? 'OD' : 'TN');
  const rowId = insertCitizen({ ...data, rahat_id: newRahatId(state), enrollment_channel: channel, institution_id: institutionId });
  const row = citizenRowById(rowId);
  audit({ citizenId: row.id, action: 'RAHAT_PASS_ISSUED', actor: data.name, terminal: channel, details: { rahatId: row.rahat_id } });
  return { citizen: citizenPublic(row), qrPayload: qrPayloadFor(row), protectedStored: { insuranceScheme: row.insurance_scheme, insuranceMasked: mask(row.insurance_id), tpaName: row.tpa_name } };
}

export function createInstitution(input) {
  const name = String(input.name || '').trim();
  const type = ['IT_PARK', 'COLLEGE', 'GIG_FLEET'].includes(input.type) ? input.type : null;
  const phone = String(input.sosDeskPhone || '').replace(/\D/g, '').slice(-10);
  if (name.length < 2 || !type || phone.length !== 10) throw new HttpError(422, 'Institution name, type and 10-digit 24x7 SOS desk number are required');
  const code = name.toUpperCase().replace(/[^A-Z0-9]+/g, '-').slice(0, 20) + '-' + crypto.randomBytes(2).toString('hex').toUpperCase();
  const keywords = [name.toUpperCase(), ...String(input.keywords || '').split(',').map((k) => k.trim().toUpperCase()).filter(Boolean)];
  const info = db()
    .prepare('INSERT INTO institutions (code, name, type, city, sos_desk_name, sos_desk_phone, keywords, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(code, name, type, input.city || null, input.sosDeskName || `${name} 24x7 SOS Desk`, phone, JSON.stringify(keywords), nowIso());
  return institutionOut(db().prepare('SELECT * FROM institutions WHERE id = ?').get(info.lastInsertRowid));
}

export function issueInstitutionPasses(institutionId, members) {
  const inst = institutionOut(db().prepare('SELECT * FROM institutions WHERE id = ?').get(institutionId));
  if (!inst) throw new HttpError(404, 'Institution not found');
  if (!Array.isArray(members) || !members.length) throw new HttpError(422, 'At least one member is required');
  if (members.length > 200) throw new HttpError(413, 'Bulk issue limited to 200 members per batch');
  const issued = [];
  const failed = [];
  members.forEach((m, idx) => {
    try {
      issued.push(registerCitizen(m, { channel: 'INSTITUTION', institutionId: inst.id }));
    } catch (err) {
      failed.push({ row: idx + 1, name: m?.name || '', error: err.message });
    }
  });
  return { institution: inst, issued, failed };
}

export async function sendPassToWhatsApp(rahatId) {
  const row = findCitizen(rahatId);
  if (!row) throw new HttpError(404, 'Rahat-Pass not found');
  const caption =
    `🛡️ *Your RAHAT-Setu Emergency Pass* (${row.rahat_id})\nSet this QR as your lock-screen / helmet sticker. Bystanders & 112 see only Blood Group, Allergies and Next-of-Kin.\n` +
    `Your insurance ID stays protected — any hospital access triggers a Break-Glass alert to your family.`;
  return wa.sendImage(row.phone, `${appBaseUrl()}/api/citizens/${row.rahat_id}/qr.png`, caption, { role: 'CITIZEN', name: row.name });
}

// ------------------------------------------------------------------ WhatsApp inbound (OpenWA webhook)

export async function handleInboundEvent(payload) {
  const event = payload?.event;
  const data = payload?.data || {};
  const key = payload?.idempotencyKey || payload?.deliveryId || null;
  if (key) {
    const dup = db().prepare('SELECT id FROM inbound_messages WHERE idempotency_key = ?').get(key);
    if (dup) return { handled: false, reason: 'duplicate delivery' };
  }
  const fromRaw = data.senderPhone || data.from || data.chatId || data.author || '';
  const fromPhone = wa.phoneFromChatId(fromRaw);
  const body = String(data.body ?? data.text ?? data.caption ?? '').trim();
  const record = (action) =>
    db()
      .prepare('INSERT OR IGNORE INTO inbound_messages (idempotency_key, event, from_phone, body, handled_action, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(key, event || null, fromPhone || null, body.slice(0, 500), action, nowIso());

  if (event !== 'message.received' || data.fromMe) {
    record('IGNORED');
    return { handled: false, reason: `ignored event ${event}` };
  }
  emit('whatsapp:inbound', { from: fromPhone, body, at: nowIso() });

  const verify = body.match(/^\s*VERIFY\s+(CASE-\d+)\b/i);
  const status = body.match(/^\s*STATUS\s+(CASE-\d+)\b/i);
  const officerRow = fromPhone ? db().prepare('SELECT * FROM police_officers WHERE substr(phone, -10) = ?').get(fromPhone.slice(-10)) : null;

  if (verify) {
    const caseId = verify[1].toUpperCase();
    if (!officerRow) {
      record('VERIFY_REJECTED_UNAUTHORISED');
      await wa.sendText(fromPhone, `⛔ ${caseId}: this number is not a registered beat-police terminal. eDAR verification refused.`, { caseId, role: 'UNKNOWN_SENDER' });
      return { handled: false, reason: 'sender is not a registered officer' };
    }
    try {
      const { token, case: c, alreadyVerified } = await verifyEdar(caseId, { officerId: officerRow.id, via: 'WHATSAPP_REPLY' });
      record('VERIFY_OK');
      await wa.sendText(
        officerRow.phone,
        alreadyVerified
          ? `ℹ️ ${caseId} was already verified (${c.edar.token}).`
          : `✅ ${caseId} verified. Digital eDAR *${token}* issued. Hospital cashless flipped to GREEN; family alerted.`,
        { caseId, role: 'BEAT_POLICE', name: officerRow.name },
      );
      return { handled: true, action: 'VERIFY', caseId, token: token || c.edar?.token };
    } catch (err) {
      record('VERIFY_FAILED');
      await wa.sendText(officerRow.phone, `⚠️ Could not verify ${caseId}: ${err.message}`, { caseId, role: 'BEAT_POLICE', name: officerRow.name });
      return { handled: false, reason: err.message };
    }
  }
  if (status) {
    const caseId = status[1].toUpperCase();
    try {
      const c = getCase(caseId);
      record('STATUS');
      await wa.sendText(
        fromPhone,
        `📋 ${caseId}: ${c.status} · ${c.severityLabel || 'triage pending'} · ${c.hospital?.shortName || 'no hospital yet'} · eDAR ${c.edar?.token || 'pending'} · Cashless ${c.cashless.status}`,
        { caseId, role: officerRow ? 'BEAT_POLICE' : 'UNKNOWN_SENDER' },
      );
      return { handled: true, action: 'STATUS', caseId };
    } catch (err) {
      record('STATUS_FAILED');
      return { handled: false, reason: err.message };
    }
  }
  record('NO_COMMAND');
  return { handled: false, reason: 'no recognised command' };
}
