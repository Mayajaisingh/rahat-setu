// Shared domain constants & pure helpers used by both the Express server and the React client.

export const LOCATION_PRESETS = [
  {
    id: 'kathipara',
    label: 'Guindy Kathipara Junction, Chennai',
    short: 'Kathipara, Chennai',
    lat: 13.0067,
    lng: 80.2006,
    city: 'Chennai',
    traffic: 'heavy',
  },
  {
    id: 'perungudi',
    label: 'NH-16 Perungudi OMR, Chennai',
    short: 'Perungudi OMR',
    lat: 12.9654,
    lng: 80.2461,
    city: 'Chennai',
    traffic: 'normal',
  },
  {
    id: 'rasulgarh',
    label: 'Rasulgarh Square, Bhubaneswar',
    short: 'Rasulgarh, BBSR',
    lat: 20.2961,
    lng: 85.8578,
    city: 'Bhubaneswar',
    traffic: 'heavy',
  },
];

export const SEVERITIES = {
  CRITICAL_HEAD: {
    code: 'CRITICAL_HEAD',
    label: 'CRITICAL: Unconscious / Head Trauma',
    short: 'Critical · Head trauma',
    level: 'CRITICAL',
  },
  CRITICAL_BLEED: {
    code: 'CRITICAL_BLEED',
    label: 'CRITICAL: Heavy Bleeding / Trapped',
    short: 'Critical · Bleeding/Trapped',
    level: 'CRITICAL',
  },
  MODERATE: {
    code: 'MODERATE',
    label: 'MODERATE: Fracture / Conscious',
    short: 'Moderate · Fracture',
    level: 'MODERATE',
  },
};

export const TRAFFIC_LEVELS = {
  normal: 'Normal urban traffic',
  heavy: 'Heavy traffic / peak hour',
  rural: 'Rural highway / long distance',
};

export const GOLDEN_HOUR_MIN = 60;

const INJURY_TERMS = {
  unconscious: ['unconscious', 'not responding', 'no response', 'fainted', 'not breathing', 'mayakkam'],
  head: ['head', 'skull', 'helmet', 'ear bleeding', 'nose bleeding'],
  bleeding: ['bleeding', 'blood', 'cut', 'ratham'],
  trapped: ['trapped', 'stuck', 'pinned', 'under the', 'crushed'],
  fracture: ['fracture', 'broken', 'bone', 'leg', 'arm', 'hand', 'wrist', 'shoulder'],
  breathing: ['breathing', 'gasping', 'chest'],
  burns: ['fire', 'burn', 'petrol'],
  polytrauma: ['multiple', 'many injuries', 'chest', 'abdomen', 'stomach', 'pelvis', 'both legs', 'crushed', 'run over'],
};

const VEHICLE_TERMS = {
  'two-wheeler': ['bike', 'two wheeler', 'two-wheeler', 'scooter', 'motorcycle', 'activa', 'splendor', 'pulsar'],
  car: ['car', 'sedan', 'suv', 'taxi', 'cab'],
  auto: ['auto', 'rickshaw'],
  'heavy vehicle': ['lorry', 'truck', 'tanker', 'tipper', 'container'],
  bus: ['bus', 'mtc', 'osrtc'],
};

export const PLATE_REGEX = /\b([A-Z]{2})[\s.-]*(\d{1,2})[\s.-]*([A-Z]{0,3})[\s.-]*(\d{3,4})\b/;

export function normalizePlate(input) {
  if (!input) return null;
  const m = String(input).toUpperCase().match(PLATE_REGEX);
  if (!m) return null;
  const [, st, rto, series, num] = m;
  return [st, rto.padStart(2, '0'), series, num.padStart(4, '0')].filter(Boolean).join('-');
}

export function plateKey(input) {
  const p = normalizePlate(input);
  return p ? p.replace(/-/g, '') : null;
}

export function extractKeywords(text = '') {
  const t = String(text).toLowerCase();
  const injuries = Object.entries(INJURY_TERMS)
    .filter(([, terms]) => terms.some((w) => t.includes(w)))
    .map(([k]) => k);
  const vehicles = Object.entries(VEHICLE_TERMS)
    .filter(([, terms]) => terms.some((w) => new RegExp(`\\b${w}\\b`).test(t)))
    .map(([k]) => k);
  const plate = normalizePlate(String(text).toUpperCase());
  return { injuries, vehicles, plate, polytraumaHint: injuries.includes('polytrauma') };
}

export function suggestSeverity(keywords) {
  const i = keywords?.injuries || [];
  if (i.includes('unconscious') || i.includes('head')) return 'CRITICAL_HEAD';
  if (i.includes('bleeding') || i.includes('trapped') || i.includes('breathing')) return 'CRITICAL_BLEED';
  if (i.includes('fracture')) return 'MODERATE';
  return null;
}

export function schemeForState(state) {
  if (state === 'TN') {
    return { scheme: 'IK-NK48', cap: 200000, label: '₹2L IK-NK48', full: 'Innuyir Kaapom – Nammai Kaakum 48 (Tamil Nadu)' };
  }
  return { scheme: 'PM-RAHAT', cap: 150000, label: '₹1.5L PM-RAHAT', full: 'PM-RAHAT Cashless Treatment of Road Accident Victims Scheme' };
}

export function formatINR(n) {
  return `₹${Number(n || 0).toLocaleString('en-IN')}`;
}
