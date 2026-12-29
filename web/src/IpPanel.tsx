import { useState } from 'react';
import { buildOverview, cidr, countFree, isFree, type Segment } from '../../shared/ip.ts';
import { formatCidr, formatIp, overlaps, parseCidr, parseIp, sizeOf, type Range } from '../../shared/ipv4.ts';
import { ASSIGNMENT_TYPES, displayName, POOL_TYPES, type NetworkData, type Pool, type Subnet } from '../../shared/model.ts';
import { Dialog } from './Dialog.tsx';
import { draggable } from './drag.ts';
import { SelectField, TextField, VlanSelect } from './fields.tsx';
import { Icon } from './icons.tsx';
import { commit, newId, requestDelete, selectDevice, useApp } from './store.ts';

export const ASSIGNMENT_LABELS: Record<(typeof ASSIGNMENT_TYPES)[number], string> = {
  static: 'Static',
  'dhcp-reservation': 'DHCP reservation',
  dynamic: 'Dynamic',
};
const POOL_LABELS = { dynamic: 'Dynamic (DHCP)', static: 'Static' } as const;

const fail = (error: string) => {
  useApp.setState({ error });
  return false;
};

export function SubnetList() {
  const data = useApp((state) => state.data)!;
  const openId = useApp((state) => state.openSubnetId);
  const [overviewId, setOverviewId] = useState<string | null>(null);
  const overview = data.subnets.find((subnet) => subnet.id === overviewId);
  const open = (openSubnetId: string | null) => useApp.setState({ openSubnetId });

  async function add() {
    const taken = data.subnets.map((subnet) => cidr(subnet.cidr));
    const free = Array.from({ length: 256 }, (_, i) => parseCidr(`192.168.${(i + 1) % 256}.0/24`)!).find((range) => !taken.some((other) => overlaps(range, other)));
    const id = newId();
    if (await commit([{ op: 'insert', table: 'subnets', row: { id, cidr: formatCidr(free ?? parseCidr('10.0.0.0/24')!), gateway: null, vlanId: null } }])) open(id);
  }

  return (
    <>
      <p className="hint">{data.subnets.length === 0 ? 'No subnets yet. Add one, then give your devices an IP address.' : 'Drag a subnet onto a device to give it a free IP address, or select the device and use Add IP.'}</p>
      <ul className="port-list">
        {data.subnets.map((subnet) => {
          const isOpen = subnet.id === openId;
          const vlan = data.vlans.find((item) => item.id === subnet.vlanId);
          return (
            <li key={subnet.id} className={isOpen ? 'open' : undefined}>
              <div className="port-row">
                <button type="button" className="port-toggle" aria-expanded={isOpen} {...draggable('subnet', subnet.id)} onClick={() => open(isOpen ? null : subnet.id)}>
                  <span>{subnet.cidr}</span>
                  {vlan && <small><i className="swatch" style={{ background: vlan.color }} />VLAN {vlan.vid}</small>}
                </button>
              </div>
              {isOpen && <SubnetForm subnet={subnet} data={data} onOverview={() => setOverviewId(subnet.id)} />}
            </li>
          );
        })}
      </ul>
      <button type="button" className="add" onClick={() => void add()}><Icon name="plus" size={14} /> Add subnet</button>
      {overview && <OverviewDialog subnet={overview} data={data} onClose={() => setOverviewId(null)} />}
    </>
  );
}

function SubnetForm({ subnet, data, onOverview }: { subnet: Subnet; data: NetworkData; onOverview: () => void }) {
  const update = (changes: Partial<Omit<Subnet, 'id'>>) => commit([{ op: 'update', table: 'subnets', id: subnet.id, changes }]);
  const pools = data.pools.filter((pool) => pool.subnetId === subnet.id);

  function addPool() {
    const gap = largestGap(buildOverview(data, subnet));
    if (!gap) return void fail('The existing pools already cover this whole subnet.');
    // In a mostly empty /24, suggest the usual .100 to .200.
    const range = sizeOf(gap) >= 200 ? { start: gap.start + 99, end: gap.start + 199 } : gap;
    void commit([{
      op: 'insert',
      table: 'pools',
      row: { id: newId(), subnetId: subnet.id, start: formatIp(range.start), end: formatIp(range.end), type: pools.some((pool) => pool.type === 'dynamic') ? 'static' : 'dynamic' },
    }]);
  }

  return (
    <div className="port-form">
      <button type="button" className="primary" onClick={onOverview}>Show addresses</button>
      <TextField label="Subnet (CIDR)" value={subnet.cidr} required maxLength={18} onCommit={async (text) => {
        const parsed = parseCidr(text);
        if (!parsed) return fail('The subnet must look like 192.168.1.0/24');
        const next = formatCidr(parsed);
        return next !== subnet.cidr && update({ cidr: next });
      }} />
      <TextField label="Gateway" value={subnet.gateway ?? ''} placeholder="Not set" maxLength={15} onCommit={(gateway) => update({ gateway: gateway.trim() || null })} />
      <VlanSelect label="VLAN" vlans={data.vlans} value={subnet.vlanId} onChange={(vlanId) => void update({ vlanId })} />
      <div className="section-title">
        <h3>Pools</h3>
        <button type="button" onClick={addPool}><Icon name="plus" size={14} /> Add pool</button>
      </div>
      {pools.map((pool) => <PoolForm key={pool.id} pool={pool} />)}
      <button type="button" className="danger" onClick={() => requestDelete({ subnets: [subnet.id] })}>Delete subnet</button>
    </div>
  );
}

