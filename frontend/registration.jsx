import React, { useEffect, useRef, useState } from 'react';
import { birthDate, dateInput, initials } from '../public/ui.js';
import { api, readForm } from './api.js';
import { Icon } from './template.jsx';

export function Required() {
  return <span className="req" aria-hidden="true"> *</span>;
}

export function SelectField({ label, name, options, placeholder, ...props }) {
  return <label><span>{label}{props.required && <Required />}</span>
    <select name={name} {...props}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map(item => {
        const [value, text] = Array.isArray(item) ? item : [item, item];
        return <option key={value} value={value}>{text}</option>;
      })}
    </select>
  </label>;
}

function Field({ label, required, ...props }) {
  return <label><span>{label}{required ? <Required /> : ' (opsional)'}</span><input required={required} {...props} /></label>;
}

const choices = [
  ['old', 'Ya, pasien lama', 'Cari dari pasien yang sudah punya nomor RM.'],
  ['new', 'Belum, pasien baru', 'Isi biodata untuk membuat nomor RM baru.'],
];

export function Registration({ state, onRegister, onSaving, busy }) {
  const [mode, setMode] = useState('');
  const [query, setQuery] = useState('');
  const [results, setResults] = useState(null);
  const [reload, setReload] = useState(0);
  const [patient, setPatient] = useState(null);
  const [biodataError, setBiodataError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [unit, setUnit] = useState('');
  const searchRef = useRef(null);
  const nameRef = useRef(null);
  const unitRef = useRef(null);
  const errorRef = useRef(null);
  const creation = useRef(null);
  const locked = useRef(false);
  const currentQuery = query.trim();

  useEffect(() => {
    if (patient) unitRef.current?.querySelector('select')?.focus();
    else if (mode === 'old') searchRef.current?.focus();
    else if (mode === 'new') nameRef.current?.focus();
  }, [mode, patient]);

  useEffect(() => {
    if (biodataError) errorRef.current?.focus();
  }, [biodataError]);

  useEffect(() => {
    if (mode !== 'old' || patient || currentQuery.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await api('/api/patients?q=' + encodeURIComponent(currentQuery), undefined, controller.signal);
        if (!controller.signal.aborted) setResults({ query: currentQuery, rows });
      } catch (error) {
        if (!controller.signal.aborted) setResults({ query: currentQuery, error: error.message });
      }
    }, 200);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mode, patient, currentQuery, reload]);

  function changeMode(value) {
    setPatient(null);
    setUnit('');
    setMode(value);
    setBiodataError(null);
    setResults(null);
    creation.current = null;
  }

  async function savePatient(event) {
    event.preventDefault();
    if (locked.current) return;
    const input = readForm(event.currentTarget);
    const signature = JSON.stringify(input);
    if (creation.current?.signature !== signature) creation.current = { signature, key: crypto.randomUUID() };
    locked.current = true;
    setSaving(true);
    onSaving(true);
    setBiodataError(null);
    try {
      const saved = await api('/api/actions', { ...input, action: 'createPatient', clientRequest: creation.current.key });
      setPatient({ rm: saved.rm, name: saved.name, birth: input.birth, gender: input.gender });
    } catch (error) {
      setBiodataError({ message: error.message, existing: error.data?.existing });
    } finally {
      locked.current = false;
      setSaving(false);
      onSaving(false);
    }
  }

  const display = results?.query === currentQuery ? results : null;
  return <>
    <fieldset className="choice-set" disabled={saving || busy}>
      <legend>Apakah pasien pernah terdaftar di sini?<Required /></legend>
      <div className="choices">{choices.map(([value, label, note]) =>
        <label className="choice" key={value}>
          <input type="radio" name="patientType" value={value} checked={mode === value} onChange={() => changeMode(value)} />
          <span><strong>{label}</strong><small>{note}</small></span>
        </label>)}</div>
    </fieldset>
    {mode === 'old' && !patient && <>
      <label><span>Cari nama pasien</span>
        <span className="input-icon"><Icon name="search" />
          <input ref={searchRef} type="search" value={query} autoComplete="off" placeholder="Ketik nama atau nomor RM"
            aria-describedby="patient-search-hint"
            onChange={event => setQuery(event.target.value)}
            onKeyDown={event => {
              if (event.key !== 'ArrowDown' && event.key !== 'Enter') return;
              const first = display?.rows?.find(row => !row.activeEpisode && !row.activeVisit);
              if (!first) return;
              event.preventDefault();
              if (event.key === 'Enter') setPatient(first);
              else event.currentTarget.closest('.dialog-content')?.querySelector('.hit:not(:disabled)')?.focus();
            }} />
        </span>
      </label>
      <p id="patient-search-hint" className="hint">Ketik minimal 2 huruf nama atau nomor RM.</p>
      {currentQuery.length >= 2 && <div className="hits" aria-busy={!display}>
        {!display ? <p role="status">Mencari pasien…</p> : display.error ?
          <div><p className="form-error" role="alert">{display.error}</p>
            <button type="button" className="button outline" onClick={() => { setResults(null); setReload(value => value + 1); }}>Coba lagi</button></div> :
          display.rows.length ? <>
            <p className="result-count" role="status">{display.rows.length} pasien ditemukan</p>
            <ul className="hit-list">{display.rows.map(row => {
              const note = row.activeEpisode ? 'Sedang dirawat inap · ' + row.activeEpisode :
                row.activeVisit ? 'Punya kunjungan aktif · ' + row.activeVisit : '';
              return <li key={row.rm}><button className="hit" type="button" disabled={Boolean(note)}
                onClick={() => setPatient(row)} onKeyDown={event => {
                  if (!['ArrowDown', 'ArrowUp'].includes(event.key)) return;
                  event.preventDefault();
                  const hits = [...event.currentTarget.closest('.hit-list').querySelectorAll('.hit:not(:disabled)')];
                  const up = event.key === 'ArrowUp';
                  const next = hits[hits.indexOf(event.currentTarget) + (up ? -1 : 1)];
                  if (next) next.focus();
                  else if (up) searchRef.current?.focus();
                }}>
                <span className="avatar small" aria-hidden="true">{initials(row.name)}</span>
                <span className="hit-copy"><strong>{row.name}</strong><small>{row.rm} · Lahir {birthDate(row.birth)} · {row.gender}</small></span>
                {note && <span className="hit-note">{note}</span>}
              </button></li>;
            })}</ul>
          </> : <div className="no-hit">
            <p role="status">Pasien tidak ditemukan. Periksa ejaan atau coba nomor RM.</p>
            <button type="button" className="button outline" onClick={() => changeMode('new')}>Daftarkan sebagai pasien baru</button>
          </div>}
      </div>}
    </>}
    {mode === 'new' && !patient && <form className="conditional" onSubmit={savePatient} aria-busy={saving}>
      <fieldset disabled={saving} className="registration-fields">
        <legend className="sr-only">Biodata pasien baru</legend>
        <p className="form-note">Sistem memeriksa data ganda sebelum nomor RM dibuat.</p>
        <label><span>Nama lengkap<Required /></span><input ref={nameRef} name="name" required maxLength={100} autoComplete="off" /></label>
        <div className="form-grid">
          <SelectField label="Jenis kelamin" name="gender" required placeholder="Pilih" options={['Laki-laki', 'Perempuan']} defaultValue="" />
          <Field label="Tanggal lahir" name="birth" required type="date" min="1900-01-01" max={dateInput(new Date()).slice(0, 10)} />
          <Field label="NIK" name="nik" inputMode="numeric" maxLength={16} pattern="[0-9]{16}" title="16 digit angka" autoComplete="off" />
          <Field label="Nomor BPJS" name="bpjs" inputMode="numeric" maxLength={13} pattern="[0-9]{13}" title="13 digit angka" autoComplete="off" />
          <Field label="Telepon" name="phone" type="tel" maxLength={20} />
        </div>
        <label><span>Alamat (opsional)</span><textarea name="address" rows={3} maxLength={200} /></label>
        {biodataError && <div className="form-error" role="alert" tabIndex={-1} ref={errorRef}>
          <p>{biodataError.message}</p>
          {biodataError.existing && <button type="button" className="button outline" onClick={() => setPatient(biodataError.existing)}>
            Gunakan pasien yang sudah ada ({biodataError.existing.rm})
          </button>}
        </div>}
        <div className="button-row"><button className="button primary" type="submit" disabled={saving}>
          {saving ? 'Menyimpan biodata…' : 'Simpan biodata dan lanjutkan'}
        </button></div>
      </fieldset>
    </form>}
    {patient && <>
      <div className="patient-chip">
        <span className="avatar" aria-hidden="true">{initials(patient.name)}</span>
        <div><strong>{patient.name}</strong><small>{[patient.rm, patient.birth && 'Lahir ' + birthDate(patient.birth), patient.gender].filter(Boolean).join(' · ')}</small></div>
        <button type="button" className="button text" disabled={busy} onClick={() => changeMode(mode)}>Ganti pasien</button>
      </div>
      <form id="registration-form" className="conditional" onSubmit={event => {
        event.preventDefault();
        onRegister({ ...readForm(event.currentTarget), rm: patient.rm });
      }}>
        <div className="form-grid" ref={unitRef}>
          <SelectField label="Tujuan kunjungan" name="unit" required placeholder="Pilih tujuan" options={['Poli', 'IGD']}
            value={unit} onChange={event => setUnit(event.target.value)} />
          <SelectField label="Penjamin" name="payer" required options={['BPJS', 'Umum', 'Penjamin lainnya']} />
        </div>
        {unit === 'Poli' && <SelectField label="Poli tujuan" name="poli" required placeholder="Pilih poli" options={state.poli ?? []} defaultValue="" />}
        <label><span>Keluhan atau alasan kunjungan<Required /></span><textarea name="text" rows={3} required maxLength={2500} /></label>
        <Field label="Waktu kedatangan (WIB)" name="at" type="datetime-local" required defaultValue={dateInput(new Date())} />
        <button className="button primary" type="submit" disabled={busy}>Daftarkan kunjungan</button>
      </form>
    </>}
  </>;
}
