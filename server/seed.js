// Seed data. Hospital names/coordinates are real public landmarks, but every readiness flag,
// bed count, phone number and person below is ILLUSTRATIVE demo data — not live hospital status.

export const SEED_HOSPITALS = [
  // ---------------- Chennai (Tamil Nadu → IK-NK48) ----------------
  {
    code: 'CHN-RGGGH', name: 'Rajiv Gandhi Government General Hospital — Trauma Care Centre', short_name: 'RGGGH Trauma Centre',
    city: 'Chennai', state: 'TN', type: 'GOVT_TRAUMA_L1', lat: 13.0806, lng: 80.2770,
    address: 'Poonamallee High Rd, Park Town, Chennai 600003', casualty_phone: '9445030100', mitra_name: 'S. Revathi', mitra_phone: '9445030101',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 6, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 4,
  },
  {
    code: 'CHN-KMCH', name: 'Government Kilpauk Medical College Hospital', short_name: 'Govt Kilpauk MCH',
    city: 'Chennai', state: 'TN', type: 'GOVT_DISTRICT', lat: 13.0785, lng: 80.2437,
    address: 'Poonamallee High Rd, Kilpauk, Chennai 600010', casualty_phone: '9445030200', mitra_name: 'K. Mani', mitra_phone: '9445030201',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 2, blood_bank_active: 1, neuro_ortho_on_duty: 0, ambulances_available: 2,
  },
  {
    code: 'CHN-APOLLO', name: 'Apollo Hospitals, Greams Road', short_name: 'Apollo Greams Rd',
    city: 'Chennai', state: 'TN', type: 'PRIVATE_EMPANELLED', lat: 13.0614, lng: 80.2516,
    address: '21 Greams Lane, Thousand Lights, Chennai 600006', casualty_phone: '9840030300', mitra_name: 'R. Deepa', mitra_phone: '9840030301',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 3, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 1,
  },
  {
    code: 'CHN-MIOT', name: 'MIOT International, Manapakkam', short_name: 'MIOT Manapakkam',
    city: 'Chennai', state: 'TN', type: 'PRIVATE_EMPANELLED', lat: 13.0183, lng: 80.1845,
    address: '4/112 Mount Poonamallee Rd, Manapakkam, Chennai 600089', casualty_phone: '9840030400', mitra_name: 'A. Joseph', mitra_phone: '9840030401',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 4, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 2,
  },
  {
    code: 'CHN-KAUVERY', name: 'Kauvery Hospital, Alwarpet', short_name: 'Kauvery Alwarpet',
    city: 'Chennai', state: 'TN', type: 'PRIVATE_EMPANELLED', lat: 13.0336, lng: 80.2537,
    address: '199 Luz Church Rd, Alwarpet, Chennai 600018', casualty_phone: '9840030500', mitra_name: 'P. Sangeetha', mitra_phone: '9840030501',
    scheme_empanelled: 1, ct_operational: 0, icu_beds_free: 2, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 1,
  },
  {
    code: 'CHN-GLENEAGLES', name: 'Gleneagles Global Health City, Perumbakkam', short_name: 'Gleneagles Perumbakkam',
    city: 'Chennai', state: 'TN', type: 'PRIVATE_EMPANELLED', lat: 12.8962, lng: 80.2027,
    address: '439 Cheran Nagar, Perumbakkam, Chennai 600100', casualty_phone: '9840030600', mitra_name: 'V. Arun', mitra_phone: '9840030601',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 5, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 2,
  },
  {
    code: 'CHN-GUINDY-CLINIC', name: 'Guindy Accident & Ortho Clinic (non-network)', short_name: 'Guindy Ortho Clinic',
    city: 'Chennai', state: 'TN', type: 'CLINIC', lat: 13.0098, lng: 80.2121,
    address: 'GST Road, Guindy, Chennai 600032', casualty_phone: '9840030700', mitra_name: null, mitra_phone: null,
    scheme_empanelled: 0, ct_operational: 0, icu_beds_free: 0, blood_bank_active: 0, neuro_ortho_on_duty: 1, ambulances_available: 0,
  },
  // ---------------- Bhubaneswar (Odisha → PM-RAHAT) ----------------
  {
    code: 'BBS-AIIMS', name: 'AIIMS Bhubaneswar — Trauma & Emergency', short_name: 'AIIMS BBSR Trauma',
    city: 'Bhubaneswar', state: 'OD', type: 'GOVT_TRAUMA_L1', lat: 20.2317, lng: 85.7756,
    address: 'Sijua, Patrapada, Bhubaneswar 751019', casualty_phone: '9437040100', mitra_name: 'B. Sahoo', mitra_phone: '9437040101',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 8, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 3,
  },
  {
    code: 'BBS-CAPITAL', name: 'Capital Hospital, Bhubaneswar', short_name: 'Capital Hospital',
    city: 'Bhubaneswar', state: 'OD', type: 'GOVT_DISTRICT', lat: 20.2585, lng: 85.8370,
    address: 'Unit 6, Bhubaneswar 751001', casualty_phone: '9437040200', mitra_name: 'S. Nayak', mitra_phone: '9437040201',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 2, blood_bank_active: 1, neuro_ortho_on_duty: 0, ambulances_available: 3,
  },
  {
    code: 'BBS-KIMS', name: 'KIMS Hospital, Bhubaneswar', short_name: 'KIMS BBSR',
    city: 'Bhubaneswar', state: 'OD', type: 'PRIVATE_EMPANELLED', lat: 20.3530, lng: 85.8130,
    address: 'KIIT Road, Patia, Bhubaneswar 751024', casualty_phone: '9437040300', mitra_name: 'R. Panda', mitra_phone: '9437040301',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 4, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 2,
  },
  {
    code: 'BBS-SUM', name: 'SUM Ultimate Medicare, Bhubaneswar', short_name: 'SUM Ultimate',
    city: 'Bhubaneswar', state: 'OD', type: 'PRIVATE_EMPANELLED', lat: 20.2843, lng: 85.7723,
    address: 'K-8, Kalinga Nagar, Bhubaneswar 751003', casualty_phone: '9437040400', mitra_name: 'M. Behera', mitra_phone: '9437040401',
    scheme_empanelled: 1, ct_operational: 1, icu_beds_free: 3, blood_bank_active: 1, neuro_ortho_on_duty: 1, ambulances_available: 1,
  },
  {
    code: 'BBS-RASULGARH-CLINIC', name: 'Rasulgarh Lifeline Clinic (non-network)', short_name: 'Rasulgarh Clinic',
    city: 'Bhubaneswar', state: 'OD', type: 'CLINIC', lat: 20.2958, lng: 85.8622,
    address: 'NH-16 Service Rd, Rasulgarh, Bhubaneswar 751010', casualty_phone: '9437040500', mitra_name: null, mitra_phone: null,
    scheme_empanelled: 0, ct_operational: 0, icu_beds_free: 0, blood_bank_active: 0, neuro_ortho_on_duty: 0, ambulances_available: 0,
  },
];

