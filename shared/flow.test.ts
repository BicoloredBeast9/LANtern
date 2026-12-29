import { expect, test } from 'vitest';
import { flowClass, flowDistances } from './flow.ts';
import type { NetworkData } from './model.ts';

type Part = Pick<NetworkData, 'devices' | 'ports' | 'links'>;

/** Devices written as "id:type" or "id:type:host", and cables as "a-b". */
function network(devices: string[], cables: string[]): Part {
  const ends = cables.map((cable) => cable.split('-'));
  return {
    devices: devices.map((text) => {
      const [id, type, hostId = null] = text.split(':');
      return { id, type, hostId };
    }),
    ports: ends.flatMap(([a, b], i) => [{ id: `${i}a`, deviceId: a }, { id: `${i}b`, deviceId: b }]),
    links: ends.map((_, i) => ({ portAId: `${i}a`, portBId: `${i}b` })),
  } as Part;
}

test('lines move from the internet to the devices, whichever end they were drawn from', () => {
  const distances = flowDistances(network(['net:internet', 'ont:ont', 'sw:switch', 'srv:server', 'vm:vm:srv'], ['net-ont', 'sw-ont', 'sw-srv']));
  expect(flowClass(distances, 'ont', 'net')).toBe('flow flow-back');
  expect(flowClass(distances, 'net', 'ont')).toBe('flow');
  expect(flowClass(distances, 'sw', 'ont')).toBe('flow flow-back');
  // "runs on" is drawn from the host to the guest.
  expect(flowClass(distances, 'srv', 'vm')).toBe('flow');
});

test('without the internet the router is the way out, and without either nothing moves', () => {
  const distances = flowDistances(network(['r:router', 'pc:pc', 'a:pc', 'b:pc'], ['r-pc', 'a-b']));
  expect(flowClass(distances, 'pc', 'r')).toBe('flow flow-back');
  expect(flowClass(distances, 'a', 'b')).toBe('');
});
