import {
  CABLE_TYPES, DEVICE_TYPES, normalizeMac, POE_MODES, PORT_SPEEDS, PORT_TYPES,
  type Device, type NetworkData, type Operation, type Port,
} from '../../shared/model.ts';
import { linksOfPorts, mediumOf } from '../../shared/rules.ts';
import { SelectField, TextField } from './fields.tsx';
import { DEVICE_TYPE_LABELS, Icon, POE_LABELS, PORT_TYPE_LABELS } from './icons.tsx';
import { commit, describeLink, requestDelete, useApp } from './store.ts';

export function Inspector() {
  const data = useApp((state) => state.data)!;
  const nodes = useApp((state) => state.nodes);
  const edges = useApp((state) => state.edges);
  const deviceIds = nodes.filter((node) => node.selected).map((node) => node.id);
  const linkIds = edges.filter((edge) => edge.selected).map((edge) => edge.id);
  const device = deviceIds.length === 1 && linkIds.length === 0 ? data.devices.find((item) => item.id === deviceIds[0]) : undefined;
  const isSingleLink = linkIds.length === 1 && deviceIds.length === 0 && data.links.some((link) => link.id === linkIds[0]);

  return (
    <aside className="inspector" aria-label="Properties">
      {device ? (
        <DevicePanel key={device.id} device={device} data={data} />
      ) : isSingleLink ? (
        <LinkPanel key={linkIds[0]} linkId={linkIds[0]!} data={data} />
      ) : deviceIds.length + linkIds.length > 0 ? (
        <>
          <h2>{deviceIds.length + linkIds.length} items selected</h2>
          <button type="button" className="danger" onClick={() => requestDelete({ deviceIds, linkIds })}>Delete selection</button>
        </>
      ) : (
        <>
          <h2>Properties</h2>
          <p className="hint">Select a device, port or connection to edit it.</p>
          <p className="hint">Drag from one port to another to connect them. Hold Shift and drag to select several devices.</p>
        </>
      )}
    </aside>
  );
}