export const SEED_OFFICERS = [
  { name: 'SI R. Venkatesan', rank: 'Sub-Inspector', station: 'Guindy Traffic Police Station', city: 'Chennai', phone: '9498100111', lat: 13.0076, lng: 80.2069 },
  { name: 'HC M. Lakshmi', rank: 'Head Constable', station: 'Thoraipakkam Traffic (OMR) Police Station', city: 'Chennai', phone: '9498100222', lat: 12.9640, lng: 80.2440 },
  { name: 'SI P. Arumugam', rank: 'Sub-Inspector', station: 'Kilpauk Traffic Police Station', city: 'Chennai', phone: '9498100333', lat: 13.0800, lng: 80.2420 },
  { name: 'ASI Bikash Mohanty', rank: 'Asst. Sub-Inspector', station: 'Mancheswar Traffic PS (Rasulgarh beat)', city: 'Bhubaneswar', phone: '9437100444', lat: 20.2965, lng: 85.8560 },
  { name: 'SI Smita Pradhan', rank: 'Sub-Inspector', station: 'Capital Traffic PS', city: 'Bhubaneswar', phone: '9437100555', lat: 20.2700, lng: 85.8400 },
];

export const SEED_INSTITUTIONS = [
  { code: 'TIDEL', name: 'TIDEL Park Chennai', type: 'IT_PARK', city: 'Chennai', sos_desk_name: 'TIDEL Park Security Control Room', sos_desk_phone: '9840011101', keywords: ['TIDEL', 'TIDEL PARK'] },
  { code: 'INFY-SHO', name: 'Infosys — Sholinganallur DC', type: 'IT_PARK', city: 'Chennai', sos_desk_name: 'Infosys 24x7 Employee Emergency Desk', sos_desk_phone: '9840011102', keywords: ['INFOSYS', 'INFY'] },
  { code: 'TCS-SIRUSERI', name: 'TCS Siruseri SEZ', type: 'IT_PARK', city: 'Chennai', sos_desk_name: 'TCS Campus Emergency Response', sos_desk_phone: '9840011103', keywords: ['TCS', 'TATA CONSULTANCY'] },
  { code: 'IITM', name: 'IIT Madras', type: 'COLLEGE', city: 'Chennai', sos_desk_name: 'IITM Campus Security & Hospital Desk', sos_desk_phone: '9840011104', keywords: ['IIT MADRAS', 'INDIAN INSTITUTE OF TECHNOLOGY MADRAS', 'IITM'] },
  { code: 'ANNAUNIV', name: 'Anna University, Guindy', type: 'COLLEGE', city: 'Chennai', sos_desk_name: 'Anna University Student Welfare 24x7', sos_desk_phone: '9840011105', keywords: ['ANNA UNIVERSITY', 'CEG'] },
  { code: 'KIIT', name: 'KIIT Deemed University', type: 'COLLEGE', city: 'Bhubaneswar', sos_desk_name: 'KIIT Campus Emergency Cell', sos_desk_phone: '9437011106', keywords: ['KIIT', 'KALINGA INSTITUTE'] },
  { code: 'INFOCITY', name: 'Infocity IT Park, Bhubaneswar', type: 'IT_PARK', city: 'Bhubaneswar', sos_desk_name: 'Infocity Facility Control Room', sos_desk_phone: '9437011107', keywords: ['INFOCITY', 'INFO CITY'] },
  { code: 'SWIGGY', name: 'Swiggy Delivery Partner Fleet', type: 'GIG_FLEET', city: 'Pan-India', sos_desk_name: 'Swiggy Partner Safety Desk', sos_desk_phone: '9840011108', keywords: ['SWIGGY'] },
  { code: 'ZOMATO', name: 'Zomato Delivery Partner Fleet', type: 'GIG_FLEET', city: 'Pan-India', sos_desk_name: 'Zomato Partner Emergency Line', sos_desk_phone: '9840011109', keywords: ['ZOMATO'] },
  { code: 'ZEPTO', name: 'Zepto Rider Fleet', type: 'GIG_FLEET', city: 'Pan-India', sos_desk_name: 'Zepto Rider Safety 24x7', sos_desk_phone: '9840011110', keywords: ['ZEPTO'] },
  { code: 'RAPIDO', name: 'Rapido Captain Network', type: 'GIG_FLEET', city: 'Pan-India', sos_desk_name: 'Rapido Captain SOS Desk', sos_desk_phone: '9840011111', keywords: ['RAPIDO'] },
];