function PoolForm({ pool }: { pool: Pool }) {
  const update = (changes: Partial<Omit<Pool, 'id'>>) => commit([{ op: 'update', table: 'pools', id: pool.id, changes }]);
  const text = `${pool.start} - ${pool.end}`;
  return (
    <div className="pool">
      <TextField label="Range" value={text} required maxLength={40} onCommit={async (input) => {
        const [start, end, ...rest] = input.split(/[-–]/).map((part) => parseIp(part));
        if (start == null || end == null || rest.length > 0) return fail('The range must look like 192.168.1.100 - 192.168.1.200');
        return update({ start: formatIp(start), end: formatIp(end) });
      }} />
      <div className="pool-row">
        <SelectField label="Type" value={pool.type} options={POOL_TYPES} labels={POOL_LABELS} onChange={(type) => type && void update({ type })} />
        <button type="button" className="danger" onClick={() => requestDelete({ pools: [pool.id] })}>Delete</button>
      </div>
    </div>
  );
}

/** Largest range of addresses that is not in any pool. */
function largestGap(segments: Segment[]): Range | null {
  let best = null as Range | null;
  let current = null as Range | null;
  for (const { start, end, pools } of segments) {
    if (pools.length > 0) current = null;
    else {
      current = { start: current?.start ?? start, end };
      if (!best || sizeOf(current) > sizeOf(best)) best = current;
    }
  }
  return best;
}

function OverviewDialog({ subnet, data, onClose }: { subnet: Subnet; data: NetworkData; onClose: () => void }) {
  const segments = buildOverview(data, subnet);
  const { usable } = cidr(subnet.cidr);
  const free = countFree(segments);
  const pools = data.pools.filter((pool) => pool.subnetId === subnet.id);
  const unknown = data.ipAssignments.filter((item) => item.subnetId === subnet.id && !item.address);
  const deviceName = (id: string) => displayName(data.devices.find((device) => device.id === id)!);
  const number = (value: number) => value.toLocaleString('en');
  const kind = ({ pools: inPools }: Segment) => inPools.some((pool) => pool.type === 'dynamic') ? 'dynamic' : inPools.length > 0 ? 'static' : 'none';

  return (
    <Dialog title={`Addresses in ${subnet.cidr}`} onClose={onClose} wide>
      <p>{number(sizeOf(usable) - free)} in use, {number(free)} free of {number(sizeOf(usable))} usable addresses.</p>
      <div className="address-bar" aria-hidden="true">
        {segments.map((segment) => (
          <i key={segment.start} className={`${kind(segment)}${isFree(segment) ? '' : ' used'}`} style={{ flexGrow: sizeOf(segment) }} />
        ))}
      </div>
      <ul className="legend">
        <li><i className="used" />In use</li>
        <li><i className="dynamic" />Dynamic pool</li>
        <li><i className="static" />Static pool</li>
        <li><i className="none" />No pool</li>
      </ul>
      {pools.length > 0 && (
        <ul className="pool-summary">
          {pools.map((pool) => (
            <li key={pool.id}>{POOL_LABELS[pool.type]}: {pool.start} – {pool.end}, {number(countFree(segments.filter((segment) => segment.pools.includes(pool))))} free</li>
          ))}
        </ul>
      )}
      <div className="table-area">
        <table>
          <thead><tr><th>Address</th><th>Used by</th><th>Pool</th></tr></thead>
          <tbody>
            {segments.map((segment) => (
              <tr key={segment.start} className={isFree(segment) ? 'free' : undefined}>
                <td>{formatIp(segment.start)}{segment.end > segment.start && ` – ${formatIp(segment.end)}`}</td>
                <td>
                  {isFree(segment) && `${number(sizeOf(segment))} free`}
                  {segment.assignments.map((item) => (
                    <div key={item.id}>
                      <button type="button" className="link" onClick={() => { onClose(); selectDevice(item.deviceId); }}>{deviceName(item.deviceId)}</button>
                      {' '}<small>{ASSIGNMENT_LABELS[item.type]}</small>
                    </div>
                  ))}
                  {segment.isGateway && <small>Gateway</small>}
                </td>
                <td>{segment.pools.map((pool) => POOL_LABELS[pool.type]).join(', ') || '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {unknown.length > 0 && <p className="hint">Dynamic without a known address: {unknown.map((item) => deviceName(item.deviceId)).join(', ')}.</p>}
      <div className="actions"><button type="button" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}
