// WhatsApp gateway integration for rmyndharis/OpenWA (https://github.com/rmyndharis/OpenWA).
// Every outbound message is persisted to the `outbox` table. When the gateway is not configured
// or unreachable, the message is still recorded (SIMULATED_OUTBOX) so demos never break.
import crypto from 'node:crypto';
import { getDb, nowIso } from '../db.js';
import { emit } from '../realtime.js';

export const DELIVERY_MODES = { LIVE: 'LIVE_OPENWA', SIMULATED: 'SIMULATED_OUTBOX' };

function cfg() {
  return {
    baseUrl: (process.env.OPENWA_BASE_URL || '').trim().replace(/\/+$/, ''),
    sessionId: (process.env.OPENWA_SESSION_ID || 'rahat-setu-bot').trim(),
    apiKey: (process.env.OPENWA_API_KEY || '').trim(),
    webhookSecret: (process.env.OPENWA_WEBHOOK_SECRET || '').trim(),
    timeoutMs: Number(process.env.OPENWA_TIMEOUT_MS) || 6000,
    recipientOverride: (process.env.OPENWA_DEMO_RECIPIENT_OVERRIDE || '').trim(),
  };
}

/**
 * Normalises an Indian phone number into an OpenWA chat id.
 * "98400 12345" | "+91-9840012345" | "09840012345" | "919840012345" → "919840012345@c.us"
 */
export function formatChatId(phone) {
  if (phone === undefined || phone === null || String(phone).trim() === '') {
    throw new Error('Phone number is required');
  }
  const raw = String(phone).trim();
  if (/^[^\s@]+@(c|g)\.us$/.test(raw)) return raw;
  let digits = raw.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10) digits = `91${digits}`;
  if (digits.startsWith('91') ? digits.length !== 12 : digits.length < 11 || digits.length > 15) {
    throw new Error(`Invalid phone number: ${phone}`);
  }
  return `${digits}@c.us`;
}

export function phoneFromChatId(chatId) {
  return String(chatId || '').split('@')[0].replace(/\D/g, '');
}

export function gatewayInfo() {
  const c = cfg();
  return {
    configured: Boolean(c.baseUrl),
    baseUrl: c.baseUrl || null,
    sessionId: c.sessionId,
    hasApiKey: Boolean(c.apiKey),
    webhookSigned: Boolean(c.webhookSecret),
    recipientOverride: Boolean(c.recipientOverride),
    lastStatus,
  };
}

let lastStatus = { mode: DELIVERY_MODES.SIMULATED, at: null, error: 'Not attempted yet' };

class GatewayNotConfigured extends Error {}

async function postToOpenWA(route, body) {
  const c = cfg();
  if (!c.baseUrl) throw new GatewayNotConfigured('OPENWA_BASE_URL not configured — routed to simulated outbox');
  const url = `${c.baseUrl}/api/sessions/${encodeURIComponent(c.sessionId)}/messages/${route}`;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
  if (c.apiKey) headers['X-API-Key'] = c.apiKey;
  const res = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(c.timeoutMs),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }
  if (!res.ok) {
    const msg = json?.message ? (Array.isArray(json.message) ? json.message.join('; ') : json.message) : text.slice(0, 200);
    throw new Error(`OpenWA HTTP ${res.status}: ${msg}`);
  }
  return json;
}

function recordOutbox(row) {
  const d = getDb();
  const info = d
    .prepare(
      `INSERT INTO outbox (case_id, recipient_role, recipient_name, phone, chat_id, message_type, text, media_ref,
        latitude, longitude, location_title, delivery_mode, status, error, provider_message_id, latency_ms, created_at)
       VALUES (@case_id, @recipient_role, @recipient_name, @phone, @chat_id, @message_type, @text, @media_ref,
        @latitude, @longitude, @location_title, @delivery_mode, @status, @error, @provider_message_id, @latency_ms, @created_at)`,
    )
    .run(row);
  const saved = outboxRow(d.prepare('SELECT * FROM outbox WHERE id = ?').get(info.lastInsertRowid));
  emit('outbox:new', saved);
  return saved;
}

export function outboxRow(r) {
  if (!r) return null;
  return {
    id: r.id,
    caseId: r.case_id,
    recipientRole: r.recipient_role,
    recipientName: r.recipient_name,
    phone: r.phone,
    chatId: r.chat_id,
    type: r.message_type,
    text: r.text,
    mediaRef: r.media_ref,
    latitude: r.latitude,
    longitude: r.longitude,
    locationTitle: r.location_title,
    deliveryMode: r.delivery_mode,
    status: r.status,
    error: r.error,
    providerMessageId: r.provider_message_id,
    latencyMs: r.latency_ms,
    createdAt: r.created_at,
  };
}

