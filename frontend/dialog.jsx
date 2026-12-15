import React, { useLayoutEffect, useRef, useState } from 'react';
import { getForm } from '../public/forms.js';
import { birthDate, dateInput, person, rupiah } from '../public/ui.js';
import { roomType, roomTypeLabels } from '../src/room-types.js';
import { readForm } from './api.js';
import { Registration, Required, SelectField } from './registration.jsx';
import { Icon, Template } from './template.jsx';

function AdmissionFields({ state, visit, context, onBedAvailable }) {
  const registered = state.registeredPatients?.find(item => item.rm === (visit?.rm ?? context?.rm));
  const patientName = visit?.name ?? registered?.name ?? 'Pasien terdaftar';
  const patientRm = visit?.rm ?? registered?.rm ?? context?.rm ?? '';
  const patientBirth = visit?.birth ?? registered?.birth ?? '';
  const patientGender = visit?.gender ?? registered?.gender ?? '';
  const recommendation = visit?.decision?.roomRecommendation ?? null;
  const activeRooms = state.rooms.filter(item => item.active !== false);
  const recommendedRooms = activeRooms.filter(item => roomType(item) === recommendation);

  const [room, setRoom] = useState(() => {
    const withReady = activeRooms.find(item => state.beds.some(bed => bed.room === item.id && bed.status === 'ready'));
    if (recommendation) {
      const recReady = recommendedRooms.find(item => state.beds.some(bed => bed.room === item.id && bed.status === 'ready'));
      return (recReady ?? recommendedRooms[0] ?? withReady ?? activeRooms[0])?.id ?? '';
    }
    return (withReady ?? activeRooms[0])?.id ?? '';
  });
  const [bed, setBed] = useState(() => {
    const firstReady = state.beds.find(item => item.room === room && item.status === 'ready');
    return firstReady?.id ?? '';
  });

  const selectedRoom = activeRooms.find(item => item.id === room) ?? null;
  const beds = state.beds.filter(item => item.room === room && item.status === 'ready');
  const effectiveBed = beds.some(item => item.id === bed) ? bed : '';
  const bedAvailable = Boolean(selectedRoom && effectiveBed);
  useLayoutEffect(() => {
    onBedAvailable(bedAvailable);
  }, [bedAvailable, onBedAvailable]);
  const differsFromRecommendation = recommendation && room && !recommendedRooms.some(item => item.id === room);

  const defaultDiagnosis = visit?.admissionDiagnosis ?? visit?.notes?.at(-1)?.diagnosis ?? '';
  const defaultReason = visit?.decision?.text || visit?.reason || '';
  const defaultPayer = visit?.payer ?? (registered?.hasBpjs ? 'BPJS' : 'Umum');

  const identity = [
    ['Pasien', patientName],
    ['Nomor RM', patientRm + (patientGender || patientBirth ? ' · ' + [patientGender, patientBirth && 'Lahir ' + birthDate(patientBirth)].filter(Boolean).join(' · ') : '')],
    ...(visit ? [['Asal pendaftaran', visit.id + ' · ' + (visit.poli || visit.unit)]] : []),
    ...(visit?.decision?.author ? [['Dokter pemutus', person(state, visit.decision.author)]] : []),
    ...(recommendation ? [['Rekomendasi ruang', roomTypeLabels[recommendation] ?? 'Belum dicatat']] : []),
  ];

  return <>
    {visit && <input type="hidden" name="visit" value={visit.id} />}
    {!visit && patientRm && <input type="hidden" name="rm" value={patientRm} />}
    <dl className="summary">{identity.map(([term, detail]) =>
      <div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}</dl>

    <label>
      <span>Diagnosis / indikasi utama (opsional)</span>
      <input name="diagnosis" maxLength={500} defaultValue={defaultDiagnosis} placeholder="Contoh: Demam berdarah, observasi klinis" />
    </label>

    <label>
      <span>Konfirmasi indikasi masuk rawat inap<Required /></span>
      <textarea name="reason" rows={2} required maxLength={2500} defaultValue={defaultReason}
        placeholder="Ringkasan keluhan atau indikasi rawat inap" />
    </label>

    <SelectField label="Penjamin" name="payer" required defaultValue={defaultPayer}
      options={['BPJS', 'Umum', 'Asuransi', 'Penjamin lainnya']} />

    <SelectField label="Pemilihan ruangan" name="room" required value={room}
      onChange={event => {
        const nextRoom = event.target.value;
        setRoom(nextRoom);
        const firstBed = state.beds.find(item => item.room === nextRoom && item.status === 'ready');
        setBed(firstBed?.id ?? '');
      }}
      options={activeRooms.map(item => {
        const readyCount = state.beds.filter(b => b.room === item.id && b.status === 'ready').length;
        return [item.id, item.name + ' · ' + item.className + ' (' + (readyCount ? readyCount + ' bed tersedia' : 'Tidak ada bed tersedia') + ')'];
      })}
      placeholder={activeRooms.length ? 'Pilih ruangan aktif' : 'Tidak ada ruangan aktif'} />

    {selectedRoom && <p className="form-note">
      Penanggung jawab ruangan: Dokter <strong>{selectedRoom.picDoctor ? person(state, selectedRoom.picDoctor) : 'Belum ditetapkan'}</strong>
      {' · '}Perawat <strong>{selectedRoom.picNurse ? person(state, selectedRoom.picNurse) : 'Belum ditetapkan'}</strong>.
    </p>}

    {differsFromRecommendation && <p className="form-note" role="status">Jenis ruangan berbeda dari rekomendasi dokter.</p>}

    <SelectField label="Pemilihan bed" name="bed" required value={effectiveBed}
      onChange={event => setBed(event.target.value)}
      options={beds.map(item => item.id)}
      placeholder={beds.length ? 'Pilih bed tersedia' : 'Tidak ada bed tersedia'}
      disabled={!room || !beds.length} />

    {!room ? (
      <p className="form-note" role="status">Pilih ruangan untuk melihat ketersediaan bed.</p>
    ) : beds.length ? (
      <p className="form-note" role="status">Tersedia {beds.length} bed siap pakai di {selectedRoom?.name}.</p>
    ) : (
      <p className="form-warning" role="alert">
        <Icon name="alert" />
        <span>Tidak ada bed tersedia di ruangan ini. Pilih ruangan lain untuk melanjutkan.</span>
      </p>
    )}

    <label><span>Waktu masuk (WIB)<Required /></span><input name="at" type="datetime-local" required defaultValue={dateInput(new Date())} /></label>
  </>;
}

function DischargeFields({ state, episode }) {
  const bill = episode?.bill;
  return <>
    <dl className="summary">
      <div><dt>Pasien</dt><dd>{episode.name} · {episode.rm}</dd></div>
      <div><dt>Episode & Lokasi</dt><dd>{episode.id} · {episode.roomName}{episode.bed ? ' · Bed ' + episode.bed : ''}</dd></div>
      <div><dt>Estimasi biaya</dt><dd><strong>{rupiah(bill?.total)}</strong> ({bill?.lines?.length ?? 0} rincian layanan)</dd></div>
      <div><dt>Penjamin</dt><dd>{episode.payer} · {bill?.coverage?.label ?? ''}</dd></div>
    </dl>
    {bill?.needsConfig?.length > 0 && <p className="form-warning" role="note">
      <Icon name="alert" />
      <span>{bill.needsConfig.length} item belum memiliki tarif aktif sehingga belum masuk total estimasi. Kasir akan meninjau tarif sebelum finalisasi.</span>
    </p>}
    <label><span>Waktu keluar (WIB)<Required /></span>
      <input name="at" type="datetime-local" required defaultValue={dateInput(new Date())} />
    </label>
    <label><span>Catatan pemulangan (opsional)</span>
      <textarea name="text" rows={2} maxLength={2500} placeholder="Ringkasan kondisi pulang dan serah terima" />
    </label>
  </>;
}

function DecisionFields({ visit }) {
  const [outcome, setOutcome] = useState(visit.decision?.outcome ?? '');
  return <>
    <p className="form-note">{visit.name} · {visit.rm} · {visit.poli || visit.unit} · Keluhan: {visit.reason}</p>
    <SelectField label="Keputusan dokter" name="outcome" required value={outcome} onChange={event => setOutcome(event.target.value)}
      options={[['Rawat Inap', 'Rawat inap'], ['Selesai pelayanan', 'Lanjut pelayanan rawat jalan / selesai'], ['Rujuk RS', 'Rujuk ke rumah sakit']]} placeholder="Pilih keputusan" />
    {outcome === 'Rawat Inap' && <SelectField label="Rekomendasi ruang" name="roomRecommendation" required
      defaultValue={visit.decision?.roomRecommendation ?? ''} options={Object.entries(roomTypeLabels)} placeholder="Pilih jenis ruang" />}
    <label><span>Alasan atau catatan keputusan<Required /></span>
      <textarea name="text" required maxLength={2500} rows={3} defaultValue={visit.decision?.text} />
    </label>
    {outcome === 'Rujuk RS' && <>
      <label><span>Tujuan rujukan<Required /></span><input name="destination" required maxLength={200} defaultValue={visit.referral?.destination} /></label>
      <label><span>Kondisi pasien saat dirujuk<Required /></span><textarea name="condition" required maxLength={1000} rows={2} defaultValue={visit.referral?.condition} /></label>
      <label><span>Serah terima (opsional)</span><textarea name="handover" maxLength={1000} rows={2} defaultValue={visit.referral?.handover} placeholder="Petugas pendamping, transportasi, penerima di RS tujuan" /></label>
    </>}
    {outcome === 'Rawat Inap' && <p className="form-note">Setelah disimpan, petugas admisi dapat langsung mendaftarkan rawat inap.</p>}
  </>;
}

const conditionalFields = new Set(['type', 'mode', 'outcome', 'status', 'kind']);

export function ActionDialog({ state, popup, onClose, onSubmit, busy, error }) {
  const { action, context } = popup;
  const details = getForm(state, action, context);
  const visit = context.visit ? state.visits.find(item => item.id === context.visit) : null;
  const episode = context.episode ? state.episodes.find(item => item.id === context.episode) : null;
  const registration = action === 'registerVisit';
  const selectedNote = episode?.notes?.find(item => item.id === context.item);
  const [creating, setCreating] = useState(false);
  const [bedAvailable, setBedAvailable] = useState(false);
  const canSubmit = !busy && (action !== 'admit' || bedAvailable);
  const [values, setValues] = useState(() => ({
    ...(action === 'note' && { type: state.user.role === 'doctor' ? 'assessmentDoctor' : 'assessmentNurse' }),
    ...(action === 'amend' && { type: selectedNote?.type }),
    ...(action === 'changeTask' && { mode: 'Ubah instruksi' }),
    ...(action === 'plan' && { outcome: context.outcome ?? 'Lanjut rawat' }),
    ...(action === 'administer' && { status: 'Diberikan' }),
    ...(action === 'allergy' && { status: '' }),
    ...(action === 'instruction' && { kind: 'umum' }),
    ...(action === 'order' && context.type !== 'medication' && { type: context.type === 'radiology' ? 'radiology' : 'lab' }),
    ...(action === 'visitOrder' && { type: 'exam' }),
  }));
  const dialogRef = useRef(null);
  const errorRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  const groups = {
    diagnosis: ['assessmentDoctor', 'visit'].includes(values.type),
    observation: values.type === 'observation',
    instruction: values.mode === 'Ubah instruksi',
    destination: values.outcome === 'Rujuk RS',
    resume: values.outcome && values.outcome !== 'Lanjut rawat',
    allergyDetail: values.status === 'Ada alergi',
    verified: values.status === 'Diberikan',
    exception: values.status && values.status !== 'Diberikan',
    kindUmum: values.kind === 'umum',
    kindTindakan: values.kind === 'tindakan',
    kindBmhp: values.kind === 'bmhp',
    orderLab: values.type === 'lab',
    orderRadiology: values.type === 'radiology',
    visitExamOrder: values.type === 'exam',
    visitMedicationOrder: values.type === 'medication',
  };

  const dismiss = () => { if (!busy && !creating) onClose(); };
  const notice = error && <p className="form-error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>;
  return <dialog id="dialog" ref={dialogRef} aria-labelledby="dialog-title" onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="dialog-head">
      <div><h2 id="dialog-title">{details.title}</h2><p>{details.description}</p>{details.identity && <small>{details.identity}</small>}</div>
      <button className="icon-button" type="button" onClick={dismiss} disabled={busy || creating} aria-label="Tutup formulir"><Icon name="close" /></button>
    </div>
    {registration ? <>
      <div className="dialog-content">
        <p className="form-note">Tanda <Required /> wajib diisi.</p>
        <Registration state={state} busy={busy} onRegister={onSubmit} onSaving={setCreating} />
        {notice}
      </div>
      <div className="dialog-footer"><button className="button outline" type="button" disabled={busy || creating} onClick={dismiss}>Batal</button></div>
    </> : <form id="action-form" onSubmit={event => {
      event.preventDefault();
      if (canSubmit) onSubmit(readForm(event.currentTarget));
    }} onChange={event => {
      const { name, value } = event.target;
      if (conditionalFields.has(name)) setValues(previous => ({ ...previous, [name]: value }));
    }}>
      <div className="dialog-content">
        {action !== 'session' && <p className="form-note">Tanda <Required /> wajib diisi.</p>}
        {action === 'admit' ? <AdmissionFields state={state} visit={visit} context={context} onBedAvailable={setBedAvailable} /> :
          action === 'discharge' && episode ? <DischargeFields state={state} episode={episode} /> :
          action === 'visitDecision' ? <DecisionFields visit={visit} /> :
          <Template html={details.body} groups={groups} values={values} />}
        {notice}
      </div>
      <div className="dialog-footer">
        <button className="button outline" type="button" disabled={busy} onClick={dismiss}>Batal</button>
        <button className="button primary" type="submit" disabled={!canSubmit}>{busy ? 'Memproses…' : details.submit}</button>
      </div>
    </form>}
  </dialog>;
}
