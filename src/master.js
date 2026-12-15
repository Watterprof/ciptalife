import { roomTariffs, seedCatalog } from './catalog.js';

export const FACILITY = 'PKM-DEMO';
export const SEED_VERSION = 'demo-2026-12-v5';
export const roles = {
  loket: 'Loket', nurse: 'Perawat', doctor: 'Dokter', pharmacy: 'Farmasi',
  lab: 'Laboratorium', radiology: 'Radiologi', cashier: 'Kasir', admin: 'Admin', manager: 'Pengelola',
};

export const users = [
  ['admin', 'Ayu Pratiwi', 'admin'],
  ['loket', 'Nanda Putri', 'loket'],
  ['nurse', 'Ns. Dewi Lestari', 'nurse'],
  ['nurse2', 'Ns. Maya Sari', 'nurse'],
  ['doctor', 'dr. Nadia Putri', 'doctor'],
  ['doctor2', 'dr. Aditya Pratama', 'doctor'],
  ['pharmacy', 'apt. Farah Azizah', 'pharmacy'],
  ['lab', 'Rizky Nugraha', 'lab'],
  ['radiology', 'Dimas Wibowo', 'radiology'],
  ['cashier', 'Ratna Ayu', 'cashier'],
  ['manager', 'Hani Rahma', 'manager'],
  ['other', 'Admin Fasilitas Lain', 'admin', 'PKM-LAIN'],
].map(([id, name, role, facility = FACILITY]) => ({ id, name, role, facility }));

export const poliList = ['Poli Umum', 'Poli Gigi', 'Poli KIA', 'Poli Anak'];

const names = ['Siti Aminah', 'Budi Santoso', 'Dewi Lestari', 'Ahmad Fauzi',
  'Rina Kartika', 'Hendra Wijaya', 'Nur Aisyah', 'Rina Prameswari', 'Agus Setiawan',
  'Intan Permata', 'Bagus Prakoso', 'Sri Wahyuni', 'Teguh Hidayat', 'Nita Kurnia',
  'Wahyu Saputra', 'Lina Marlina', 'Fajar Ramadhan', 'Ratih Kusuma', 'Maya Anggraini', 'Dedi Kurniawan', 'Putri Handayani'];

export const seedInstant = (day, hour) => new Date('2026-11-' + day + 'T' + hour + ':00:00+07:00').toISOString();
const relative = (now, hours) => new Date(now.getTime() + hours * 3_600_000).toISOString();