export function listOutbox(limit = 150) {
  return getDb().prepare('SELECT * FROM outbox ORDER BY id DESC LIMIT ?').all(limit).map(outboxRow);
}

async function dispatch({ type, route, phone, body, meta = {}, preview = {} }) {
  const c = cfg();
  const base = {
    case_id: meta.caseId || null,
    recipient_role: meta.role || 'UNSPECIFIED',
    recipient_name: meta.name || null,
    phone: phone ? String(phone) : null,
    chat_id: null,
    message_type: type,
    text: preview.text ?? null,
    media_ref: preview.mediaRef ?? null,
    latitude: preview.latitude ?? null,
    longitude: preview.longitude ?? null,
    location_title: preview.locationTitle ?? null,
    provider_message_id: null,
    latency_ms: null,
    created_at: nowIso(),
  };

  let chatId;
  try {
    chatId = formatChatId(phone);
  } catch (err) {
    return recordOutbox({ ...base, delivery_mode: DELIVERY_MODES.SIMULATED, status: 'INVALID_RECIPIENT', error: err.message });
  }
  base.chat_id = chatId;
  // Safety valve for live demos: route every live send to one consenting handset.
  const liveChatId = c.recipientOverride ? formatChatId(c.recipientOverride) : chatId;

  const started = Date.now();
  try {
    const res = await postToOpenWA(route, { ...body, chatId: liveChatId });
    lastStatus = { mode: DELIVERY_MODES.LIVE, at: nowIso(), error: null };
    return recordOutbox({
      ...base,
      delivery_mode: DELIVERY_MODES.LIVE,
      status: c.recipientOverride ? 'SENT_VIA_OVERRIDE' : 'SENT',
      error: null,
      provider_message_id: res?.messageId || res?.id || res?.data?.id || null,
      latency_ms: Date.now() - started,
    });
  } catch (err) {
    const notConfigured = err instanceof GatewayNotConfigured;
    const reason = err.name === 'TimeoutError' ? `OpenWA timed out after ${c.timeoutMs} ms` : err.message;
    lastStatus = { mode: DELIVERY_MODES.SIMULATED, at: nowIso(), error: reason };
    if (!notConfigured) console.warn(`[openwa] ${type} to ${chatId} failed → simulated outbox: ${reason}`);
    return recordOutbox({
      ...base,
      delivery_mode: DELIVERY_MODES.SIMULATED,
      status: notConfigured ? 'SIMULATED' : 'GATEWAY_UNREACHABLE_FALLBACK',
      error: reason,
      latency_ms: Date.now() - started,
    });
  }
}

export function sendText(phone, text, meta = {}) {
  return dispatch({ type: 'TEXT', route: 'send-text', phone, body: { text }, meta, preview: { text } });
}

export function sendImage(phone, base64OrUrl, caption = '', meta = {}) {
  const src = String(base64OrUrl || '');
  const dataUrl = src.match(/^data:([^;]+);base64,(.+)$/);
  const body = dataUrl ? { base64: dataUrl[2], mimetype: dataUrl[1], caption } : { url: src, caption };
  const mediaRef = dataUrl ? meta.previewUrl || `inline base64 (${Math.round((dataUrl[2].length * 3) / 4 / 1024)} KB)` : src;
  return dispatch({ type: 'IMAGE', route: 'send-image', phone, body, meta, preview: { text: caption, mediaRef } });
}

// OpenWA's SendLocationDto carries the pin label in `description` (it has no `title` field).
export function sendLocation(phone, lat, lng, title = '', meta = {}) {
  const body = { latitude: Number(lat), longitude: Number(lng), description: title };
  if (meta.address) body.address = meta.address;
  return dispatch({
    type: 'LOCATION',
    route: 'send-location',
    phone,
    body,
    meta,
    preview: { latitude: Number(lat), longitude: Number(lng), locationTitle: title, text: meta.address || null },
  });
}

/** Verifies `X-OpenWA-Signature: sha256=<hex>` (HMAC-SHA256 of the raw body). */
export function verifyWebhookSignature(rawBody, signatureHeader) {
  const { webhookSecret } = cfg();
  if (!webhookSecret) return true;
  if (!signatureHeader || !rawBody) return false;
  const provided = String(signatureHeader).replace(/^sha256=/i, '').trim();
  const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex');
  const a = Buffer.from(provided, 'hex');
  const b = Buffer.from(expected, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
