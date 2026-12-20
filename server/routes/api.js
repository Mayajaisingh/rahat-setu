import express from 'express';
import QRCode from 'qrcode';
import { config, appBaseUrl } from '../config.js';
import { getDb, resetOperationalData } from '../db.js';
import { emit } from '../realtime.js';
import * as cases from '../services/caseService.js';
import * as wa from '../services/openwaService.js';
import { startDemo, demoStatus } from '../services/demoService.js';
import { LOCATION_PRESETS } from '../../shared/domain.js';
import { DEMO_REGISTERED_CALLER, DEMO_UNREGISTERED_CALLER } from '../seed.js';

const { HttpError } = cases;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/** Authenticated Hospital ER / 112 terminal gate (PoC: shared terminal PIN + operator name). */
function requireTerminal(req, _res, next) {
  const pin = req.get('x-terminal-pin');
  if (pin !== config.terminalPin) return next(new HttpError(401, 'Authenticated 112 / Hospital ER terminal required (X-Terminal-Pin)'));
  req.terminal = { operator: (req.get('x-terminal-operator') || 'Terminal operator').slice(0, 60) };
  next();
}

const HOSPITAL_TOGGLES = {
  schemeEmpanelled: 'scheme_empanelled',
  ctOperational: 'ct_operational',
  bloodBankActive: 'blood_bank_active',
  neuroOrthoOnDuty: 'neuro_ortho_on_duty',
};
const HOSPITAL_COUNTS = { icuBedsFree: 'icu_beds_free', ambulancesAvailable: 'ambulances_available' };

