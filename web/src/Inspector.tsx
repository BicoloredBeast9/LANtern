import {
  ACCESS_TYPES, CABLE_TYPES, DEVICE_TYPES, LAYERS, LINE_SHAPES, displayName, normalizeMac, POE_MODES, PORT_SPEEDS, PORT_TYPES, ZONE_PATTERNS,
  type Device, type NetworkData, type Operation, type Port, type Zone,
} from '../../shared/model.ts';
import { useState } from 'react';
import { canHavePoe, canHost, canPublishVia, isPublisher, isService, isSoftware, linksOfPorts, mediumOf } from '../../shared/rules.ts';
import { createVlanLookup } from '../../shared/vlans.ts';
import { DeviceAddresses } from './DeviceAddresses.tsx';
import { CheckboxList, ColorField, Field, SelectField, TextField, VlanSelect } from './fields.tsx';
import { ACCESS_LABELS, DEVICE_TYPE_LABELS, Icon, POE_LABELS, PORT_TYPE_LABELS } from './icons.tsx';
import { addSoftware, commit, describeLink, newId, PUBLISH_EDGE, requestDelete, useApp } from './store.ts';

export function Inspector() {
  const data = useApp((state) => state.data)!;
  const nodes = useApp((state) => state.nodes);
  const edges = useApp((state) => state.edges);
  const zoneNodes = useApp((state) => state.zoneNodes);
  const deviceIds = nodes.filter((node) => node.selected).map((node) => node.id);
  const linkIds = edges.filter((edge) => edge.selected).map((edge) => edge.id);
  const zoneIds = zoneNodes.filter((node) => node.selected).map((node) => node.id);
  const count = deviceIds.length + linkIds.length + zoneIds.length;
  const device = deviceIds.length === 1 && count === 1 ? data.devices.find((item) => item.id === deviceIds[0]) : undefined;
  const zone = zoneIds.length === 1 && count === 1 ? data.zones.find((item) => item.id === zoneIds[0]) : undefined;
  const isSingleLink = linkIds.length === 1 && count === 1 && data.links.some((link) => link.id === linkIds[0]);

  return (
    <aside className={count > 0 ? 'inspector' : 'inspector idle'} aria-label="Properties">
      {device ? (
        <DevicePanel key={device.id} device={device} data={data} />
      ) : isSingleLink ? (
        <LinkPanel key={linkIds[0]} linkId={linkIds[0]!} data={data} />
      ) : linkIds.length === 1 && count === 1 && linkIds[0]!.startsWith(PUBLISH_EDGE) ? (
        <>
          <h2>Public line</h2>
          <p className="hint">{publicLine(data, linkIds[0]!.slice(PUBLISH_EDGE.length))}</p>
          <button type="button" className="danger" onClick={() => requestDelete({ links: linkIds })}>Delete line</button>
        </>
      ) : zone ? (
        <ZonePanel key={zone.id} zone={zone} data={data} />
      ) : count > 0 ? (
        <>
          <h2>{count} items selected</h2>
          <button type="button" className="danger" onClick={() => requestDelete({ devices: deviceIds, links: linkIds, zones: zoneIds })}>Delete selection</button>
        </>
      ) : (
        <>
          <h2>Properties</h2>
          <p className="hint">Select a device, interface or connection to edit it.</p>
          <p className="hint">Drag from one interface to another to connect them. Hold Shift and drag to select several devices.</p>
        </>
      )}
    </aside>
  );
}

const LAYER_LABELS = { hardware: 'Hardware', software: 'Software', public: 'Public access' } as const;
const PATTERN_LABELS = { none: 'None', dots: 'Dots', stripes: 'Stripes', grid: 'Grid' } as const;

function ZonePanel({ zone, data }: { zone: Zone; data: NetworkData }) {
  const update = (changes: Partial<Omit<Zone, 'id'>>) => commit([{ op: 'update', table: 'zones', id: zone.id, changes }]);
  const vlan = data.vlans.find((item) => item.id === zone.vlanId);
  return (
    <>
      <h2>Zone</h2>
      {vlan ? (
        <Field label="Name">{(id) => <input id={id} value={vlan.name} disabled />}</Field>
      ) : (
        <TextField label="Name" value={zone.name} required maxLength={100} onCommit={(name) => update({ name })} />
      )}
      {data.vlans.length === 0 ? (
        <p className="hint">Add VLANs on the VLANs tab to link one to this zone.</p>
      ) : (
        <VlanSelect label="VLAN" vlans={data.vlans} value={zone.vlanId} onChange={(vlanId) => void update({ vlanId })} />
      )}
      {vlan ? (
        <p className="hint">The zone has the name and colour of its VLAN.</p>
      ) : (
        <ColorField label="Colour" value={zone.color} onCommit={(color) => void update({ color })} />
      )}
      <SelectField label="Pattern" value={zone.pattern} options={ZONE_PATTERNS} labels={PATTERN_LABELS}
        onChange={(pattern) => pattern && void update({ pattern })} />
      <p className="hint">{zone.locked
        ? 'This zone is locked. Click the lock on the zone to move or resize it.'
        : 'Drag the zone to move it. Drag its edges or corners to resize it.'}</p>
      <button type="button" className="danger" onClick={() => requestDelete({ zones: [zone.id] })}>Delete zone</button>
    </>
  );
}

