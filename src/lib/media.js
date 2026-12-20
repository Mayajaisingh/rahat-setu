import QRCode from 'qrcode';

const loadImage = (src) =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not load image'));
    img.src = src;
  });

export const fileToDataUrl = (file) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });

function stampGeoTag(ctx, w, h, { lat, lng, label }) {
  const ts = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' });
  const bar = Math.max(28, Math.round(h * 0.07));
  ctx.fillStyle = 'rgba(15,23,42,0.78)';
  ctx.fillRect(0, h - bar, w, bar);
  ctx.fillStyle = '#fde68a';
  ctx.font = `${Math.round(bar * 0.45)}px monospace`;
  const coords = Number.isFinite(lat) ? `${lat.toFixed(5)}, ${lng.toFixed(5)}` : 'GPS pending';
  ctx.fillText(`📍 ${coords} · ${ts}${label ? ` · ${label}` : ''}`.slice(0, 90), 10, h - bar * 0.32);
}

/** Downscale to ≤maxDim, JPEG-compress and burn in the geo-tag; returns a data URL. */
export async function compressAndTag(source, geo = {}, { maxDim = 960, quality = 0.62 } = {}) {
  const img = source instanceof HTMLVideoElement ? source : await loadImage(source);
  const sw = img.videoWidth || img.naturalWidth || img.width;
  const sh = img.videoHeight || img.naturalHeight || img.height;
  const scale = Math.min(1, maxDim / Math.max(sw, sh));
  const w = Math.round(sw * scale);
  const h = Math.round(sh * scale);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.drawImage(img, 0, 0, w, h);
  stampGeoTag(ctx, w, h, geo);
  return canvas.toDataURL('image/jpeg', quality);
}

