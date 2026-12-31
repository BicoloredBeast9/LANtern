import { describe, expect, test } from 'vitest';
import type { Link, NetworkData, Port } from './model.ts';
import { createVlanLookup, nextVid } from './vlans.ts';

const port = (id: string, untaggedVlanId: string | null = null, type: Port['type'] = 'RJ45'): Port => ({
  id, deviceId: `dev-${id}`, name: id, type, speed: null, poe: 'none', mac: null, notes: '', sortOrder: 0, untaggedVlanId,
});
const link = (portAId: string, portBId: string, ssidId: string | null = null): Link => ({ id: 'l', portAId, portBId, cableType: null, ssidId, lineShape: null });

function lookup(ports: Port[], tagged: [port: string, vlan: string][] = [], broadcastBy: string[] = []) {
  const data: NetworkData = {
    canvases: [], positions: [], zones: [], links: [], ports,
    devices: ports.map((p) => ({ id: p.deviceId, name: p.deviceId, type: 'other', notes: '', firmware: '', vendor: '', model: '', layer: null, hostId: null, servicePort: null, domain: '', access: null, publishedViaId: null })),
    vlans: [10, 20, 30].map((vid) => ({ id: `v${vid}`, vid, name: `Net ${vid}`, color: '#123456' })),
    portTaggedVlans: tagged.map(([portId, vlanId], i) => ({ id: `t${i}`, portId, vlanId })),
    ssids: [{ id: 'iot', name: 'IoT', vlanId: 'v20', band: '2.4 GHz' }],
    ssidAccessPoints: broadcastBy.map((deviceId) => ({ id: deviceId, ssidId: 'iot', deviceId })),
    subnets: [], pools: [], ipAssignments: [],
  };
  return createVlanLookup(data);
}
const vids = (vlans: { vid: number }[]) => vlans.map((vlan) => vlan.vid);

describe('VLANs of a connection', () => {
  test('matching ends have no problems', () => {
    const result = lookup([port('a', 'v10'), port('b', 'v10')], [['a', 'v30'], ['a', 'v20'], ['b', 'v20'], ['b', 'v30']]).ofLink(link('a', 'b'));
    expect(result.untagged?.vid).toBe(10);
    expect(vids(result.tagged)).toEqual([20, 30]);
    expect(result.problems).toEqual([]);
  });

  test('an end without VLANs takes over the other end without a warning', () => {
    const both = lookup([port('a', 'v10'), port('b')]);
    expect(both.ofLink(link('a', 'b'))).toMatchObject({ untagged: { vid: 10 }, problems: [] });
    expect(both.ofLink(link('b', 'a'))).toMatchObject({ untagged: { vid: 10 }, problems: [] });
  });

  test('reports a different untagged VLAN and VLANs tagged on one end only', () => {
    const { problems } = lookup([port('a', 'v10'), port('b', 'v20')], [['a', 'v30']]).ofLink(link('a', 'b'));
    expect(problems).toEqual([
      'Untagged VLAN differs: VLAN 10 (Net 10) on dev-a / a, VLAN 20 (Net 20) on dev-b / b.',
      'Tagged on dev-a / a but not on dev-b / b: VLAN 30 (Net 30).',
    ]);
  });

  test('reports a VLAN that is untagged on one end and tagged on the other', () => {
    expect(lookup([port('a', 'v10'), port('b')], [['b', 'v10']]).ofLink(link('a', 'b')).problems).toHaveLength(2);
  });

  test('a Wi-Fi connection uses the VLAN of its SSID', () => {
    const ports = [port('a', null, 'wifi'), port('b', null, 'wifi')];
    expect(lookup(ports, [], ['dev-b']).ofLink(link('a', 'b', 'iot'))).toMatchObject({ untagged: { vid: 20 }, problems: [] });
    expect(lookup(ports).ofLink(link('a', 'b', 'iot')).problems).toHaveLength(1);
    expect(lookup(ports).ofLink(link('a', 'b'))).toEqual({ untagged: null, tagged: [], problems: [] });
  });
});

test('nextVid prefers round numbers', () => {
  expect(nextVid([])).toBe(10);
  expect(nextVid([1, 10, 20])).toBe(30);
});
