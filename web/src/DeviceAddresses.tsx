import { cidr, suggestAddress } from '../../shared/ip.ts';
import { contains, parseIp } from '../../shared/ipv4.ts';
import { ASSIGNMENT_TYPES, type Device, type IpAssignment, type NetworkData, type Subnet } from '../../shared/model.ts';
import { addAddress } from './assign.ts';
import { SelectField, TextField } from './fields.tsx';
import { Icon } from './icons.tsx';
import { ASSIGNMENT_LABELS } from './IpPanel.tsx';
import { commit, requestDelete, useApp } from './store.ts';

export function DeviceAddresses({ device, data }: { device: Device; data: NetworkData }) {
  const openId = useApp((state) => state.openAssignmentId);
  const setOpenId = (openAssignmentId: string | null) => useApp.setState({ openAssignmentId });
  const assignments = data.ipAssignments.filter((item) => item.deviceId === device.id);

  return (
    <>
      <div className="section-title">
        <h3>IP addresses</h3>
        <button type="button" onClick={() => void addAddress(device.id)}><Icon name="plus" size={14} /> Add IP</button>
      </div>
      {assignments.length > 0 && (
        <ul className="port-list">
          {assignments.map((item) => {
            const open = item.id === openId;
            return (
              <li key={item.id} className={open ? 'open' : undefined}>
                <div className="port-row">
                  <button type="button" className="port-toggle" aria-expanded={open} onClick={() => setOpenId(open ? null : item.id)}>
                    <span>{item.address ?? 'Unknown address'}</span>
                    <small>{ASSIGNMENT_LABELS[item.type]}</small>
                  </button>
                </div>
                {open && <AssignmentForm item={item} data={data} />}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function AssignmentForm({ item, data }: { item: IpAssignment; data: NetworkData }) {
  const update = (changes: Partial<Omit<IpAssignment, 'id'>>) => commit([{ op: 'update', table: 'ipAssignments', id: item.id, changes }]);
  const subnet = data.subnets.find((entry) => entry.id === item.subnetId)!;

  /** Changes the type or subnet. A fixed address that is missing or does not fit is replaced by a free one. */
  function change(type: IpAssignment['type'], next: Subnet) {
    const fits = item.address !== null && contains(cidr(next.cidr), parseIp(item.address)!);
    let address = item.address;
    if (!fits) address = type === 'dynamic' ? null : suggestAddress(data, next);
    if (address === null && type !== 'dynamic') {
      useApp.setState({ error: `Subnet ${next.cidr} has no free address outside its dynamic pools.` });
      return;
    }
    void update({ type, subnetId: next.id, address });
  }

  return (
    <div className="port-form">
      <TextField label="Address" value={item.address ?? ''} placeholder="Unknown" maxLength={15} onCommit={(text) => {
        const value = parseIp(text);
        // Typing an address from another subnet moves the assignment there.
        const match = value === null || contains(cidr(subnet.cidr), value) ? undefined : data.subnets.find((entry) => contains(cidr(entry.cidr), value));
        return update({ address: text.trim() || null, ...(match && { subnetId: match.id }) });
      }} />
      <SelectField label="Type" value={item.type} options={ASSIGNMENT_TYPES} labels={ASSIGNMENT_LABELS} onChange={(type) => type && change(type, subnet)} />
      <SelectField label="Subnet" value={item.subnetId} options={data.subnets.map((entry) => entry.id)}
        labels={Object.fromEntries(data.subnets.map((entry) => [entry.id, entry.cidr]))}
        onChange={(id) => id && change(item.type, data.subnets.find((entry) => entry.id === id)!)} />
      <button type="button" className="danger" onClick={() => requestDelete({ ipAssignments: [item.id] })}>Delete IP address</button>
    </div>
  );
}