/** Synthetic crash-scene photo so desktop judges can test the camera step without a phone. */
export function sampleSceneCanvas() {
  const c = document.createElement('canvas');
  c.width = 800;
  c.height = 520;
  const x = c.getContext('2d');
  const sky = x.createLinearGradient(0, 0, 0, 260);
  sky.addColorStop(0, '#64748b');
  sky.addColorStop(1, '#cbd5e1');
  x.fillStyle = sky;
  x.fillRect(0, 0, 800, 520);
  x.fillStyle = '#334155';
  x.beginPath();
  x.moveTo(0, 520);
  x.lineTo(800, 520);
  x.lineTo(520, 220);
  x.lineTo(280, 220);
  x.closePath();
  x.fill();
  x.strokeStyle = '#f8fafc';
  x.lineWidth = 7;
  x.setLineDash([30, 26]);
  x.beginPath();
  x.moveTo(400, 520);
  x.lineTo(400, 225);
  x.stroke();
  x.setLineDash([]);
  x.save();
  x.translate(560, 340);
  x.rotate(-0.22);
  x.fillStyle = '#b91c1c';
  x.fillRect(-90, -45, 190, 85);
  x.fillStyle = '#0f172a';
  x.beginPath();
  x.arc(-55, 45, 28, 0, Math.PI * 2);
  x.arc(70, 45, 28, 0, Math.PI * 2);
  x.fill();
  x.restore();
  x.save();
  x.translate(220, 380);
  x.rotate(1.1);
  x.strokeStyle = '#0f172a';
  x.lineWidth = 10;
  x.beginPath();
  x.arc(-70, 0, 32, 0, Math.PI * 2);
  x.stroke();
  x.beginPath();
  x.arc(70, 0, 32, 0, Math.PI * 2);
  x.stroke();
  x.fillStyle = '#1e293b';
  x.fillRect(-70, -10, 140, 20);
  x.restore();
  x.fillStyle = 'rgba(127,29,29,.55)';
  x.beginPath();
  x.ellipse(320, 450, 80, 20, 0, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#facc15';
  x.beginPath();
  x.arc(285, 432, 18, 0, Math.PI * 2);
  x.fill();
  x.fillStyle = '#2563eb';
  x.fillRect(298, 424, 90, 22);
  x.fillStyle = '#fff';
  x.fillRect(470, 385, 120, 32);
  x.fillStyle = '#111';
  x.font = 'bold 20px monospace';
  x.fillText('TN09AB1234', 475, 408);
  return c;
}

const CLUES = {
  plate: { title: 'Number plate', lines: ['TN 09 AB 1234'], bg: '#fefce8', fg: '#111827', border: '#111827', size: 64 },
  swiggy: { title: 'Gig uniform badge', lines: ['SWIGGY', 'DELIVERY PARTNER', 'ID SWG-CHN-40912'], bg: '#fc8019', fg: '#ffffff', border: '#9a3412', size: 46 },
  iitm: { title: 'College ID', lines: ['IIT MADRAS', 'STUDENT ID CARD', 'ROLL CH21B077'], bg: '#ffffff', fg: '#7c2d12', border: '#7c2d12', size: 44 },
  infosys: { title: 'Company badge', lines: ['INFOSYS', 'EMPLOYEE', 'INF-778812'], bg: '#0b5394', fg: '#ffffff', border: '#073763', size: 46 },
};

export const CLUE_SAMPLES = Object.entries(CLUES).map(([id, v]) => ({ id, title: v.title }));

export function sampleClueDataUrl(id) {
  const s = CLUES[id];
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 360;
  const x = c.getContext('2d');
  x.fillStyle = s.bg;
  x.fillRect(0, 0, 720, 360);
  x.strokeStyle = s.border;
  x.lineWidth = 14;
  x.strokeRect(10, 10, 700, 340);
  x.fillStyle = s.fg;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  const gap = 360 / (s.lines.length + 1);
  s.lines.forEach((line, i) => {
    x.font = `bold ${i === 0 ? s.size : Math.round(s.size * 0.7)}px Arial, sans-serif`;
    x.fillText(line, 360, gap * (i + 1));
  });
  return c.toDataURL('image/png');
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function qrDataUrl(payload, size = 360) {
  return QRCode.toDataURL(typeof payload === 'string' ? payload : JSON.stringify(payload), { errorCorrectionLevel: 'M', margin: 1, width: size });
}

/**
 * Renders a downloadable PNG card. variant: 'lockscreen' (1080x1920 phone wallpaper) | 'sticker' (helmet / ID sticker).
 */
export async function renderRahatCard(citizen, qrPayload, variant = 'lockscreen') {
  const lock = variant === 'lockscreen';
  const W = lock ? 1080 : 900;
  const H = lock ? 1920 : 560;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  const grad = x.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, '#0b1b3f');
  grad.addColorStop(1, '#1e3a8a');
  x.fillStyle = grad;
  x.fillRect(0, 0, W, H);

  const qr = await (async () => {
    const img = new Image();
    img.src = await qrDataUrl(qrPayload, lock ? 640 : 420);
    await img.decode();
    return img;
  })();

  x.textBaseline = 'alphabetic';
  if (lock) {
    x.fillStyle = '#dc2626';
    roundRect(x, 60, 640, W - 120, 120, 28);
    x.fill();
    x.fillStyle = '#fff';
    x.font = 'bold 54px Arial';
    x.textAlign = 'center';
    x.fillText('🚑 IN EMERGENCY — SCAN ME', W / 2, 720);
    x.fillStyle = '#fff';
    roundRect(x, 190, 800, 700, 700, 36);
    x.fill();
    x.drawImage(qr, 220, 830, 640, 640);
    x.font = 'bold 44px Arial';
    x.fillStyle = '#fff';
    x.fillText(citizen.name, W / 2, 1580);
    x.font = 'bold 120px Arial';
    x.fillStyle = '#fca5a5';
    x.fillText(`🩸 ${citizen.bloodGroup}`, W / 2, 1720);
    x.font = '34px Arial';
    x.fillStyle = '#e2e8f0';
    x.fillText(`Allergies: ${citizen.allergies || 'None'}`, W / 2, 1785);
    x.font = '30px Arial';
    x.fillStyle = '#93c5fd';
    x.fillText(`${citizen.rahatId} · RAHAT-Setu · Dial 112`, W / 2, 1860);
  } else {
    x.fillStyle = '#fff';
    roundRect(x, 30, 30, 480, 500, 28);
    x.fill();
    x.drawImage(qr, 60, 70, 420, 420);
    x.textAlign = 'left';
    x.fillStyle = '#dc2626';
    roundRect(x, 540, 40, 330, 70, 18);
    x.fill();
    x.fillStyle = '#fff';
    x.font = 'bold 30px Arial';
    x.fillText('EMERGENCY · 112', 565, 88);
    x.font = 'bold 34px Arial';
    x.fillText(citizen.name.slice(0, 16), 540, 170);
    x.font = 'bold 92px Arial';
    x.fillStyle = '#fca5a5';
    x.fillText(citizen.bloodGroup, 540, 280);
    x.font = '24px Arial';
    x.fillStyle = '#e2e8f0';
    x.fillText(`Allergy: ${(citizen.allergies || 'None').slice(0, 22)}`, 540, 330);
    citizen.nok.slice(0, 2).forEach((n, i) => x.fillText(`NOK ${i + 1}: +91 ${n.phone}`, 540, 375 + i * 36));
    if (citizen.institution) x.fillText(`SOS: ${citizen.institution.sosDeskPhone}`, 540, 450);
    x.fillStyle = '#93c5fd';
    x.font = '22px Arial';
    x.fillText(citizen.rahatId, 540, 505);
  }
  return c.toDataURL('image/png');
}

export function downloadDataUrl(dataUrl, filename) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
