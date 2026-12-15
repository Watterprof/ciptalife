import React, { useLayoutEffect, useRef, useState } from 'react';
import { bedLabels, counts, person, rupiah } from '../public/ui.js';
import { roomGroups } from '../src/inpatient-metrics.js';
import { api } from './api.js';
import { ActionButton, Badge, DataTable, Heading, LinkButton, Panel } from './common.jsx';
import { Icon } from './template.jsx';

function activeTariffFor(tariffs, code, now) {
  if (!code) return null;
  const time = Date.parse(now);
  return (tariffs ?? [])
    .filter(row => row.code === code && row.active && Date.parse(row.validFrom) <= time && (!row.validTo || time < Date.parse(row.validTo)))
    .sort((a, b) => Date.parse(b.validFrom) - Date.parse(a.validFrom))[0] ?? null;
}

function RoomDialog({ state, editingRoom, onClose, onSaved }) {
  const isEdit = Boolean(editingRoom);
  const existingGroups = roomGroups(state.rooms);
  const existingBeds = isEdit ? state.beds.filter(bed => bed.room === editingRoom.id) : [];
  const hasOccupied = existingBeds.some(bed => bed.status === 'occupied');
  const doctors = state.users.filter(user => user.role === 'doctor');
  const nurses = state.users.filter(user => user.role === 'nurse');
  const roomTariffs = (state.tariffs ?? []).filter(row => row.category === 'kamar');
  const uniqueTariffCodes = [...new Set(roomTariffs.map(row => row.code))];

  const [id, setId] = useState(editingRoom?.id ?? '');
  const [name, setName] = useState(editingRoom?.name ?? '');
  const [group, setGroup] = useState(editingRoom?.group ?? '');
  const [className, setClassName] = useState(editingRoom?.className ?? 'Kelas I');
  const [block, setBlock] = useState(editingRoom?.block ?? '-');
  const [floor, setFloor] = useState(editingRoom?.floor ?? '1');
  const [active, setActive] = useState(editingRoom ? editingRoom.active !== false : true);
  const [picDoctor, setPicDoctor] = useState(editingRoom?.picDoctor ?? '');
  const [picNurse, setPicNurse] = useState(editingRoom?.picNurse ?? '');
  const [supportTeam, setSupportTeam] = useState(editingRoom?.supportTeam ?? []);
  const [tariff, setTariff] = useState(editingRoom?.tariff ?? '');
  const [beds, setBeds] = useState(() => isEdit
    ? existingBeds.map(bed => ({
      id: bed.id,
      suffix: bed.id.replace(editingRoom.id + '-', ''),
      status: bed.status,
      occupiedBy: state.episodes.find(ep => ep.id === bed.episode)?.name ?? null,
      isNew: false,
    }))
    : [{ id: '', suffix: '01', status: 'ready', occupiedBy: null, isNew: true }]);
  const [newSuffix, setNewSuffix] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const requestRef = useRef(crypto.randomUUID());
  const dialogRef = useRef(null);
  const errorRef = useRef(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    dialog.querySelector('input:not([readonly]):not([disabled]), select')?.focus();
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);

  function toggleTeamMember(userId) {
    setSupportTeam(prev => prev.includes(userId) ? prev.filter(item => item !== userId) : [...prev, userId]);
  }

  function addBedRow() {
    const clean = newSuffix.trim().toUpperCase();
    if (!clean) {
      setError('Isi kode atau nomor bed baru terlebih dahulu.');
      return;
    }
    if (!/^[A-Z0-9]+$/.test(clean)) {
      setError('Kode bed hanya boleh berisi huruf dan angka.');
      return;
    }
    if (beds.some(row => row.suffix === clean)) {
      setError('Kode bed ' + clean + ' sudah ada dalam daftar ruangan ini.');
      return;
    }
    setError('');
    setBeds(prev => [...prev, { id: '', suffix: clean, status: 'ready', occupiedBy: null, isNew: true }]);
    setNewSuffix('');
  }

  function updateBedStatus(index, nextStatus) {
    setBeds(prev => prev.map((row, idx) => (idx === index ? { ...row, status: nextStatus } : row)));
  }

  function removeNewBed(index) {
    setBeds(prev => prev.filter((_, idx) => idx !== index));
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await api('/api/actions', {
        action: 'saveRoom',
        mode: isEdit ? 'edit' : 'create',
        id: id.trim().toUpperCase(),
        name: name.trim(),
        group: group.trim(),
        className: className.trim(),
        block: block.trim(),
        floor: floor.trim(),
        active,
        picDoctor,
        picNurse,
        supportTeam,
        tariff,
        beds: beds.map(row => ({
          ...(row.isNew ? { suffix: row.suffix } : { id: row.id }),
          status: row.status,
        })),
        clientRequest: requestRef.current,
      });
      await onSaved(result.message);
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  const dismiss = () => { if (!busy) onClose(); };

  return <dialog id="dialog" className="dialog-wide" ref={dialogRef} aria-labelledby="room-dialog-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <div className="dialog-head">
      <div>
        <h2 id="room-dialog-title">{isEdit ? 'Ubah Parameter Ruangan · ' + editingRoom.name : 'Tambah Ruangan'}</h2>
        <p>Konfigurasi ruangan, daftar bed, penanggung jawab, tim pendukung, dan referensi tarif kamar.</p>
      </div>
      <button className="icon-button" type="button" onClick={dismiss} disabled={busy} aria-label="Tutup formulir">
        <Icon name="close" />
      </button>
    </div>
    <form onSubmit={handleSubmit}>
      <div className="dialog-content">
        <div className="form-grid">
          <label>
            <span>Kode ruangan<span className="req" aria-hidden="true"> *</span></span>
            <input name="id" value={id} onChange={e => setId(e.target.value.toUpperCase())}
              readOnly={isEdit} required maxLength={16} placeholder="Contoh: E atau VIP1" />
          </label>
          <label>
            <span>Nama ruangan<span className="req" aria-hidden="true"> *</span></span>
            <input name="name" value={name} onChange={e => setName(e.target.value)}
              required maxLength={100} placeholder="Contoh: Ruang Kenanga" />
          </label>
          <label>
            <span>Kelompok / Bagian (opsional)</span>
            <input name="group" list="room-group-options" value={group} onChange={e => setGroup(e.target.value)}
              maxLength={80} placeholder="Contoh: Bangsal Rawat Dewasa" />
            <datalist id="room-group-options">
              {existingGroups.map(item => <option key={item} value={item} />)}
            </datalist>
          </label>
          <label>
            <span>Kelas / Kategori</span>
            <input name="className" value={className} onChange={e => setClassName(e.target.value)}
              maxLength={40} placeholder="Kelas I, Kelas II, Isolasi, …" />
          </label>
          <label>
            <span>Blok (opsional)</span>
            <input name="block" value={block} onChange={e => setBlock(e.target.value)} maxLength={20} />
          </label>
          <label>
            <span>Lantai (opsional)</span>
            <input name="floor" value={floor} onChange={e => setFloor(e.target.value)} maxLength={20} />
          </label>
        </div>

        <div className="form-grid">
          <label>
            <span>Status ruangan</span>
            <select name="active" value={active ? 'true' : 'false'}
              onChange={e => setActive(e.target.value === 'true')}
              disabled={hasOccupied && active}>
              <option value="true">Aktif (operasional)</option>
              <option value="false">Nonaktif (dikecualikan dari admisi)</option>
            </select>
            {hasOccupied && <small>Ruangan dengan bed terisi tetap aktif selama ada pasien dirawat.</small>}
          </label>
          <label>
            <span>Referensi tarif kamar</span>
            <select name="tariff" value={tariff} onChange={e => setTariff(e.target.value)}>
              <option value="">Belum ditetapkan</option>
              {uniqueTariffCodes.map(code => {
                const live = activeTariffFor(roomTariffs, code, state.now) ?? roomTariffs.find(item => item.code === code);
                return <option key={code} value={code}>
                  {code} · {live?.name ?? code}{live?.price !== undefined ? ' · ' + rupiah(live.price) + '/' + live.unit : ''}
                </option>;
              })}
            </select>
          </label>
          <label>
            <span>Dokter penanggung jawab</span>
            <select name="picDoctor" value={picDoctor} onChange={e => setPicDoctor(e.target.value)}>
              <option value="">Belum ditetapkan</option>
              {doctors.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
            </select>
          </label>
          <label>
            <span>Perawat penanggung jawab</span>
            <select name="picNurse" value={picNurse} onChange={e => setPicNurse(e.target.value)}>
              <option value="">Belum ditetapkan</option>
              {nurses.map(user => <option key={user.id} value={user.id}>{user.name}</option>)}
            </select>
          </label>
        </div>

        <fieldset className="choice-set">
          <legend>Tim pendukung ruangan (opsional)</legend>
          <div className="team-checks">
            {state.users.map(user => <label key={user.id} className="check-field">
              <input type="checkbox" checked={supportTeam.includes(user.id)} onChange={() => toggleTeamMember(user.id)} />
              <span>{user.name} <small>({state.roles[user.role]})</small></span>
            </label>)}
          </div>
        </fieldset>

        <fieldset className="choice-set">
          <legend>Daftar bed dan status ({beds.length} bed)</legend>
          <div className="bed-param-list">
            {beds.map((bed, index) => <div key={bed.id || 'new-' + bed.suffix} className="bed-param-row">
              <strong>{(id.trim().toUpperCase() || '?') + '-' + bed.suffix}</strong>
              {bed.status === 'occupied' ? (
                <span className="bed-param-locked">
                  <Badge tone="blue">Terisi</Badge>
                  <small>{bed.occupiedBy ? 'Ditempati ' + bed.occupiedBy : 'Sedang terisi'}</small>
                </span>
              ) : (
                <select aria-label={'Status bed ' + bed.suffix} value={bed.status}
                  onChange={e => updateBedStatus(index, e.target.value)}>
                  <option value="ready">Tersedia (operasional)</option>
                  {!bed.isNew && <option value="cleaning">Pembersihan</option>}
                  <option value="inactive">Nonaktif (tidak operasional)</option>
                </select>
              )}
              {bed.isNew && <button type="button" className="button text" onClick={() => removeNewBed(index)}>Hapus</button>}
            </div>)}
          </div>
          <div className="bed-add-row">
            <input value={newSuffix} onChange={e => setNewSuffix(e.target.value)}
              placeholder="Nomor bed baru, mis. 07" maxLength={8} aria-label="Nomor bed baru" />
            <button type="button" className="button outline" onClick={addBedRow}>
              <Icon name="plus" />Tambah bed
            </button>
          </div>
        </fieldset>

        {error && <p className="form-error" role="alert" tabIndex={-1} ref={errorRef}>{error}</p>}
      </div>
      <div className="dialog-footer">
        <button className="button outline" type="button" disabled={busy} onClick={dismiss}>Batal</button>
        <button className="button primary" type="submit" disabled={busy}>
          {busy ? 'Menyimpan…' : 'Simpan Ruangan'}
        </button>
      </div>
    </form>
  </dialog>;
}

export function RoomsPage({ state, onRefresh, onNotice }) {
  const canEdit = state.user.role === 'admin';
  const canPrepareBed = canEdit || state.user.role === 'nurse';
  const [dialogState, setDialogState] = useState(null);
  const groups = roomGroups(state.rooms);

  async function handleSaved(message) {
    setDialogState(null);
    const next = await onRefresh();
    onNotice(message + (next ? '' : ' Muat ulang untuk melihat perubahan.'));
  }

  return <>
    <Heading title="Parameter Ruangan"
      description="Konfigurasi terpusat ruangan, kapasitas bed aktif, dokter dan perawat penanggung jawab, tim pendukung, serta referensi tarif kamar.">
      {canEdit && <LinkButton href="tariffs" label="Master tarif" variant="outline" icon="bill" />}
      {canEdit && <button type="button" className="button primary" onClick={() => setDialogState({ mode: 'create', room: null })}>
        <Icon name="plus" />Tambah Ruangan
      </button>}
    </Heading>

    <Panel title={'Daftar Ruangan (' + state.rooms.length + ')'}
      subtitle={groups.length
        ? 'Kelompok terdaftar: ' + groups.join(', ') + '. Ruangan tanpa kelompok tetap tampil dan beroperasi.'
        : 'Seluruh ruangan beroperasi tanpa pengelompokan bagian.'}>
      <DataTable label="Parameter Ruangan" className="patient-table"
        headers={['Kode & Ruangan', 'Kelompok / Bagian', 'Kapasitas Bed Aktif', 'Penanggung Jawab & Tim', 'Referensi Tarif', 'Status', ...(canEdit ? ['Aksi'] : [])]}
        empty="Belum ada ruangan terdaftar."
        rows={state.rooms.map(room => {
          const roomBeds = state.beds.filter(bed => bed.room === room.id);
          const stats = counts(roomBeds);
          const isActive = room.active !== false;
          const activeCapacity = isActive ? stats.total - stats.inactive : 0;
          const tariff = activeTariffFor(state.tariffs, room.tariff, state.now);
          const teamNames = (room.supportTeam ?? []).map(uid => person(state, uid));
          return {
            key: room.id,
            cells: [
              <>
                <strong>{room.name}</strong>
                <small>{[room.id, room.className, room.block && room.block !== '-' && 'Blok ' + room.block, room.floor && room.floor !== '-' && 'Lt ' + room.floor].filter(Boolean).join(' · ')}</small>
              </>,
              room.group ? room.group : <span className="muted">Tanpa kelompok</span>,
              <>
                <strong>{activeCapacity} bed aktif</strong>
                <small>{stats.occupied} terisi · {isActive ? stats.ready : 0} siap · {stats.cleaning} bersih · {stats.inactive} nonaktif</small>
              </>,
              <>
                <div><small>Dokter PJ:</small> <strong>{room.picDoctor ? person(state, room.picDoctor) : 'Belum ditetapkan'}</strong></div>
                <div><small>Perawat PJ:</small> <strong>{room.picNurse ? person(state, room.picNurse) : 'Belum ditetapkan'}</strong></div>
                {teamNames.length > 0 && <small>Tim: {teamNames.join(', ')}</small>}
              </>,
              room.tariff
                ? (tariff
                  ? <><strong>{room.tariff}</strong><small>{tariff.name} · {rupiah(tariff.price)}/{tariff.unit}</small></>
                  : <><strong>{room.tariff}</strong><small className="warn-text">Tarif belum aktif di master</small></>)
                : <span className="muted">Belum ditetapkan</span>,
              <Badge tone={isActive ? 'green' : 'neutral'}>{isActive ? 'Aktif' : 'Nonaktif'}</Badge>,
              ...(canEdit ? [<button type="button" className="button outline" onClick={() => setDialogState({ mode: 'edit', room })}>Ubah</button>] : []),
            ],
          };
        })} />
    </Panel>

    {canPrepareBed && <Panel title="Bed dalam pembersihan">
      <DataTable label="Bed dalam pembersihan" headers={['Ruangan', 'Bed', 'Aksi']}
        empty="Tidak ada bed dalam pembersihan."
        rows={state.beds.filter(bed => bed.status === 'cleaning' &&
          state.rooms.some(room => room.id === bed.room && room.active !== false)).map(bed => ({
          key: bed.id,
          cells: [state.rooms.find(room => room.id === bed.room)?.name, bed.id,
            <ActionButton action="bedStatus" label="Konfirmasi bed siap" icon="check" data={{ bed: bed.id, status: 'ready' }} />],
        }))} />
    </Panel>}

    {dialogState && <RoomDialog
      key={dialogState.mode + ':' + (dialogState.room?.id ?? 'new')}
      state={state}
      editingRoom={dialogState.room}
      onClose={() => setDialogState(null)}
      onSaved={handleSaved}
    />}
  </>;
}
