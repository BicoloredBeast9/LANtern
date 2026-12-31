import { expect, test } from 'vitest';
import type { NetworkData } from './model.ts';
import { searchDevices } from './search.ts';

const device = (id: string, name: string) => ({ id, name, type: 'other' as const, notes: '', firmware: '', vendor: '', model: '', layer: null, hostId: null, servicePort: null, domain: '', access: null, publishedViaId: null });
const port = (id: string, deviceId: string, mac: string | null) => ({
  id, deviceId, name: id, type: 'RJ45' as const, speed: null, poe: 'none' as const, mac, notes: '', sortOrder: 0, untaggedVlanId: null,
});
const ip = (deviceId: string, address: string | null) => ({ id: `${deviceId}${address}`, deviceId, subnetId: 's', address, type: 'dynamic' as const });

const data: NetworkData = {
  canvases: [], positions: [], zones: [], links: [], vlans: [], portTaggedVlans: [], ssids: [], ssidAccessPoints: [], subnets: [], pools: [],
  devices: [device('a', 'Deco 10'), device('b', 'Deco 2'), device('c', 'NAS')],
  ports: [port('a1', 'a', 'DE:AD:BE:EF:00:01'), port('b1', 'b', null), port('c1', 'c', 'AA:BB:CC:DD:EE:FF')],
  ipAssignments: [ip('a', '192.168.1.10'), ip('b', '192.168.1.1'), ip('c', null), ip('c', '10.0.0.5')],
};
const find = (query: string) => searchDevices(data, query).map((hit) => hit.deviceId);

test('finds part of a name, ignoring case and spaces around it', () => {
  expect(find(' deco ')).toEqual(['b', 'a']);
  expect(find('nas')).toEqual(['c']);
  expect(find('nothing')).toEqual([]);
  expect(find('  ')).toEqual([]);
});

test('finds part of an IP address, with the exact address first', () => {
  expect(find('192.168.1.')).toEqual(['b', 'a']);
  expect(find('192.168.1.1')).toEqual(['b', 'a']);
  expect(find('192.168.1.10')).toEqual(['a']);
  expect(searchDevices(data, '10.0.0')[0]).toMatchObject({ deviceId: 'c', matches: ['10.0.0.5'] });
});

test('finds a MAC address in any notation and reports the port', () => {
  for (const query of ['aa:bb:cc:dd:ee:ff', 'AA-BB-CC', 'aabb.ccdd.eeff', 'ddeeff', 'ee:f', 'aa:']) expect(find(query)).toEqual(['c']);
  expect(searchDevices(data, 'aa:bb')[0]).toMatchObject({ portIds: ['c1'], matches: ['c1: AA:BB:CC:DD:EE:FF'] });
});

test('short text is not looked up in MAC addresses', () => {
  expect(find('de')).toEqual(['b', 'a']);
  expect(find('ff')).toEqual([]);
});
