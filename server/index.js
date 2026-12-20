import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import helmet from 'helmet';
import { Server } from 'socket.io';
import { config, rememberRequestBaseUrl, appBaseUrl } from './config.js';
import { initDb } from './db.js';
import { setIO } from './realtime.js';
import { createApiRouter } from './routes/api.js';
import { createWebhookRouter } from './routes/webhooks.js';
import { gatewayInfo } from './services/openwaService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '..', 'dist');

export function createApp() {
  initDb();
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  // CSP disabled: the SPA pulls OSM tiles, Tesseract wasm/lang data from CDNs and uses camera/mic APIs.
  app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false, referrerPolicy: { policy: 'strict-origin-when-cross-origin' } }));
  app.use(compression());
  app.use(
    express.json({
      limit: '6mb',
      verify: (req, _res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  app.use((req, _res, next) => {
    rememberRequestBaseUrl(req);
    next();
  });

  app.use('/api/webhooks', createWebhookRouter());
  app.use('/api', createApiRouter());
  app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

  if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use(express.static(DIST_DIR, { index: false, maxAge: '1h' }));
    app.get('*', (_req, res) => res.sendFile(path.join(DIST_DIR, 'index.html')));
  } else {
    app.get('/', (_req, res) =>
      res.type('html').send('<h2>RAHAT-Setu API is running.</h2><p>Run <code>npm run build</code> for the UI, or <code>npm run dev</code> and open <a href="http://localhost:5173">http://localhost:5173</a>.</p>'),
    );
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    const status = err.status || (err.type === 'entity.too.large' ? 413 : err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error('[error]', err);
    res.status(status).json({ error: status >= 500 ? 'Internal server error' : err.message });
  });
  return app;
}

export function startServer(port = config.port) {
  const app = createApp();
  const server = http.createServer(app);
  const io = new Server(server, { cors: { origin: config.isProduction ? false : '*' } });
  setIO(io);
  io.on('connection', (socket) => {
    socket.emit('hello', { at: new Date().toISOString(), gateway: gatewayInfo() });
    socket.on('ping:rtt', (ack) => typeof ack === 'function' && ack(Date.now()));
  });
  return new Promise((resolve) => {
    server.listen(port, () => {
      const gw = gatewayInfo();
      console.log(`🚑 RAHAT-Setu listening on :${server.address().port} (public URL ${appBaseUrl()})`);
      console.log(`   WhatsApp: ${gw.configured ? `OpenWA @ ${gw.baseUrl} (session ${gw.sessionId})` : 'OPENWA_BASE_URL not set → SIMULATED_OUTBOX mode'}`);
      resolve({ server, io, app });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}
