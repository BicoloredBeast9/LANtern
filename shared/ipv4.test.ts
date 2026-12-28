import { expect, test } from 'vitest';
import { contains, formatCidr, formatIp, overlaps, parseCidr, parseIp, sizeOf } from './ipv4.ts';

test('parses and formats addresses over the full range', () => {
  for (const text of ['0.0.0.0', '10.0.0.1', '127.255.255.255', '128.0.0.0', '192.168.88.1', '255.255.255.255']) {
    expect(formatIp(parseIp(text)!)).toBe(text);
  }
  expect(parseIp('255.255.255.255')).toBe(4294967295);
  expect(parseIp(' 10.0.0.1 ')).toBe(167772161);
});

test.each(['', '1.2.3', '1.2.3.4.5', '256.1.1.1', '1.2.3.-4', '01.2.3.4', '1.2.3.4/24', 'a.b.c.d', '::1', '1..2.3'])('rejects address %j', (text) => {
  expect(parseIp(text)).toBeNull();
});

test.each([
  ['192.168.88.0/24', '192.168.88.0', '192.168.88.255', '192.168.88.1', '192.168.88.254'],
  ['192.168.88.77/26', '192.168.88.64', '192.168.88.127', '192.168.88.65', '192.168.88.126'],
  ['10.1.2.3/8', '10.0.0.0', '10.255.255.255', '10.0.0.1', '10.255.255.254'],
  ['200.0.0.1/1', '128.0.0.0', '255.255.255.255', '128.0.0.1', '255.255.255.254'],
  ['0.0.0.0/0', '0.0.0.0', '255.255.255.255', '0.0.0.1', '255.255.255.254'],
  ['10.0.0.5/30', '10.0.0.4', '10.0.0.7', '10.0.0.5', '10.0.0.6'],
  ['10.0.0.5/31', '10.0.0.4', '10.0.0.5', '10.0.0.4', '10.0.0.5'],
  ['10.0.0.5/32', '10.0.0.5', '10.0.0.5', '10.0.0.5', '10.0.0.5'],
])('calculates %s', (text, start, end, first, last) => {
  const subnet = parseCidr(text)!;
  expect([subnet.start, subnet.end, subnet.usable.start, subnet.usable.end].map(formatIp)).toEqual([start, end, first, last]);
  expect(formatCidr(subnet)).toBe(`${start}/${text.split('/')[1]}`);
});

test.each(['', '10.0.0.0', '10.0.0.0/33', '10.0.0.0/', '10.0.0/24', '10.0.0.0/-1', '10.0.0.0/24/1', 'x/24'])('rejects CIDR %j', (text) => {
  expect(parseCidr(text)).toBeNull();
});

test('range helpers include both ends', () => {
  const range = { start: 10, end: 20 };
  expect(sizeOf(range)).toBe(11);
  expect([9, 10, 20, 21].map((n) => contains(range, n))).toEqual([false, true, true, false]);
  expect(overlaps(range, { start: 20, end: 30 })).toBe(true);
  expect(overlaps(range, { start: 21, end: 30 })).toBe(false);
  expect(overlaps(range, { start: 12, end: 13 })).toBe(true);
  expect(sizeOf(parseCidr('0.0.0.0/0')!)).toBe(4294967296);
});
