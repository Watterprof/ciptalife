import React, { useLayoutEffect, useRef, useState } from 'react';
import { getForm } from '../public/forms.js';
import { dateInput, person } from '../public/ui.js';
import { roomType, roomTypeLabels } from '../src/room-types.js';
import { readForm } from './api.js';
import { Registration, Required, SelectField } from './registration.jsx';
import { Icon, Template } from './template.jsx';

function AdmissionFields({ state, visit }) {
  const recommendation = visit.decision.roomRecommendation;
  const recommendedRooms = state.rooms.filter(item => roomType(item) === recommendation);
  const [room, setRoom] = useState(() => {
    if (!recommendation) return state.rooms[0]?.id ?? '';
    const available = recommendedRooms.find(item => state.beds.some(bed => bed.room === item.id && bed.status === 'ready'));
    return (available ?? recommendedRooms[0])?.id ?? '';
  });
  const [bed, setBed] = useState('');
  const beds = state.beds.filter(item => item.room === room && item.status === 'ready');
  const differsFromRecommendation = recommendation && room && !recommendedRooms.some(item => item.id === room);
  const summary = [
    ['Pasien', visit.name + ' · ' + visit.rm],
    ['Kunjungan asal', visit.id + ' · ' + (visit.poli || visit.unit)],
    ['Penjamin', visit.payer],
    ['Dokter pemutus', person(state, visit.decision.author)],
    ['Alasan rawat inap', visit.decision.text],
    ['Rekomendasi ruang dari dokter', roomTypeLabels[recommendation] ?? 'Belum dicatat'],
  ];
  return <>
    <dl className="summary">{summary.map(([term, detail]) =>
      <div key={term}><dt>{term}</dt><dd>{detail}</dd></div>)}</dl>
    <SelectField label="Ruang tujuan" name="room" required value={room}
      onChange={event => { setRoom(event.target.value); setBed(''); }}
      options={state.rooms.map(item => [item.id, item.name + ' · ' + item.className])} placeholder="Pilih ruang tujuan" />
    {differsFromRecommendation && <p className="form-note" role="status">Jenis ruang yang dipilih berbeda dari rekomendasi dokter.</p>}
    <SelectField label="Bed (opsional)" name="bed" value={beds.some(item => item.id === bed) ? bed : ''} onChange={event => setBed(event.target.value)}
      options={beds.map(item => item.id)} placeholder="Belum ditetapkan" disabled={!room} />
    <p className="form-note" role="status">{!room ? 'Pilih ruang tujuan untuk melihat ketersediaan bed.' : beds.length
      ? beds.length + ' bed siap di ruang ini. Pilih sekarang atau tetapkan nanti dari admisi yang sama.'
      : 'Tidak ada bed siap di ruang ini. Admisi tetap dapat disimpan dengan status Menunggu Penempatan.'}</p>
    <label><span>Waktu masuk (WIB)<Required /></span><input name="at" type="datetime-local" required defaultValue={dateInput(new Date())} /></label>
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
    {outcome === 'Rawat Inap' && <p className="form-note">Setelah disimpan, petugas admisi melihat tombol Lanjutkan ke rawat inap pada kunjungan ini.</p>}
  </>;
}

const conditionalFields = new Set(['type', 'mode', 'outcome', 'status', 'kind']);

export function ActionDialog({ state, popup, onClose, onSubmit, busy, error }) {
  const { action, context } = popup;
  const details = getForm(state, action, context);
  const visit = state.visits.find(item => item.id === context.visit);
  const registration = action === 'registerVisit';
  const selectedNote = state.episodes.find(item => item.id === context.episode)?.notes?.find(item => item.id === context.item);
  const [creating, setCreating] = useState(false);
  const [values, setValues] = useState(() => ({
    ...(action === 'note' && { type: state.user.role === 'doctor' ? 'assessmentDoctor' : 'assessmentNurse' }),
    ...(action === 'amend' && { type: selectedNote?.type }),
    ...(action === 'changeTask' && { mode: 'Ubah instruksi' }),
    ...(action === 'plan' && { outcome: 'Lanjut rawat' }),
    ...(action === 'administer' && { status: 'Diberikan' }),
    ...(action === 'allergy' && { status: '' }),
    ...(action === 'instruction' && { kind: 'umum' }),
    ...(action === 'order' && context.type !== 'medication' && { type: 'lab' }),
    ...(action === 'visitOrder' && { type: 'exam' }),
  }));
  const dialogRef = useRef(null);
  const errorRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector('input:not([type=hidden]), select, textarea')?.focus();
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
      onSubmit(readForm(event.currentTarget));
    }} onChange={event => {
      const { name, value } = event.target;
      if (conditionalFields.has(name)) setValues(previous => ({ ...previous, [name]: value }));
    }}>
      <div className="dialog-content">
        {action !== 'session' && <p className="form-note">Tanda <Required /> wajib diisi.</p>}
        {action === 'admit' ? <AdmissionFields state={state} visit={visit} /> :
          action === 'visitDecision' ? <DecisionFields visit={visit} /> : <Template html={details.body} groups={groups} values={values} />}
        {notice}
      </div>
      <div className="dialog-footer">
        <button className="button outline" type="button" disabled={busy} onClick={dismiss}>Batal</button>
        <button className="button primary" type="submit" disabled={busy}>{busy ? 'Memproses…' : details.submit}</button>
      </div>
    </form>}
  </dialog>;
}