function publicLine(data: NetworkData, deviceId: string): string {
  const device = data.devices.find((item) => item.id === deviceId);
  const via = data.devices.find((item) => item.id === device?.publishedViaId);
  return device && via ? `${displayName(via)} → ${displayName(device)}` : '';
}

function DevicePanel({ device, data }: { device: Device; data: NetworkData }) {
  const openPortId = useApp((state) => state.openPortId);
  const [pickingType, setPickingType] = useState(false);
  const ports = data.ports.filter((port) => port.deviceId === device.id);
  const update = (changes: Partial<Omit<Device, 'id'>>) => commit([{ op: 'update', table: 'devices', id: device.id, changes }]);

  function move(index: number, by: -1 | 1) {
    const order = [...ports];
    [order[index], order[index + by]] = [order[index + by]!, order[index]!];
    void commit(order.flatMap((port, sortOrder): Operation[] =>
      port.sortOrder === sortOrder ? [] : [{ op: 'update', table: 'ports', id: port.id, changes: { sortOrder } }],
    ));
  }

  const internet = device.type === 'internet';
  const platform = device.type === 'hypervisor' || device.type === 'vm';
  const group = internet ? 'Internet' : device.type === 'tunnel' ? 'Tunnel' : platform ? 'Platform' : isSoftware(device.type) ? 'Service' : 'Device';
  const hosts = data.devices.filter((host) => host.id !== device.id && canHost(host.type, device.type));
  const publishers = data.devices.filter((item) => canPublishVia(data.devices, device.id, item.id));
  // Offered where it is common. Under "Runs on", any other device can still be picked.
  const computer = ['server', 'sbc', 'pc', 'laptop', 'other'].includes(device.type);
  const typeLabel = DEVICE_TYPE_LABELS[device.type];

  function changeType(type: Device['type']) {
    const host = data.devices.find((item) => item.id === device.hostId);
    const changes: Partial<Omit<Device, 'id'>> = { type };
    if (host && !canHost(host.type, type)) changes.hostId = null;
    if (type !== device.type && !(isService(type) && isService(device.type))) changes.publishedViaId = null;
    const published = isPublisher(type) ? [] : data.devices.filter((item) => item.publishedViaId === device.id);
    void commit([
      ...published.map((item): Operation => ({ op: 'update', table: 'devices', id: item.id, changes: { publishedViaId: null } })),
      { op: 'update', table: 'devices', id: device.id, changes },
    ]);
  }

  return (
    <>
      <div className="panel-title">
        <h2>{internet || typeLabel === group ? group : `${group} · ${typeLabel}`}</h2>
        {!internet && (
          <button type="button" className="link" aria-expanded={pickingType} onClick={() => setPickingType(!pickingType)}>
            {pickingType ? 'Cancel' : 'Change type'}
          </button>
        )}
      </div>
      {pickingType && (
        <SelectField label="Type" value={device.type} options={DEVICE_TYPES.filter((type) => type !== 'internet')} labels={DEVICE_TYPE_LABELS}
          onChange={(type) => { if (type) changeType(type); setPickingType(false); }} />
      )}
      <TextField label="Name" value={device.name} required={!internet} placeholder={internet ? 'No name' : undefined} maxLength={100} onCommit={(name) => update({ name })} />
      {internet && (
        <SelectField label="Layer" value={device.layer} options={LAYERS} emptyLabel="Automatic" labels={LAYER_LABELS}
          onChange={(layer) => void update({ layer })} />
      )}
      {internet && <p className="hint">{device.layer ? 'The globe is hidden together with this layer.' : 'The globe shows with Hardware and with Public access.'}</p>}
      {group === 'Device' && <TextField label="Manufacturer" value={device.vendor} maxLength={100} onCommit={(vendor) => update({ vendor })} />}
      {group === 'Device' && <TextField label="Model" value={device.model} maxLength={100} onCommit={(model) => update({ model })} />}
      {group === 'Device' && <TextField label="Firmware version" value={device.firmware} maxLength={100} onCommit={(firmware) => update({ firmware })} />}
      {isService(device.type) && (
        <>
          <TextField label="Port" value={device.servicePort === null ? '' : String(device.servicePort)} placeholder="8080" maxLength={5}
            onCommit={(value) => update({ servicePort: value.trim() === '' ? null : Number(value) || 0 })} />
          <TextField label="Domain name" value={device.domain} placeholder="app.example.com" maxLength={253} onCommit={(domain) => update({ domain })} />
          <SelectField label="Reachable" value={device.access} options={ACCESS_TYPES} emptyLabel="Not set" labels={ACCESS_LABELS}
            onChange={(access) => void update(access === 'public' ? { access } : { access, publishedViaId: null })} />
          {device.access === 'public' && (
            <>
              <SelectField label="Published via" value={device.publishedViaId} options={publishers.map((item) => item.id)} emptyLabel="Not set"
                labels={Object.fromEntries(publishers.map((item) => [item.id, item.name]))}
                onChange={(publishedViaId) => void update({ publishedViaId })} />
              {publishers.length === 0 && <p className="hint">Add a Cloudflare Tunnel from the Software tab first.</p>}
            </>
          )}
        </>
      )}
      {isSoftware(device.type) && (
        <SelectField label="Runs on" value={device.hostId} options={hosts.map((host) => host.id)} emptyLabel="Not set"
          labels={Object.fromEntries(hosts.map((host) => [host.id, host.name]))}
          onChange={(hostId) => void update({ hostId })} />
      )}
      {(computer || isSoftware(device.type)) && (['hypervisor', 'vm', 'container', 'service'] as const).filter((type) => canHost(device.type, type)).map((type) => (
        <button key={type} type="button" onClick={() => void addSoftware(device.id, type)}>
          <Icon name="plus" size={14} /> Add {type === 'vm' ? 'VM' : type}
        </button>
      ))}
      {(isService(device.type) || device.type === 'tunnel') && <p className="hint">Drag from an orange point to draw a public line, in this order: internet, tunnel, proxy, service.</p>}
      <TextField label="Notes" value={device.notes} multiline maxLength={5000} onCommit={(notes) => update({ notes })} />

      <DeviceAddresses device={device} data={data} />

      {!internet && device.type !== 'tunnel' && (
        <>
          <div className="section-title">
            <h3>Interfaces</h3>
            <button type="button" onClick={() => useApp.setState({ addPortsTo: device.id })}><Icon name="plus" size={14} /> Add interfaces</button>
          </div>
          {ports.length === 0 && <p className="hint">This device has no interfaces yet.</p>}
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
        </>
      )}

      {(!internet || data.devices.filter((item) => item.type === 'internet').length > 1) && <button type="button" className="danger" onClick={() => requestDelete({ devices: [device.id] })}>Delete {group.toLowerCase()}</button>}
    </>
  );
}