export function createApiRouter() {
  const r = express.Router();

  r.get('/health', (_req, res) => {
    const d = getDb();
    res.json({
      ok: true,
      service: 'rahat-setu',
      time: new Date().toISOString(),
      db: { file: d.dbFile, hospitals: d.prepare('SELECT COUNT(*) n FROM hospitals').get().n, cases: d.prepare('SELECT COUNT(*) n FROM cases').get().n },
      whatsapp: wa.gatewayInfo(),
      appBaseUrl: appBaseUrl(),
    });
  });

  r.get('/bootstrap', (_req, res) => {
    res.json({
      hospitals: cases.listHospitals(),
      cases: cases.listCases(),
      outbox: wa.listOutbox(),
      officers: cases.listOfficers(),
      institutions: cases.listInstitutions(),
      presets: LOCATION_PRESETS,
      gateway: wa.gatewayInfo(),
      demo: { ...demoStatus(), registeredCaller: DEMO_REGISTERED_CALLER, unregisteredCaller: DEMO_UNREGISTERED_CALLER },
      appBaseUrl: appBaseUrl(),
    });
  });

  // ------------------------------------------------ hospitals / registry
  r.get('/hospitals', (_req, res) => res.json(cases.listHospitals()));

  r.patch(
    '/hospitals/:id',
    requireTerminal,
    wrap((req, res) => {
      const id = Number(req.params.id);
      if (!cases.getHospital(id)) throw new HttpError(404, 'Hospital not found');
      const sets = [];
      const params = { id, updated_at: new Date().toISOString() };
      for (const [k, col] of Object.entries(HOSPITAL_TOGGLES)) {
        if (typeof req.body[k] === 'boolean') {
          sets.push(`${col} = @${col}`);
          params[col] = req.body[k] ? 1 : 0;
        }
      }
      for (const [k, col] of Object.entries(HOSPITAL_COUNTS)) {
        if (req.body[k] !== undefined) {
          const n = Number(req.body[k]);
          if (!Number.isInteger(n) || n < 0 || n > 99) throw new HttpError(422, `${k} must be an integer 0–99`);
          sets.push(`${col} = @${col}`);
          params[col] = n;
        }
      }
      if (!sets.length) throw new HttpError(422, 'No valid fields to update');
      getDb().prepare(`UPDATE hospitals SET ${sets.join(', ')}, updated_at = @updated_at WHERE id = @id`).run(params);
      const h = cases.getHospital(id);
      emit('hospital:updated', h);
      res.json(h);
    }),
  );

  r.get('/officers', (_req, res) => res.json(cases.listOfficers()));
  r.get('/institutions', (_req, res) => res.json(cases.listInstitutions()));
  r.post('/institutions', wrap((req, res) => res.status(201).json(cases.createInstitution(req.body || {}))));
  r.post(
    '/institutions/:id/passes',
    wrap((req, res) => res.status(201).json(cases.issueInstitutionPasses(Number(req.params.id), req.body?.members))),
  );

  // ------------------------------------------------ citizens / Rahat-Pass
  r.post(
    '/citizens',
    wrap((req, res) => {
      const channel = req.body?.channel === 'INSTITUTION' ? 'INSTITUTION' : 'INSURANCE_RENEWAL';
      res.status(201).json(cases.registerCitizen(req.body || {}, { channel, institutionId: Number(req.body?.institutionId) || null }));
    }),
  );

  r.get(
    '/citizens/lookup',
    wrap((req, res) => {
      const row = cases.findCitizen(req.query.q);
      if (!row) throw new HttpError(404, 'No Rahat-Pass found for that ID / plate / phone');
      res.json({ citizen: cases.citizenPublic(row), qrPayload: cases.qrPayloadFor(row) });
    }),
  );

  r.get(
    '/citizens/:rahatId/qr.png',
    wrap(async (req, res) => {
      const row = cases.findCitizen(req.params.rahatId);
      if (!row) throw new HttpError(404, 'Rahat-Pass not found');
      const png = await QRCode.toBuffer(JSON.stringify(cases.qrPayloadFor(row)), { errorCorrectionLevel: 'M', margin: 2, width: 512 });
      res.type('png').set('Cache-Control', 'no-store').send(png);
    }),
  );

  r.post('/citizens/:rahatId/send-pass', wrap(async (req, res) => res.json(await cases.sendPassToWhatsApp(req.params.rahatId))));

  r.get(
    '/citizens/:rahatId/protected',
    requireTerminal,
    wrap(async (req, res) => {
      const caseId = String(req.query.caseId || '');
      if (!caseId) throw new HttpError(400, 'caseId is required for audited break-glass access');
      res.json(await cases.breakGlass(caseId, { operator: req.terminal.operator, terminal: req.get('x-terminal-name') || 'Terminal' }));
    }),
  );

  // ------------------------------------------------ 112 call simulator
  r.post(
    '/calls/incoming',
    requireTerminal,
    wrap(async (req, res) => {
      res.status(201).json(await cases.handleIncomingCall({ callerPhone: req.body?.callerPhone, presetId: req.body?.presetId, terminal: req.terminal }));
    }),
  );

  // ------------------------------------------------ cases
  r.get('/cases', (_req, res) => res.json(cases.listCases()));
  r.post(
    '/cases',
    wrap((req, res) => {
      const source = ['BYSTANDER', 'ELS', '112_CALL'].includes(req.body?.source) ? req.body.source : 'BYSTANDER';
      res.status(201).json(cases.createCase({ source, label: 'Bystander opened zero-install triage link' }));
    }),
  );
  r.get('/cases/:id', wrap((req, res) => res.json(cases.getCase(req.params.id))));
  r.post('/cases/:id/send-triage-link', requireTerminal, wrap(async (req, res) => res.json(await cases.sendTriageLink(req.params.id, req.body?.phone))));
  r.post('/cases/:id/location', wrap((req, res) => res.json(cases.updateLocation(req.params.id, req.body || {}))));
  r.post('/cases/:id/link-citizen', wrap((req, res) => res.json(cases.linkCitizen(req.params.id, req.body?.query))));
  r.post('/cases/:id/triage', wrap(async (req, res) => res.json(await cases.submitTriage(req.params.id, req.body || {}))));
  r.post('/cases/:id/photo', wrap((req, res) => res.json(cases.attachPhoto(req.params.id, req.body?.photo, { ...(req.body?.meta || {}), deferred: Boolean(req.body?.deferred) }))));
  r.get(
    '/cases/:id/photo',
    wrap((req, res) => {
      const { mime, buffer } = cases.getPhoto(req.params.id);
      res.type(mime).set('Cache-Control', 'private, max-age=300').send(buffer);
    }),
  );
  r.post('/cases/:id/assign-ambulance', requireTerminal, wrap((req, res) => res.json(cases.assignAmbulance(req.params.id, Number(req.body?.hospitalId)))));
  r.post('/cases/:id/arrive', requireTerminal, wrap((req, res) => res.json(cases.markArrived(req.params.id))));
  r.post(
    '/cases/:id/break-glass',
    requireTerminal,
    wrap(async (req, res) => res.json(await cases.breakGlass(req.params.id, { operator: req.terminal.operator, terminal: req.body?.terminal }))),
  );
  r.post(
    '/cases/:id/verify-edar',
    wrap(async (req, res) => res.json(await cases.verifyEdar(req.params.id, { officerId: Number(req.body?.officerId) || null, via: 'POLICE_TERMINAL' }))),
  );
  r.post('/cases/:id/hour36', requireTerminal, wrap(async (req, res) => res.json(await cases.simulateHour36(req.params.id))));
  r.post('/cases/:id/continuity', requireTerminal, wrap(async (req, res) => res.json(await cases.continuityAction(req.params.id, req.body?.action, req.terminal.operator))));
  r.post('/cases/:id/escalate', requireTerminal, wrap(async (req, res) => res.json(await cases.escalateClue(req.params.id, req.body || {}))));

  r.post('/ocr/match', (req, res) => res.json(cases.matchClues(req.body?.text)));

  // ------------------------------------------------ outbox & audit
  r.get('/outbox', (_req, res) => res.json(wa.listOutbox()));
  r.get('/audit', requireTerminal, (_req, res) => res.json(cases.listAudit()));

  // ------------------------------------------------ demo controls
  r.get('/demo/status', (_req, res) => res.json(demoStatus()));
  r.post('/demo/simulate', (req, res) => {
    const delay = Math.min(10000, Math.max(300, Number(req.body?.stepDelayMs) || 3200));
    res.status(202).json(startDemo({ stepDelayMs: delay }));
  });
  r.post('/demo/reset', (_req, res) => {
    if (demoStatus().running) throw new HttpError(409, 'Demo simulation is running — wait for it to finish');
    resetOperationalData();
    emit('data:reset', { at: new Date().toISOString() });
    res.json({ ok: true });
  });
  // Simulates the officer's WhatsApp reply through the same inbound pipeline the OpenWA webhook uses.
  r.post(
    '/demo/whatsapp-reply',
    wrap(async (req, res) => {
      const c = cases.getCase(String(req.body?.caseId || ''));
      const officer = c.officer || cases.listOfficers().find((o) => o.id === Number(req.body?.officerId));
      if (!officer) throw new HttpError(400, 'No beat officer linked to this case yet');
      const result = await cases.handleInboundEvent({
        event: 'message.received',
        timestamp: new Date().toISOString(),
        sessionId: process.env.OPENWA_SESSION_ID || 'rahat-setu-bot',
        idempotencyKey: `sim_${c.id}_${Date.now()}`,
        data: { from: `91${officer.phone}@c.us`, body: `${req.body?.command || 'VERIFY'} ${c.id}`, type: 'text', fromMe: false },
      });
      res.json(result);
    }),
  );

  return r;
}
