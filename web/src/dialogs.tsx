import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';
import { POE_MODES, PORT_SPEEDS, PORT_TYPES, type Operation, type Port, type PortType } from '../../shared/model.ts';
import { canHavePoe, mediumOf, nextStartNumber } from '../../shared/rules.ts';
import { Dialog } from './Dialog.tsx';
import { Field, SelectField } from './fields.tsx';
import { POE_LABELS, PORT_TYPE_LABELS } from './icons.tsx';
import { commit, newId, selectDevices, selectLink, useApp, type Warning } from './store.ts';

const MAX_PORTS = 128;

export function ConfirmDialog() {
  const confirmation = useApp((state) => state.confirmation);
  if (!confirmation) return null;
  const close = () => useApp.setState({ confirmation: null });
  const { title, details, action, onConfirm } = confirmation;
  return (
    <Dialog title={title} onClose={close}>
      <p>This also affects:</p>
      <ul className="details">{details.map((detail) => <li key={detail}>{detail}</li>)}</ul>
      <div className="actions">
        <button type="button" autoFocus onClick={close}>Cancel</button>
        <button type="button" className="danger solid" onClick={() => { close(); onConfirm(); }}>{action}</button>
      </div>
    </Dialog>
  );
}

export function AddPortsDialog() {
  const deviceId = useApp((state) => state.addPortsTo);
  return deviceId ? <AddPortsForm key={deviceId} deviceId={deviceId} /> : null;
}

function AddPortsForm({ deviceId }: { deviceId: string }) {
  const data = useApp((state) => state.data)!;
  const device = data.devices.find((item) => item.id === deviceId)!;
  const existing = data.ports.filter((port) => port.deviceId === deviceId);
  const names = existing.map((port) => port.name);
  const last = existing.findLast((port) => /\d$/.test(port.name) && mediumOf(port.type) === 'cable');

  const [count, setCount] = useState('1');
  const [prefix, setPrefix] = useState(last ? last.name.replace(/\d+$/, '') : 'Port ');
  const [customStart, setCustomStart] = useState<string | null>(null);
  const [type, setType] = useState<PortType>(last?.type ?? 'RJ45');
  const [speed, setSpeed] = useState<Port['speed']>(last ? last.speed : '1G');
  const [poe, setPoe] = useState<Port['poe']>('none');
  const [saving, setSaving] = useState(false);

  const amount = Number(count);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= MAX_PORTS;
  const start = customStart ?? String(nextStartNumber(names, prefix, validAmount ? amount : 1));
  const newNames = !validAmount ? []
    : start.trim() === '' && amount === 1 ? [prefix.trim()]
    : Array.from({ length: amount }, (_, i) => `${prefix}${Number(start) + i}`.trim());

  const taken = new Set(names.map((name) => name.toLowerCase()));
  const clash = newNames.find((name) => taken.has(name.toLowerCase()));
  const problem = !validAmount ? `Enter a number of interfaces from 1 to ${MAX_PORTS}.`
    : start.trim() === '' && amount > 1 ? 'Enter a start number to add several interfaces.'
    : !/^\d{0,6}$/.test(start.trim()) ? 'The start number must be a whole number.'
    : newNames.includes('') ? 'Enter a name.'
    : clash ? `This device already has an interface named ${clash}.`
    : null;

  const close = () => useApp.setState({ addPortsTo: null });

  async function submit() {
    if (problem || saving) return;
    setSaving(true);
    const first = Math.max(-1, ...existing.map((port) => port.sortOrder)) + 1;
    const saved = await commit(newNames.map((name, i): Operation => ({
      op: 'insert',
      table: 'ports',
      row: { id: newId(), deviceId, name, type, speed, poe: canHavePoe(type) ? poe : 'none', mac: null, notes: '', sortOrder: first + i, untaggedVlanId: null },
    })));
    setSaving(false);
    if (saved) close();
  }

  return (
    <Dialog title={`Add interfaces to ${device.name}`} onClose={close}>
      <form onSubmit={(event) => { event.preventDefault(); void submit(); }}>
        <div className="columns three">
          <Field label="Number of interfaces">
            {(id) => <input id={id} type="number" min={1} max={MAX_PORTS} autoFocus value={count} onChange={(event) => setCount(event.target.value)} />}
          </Field>
          <Field label="Name prefix">
            {(id) => <input id={id} value={prefix} maxLength={80} onChange={(event) => setPrefix(event.target.value)} />}
          </Field>
          <Field label="Start number">
            {(id) => <input id={id} inputMode="numeric" value={start} onChange={(event) => setCustomStart(event.target.value)} />}
          </Field>
        </div>
        <div className="columns three">
          <SelectField label="Type" value={type} options={PORT_TYPES} labels={PORT_TYPE_LABELS}
            onChange={(value) => {
              if (!value) return;
              setType(value);
              if (mediumOf(value) !== 'cable') setSpeed(null);
            }} />
          <SelectField label="Speed" value={speed} options={PORT_SPEEDS} emptyLabel="Not set" onChange={setSpeed} />
          {canHavePoe(type) && <SelectField label="PoE" value={poe} options={POE_MODES} labels={POE_LABELS} onChange={(value) => value && setPoe(value)} />}
        </div>
        <p className={problem ? 'inline-error' : 'hint'} aria-live="polite">
          {problem ?? `Adds ${newNames.length > 3 ? `${newNames[0]} to ${newNames.at(-1)}` : newNames.join(', ')}. ${amount === 1 ? 'Clear the start number to use only the prefix as name.' : ''}`}
        </p>
        <div className="actions">
          <button type="button" onClick={close}>Cancel</button>
          <button type="submit" className="primary" disabled={problem !== null || saving}>{amount === 1 ? 'Add interface' : 'Add interfaces'}</button>
        </div>
      </form>
    </Dialog>
  );
}

export function WarningsDialog({ onClose }: { onClose: () => void }) {
  const warnings = useApp((state) => state.warnings);
  const { fitView } = useReactFlow();

  function show({ target }: Warning) {
    onClose();
    if ('subnetId' in target) return useApp.setState({ panel: 'ip', openSubnetId: target.subnetId });
    let nodeIds: string[];
    if ('linkId' in target) {
      selectLink(target.linkId);
      const edge = useApp.getState().edges.find((item) => item.id === target.linkId)!;
      nodeIds = [edge.source, edge.target];
    } else {
      selectDevices(target.deviceIds);
      nodeIds = target.deviceIds;
    }
    void fitView({ nodes: nodeIds.map((id) => ({ id })), maxZoom: 1, padding: '80px', duration: 300 });
  }

  return (
    <Dialog title="Warnings" onClose={onClose}>
      {warnings.length === 0 && <p>There are no warnings.</p>}
      <ul className="warnings">
        {warnings.map((warning) => (
          <li key={warning.title + warning.message}>
            <div>
              <strong>{warning.title}</strong>
              <p>{warning.message}</p>
            </div>
            <button type="button" onClick={() => show(warning)}>Show</button>
          </li>
        ))}
      </ul>
      <div className="actions"><button type="button" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}