function DevicePanel({ device, data }: { device: Device; data: NetworkData }) {
  const openPortId = useApp((state) => state.openPortId);
  const ports = data.ports.filter((port) => port.deviceId === device.id);
  const update = (changes: Partial<Omit<Device, 'id'>>) => commit([{ op: 'update', table: 'devices', id: device.id, changes }]);

  function move(index: number, by: -1 | 1) {
    const order = [...ports];
    [order[index], order[index + by]] = [order[index + by]!, order[index]!];
    void commit(order.flatMap((port, sortOrder): Operation[] =>
      port.sortOrder === sortOrder ? [] : [{ op: 'update', table: 'ports', id: port.id, changes: { sortOrder } }],
    ));
  }

  return (
    <>
      <h2>Device</h2>
      <TextField label="Name" value={device.name} required maxLength={100} onCommit={(name) => update({ name })} />
      <SelectField label="Type" value={device.type} options={DEVICE_TYPES} labels={DEVICE_TYPE_LABELS} onChange={(type) => type && void update({ type })} />
      <TextField label="Notes" value={device.notes} multiline maxLength={5000} onCommit={(notes) => update({ notes })} />

      <div className="section-title">
        <h3>Ports</h3>
        <button type="button" onClick={() => useApp.setState({ addPortsTo: device.id })}><Icon name="plus" size={14} /> Add ports</button>
      </div>
      {ports.length === 0 && <p className="hint">This device has no ports yet.</p>}
      <ul className="port-list">
        {ports.map((port, index) => {
          const open = port.id === openPortId;
          return (
            <li key={port.id} className={open ? 'open' : undefined}>
              <div className="port-row">
                <button type="button" className="port-toggle" aria-expanded={open} onClick={() => useApp.setState({ openPortId: open ? null : port.id })}>
                  <span>{port.name}</span>
                  <small>{[PORT_TYPE_LABELS[port.type], port.speed].filter(Boolean).join(', ')}</small>
                </button>
                <button type="button" className="icon-button" aria-label={`Move ${port.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><Icon name="up" size={16} /></button>
                <button type="button" className="icon-button" aria-label={`Move ${port.name} down`} disabled={index === ports.length - 1} onClick={() => move(index, 1)}><Icon name="down" size={16} /></button>
              </div>
              {open && <PortForm port={port} data={data} />}
            </li>
          );
        })}
      </ul>

      <button type="button" className="danger" onClick={() => requestDelete({ deviceIds: [device.id] })}>Delete device</button>
    </>
  );
}

function PortForm({ port, data }: { port: Port; data: NetworkData }) {
  const links = linksOfPorts(data, [port.id]);
  const update = (changes: Partial<Omit<Port, 'id'>>) => commit([{ op: 'update', table: 'ports', id: port.id, changes }]);
  const isCable = mediumOf(port.type) === 'cable';

  return (
    <div className="port-form">
      <TextField label="Name" value={port.name} required maxLength={100} onCommit={(name) => update({ name })} />
      <div className="columns">
        <SelectField label="Type" value={port.type} options={PORT_TYPES} labels={PORT_TYPE_LABELS}
          onChange={(type) => type && void update(mediumOf(type) === 'cable' ? { type } : { type, poe: 'none' })} />
        <SelectField label="Speed" value={port.speed} options={PORT_SPEEDS} emptyLabel="Not set" onChange={(speed) => void update({ speed })} />
      </div>
      {isCable && <SelectField label="PoE" value={port.poe} options={POE_MODES} labels={POE_LABELS} onChange={(poe) => poe && void update({ poe })} />}
      <TextField
        label="MAC address"
        value={port.mac ?? ''}
        placeholder="AA:BB:CC:DD:EE:FF"
        maxLength={20}
        onCommit={async (text) => {
          const mac = text.trim() === '' ? null : normalizeMac(text);
          if (text.trim() !== '' && !mac) {
            useApp.setState({ error: 'MAC address must look like AA:BB:CC:DD:EE:FF' });
            return false;
          }
          // Same address in another notation: nothing to save, but show the stored notation again.
          return mac !== port.mac && update({ mac });
        }}
      />
      <TextField label="Notes" value={port.notes} multiline maxLength={5000} onCommit={(notes) => update({ notes })} />
      {links.length > 0 && (
        <div className="field">
          <span className="label">{links.length === 1 ? 'Connection' : 'Connections'}</span>
          <ul className="connections">
            {links.map((link) => (
              <li key={link.id}>
                <span>{describeLink(data, link.id)}</span>
                <button type="button" className="icon-button" aria-label={`Remove connection ${describeLink(data, link.id)}`} onClick={() => requestDelete({ linkIds: [link.id] })}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="danger" onClick={() => requestDelete({ portIds: [port.id] })}>Delete port</button>
    </div>
  );
}

function LinkPanel({ linkId, data }: { linkId: string; data: NetworkData }) {
  const link = data.links.find((item) => item.id === linkId)!;
  const medium = mediumOf(data.ports.find((port) => port.id === link.portAId)!.type);
  return (
    <>
      <h2>Connection</h2>
      <p>{describeLink(data, linkId)}</p>
      {medium === 'cable' ? (
        <SelectField label="Cable type" value={link.cableType} options={CABLE_TYPES} emptyLabel="Not set"
          onChange={(cableType) => void commit([{ op: 'update', table: 'links', id: linkId, changes: { cableType } }])} />
      ) : (
        <p className="hint">{medium === 'wifi' ? 'Wi-Fi connection' : 'Virtual connection'}, so there is no cable type.</p>
      )}
      <button type="button" className="danger" onClick={() => requestDelete({ linkIds: [linkId] })}>Delete connection</button>
    </>
  );
}