function PortForm({ port, data }: { port: Port; data: NetworkData }) {
  const links = linksOfPorts(data, [port.id]);
  const update = (changes: Partial<Omit<Port, 'id'>>) => commit([{ op: 'update', table: 'ports', id: port.id, changes }]);
  const taggedRows = new Map(data.portTaggedVlans.filter((item) => item.portId === port.id).map((item) => [item.vlanId, item.id]));
  const untag = (vlanIds: Iterable<string>) => [...vlanIds].filter((id) => taggedRows.has(id))
    .map((id): Operation => ({ op: 'delete', table: 'portTaggedVlans', id: taggedRows.get(id)! }));

  function changeType(type: Port['type']) {
    const changes: Partial<Omit<Port, 'id'>> = { type };
    if (!canHavePoe(type)) changes.poe = 'none';
    if (type === 'wifi') changes.untaggedVlanId = null;
    void commit([...(type === 'wifi' ? untag(taggedRows.keys()) : []), { op: 'update', table: 'ports', id: port.id, changes }]);
  }

  return (
    <div className="port-form">
      <TextField label="Name" value={port.name} required maxLength={100} onCommit={(name) => update({ name })} />
      <div className="columns">
        <SelectField label="Type" value={port.type} options={PORT_TYPES} labels={PORT_TYPE_LABELS}
          onChange={(type) => type && changeType(type)} />
        <SelectField label="Speed" value={port.speed} options={PORT_SPEEDS} emptyLabel="Not set" onChange={(speed) => void update({ speed })} />
      </div>
      {canHavePoe(port.type) && <SelectField label="PoE" value={port.poe} options={POE_MODES} labels={POE_LABELS} onChange={(poe) => poe && void update({ poe })} />}
      {port.type === 'wifi' ? (
        <p className="hint">Wi-Fi interfaces get their VLANs from the SSIDs, on the Wi-Fi tab.</p>
      ) : data.vlans.length === 0 ? (
        <p className="hint">Add VLANs on the VLANs tab to assign them to this interface.</p>
      ) : (
        <>
          <VlanSelect label="Untagged VLAN" vlans={data.vlans} value={port.untaggedVlanId}
            onChange={(untaggedVlanId) => void commit([
              ...untag(untaggedVlanId ? [untaggedVlanId] : []),
              { op: 'update', table: 'ports', id: port.id, changes: { untaggedVlanId } },
            ])} />
          <CheckboxList
            label="Tagged VLANs"
            empty="All VLANs are in use as untagged VLAN."
            items={data.vlans.filter((vlan) => vlan.id !== port.untaggedVlanId).map((vlan) => (
              { id: vlan.id, label: `${vlan.vid} ${vlan.name}`, color: vlan.color, checked: taggedRows.has(vlan.id) }
            ))}
            onToggle={(vlanId, checked) => void commit(checked
              ? [{ op: 'insert', table: 'portTaggedVlans', row: { id: newId(), portId: port.id, vlanId } }]
              : untag([vlanId]))}
          />
        </>
      )}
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
                <button type="button" className="icon-button" aria-label={`Remove connection ${describeLink(data, link.id)}`} onClick={() => requestDelete({ links: [link.id] })}><Icon name="close" size={14} /></button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="danger" onClick={() => requestDelete({ ports: [port.id] })}>Delete interface</button>
    </div>
  );
}

