import fs from 'node:fs';
import { expect, test } from 'vitest';
import { normalizeMac, parseLibrary } from './model.ts';
import { nextStartNumber } from './rules.ts';

test('normalizeMac accepts common notations and rejects the rest', () => {
  for (const input of ['aa:bb:cc:dd:ee:0f', 'AA-BB-CC-DD-EE-0F', 'aabb.ccdd.ee0f', ' aabbccddee0f ']) {
    expect(normalizeMac(input)).toBe('AA:BB:CC:DD:EE:0F');
  }
  for (const input of ['', 'aa:bb:cc:dd:ee', 'aa:bb-cc:dd:ee:ff', 'gg:bb:cc:dd:ee:ff', 'aa:bb:cc:dd:ee:ff:00']) {
    expect(normalizeMac(input)).toBeNull();
  }
});

test('nextStartNumber skips names that are taken', () => {
  expect(nextStartNumber([], 'eth', 4)).toBe(1);
  expect(nextStartNumber(['ETH1', 'eth2', 'eth5'], 'eth', 2)).toBe(3);
  expect(nextStartNumber(['eth1', 'eth2', 'eth5'], 'eth', 3)).toBe(6);
});

test('the bundled library is valid and expands port ranges', () => {
  const templates = parseLibrary(JSON.parse(fs.readFileSync('library/devices.json', 'utf8')));
  const ports = (id: string) => templates.find((t) => t.id === id)!.ports;

  expect(ports('internet')).toEqual([]);
  expect(ports('generic-router').map((p) => p.name)).toEqual([
    'WAN', 'LAN 1', 'LAN 2', 'LAN 3', 'LAN 4', 'wifi 2.4 GHz', 'wifi 5 GHz',
  ]);
  expect(ports('generic-poe-switch-8').map((p) => p.poe)).toEqual(Array(8).fill('out'));
  expect(ports('empty')).toEqual([]);
  expect(ports('generic-ont')[0]).toMatchObject({ name: 'WAN', type: 'SC/APC' });
  expect(templates).toHaveLength(27);
  expect(ports('generic-camera')[0]).toMatchObject({ type: 'RJ45', poe: 'in' });
});