export function seed(now = new Date()) {
  const rooms = [
    { id: 'A', name: 'Ruang Melati', group: 'Bangsal Rawat Dewasa', block: 'A', floor: '1', className: 'Kelas I', picDoctor: 'doctor', picNurse: 'nurse', supportTeam: ['pharmacy', 'lab'], active: true },
    { id: 'B', name: 'Ruang Mawar', group: 'Bangsal Rawat Dewasa', block: 'B', floor: '1', className: 'Kelas II', picDoctor: 'doctor2', picNurse: 'nurse2', supportTeam: ['pharmacy', 'lab'], active: true },
    { id: 'C', name: 'Ruang Anggrek', group: 'Bangsal Umum', block: 'C', floor: '2', className: 'Kelas III', picDoctor: 'doctor', picNurse: 'nurse', supportTeam: ['pharmacy'], active: true },
    { id: 'D', name: 'Ruang Isolasi', group: '', block: 'D', floor: '2', className: 'Isolasi', picDoctor: null, picNurse: null, supportTeam: [], active: true },
  ];
  const beds = rooms.flatMap((room, index) =>
    Array.from({ length: [6, 6, 8, 4][index] }, (_, number) => ({
      id: room.id + '-' + String(number + 1).padStart(2, '0'),
      room: room.id, status: 'ready', capacity: [{ at: seedInstant('01', '00'), active: true }],
    })),
  );
  beds.find(bed => bed.id === 'C-08').status = 'cleaning';
  const inactive = beds.find(bed => bed.id === 'D-04');
  inactive.status = 'inactive';
  inactive.capacity[0].active = false;
  const patients = names.map((name, index) => ({
    rm: 'RM-' + String(index + 1).padStart(3, '0'), name, gender: [0, 2, 4, 6, 7, 9, 11, 13, 15, 17, 18, 20].includes(index) ? 'Perempuan' : 'Laki-laki',
    birth: String(1967 + index * 2) + '-05-18',
    origins: [{ id: 'IGD-' + String(131 + index), source: 'IGD' }, { id: 'RJ-' + String(41 + index), source: 'Rawat Jalan' }],
  }));
  const occupied = ['A-02', 'B-01', 'C-01', 'D-01', 'A-03', 'B-02', 'C-02', 'A-04', 'C-03', 'D-02', 'A-05', 'B-04', 'C-04', 'D-03'];
  const episodes = occupied.map((bed, index) => {
    const patientIndex = index < 7 ? index : index + 1;
    const id = 'RI-' + String(42 - index).padStart(3, '0');
    const admittedAt = relative(now, -2 - index * 4);
    return {
      id, registration: 'REG-' + id, rm: patients[patientIndex].rm, source: ['IGD', 'Langsung', 'Rawat Jalan'][index % 3],
      origin: index % 3 === 1 ? '' : patients[patientIndex].origins[index % 3 === 0 ? 0 : 1].id,
      target: bed.split('-')[0], payer: index % 3 ? 'BPJS' : 'Umum', reason: 'Observasi rawat inap',
      admittedAt, status: 'care', doctors: [index % 2 ? 'doctor2' : 'doctor'],
      nurse: 'nurse', allergy: 'Belum diverifikasi', diagnosis: index === 0 ? 'Demam dalam observasi' : '',
      placements: [{ id: 'BED-' + id, bed, start: admittedAt, end: null, reason: 'Penempatan awal', author: 'nurse' }],
      notes: index !== 0 ? [] : [
        { id: 'CT-100', type: 'assessmentNurse', author: 'nurse', at: relative(now, -1.5), recordedAt: relative(now, -1.5), text: 'Asesmen awal tercatat. Observasi dilanjutkan.' },
        { id: 'CT-101', type: 'observation', author: 'nurse', at: relative(now, -1), recordedAt: relative(now, -1), text: 'Observasi rutin.', metric: 'Suhu', value: '37.2', unit: '°C' },
      ],
      tasks: [], orders: [], actions: [], supplies: [], handovers: [], plan: null, exit: null,
    };
  });
  const historical = {
    id: 'RI-021', registration: 'REG-RI-021', rm: 'RM-008', source: 'IGD', origin: 'IGD-138',
    target: 'A', payer: 'BPJS', reason: 'Observasi rawat inap', admittedAt: seedInstant('08', '09'),
    status: 'closed', doctors: ['doctor', 'doctor2'], nurse: 'nurse', allergy: 'Belum diverifikasi',
    diagnosis: 'Diagnosis simulasi', notes: [], orders: [], tasks: [], handovers: [], supplies: [],
    placements: [
      { id: 'BED-021A', bed: 'A-01', start: seedInstant('08', '09'), end: seedInstant('09', '10'), reason: 'Penempatan awal', author: 'nurse' },
      { id: 'BED-021B', bed: 'B-03', start: seedInstant('09', '10'), end: seedInstant('09', '16'), reason: 'Mutasi ruang', author: 'nurse' },
    ],
    actions: [{ id: 'ACT-021', service: 'T-001', qty: 1, at: seedInstant('09', '12'), author: 'nurse', text: 'Tindakan simulasi.' }],
    plan: { outcome: 'Rujuk RS', destination: 'RS Rujukan Demo', resume: 'Ringkasan episode simulasi.', education: 'Edukasi serah terima dicatat.', at: seedInstant('09', '15'), author: 'doctor' },
    exit: { at: seedInstant('09', '16'), author: 'nurse' },
  };
  const repeat = {
    ...structuredClone(historical), id: 'RI-022', registration: 'REG-RI-022', source: 'Langsung', origin: '', status: 'waiting',
    admittedAt: relative(now, -1), placements: [], actions: [], diagnosis: '', plan: null, exit: null,
  };
  const decision = { outcome: 'Rawat Inap', roomRecommendation: 'regular', text: 'Dehidrasi sedang, perlu observasi dan cairan intravena.', author: 'doctor', at: relative(now, -1.5) };
  const finished = { outcome: 'Selesai pelayanan', text: 'Infeksi saluran napas ringan, rawat jalan.', author: 'doctor2', at: relative(now, -2.5) };
  const visits = [
    { id: 'KJ-0001', rm: 'RM-019', unit: 'IGD', poli: '', payer: 'BPJS', reason: 'Demam tinggi tiga hari dan lemas.', at: relative(now, -0.75),
      status: 'exam', author: 'loket', doctor: null, notes: [], orders: [], actions: [], decisions: [], decision: null, referral: null, episode: null },
    { id: 'KJ-0002', rm: 'RM-020', unit: 'Poli', poli: 'Poli Umum', payer: 'Umum', reason: 'Nyeri perut dan muntah sejak kemarin.', at: relative(now, -2),
      status: 'inpatient', author: 'loket', doctor: 'doctor', notes: [], orders: [], actions: [], decisions: [decision], decision, referral: null, episode: null },
    { id: 'KJ-0003', rm: 'RM-021', unit: 'Poli', poli: 'Poli Anak', payer: 'BPJS', reason: 'Batuk pilek ringan.', at: relative(now, -3),
      status: 'done', author: 'loket', doctor: 'doctor2', notes: [], orders: [], actions: [], decisions: [finished], decision: finished, referral: null, episode: null },
  ];
  for (const room of rooms) room.tariff = roomTariffs[room.id] ?? null;
  return {
    facility: FACILITY, demo: true, seedVersion: SEED_VERSION, seededAt: now.toISOString(),
    rooms, beds, patients, visits, episodes: [...episodes, repeat, historical],
    counter: 43, billing: {}, bills: {}, integrations: [], audit: [], ...seedCatalog(now.toISOString()),
    settings: {
      radiology: true, shifts: ['Pagi', 'Siang', 'Malam'], facilityName: 'Puskesmas CiptaLife',
      unitDoctors: { IGD: ['doctor', 'doctor2'], 'Poli Umum': ['doctor', 'doctor2'], 'Poli Anak': ['doctor2'], 'Poli Gigi': ['doctor2'], 'Poli KIA': ['doctor'] },
    },
  };
}
