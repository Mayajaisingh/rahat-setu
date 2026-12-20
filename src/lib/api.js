const TERMINAL_KEY = 'rahat.terminal';

export function getTerminal() {
  try {
    return JSON.parse(sessionStorage.getItem(TERMINAL_KEY)) || null;
  } catch {
    return null;
  }
}

export function setTerminal(t) {
  if (t) sessionStorage.setItem(TERMINAL_KEY, JSON.stringify(t));
  else sessionStorage.removeItem(TERMINAL_KEY);
  window.dispatchEvent(new Event('rahat-terminal'));
}

async function request(method, url, body) {
  const headers = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const t = getTerminal();
  if (t?.pin) {
    headers['X-Terminal-Pin'] = t.pin;
    headers['X-Terminal-Operator'] = t.operator || 'Operator';
  }
  const res = await fetch(`/api${url}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { error: text };
  }
  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body = {}) => request('POST', url, body),
  patch: (url, body = {}) => request('PATCH', url, body),
};

export function byteSize(obj) {
  return new Blob([JSON.stringify(obj)]).size;
}
