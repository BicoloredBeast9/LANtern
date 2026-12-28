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

test('the bundled library matches the requested hardware', () => {
  const templates = parseLibrary(JSON.parse(fs.readFileSync('library/devices.json', 'utf8')));
  const ports = (id: string) => templates.find((t) => t.id === id)!.ports;

  expect(ports('mikrotik-hap-ax3').map((p) => p.name)).toEqual([
    'ether1', 'ether2', 'ether3', 'ether4', 'ether5', 'wifi 2.4 GHz', 'wifi 5 GHz',
  ]);
  expect(ports('mikrotik-hap-ax3')[0]).toMatchObject({ speed: '2.5G', poe: 'in/out' });
  expect(ports('tplink-es206gp').map((p) => p.poe)).toEqual(['out', 'out', 'out', 'out', 'none', 'none']);
  expect(ports('empty')).toEqual([]);
  expect(templates).toHaveLength(11);
});
