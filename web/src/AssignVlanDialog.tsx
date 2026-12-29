import { useState } from 'react';
import type { NetworkData, Operation, Port } from '../../shared/model.ts';
import { isInternet } from '../../shared/rules.ts';
import { label } from '../../shared/vlans.ts';
import { Dialog } from './Dialog.tsx';
import { commit, newId, useApp } from './store.ts';

type Mode = 'none' | 'untagged' | 'tagged';

export interface VlanAssignment {
  vlanId: string;
  /** Devices whose ports are listed. */
  deviceIds: string[];
  /** Ports that start as untagged, because the VLAN was dropped on them. */
  preselected: string[];
}

export function AssignVlanDialog() {
  const assignment = useApp((state) => state.assignVlan);
  return assignment && <AssignVlanForm assignment={assignment} />;
}

function currentMode(data: NetworkData, port: Port, vlanId: string): Mode {
  if (port.untaggedVlanId === vlanId) return 'untagged';
  return data.portTaggedVlans.some((item) => item.portId === port.id && item.vlanId === vlanId) ? 'tagged' : 'none';
}

function AssignVlanForm({ assignment: { vlanId, deviceIds, preselected } }: { assignment: VlanAssignment }) {
  const data = useApp((state) => state.data)!;
  const [chosen, setChosen] = useState<Record<string, Mode>>(() => Object.fromEntries(
    data.ports.filter((port) => preselected.includes(port.id) && currentMode(data, port, vlanId) === 'none').map((port) => [port.id, 'untagged']),
  ));
  const vlan = data.vlans.find((item) => item.id === vlanId);
  const close = () => useApp.setState({ assignVlan: null });
  if (!vlan) return null;

  const ports = data.ports.filter((port) => deviceIds.includes(port.deviceId) && port.type !== 'wifi' && !isInternet(data, port.deviceId));
  const modeOf = (port: Port) => chosen[port.id] ?? currentMode(data, port, vlanId);
  const operations = ports.flatMap((port): Operation[] => {
    const before = currentMode(data, port, vlanId);
    const after = modeOf(port);
    if (before === after) return [];
    const result: Operation[] = [];
    if (before === 'tagged') {
      result.push({ op: 'delete', table: 'portTaggedVlans', id: data.portTaggedVlans.find((item) => item.portId === port.id && item.vlanId === vlanId)!.id });
    }
    if (after === 'tagged') result.push({ op: 'insert', table: 'portTaggedVlans', row: { id: newId(), portId: port.id, vlanId } });
    if (after === 'untagged') result.push({ op: 'update', table: 'ports', id: port.id, changes: { untaggedVlanId: vlanId } });
    else if (before === 'untagged') result.push({ op: 'update', table: 'ports', id: port.id, changes: { untaggedVlanId: null } });
    return result;
  });

  return (
    <Dialog title={`Assign ${label(vlan)}`} onClose={close}>
      <form onSubmit={(event) => { event.preventDefault(); void commit(operations).then((saved) => saved && close()); }}>
        <p className="hint">Untagged is for an interface with one normal device, such as a PC. Tagged is for connections that carry several VLANs, such as router to switch.</p>
        <div className="assign-list">
          {data.devices.filter((device) => ports.some((port) => port.deviceId === device.id)).map((device) => (
            <section key={device.id}>
              <h3>{device.name}</h3>
              {ports.filter((port) => port.deviceId === device.id).map((port) => {
                const other = port.untaggedVlanId !== vlanId && data.vlans.find((item) => item.id === port.untaggedVlanId);
                return (
                  <label key={port.id}>
                    <span>{port.name}{other && <small> {modeOf(port) === 'untagged' ? 'replaces' : 'untagged:'} VLAN {other.vid}</small>}</span>
                    <select value={modeOf(port)} onChange={(event) => setChosen({ ...chosen, [port.id]: event.target.value as Mode })}>
                      <option value="none">Not assigned</option>
                      <option value="untagged">Untagged</option>
                      <option value="tagged">Tagged</option>
                    </select>
                  </label>
                );
              })}
            </section>
          ))}
          {ports.length === 0 && <p>Add a device with interfaces to the canvas first.</p>}
        </div>
        <div className="actions">
          <button type="button" onClick={close}>Cancel</button>
          <button type="submit" className="primary" disabled={operations.length === 0}>Save</button>
        </div>
      </form>
    </Dialog>
  );
}
