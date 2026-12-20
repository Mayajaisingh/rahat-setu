// Capability-aware hospital matching + midway rendezvous planner. Pure functions (no I/O) so they are unit-testable.
import { GOLDEN_HOUR_MIN, SEVERITIES } from '../../shared/domain.js';

export const ROAD_FACTOR = 1.35; // straight-line → urban road distance correction
export const SPEEDS_KMPH = {
  bystander: { normal: 30, heavy: 16, rural: 55 },
  ambulance: { normal: 36, heavy: 24, rural: 65 }, // ALS ambulance with siren priority
};
const MAX_CANDIDATE_KM = 60;
const RENDEZVOUS_PICKUP_THRESHOLD_MIN = 12;

const toRad = (d) => (d * Math.PI) / 180;

export function haversineKm(a, b) {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const roadKm = (a, b) => haversineKm(a, b) * ROAD_FACTOR;
export const travelMin = (km, kmph) => (km / kmph) * 60;
const round1 = (n) => Math.round(n * 10) / 10;

export function interpolate(a, b, fraction) {
  return { lat: a.lat + (b.lat - a.lat) * fraction, lng: a.lng + (b.lng - a.lng) * fraction };
}

/** Returns hard eligibility for a severity plus human-readable exclusion reasons. */
export function assessEligibility(h, severityCode) {
  const level = SEVERITIES[severityCode]?.level || 'MODERATE';
  const reasons = [];
  const isGovtTrauma = h.type === 'GOVT_TRAUMA_L1';
  if (!h.schemeEmpanelled && !isGovtTrauma) reasons.push('Not cashless-empanelled (PM-RAHAT / IK-NK48)');
  if (!h.ctOperational) reasons.push('CT scanner not operational');
  if (!h.neuroOrthoOnDuty) reasons.push(level === 'CRITICAL' ? 'No neurosurgeon/ortho on duty' : 'No orthopaedic surgeon on duty');
  if (level === 'CRITICAL') {
    if (h.icuBedsFree < 1) reasons.push('No ICU bed free');
    if (!h.bloodBankActive) reasons.push('Blood bank inactive');
  }
  return { eligible: reasons.length === 0, reasons };
}

export function capabilityScore(h, severityCode) {
  const level = SEVERITIES[severityCode]?.level || 'MODERATE';
  let s = 0;
  if (h.ctOperational) s += 25;
  if (h.neuroOrthoOnDuty) s += 20;
  if (h.bloodBankActive) s += level === 'CRITICAL' ? 15 : 5;
  s += Math.min(h.icuBedsFree, 4) * (level === 'CRITICAL' ? 5 : 2);
  if (h.schemeEmpanelled) s += 10;
  if (h.type === 'GOVT_TRAUMA_L1' && level === 'CRITICAL') s += 10;
  return s;
}

/**
 * @param {object} p
 * @param {{lat:number,lng:number}} p.scene
 * @param {string} p.severity  CRITICAL_HEAD | CRITICAL_BLEED | MODERATE
 * @param {boolean} [p.polytrauma]
 * @param {'normal'|'heavy'|'rural'} [p.traffic]
 * @param {object[]} p.hospitals camelCase hospital objects
 * @param {number} [p.elapsedMin] minutes since crash (eats into the Golden Hour)
 */
export function planRoute({ scene, severity, polytrauma = false, traffic = 'normal', hospitals, elapsedMin = 0 }) {
  if (!scene || !Number.isFinite(scene.lat) || !Number.isFinite(scene.lng)) throw new Error('Scene coordinates are required');
  if (!SEVERITIES[severity]) throw new Error(`Unknown severity: ${severity}`);
  const level = SEVERITIES[severity].level;
  const vBy = SPEEDS_KMPH.bystander[traffic] || SPEEDS_KMPH.bystander.normal;
  const vAmb = SPEEDS_KMPH.ambulance[traffic] || SPEEDS_KMPH.ambulance.normal;
  const goldenHourRemaining = Math.max(0, GOLDEN_HOUR_MIN - elapsedMin);
  const rationale = [];

  const evaluated = hospitals
    .map((h) => {
      const km = roadKm(scene, h);
      const { eligible, reasons } = assessEligibility(h, severity);
      const etaBystander = travelMin(km, vBy);
      const etaAmbulance = travelMin(km, vAmb);
      const capability = capabilityScore(h, severity);
      const refEta = level === 'CRITICAL' ? etaAmbulance : etaBystander;
      return {
        id: h.id,
        name: h.name,
        shortName: h.shortName,
        type: h.type,
        lat: h.lat,
        lng: h.lng,
        distanceKm: round1(km),
        etaBystanderMin: round1(etaBystander),
        etaAmbulanceMin: round1(etaAmbulance),
        capability,
        score: round1(capability - refEta * 1.5),
        eligible,
        reasons,
        _h: h,
      };
    })
    .filter((e) => e.distanceKm <= MAX_CANDIDATE_KM)
    .sort((a, b) => b.score - a.score);

  const eligible = evaluated.filter((e) => e.eligible);
  const excluded = evaluated.filter((e) => !e.eligible).map(({ _h, ...rest }) => rest);
  if (excluded.length) rationale.push(`Filtered out ${excluded.length} facilities lacking verified capability (e.g. ${excluded[0].shortName}: ${excluded[0].reasons[0]}).`);

  let chosen = eligible[0] || null;
  let govtPriority = false;

  if (level === 'CRITICAL' && polytrauma) {
    const govt = eligible.filter((e) => e.type === 'GOVT_TRAUMA_L1').sort((a, b) => a.etaAmbulanceMin - b.etaAmbulanceMin)[0];
    if (govt && govt.etaAmbulanceMin <= goldenHourRemaining) {
      chosen = govt;
      govtPriority = true;
      rationale.push(
        `Catastrophic polytrauma likely exceeds the 48-hour private package scope → prioritising Level-1 Govt Trauma Centre ${govt.shortName} (${govt.etaAmbulanceMin} min, within Golden Hour).`,
      );
    } else if (govt) {
      rationale.push(`Level-1 Govt Trauma Centre ${govt.shortName} is ${govt.etaAmbulanceMin} min away — beyond the remaining Golden Hour; stabilise at nearest capable network hospital.`);
    }
  }

  if (!chosen) {
    return {
      mode: 'NO_CAPABLE_FACILITY',
      severity,
      traffic,
      hospital: null,
      ranked: [],
      excluded,
      rationale: [...rationale, 'No facility within range meets the minimum capability bar — escalate to 112 for inter-district transfer.'],
      goldenHourRemaining,
      withinGoldenHour: false,
    };
  }

  const ranked = eligible.map(({ _h, ...rest }) => rest);
  const destination = { lat: chosen.lat, lng: chosen.lng };
  if (!govtPriority) {
    rationale.push(`${chosen.shortName} selected: highest capability-vs-time score (${chosen.score}) among ${eligible.length} verified, cashless-ready hospitals.`);
  }

  if (level === 'MODERATE') {
    const total = chosen.etaBystanderMin;
    rationale.push('Moderate injury: conscious patient can travel by bystander auto/car directly — frees ALS ambulances for critical calls.');
    return {
      mode: 'DIRECT_TO_HOSPITAL',
      transport: 'BYSTANDER_VEHICLE',
      severity,
      traffic,
      hospital: strip(chosen),
      ranked,
      excluded,
      rendezvous: null,
      ambulanceBase: null,
      pickupMinutes: 0,
      totalEtaMinutes: round1(total),
      goldenHourRemaining,
      withinGoldenHour: total <= goldenHourRemaining,
      govtPriority,
      rationale,
    };
  }

  // CRITICAL → find the nearest base with a free 108 ALS ambulance.
  const bases = hospitals
    .filter((h) => h.ambulancesAvailable > 0)
    .map((h) => ({ h, km: roadKm(scene, h) }))
    .sort((a, b) => a.km - b.km);

  if (!bases.length) {
    const total = chosen.etaBystanderMin;
    rationale.push('No 108 ambulance free nearby → Rah-Veer bystander transport directly to the hospital (Good Samaritan protection applies).');
    return {
      mode: 'DIRECT_TO_HOSPITAL',
      transport: 'BYSTANDER_VEHICLE',
      severity,
      traffic,
      hospital: strip(chosen),
      ranked,
      excluded,
      rendezvous: null,
      ambulanceBase: null,
      pickupMinutes: 0,
      totalEtaMinutes: round1(total),
      goldenHourRemaining,
      withinGoldenHour: total <= goldenHourRemaining,
      govtPriority,
      rationale,
    };
  }

  const base = bases[0];
  const baseInfo = { id: base.h.id, name: base.h.name, shortName: base.h.shortName, lat: base.h.lat, lng: base.h.lng, distanceKm: round1(base.km) };
  const ambulanceOnlyPickup = travelMin(base.km, vAmb);
  const useRendezvous = traffic !== 'normal' || ambulanceOnlyPickup > RENDEZVOUS_PICKUP_THRESHOLD_MIN;

  if (!useRendezvous) {
    const total = ambulanceOnlyPickup + chosen.etaAmbulanceMin;
    rationale.push(`Ambulance from ${base.h.shortName} reaches the scene in ${round1(ambulanceOnlyPickup)} min — direct ALS pickup is fastest.`);
    return {
      mode: 'AMBULANCE_TO_SCENE',
      transport: 'ALS_AMBULANCE',
      severity,
      traffic,
      hospital: strip(chosen),
      ranked,
      excluded,
      rendezvous: null,
      ambulanceBase: baseInfo,
      pickupMinutes: round1(ambulanceOnlyPickup),
      ambulanceOnlyPickupMinutes: round1(ambulanceOnlyPickup),
      savedMinutes: 0,
      totalEtaMinutes: round1(total),
      goldenHourRemaining,
      withinGoldenHour: total <= goldenHourRemaining,
      govtPriority,
      rationale,
    };
  }

  // Both vehicles drive toward each other along the scene↔base corridor; they meet where travel times are equal.
  const fractionFromScene = vBy / (vBy + vAmb);
  const meet = interpolate(scene, base.h, fractionFromScene);
  const pickup = (base.km / (vBy + vAmb)) * 60;
  const toHospital = travelMin(roadKm(meet, destination), vAmb);
  const total = pickup + toHospital;
  const saved = ambulanceOnlyPickup - pickup;
  rationale.push(
    `${traffic === 'heavy' ? 'Heavy traffic' : traffic === 'rural' ? 'Rural distance' : 'Long pickup'}: ambulance-only pickup would take ${round1(ambulanceOnlyPickup)} min. ` +
      `Midway rendezvous cuts pickup to ${round1(pickup)} min (saves ${round1(saved)} min).`,
  );
  return {
    mode: 'MIDWAY_RENDEZVOUS',
    transport: 'BYSTANDER_TO_RENDEZVOUS_THEN_ALS',
    severity,
    traffic,
    hospital: strip(chosen),
    ranked,
    excluded,
    rendezvous: { lat: round6(meet.lat), lng: round6(meet.lng), fractionFromScene: round1(fractionFromScene * 100) / 100, bystanderDriveMin: round1(pickup) },
    ambulanceBase: baseInfo,
    pickupMinutes: round1(pickup),
    ambulanceOnlyPickupMinutes: round1(ambulanceOnlyPickup),
    savedMinutes: round1(saved),
    totalEtaMinutes: round1(total),
    goldenHourRemaining,
    withinGoldenHour: total <= goldenHourRemaining,
    govtPriority,
    rationale,
  };
}

const round6 = (n) => Math.round(n * 1e6) / 1e6;
function strip(e) {
  const { _h, ...rest } = e;
  return rest;
}

export function nearestOfficer(point, officers) {
  return officers
    .map((o) => ({ ...o, distanceKm: round1(haversineKm(point, o)) }))
    .sort((a, b) => a.distanceKm - b.distanceKm)[0] || null;
}
