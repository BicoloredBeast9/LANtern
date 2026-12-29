import { useState } from 'react';
import { WIFI_BANDS, type NetworkData, type Ssid, type Vlan } from '../../shared/model.ts';
import { nextVid } from '../../shared/vlans.ts';
import { canBroadcast } from './assign.ts';
import { draggable } from './drag.ts';
import { CheckboxList, ColorField, SelectField, TextField, VlanSelect } from './fields.tsx';
import { Icon } from './icons.tsx';
import { commit, newId, requestDelete, setVlanFilter, useApp } from './store.ts';

const COLORS = ['#2f7ed8', '#d9731a', '#2e9e5b', '#b04fc4', '#d64550', '#8a8f2a', '#1a9aa0', '#8b6a4f'];

export function VlanList() {
  const data = useApp((state) => state.data)!;
  const vlanFilter = useApp((state) => state.vlanFilter);
  const [openId, setOpenId] = useState<string | null>(null);

  async function add() {
    const vid = nextVid(data.vlans.map((vlan) => vlan.vid));
    const color = COLORS.find((item) => data.vlans.every((vlan) => vlan.color !== item)) ?? COLORS[data.vlans.length % COLORS.length]!;
    const id = newId();
    if (await commit([{ op: 'insert', table: 'vlans', row: { id, vid, name: 'New VLAN', color } }])) setOpenId(id);
  }

  return (
    <>
      <p className="hint">{data.vlans.length === 0 ? 'No VLANs yet. Add one, then assign it to interfaces and SSIDs.' : 'Drag a VLAN onto an interface, device or connection to assign it. The filter button highlights its connections.'}</p>
      <ul className="port-list">
        {data.vlans.map((vlan) => {
          const open = vlan.id === openId;
          const filtered = vlan.id === vlanFilter;
          return (
            <li key={vlan.id} className={open ? 'open' : undefined}>
              <div className="port-row">
                <button type="button" className="port-toggle" aria-expanded={open} {...draggable('vlan', vlan.id)} onClick={() => setOpenId(open ? null : vlan.id)}>
                  <span><i className="swatch" style={{ background: vlan.color }} />{vlan.vid} {vlan.name}</span>
                </button>
                <button type="button" className="icon-button" aria-pressed={filtered} title="Highlight this VLAN on the canvas"
                  aria-label={`Highlight VLAN ${vlan.vid} on the canvas`} onClick={() => setVlanFilter(filtered ? null : vlan.id)}>
                  <Icon name="filter" size={16} />
                </button>
              </div>
              {open && <VlanForm vlan={vlan} />}
            </li>
          );
        })}
      </ul>
      <button type="button" className="add" onClick={() => void add()}><Icon name="plus" size={14} /> Add VLAN</button>
    </>
  );
}

function VlanForm({ vlan }: { vlan: Vlan }) {
  const update = (changes: Partial<Omit<Vlan, 'id'>>) => commit([{ op: 'update', table: 'vlans', id: vlan.id, changes }]);
  const assign = () => useApp.setState((state) => ({
    assignVlan: { vlanId: vlan.id, deviceIds: state.data!.devices.map((device) => device.id), preselected: [] },
  }));
  return (
    <div className="port-form">
      <button type="button" className="primary" onClick={assign}>Assign to interfaces</button>
      <TextField label="VLAN ID" value={String(vlan.vid)} required maxLength={4}
        onCommit={async (text) => {
          if (!/^\d+$/.test(text.trim())) {
            useApp.setState({ error: 'The VLAN ID must be a number from 1 to 4094' });
            return false;
          }
          return update({ vid: Number(text) });
        }} />
      <TextField label="Name" value={vlan.name} required maxLength={100} onCommit={(name) => update({ name })} />
      <ColorField label="Colour" value={vlan.color} onCommit={(color) => void update({ color })} />
      <button type="button" className="danger" onClick={() => requestDelete({ vlans: [vlan.id] })}>Delete VLAN</button>
    </div>
  );
}

export function SsidList() {
  const data = useApp((state) => state.data)!;
  const [openId, setOpenId] = useState<string | null>(null);

  async function add() {
    const id = newId();
    if (await commit([{ op: 'insert', table: 'ssids', row: { id, name: 'New SSID', vlanId: null, band: '2.4 + 5 GHz' } }])) setOpenId(id);
  }

  return (
    <>
      <p className="hint">{data.ssids.length === 0 ? 'No SSIDs yet. Wi-Fi passwords are never stored here.' : 'Drag an SSID onto an access point that broadcasts it, or onto a Wi-Fi connection that uses it.'}</p>
      <ul className="port-list">
        {data.ssids.map((ssid) => {
          const open = ssid.id === openId;
          const vlan = data.vlans.find((item) => item.id === ssid.vlanId);
          return (
            <li key={ssid.id} className={open ? 'open' : undefined}>
              <div className="port-row">
                <button type="button" className="port-toggle" aria-expanded={open} {...draggable('ssid', ssid.id)} onClick={() => setOpenId(open ? null : ssid.id)}>
                  <span>{vlan && <i className="swatch" style={{ background: vlan.color }} />}{ssid.name}</span>
                  <small>{vlan ? `VLAN ${vlan.vid}` : 'No VLAN'}</small>
                </button>
              </div>
              {open && <SsidForm ssid={ssid} data={data} />}
            </li>
          );
        })}
      </ul>
      <button type="button" className="add" onClick={() => void add()}><Icon name="plus" size={14} /> Add SSID</button>
    </>
  );
}

function SsidForm({ ssid, data }: { ssid: Ssid; data: NetworkData }) {
  const update = (changes: Partial<Omit<Ssid, 'id'>>) => commit([{ op: 'update', table: 'ssids', id: ssid.id, changes }]);
  const rows = new Map(data.ssidAccessPoints.filter((item) => item.ssidId === ssid.id).map((item) => [item.deviceId, item.id]));
  const candidates = data.devices.filter((device) =>
    rows.has(device.id) ||
    canBroadcast(data, device));

  return (
    <div className="port-form">
      <TextField label="Name" value={ssid.name} required maxLength={32} onCommit={(name) => update({ name })} />
      <VlanSelect label="VLAN" vlans={data.vlans} value={ssid.vlanId} onChange={(vlanId) => void update({ vlanId })} />
      <SelectField label="Band" value={ssid.band} options={WIFI_BANDS} onChange={(band) => band && void update({ band })} />
      <CheckboxList
        label="Broadcast by"
        empty="Add a device with a Wi-Fi interface, such as an access point, to the canvas first."
        items={candidates.map((device) => ({ id: device.id, label: device.name, checked: rows.has(device.id) }))}
        onToggle={(deviceId, checked) => void commit([checked
          ? { op: 'insert', table: 'ssidAccessPoints', row: { id: newId(), ssidId: ssid.id, deviceId } }
          : { op: 'delete', table: 'ssidAccessPoints', id: rows.get(deviceId)! }])}
      />
      <button type="button" className="danger" onClick={() => requestDelete({ ssids: [ssid.id] })}>Delete SSID</button>
    </div>
  );
}