function LinkPanel({ linkId, data }: { linkId: string; data: NetworkData }) {
  const link = data.links.find((item) => item.id === linkId)!;
  const ends = data.ports.filter((port) => port.id === link.portAId || port.id === link.portBId);
  const medium = mediumOf(ends[0]!.type);
  const { untagged, tagged, problems } = createVlanLookup(data).ofLink(link);
  const vlans = untagged ? [untagged, ...tagged] : tagged;
  // Offer what these devices broadcast, and keep showing the current choice if that changed.
  const ssids = data.ssids.filter((ssid) => ssid.id === link.ssidId || data.ssidAccessPoints.some(
    (item) => item.ssidId === ssid.id && ends.some((port) => port.deviceId === item.deviceId)));
  return (
    <>
      <h2>Connection</h2>
      <p>{describeLink(data, linkId)}</p>
      {medium === 'cable' ? (
        <SelectField label="Cable type" value={link.cableType} options={CABLE_TYPES} emptyLabel="Not set"
          onChange={(cableType) => void commit([{ op: 'update', table: 'links', id: linkId, changes: { cableType } }])} />
      ) : medium === 'wifi' ? (
        <>
          <SelectField label="SSID" value={link.ssidId} options={ssids.map((ssid) => ssid.id)} emptyLabel="Not set"
            labels={Object.fromEntries(ssids.map((ssid) => [ssid.id, ssid.name]))}
            onChange={(ssidId) => void commit([{ op: 'update', table: 'links', id: linkId, changes: { ssidId } }])} />
          {ssids.length === 0 && <p className="hint">Neither device broadcasts an SSID yet. Set that on the Wi-Fi tab.</p>}
        </>
      ) : (
        <p className="hint">Virtual connections have no cable type.</p>
      )}
      <SelectField label="Line shape" value={link.lineShape} options={LINE_SHAPES} emptyLabel="Automatic"
        labels={{ curved: 'Curved', square: 'Right angles', straight: 'Straight' }}
        onChange={(lineShape) => void commit([{ op: 'update', table: 'links', id: linkId, changes: { lineShape } }])} />
      {problems.length > 0 && (
        <div className="warning" role="status">
          {problems.map((problem) => <p key={problem}>{problem}</p>)}
        </div>
      )}
      {vlans.length > 0 && (
        <div className="field">
          <span className="label">VLANs</span>
          <ul>
            {vlans.map((vlan) => (
              <li key={vlan.id}><i className="swatch" style={{ background: vlan.color }} />{vlan.vid} {vlan.name} <small className="hint">{vlan === untagged ? 'untagged' : 'tagged'}</small></li>
            ))}
          </ul>
        </div>
      )}
      <button type="button" className="danger" onClick={() => requestDelete({ links: [linkId] })}>Delete connection</button>
    </>
  );
}
