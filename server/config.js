export const config = {
  get port() {
    return Number(process.env.PORT) || 3000;
  },
  get terminalPin() {
    return process.env.TERMINAL_PIN || '2027';
  },
  get isProduction() {
    return process.env.NODE_ENV === 'production';
  },
};

let requestDerivedBaseUrl = null;

export function rememberRequestBaseUrl(req) {
  if (requestDerivedBaseUrl) return;
  const host = req.get('x-forwarded-host') || req.get('host');
  if (host) requestDerivedBaseUrl = `${req.protocol}://${host}`;
}

// Public URL used inside WhatsApp links. Render injects RENDER_EXTERNAL_URL automatically.
export function appBaseUrl() {
  const explicit = process.env.APP_BASE_URL || process.env.RENDER_EXTERNAL_URL;
  const url = explicit || requestDerivedBaseUrl || `http://localhost:${config.port}`;
  return url.replace(/\/+$/, '');
}