export const SEED_CITIZENS = [
  {
    rahat_id: 'RHT-TN-K4R7S1', name: 'Karthik Subramanian', phone: '9840012345', vehicle_plate: 'TN-09-AB-1234', blood_group: 'B+',
    allergies: 'Penicillin', nok1_name: 'Priya Karthik', nok1_relation: 'Wife', nok1_phone: '9840098765',
    nok2_name: 'S. Subramanian', nok2_relation: 'Father', nok2_phone: '9444011223',
    insurance_scheme: 'CMCHIS', insurance_id: 'CMCHIS-TN-33-2026-118842', tpa_name: 'MD India Health Insurance TPA',
    motor_policy: 'New India Assurance — 2W Comprehensive (renewed)', enrollment_channel: 'INSURANCE_RENEWAL', institution_code: null, member_id: null,
  },
  {
    rahat_id: 'RHT-TN-A9N2R5', name: 'Ananya Rao', phone: '9884455667', vehicle_plate: 'TN-07-CX-4521', blood_group: 'O-',
    allergies: 'None known', nok1_name: 'Venkat Rao', nok1_relation: 'Father', nok1_phone: '9884400111',
    nok2_name: 'Meera Rao', nok2_relation: 'Sister', nok2_phone: '9884400222',
    insurance_scheme: 'PRIVATE_TPA', insurance_id: 'SHI/2026/FO/558123', tpa_name: 'Star Health In-house TPA',
    motor_policy: 'ICICI Lombard — Private Car Package', enrollment_channel: 'INSTITUTION', institution_code: 'INFY-SHO', member_id: 'INF-778812',
  },
  {
    rahat_id: 'RHT-TN-M3I8Q2', name: 'Mohammed Irfan', phone: '9003344556', vehicle_plate: 'TN-10-BZ-9087', blood_group: 'A+',
    allergies: 'Sulfa drugs', nok1_name: 'Ayesha Begum', nok1_relation: 'Mother', nok1_phone: '9003300111',
    nok2_name: 'Imran Khan', nok2_relation: 'Brother', nok2_phone: '9003300222',
    insurance_scheme: 'AB-PMJAY', insurance_id: 'PMJAY-TN-8XK2Q7M4', tpa_name: 'NHA — Ayushman Bharat',
    motor_policy: null, enrollment_channel: 'INSTITUTION', institution_code: 'SWIGGY', member_id: 'SWG-CHN-40912',
  },
  {
    rahat_id: 'RHT-OD-S5M1A8', name: 'Subhashree Mishra', phone: '9437012345', vehicle_plate: 'OD-02-AK-7788', blood_group: 'AB+',
    allergies: 'Peanuts (anaphylaxis)', nok1_name: 'Debasis Mishra', nok1_relation: 'Husband', nok1_phone: '9437098765',
    nok2_name: 'Sasmita Das', nok2_relation: 'Mother', nok2_phone: '9437055443',
    insurance_scheme: 'AB-PMJAY', insurance_id: 'PMJAY-OD-2Q9WX71K', tpa_name: 'NHA — Ayushman Bharat',
    motor_policy: 'Bajaj Allianz — 2W Third-party + OD', enrollment_channel: 'INSURANCE_RENEWAL', institution_code: null, member_id: null,
  },
  {
    rahat_id: 'RHT-TN-R6V3K9', name: 'Rahul Verma', phone: '9962233445', vehicle_plate: 'TN-22-DK-3310', blood_group: 'O+',
    allergies: 'None known', nok1_name: 'Sunita Verma', nok1_relation: 'Mother', nok1_phone: '9962200111',
    nok2_name: 'IITM Hostel Warden', nok2_relation: 'Warden', nok2_phone: '9962200222',
    insurance_scheme: 'PRIVATE_TPA', insurance_id: 'IITM-GMC-2026-CH21B077', tpa_name: 'Medi Assist TPA (Institute GMC)',
    motor_policy: 'Digit — Scooter Comprehensive', enrollment_channel: 'INSTITUTION', institution_code: 'IITM', member_id: 'CH21B077',
  },
];

export const DEMO_REGISTERED_CALLER = '9840012345';
export const DEMO_UNREGISTERED_CALLER = '9123456780';
