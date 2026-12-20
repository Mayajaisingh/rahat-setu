import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { SEED_CITIZENS, SEED_HOSPITALS, SEED_INSTITUTIONS, SEED_OFFICERS } from './seed.js';
import { plateKey } from '../shared/domain.js';

let db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS institutions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  city TEXT,
  sos_desk_name TEXT,
  sos_desk_phone TEXT NOT NULL,
  keywords TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS citizens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rahat_id TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  phone_key TEXT NOT NULL,
  vehicle_plate TEXT,
  plate_key TEXT,
  blood_group TEXT,
  allergies TEXT,
  nok1_name TEXT, nok1_relation TEXT, nok1_phone TEXT,
  nok2_name TEXT, nok2_relation TEXT, nok2_phone TEXT,
  insurance_scheme TEXT,
  insurance_id TEXT,
  tpa_name TEXT,
  motor_policy TEXT,
  enrollment_channel TEXT NOT NULL,
  institution_id INTEGER REFERENCES institutions(id),
  member_id TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_citizens_phone ON citizens(phone_key);
CREATE INDEX IF NOT EXISTS idx_citizens_plate ON citizens(plate_key);

CREATE TABLE IF NOT EXISTS hospitals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  city TEXT NOT NULL,
  state TEXT NOT NULL,
  type TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT,
  casualty_phone TEXT,
  mitra_name TEXT,
  mitra_phone TEXT,
  scheme_empanelled INTEGER NOT NULL DEFAULT 0,
  ct_operational INTEGER NOT NULL DEFAULT 0,
  icu_beds_free INTEGER NOT NULL DEFAULT 0,
  blood_bank_active INTEGER NOT NULL DEFAULT 0,
  neuro_ortho_on_duty INTEGER NOT NULL DEFAULT 0,
  ambulances_available INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS police_officers (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  rank TEXT,
  station TEXT,
  city TEXT,
  phone TEXT NOT NULL,
  lat REAL NOT NULL,
  lng REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS counters (
  name TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cases (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  caller_phone TEXT,
  citizen_id INTEGER REFERENCES citizens(id),
  coarse_lat REAL, coarse_lng REAL, coarse_accuracy_m REAL,
  lat REAL, lng REAL, accuracy_m REAL,
  location_source TEXT, location_label TEXT, location_updated_at TEXT,
  severity TEXT,
  polytrauma INTEGER NOT NULL DEFAULT 0,
  traffic TEXT,
  voice_transcript TEXT,
  keywords TEXT,
  vehicle_plate TEXT,
  low_bandwidth INTEGER NOT NULL DEFAULT 0,
  payload_bytes INTEGER,
  photo_data TEXT,
  photo_mime TEXT,
  photo_meta TEXT,
  hospital_id INTEGER REFERENCES hospitals(id),
  route_plan TEXT,
  ambulance_hospital_id INTEGER REFERENCES hospitals(id),
  ambulance_status TEXT,
  eta_minutes REAL,
  routed_at TEXT,
  rahveer_pass_id TEXT,
  police_officer_id INTEGER REFERENCES police_officers(id),
  police_notified_at TEXT,
  edar_token TEXT,
  edar_verified_at TEXT,
  edar_verified_via TEXT,
  cashless_status TEXT NOT NULL DEFAULT 'NONE',
  package_scheme TEXT,
  package_cap INTEGER,
  package_used_pct REAL NOT NULL DEFAULT 0,
  hour36_alert_at TEXT,
  continuity_actions TEXT NOT NULL DEFAULT '[]',
  arrived_at TEXT,
  triage_link_sent_at TEXT,
  triaged_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_cases_hospital ON cases(hospital_id);

CREATE TABLE IF NOT EXISTS case_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT NOT NULL,
  type TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_case_events_case ON case_events(case_id);

CREATE TABLE IF NOT EXISTS outbox (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT,
  recipient_role TEXT NOT NULL,
  recipient_name TEXT,
  phone TEXT,
  chat_id TEXT,
  message_type TEXT NOT NULL,
  text TEXT,
  media_ref TEXT,
  latitude REAL,
  longitude REAL,
  location_title TEXT,
  delivery_mode TEXT NOT NULL,
  status TEXT NOT NULL,
  error TEXT,
  provider_message_id TEXT,
  latency_ms INTEGER,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  case_id TEXT,
  citizen_id INTEGER,
  action TEXT NOT NULL,
  actor TEXT,
  terminal TEXT,
  details TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS inbound_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  idempotency_key TEXT UNIQUE,
  event TEXT,
  from_phone TEXT,
  body TEXT,
  handled_action TEXT,
  created_at TEXT NOT NULL
);
`;

export const nowIso = () => new Date().toISOString();

export function phoneKey(phone) {
  const d = String(phone || '').replace(/\D/g, '');
  return d.slice(-10);
}

function resolveDbPath() {
  if (process.env.DB_PATH) return process.env.DB_PATH;
  const tmpCandidate = '/tmp/rahat_setu.db';
  try {
    if (process.platform !== 'win32') {
      fs.accessSync('/tmp', fs.constants.W_OK);
      return tmpCandidate;
    }
  } catch {
    // fall through to local data directory
  }
  return path.resolve('data', 'rahat_setu.db');
}

export function initDb(file = resolveDbPath()) {
  if (db) return db;
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  db = new Database(file);
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  db.exec(SCHEMA);
  seedIfEmpty();
  db.dbFile = file;
  return db;
}

export function getDb() {
  return db || initDb();
}

export function closeDb() {
  if (db) db.close();
  db = null;
}

export function nextCounter(name, start) {
  const d = getDb();
  return d.transaction(() => {
    const row = d.prepare('SELECT value FROM counters WHERE name = ?').get(name);
    const value = row ? row.value + 1 : start;
    d.prepare('INSERT INTO counters (name, value) VALUES (?, ?) ON CONFLICT(name) DO UPDATE SET value = excluded.value').run(name, value);
    return value;
  })();
}

function insertHospital(h) {
  getDb()
    .prepare(
      `INSERT INTO hospitals (code, name, short_name, city, state, type, lat, lng, address, casualty_phone, mitra_name, mitra_phone,
        scheme_empanelled, ct_operational, icu_beds_free, blood_bank_active, neuro_ortho_on_duty, ambulances_available, updated_at)
       VALUES (@code, @name, @short_name, @city, @state, @type, @lat, @lng, @address, @casualty_phone, @mitra_name, @mitra_phone,
        @scheme_empanelled, @ct_operational, @icu_beds_free, @blood_bank_active, @neuro_ortho_on_duty, @ambulances_available, @updated_at)
       ON CONFLICT(code) DO UPDATE SET scheme_empanelled = excluded.scheme_empanelled, ct_operational = excluded.ct_operational,
        icu_beds_free = excluded.icu_beds_free, blood_bank_active = excluded.blood_bank_active,
        neuro_ortho_on_duty = excluded.neuro_ortho_on_duty, ambulances_available = excluded.ambulances_available,
        updated_at = excluded.updated_at`,
    )
    .run({ ...h, updated_at: nowIso() });
}

export function insertCitizen(c) {
  const d = getDb();
  let institutionId = c.institution_id ?? null;
  if (!institutionId && c.institution_code) {
    institutionId = d.prepare('SELECT id FROM institutions WHERE code = ?').get(c.institution_code)?.id ?? null;
  }
  const info = d
    .prepare(
      `INSERT INTO citizens (rahat_id, name, phone, phone_key, vehicle_plate, plate_key, blood_group, allergies,
        nok1_name, nok1_relation, nok1_phone, nok2_name, nok2_relation, nok2_phone,
        insurance_scheme, insurance_id, tpa_name, motor_policy, enrollment_channel, institution_id, member_id, created_at)
       VALUES (@rahat_id, @name, @phone, @phone_key, @vehicle_plate, @plate_key, @blood_group, @allergies,
        @nok1_name, @nok1_relation, @nok1_phone, @nok2_name, @nok2_relation, @nok2_phone,
        @insurance_scheme, @insurance_id, @tpa_name, @motor_policy, @enrollment_channel, @institution_id, @member_id, @created_at)`,
    )
    .run({
      nok1_relation: null,
      nok2_relation: null,
      motor_policy: null,
      member_id: null,
      tpa_name: null,
      insurance_scheme: null,
      insurance_id: null,
      allergies: null,
      ...c,
      phone_key: phoneKey(c.phone),
      plate_key: plateKey(c.vehicle_plate),
      institution_id: institutionId,
      created_at: nowIso(),
    });
  return info.lastInsertRowid;
}

function seedIfEmpty() {
  const count = db.prepare('SELECT COUNT(*) AS n FROM hospitals').get().n;
  if (count > 0) return;
  db.transaction(() => {
    SEED_HOSPITALS.forEach(insertHospital);
    const officerStmt = db.prepare(
      'INSERT INTO police_officers (name, rank, station, city, phone, lat, lng) VALUES (@name, @rank, @station, @city, @phone, @lat, @lng)',
    );
    SEED_OFFICERS.forEach((o) => officerStmt.run(o));
    const instStmt = db.prepare(
      `INSERT INTO institutions (code, name, type, city, sos_desk_name, sos_desk_phone, keywords, created_at)
       VALUES (@code, @name, @type, @city, @sos_desk_name, @sos_desk_phone, @keywords, @created_at)`,
    );
    SEED_INSTITUTIONS.forEach((i) => instStmt.run({ ...i, keywords: JSON.stringify(i.keywords), created_at: nowIso() }));
    SEED_CITIZENS.forEach(insertCitizen);
  })();
}

// Clears transactional data (cases, outbox, audit) and restores hospital readiness to seed values.
export function resetOperationalData() {
  const d = getDb();
  d.transaction(() => {
    d.exec('DELETE FROM case_events; DELETE FROM outbox; DELETE FROM audit_log; DELETE FROM inbound_messages; DELETE FROM cases; DELETE FROM counters;');
    SEED_HOSPITALS.forEach(insertHospital);
  })();
}
