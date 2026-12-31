import { describe, expect, test } from 'vitest';
import { buildOverview, compareAssignments, countFree, findIpProblems, isFree, suggestAddress } from './ip.ts';
import { formatIp } from './ipv4.ts';
import type { IpAssignment, NetworkData, Pool, Subnet } from './model.ts';

const subnet = (cidr = '192.168.1.0/24', gateway: string | null = null, id = 's'): Subnet => ({ id, cidr, gateway, vlanId: null });
const pool = (start: number, end: number, type: Pool['type'], subnetId = 's'): Pool =>
  ({ id: `${start}`, subnetId, start: `192.168.1.${start}`, end: `192.168.1.${end}`, type });
const assign = (deviceId: string, address: string | null, type: IpAssignment['type'] = 'static', subnetId = 's'): IpAssignment =>
  ({ id: `${deviceId}-${address}`, deviceId, subnetId, address, type });

function network(subnets: Subnet[], pools: Pool[] = [], ipAssignments: IpAssignment[] = []): NetworkData {
  return {
    canvases: [], positions: [], zones: [], ports: [], links: [], vlans: [], portTaggedVlans: [], ssids: [], ssidAccessPoints: [],
    devices: ['a', 'b'].map((id) => ({ id, name: id.toUpperCase(), type: 'pc', notes: '', firmware: '', vendor: '', model: '', layer: null, hostId: null, servicePort: null, domain: '', access: null, publishedViaId: null })),
    subnets, pools, ipAssignments,
  };
}
const messages = (data: NetworkData) => findIpProblems(data).map((problem) => `${problem.title}: ${problem.message}`);

describe('findIpProblems', () => {
  test('a tidy network has no problems', () => {
    expect(messages(network(
      [subnet('192.168.1.0/24', '192.168.1.1'), subnet('192.168.2.0/24', null, 't')],
      [pool(2, 99, 'static'), pool(100, 200, 'dynamic')],
      [assign('a', '192.168.1.1'), assign('b', '192.168.1.150', 'dhcp-reservation'), assign('b', '192.168.1.151', 'dynamic'), assign('a', null, 'dynamic'), assign('b', null, 'dynamic')],
    ))).toEqual([]);
  });

  test('duplicate addresses, on two devices or on one', () => {
    expect(messages(network([subnet()], [], [assign('a', '192.168.1.5'), assign('b', '192.168.1.5', 'dynamic')])))
      .toEqual(['IP address 192.168.1.5: Used by more than one device: A, B.']);
    expect(messages(network([subnet()], [], [assign('a', '192.168.1.5'), assign('a', '192.168.1.5')])))
      .toEqual(['IP address 192.168.1.5: Assigned 2 times to A.']);
  });

  test('overlapping pools, also when they share one address', () => {
    expect(messages(network([subnet()], [pool(10, 20, 'static'), pool(20, 30, 'dynamic')])))
      .toEqual(['Subnet 192.168.1.0/24: Pools 192.168.1.10 – 192.168.1.20 and 192.168.1.20 – 192.168.1.30 overlap.']);
    expect(messages(network([subnet()], [pool(10, 20, 'static'), pool(21, 30, 'dynamic')]))).toEqual([]);
  });

  test('a static address in a dynamic pool, but not a reservation', () => {
    const at = (type: IpAssignment['type']) => messages(network([subnet()], [pool(100, 200, 'dynamic')], [assign('a', '192.168.1.200', type)]));
    expect(at('static')).toHaveLength(1);
    expect(at('static')[0]).toMatch('inside dynamic pool');
    expect(at('dhcp-reservation')).toEqual([]);
  });

  test('addresses, gateways and pools that do not fit the subnet', () => {
    expect(messages(network([subnet('192.168.1.0/25', '192.168.1.200')], [pool(100, 130, 'static')],
      [assign('a', '10.0.0.1'), assign('a', '192.168.1.0'), assign('b', '192.168.1.127')]))).toEqual([
      'Subnet 192.168.1.0/25: Pool 192.168.1.100 – 192.168.1.130 is not completely inside the usable addresses of this subnet.',
      'Subnet 192.168.1.0/25: Gateway 192.168.1.200 is not a usable address in this subnet.',
      'A, 10.0.0.1: This address is outside subnet 192.168.1.0/25.',
      'A, 192.168.1.0: This is the network address of 192.168.1.0/25.',
      'B, 192.168.1.127: This is the broadcast address of 192.168.1.0/25.',
    ]);
  });

  test('overlapping subnets and a gateway in a dynamic pool', () => {
    expect(messages(network([subnet('192.168.1.0/24', '192.168.1.1'), subnet('192.168.0.0/16', null, 't')], [pool(1, 9, 'dynamic')]))).toEqual([
      'Subnet 192.168.1.0/24: Overlaps with subnet 192.168.0.0/16.',
      'Subnet 192.168.1.0/24: Gateway 192.168.1.1 is inside dynamic pool 192.168.1.1 – 192.168.1.9.',
    ]);
  });
});

describe('buildOverview', () => {
  const describeSegments = (data: NetworkData) => buildOverview(data, data.subnets[0]!).map((s) =>
    `${formatIp(s.start).split('.')[3]}-${formatIp(s.end).split('.')[3]} ${s.pools.map((p) => p.type).join('+') || 'none'} ${isFree(s) ? 'free' : 'used'}`);

  test('splits around pools, addresses and the gateway', () => {
    const data = network([subnet('192.168.1.0/24', '192.168.1.1')], [pool(10, 19, 'static'), pool(100, 200, 'dynamic')],
      [assign('a', '192.168.1.10'), assign('b', '192.168.1.254'), assign('b', '10.0.0.1')]);
    expect(describeSegments(data)).toEqual([
      '1-1 none used', '2-9 none free', '10-10 static used', '11-19 static free', '20-99 none free',
      '100-200 dynamic free', '201-253 none free', '254-254 none used',
    ]);
    expect(countFree(buildOverview(data, data.subnets[0]!))).toBe(251);
  });

  test('handles overlapping pools, pools that stick out and very large subnets', () => {
    expect(describeSegments(network([subnet('192.168.1.0/28')], [pool(5, 9, 'static'), pool(8, 40, 'dynamic')]))).toEqual([
      '1-4 none free', '5-7 static free', '8-9 static+dynamic free', '10-14 dynamic free',
    ]);
    const large = network([subnet('10.0.0.0/8')]);
    expect(countFree(buildOverview(large, large.subnets[0]!))).toBe(2 ** 24 - 2);
  });
});

test('suggestAddress prefers static pools and avoids dynamic pools', () => {
  const at = (pools: Pool[], used: string[] = [], cidr = '192.168.1.0/24') => {
    const data = network([subnet(cidr, '192.168.1.1')], pools, used.map((address) => assign('a', address)));
    return suggestAddress(data, data.subnets[0]!);
  };
  expect(at([])).toBe('192.168.1.2');
  expect(at([pool(50, 60, 'static')], ['192.168.1.50'])).toBe('192.168.1.51');
  expect(at([pool(2, 99, 'dynamic')])).toBe('192.168.1.100');
  expect(at([pool(1, 2, 'dynamic')], [], '192.168.1.0/30')).toBeNull();
});

test('compareAssignments sorts numerically with empty addresses last', () => {
  const list = [assign('a', null, 'dynamic'), assign('a', '10.0.0.10'), assign('b', null, 'dynamic'), assign('a', '10.0.0.9')];
  expect(list.sort(compareAssignments).map((item) => item.address)).toEqual(['10.0.0.9', '10.0.0.10', null, null]);
});
