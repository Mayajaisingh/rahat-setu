import express from 'express';
import { verifyWebhookSignature } from '../services/openwaService.js';
import { handleInboundEvent } from '../services/caseService.js';

// OpenWA delivers { event, timestamp, sessionId, idempotencyKey, deliveryId, data } and signs it
// with `X-OpenWA-Signature: sha256=<hmac>` when the webhook was registered with a secret.
export function createWebhookRouter() {
  const r = express.Router();
  r.post('/openwa', async (req, res, next) => {
    try {
      if (!verifyWebhookSignature(req.rawBody, req.get('x-openwa-signature'))) {
        return res.status(401).json({ error: 'Invalid webhook signature' });
      }
      const result = await handleInboundEvent(req.body || {});
      res.json({ ok: true, ...result });
    } catch (err) {
      next(err);
    }
  });
  return r;
}
