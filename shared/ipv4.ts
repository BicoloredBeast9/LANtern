/** IPv4 calculations. Addresses are unsigned 32-bit numbers, so they can be compared and sorted. */

export interface Range {
  start: number;
  end: number;
}

export interface Subnet extends Range {
  prefix: number;
  /** Addresses that devices can use: without the network and broadcast address, except for /31 and /32. */
  usable: Range;
}

export function parseIp(text: string): number | null {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(text.trim());
  if (!match) return null;
  let value = 0;
  for (const part of match.slice(1)) {
    // Some systems read a leading zero as octal, so 010 is ambiguous.
    if (Number(part) > 255 || (part.length > 1 && part.startsWith('0'))) return null;
    value = value * 256 + Number(part);
  }
  return value;
}

export function formatIp(value: number): string {
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 255).join('.');
}

/** Accepts any address in the subnet: 192.168.1.5/24 gives the subnet 192.168.1.0/24. */
export function parseCidr(text: string): Subnet | null {
  const match = /^([^/]+)\/(\d{1,2})$/.exec(text.trim());
  const address = match && parseIp(match[1]!);
  const prefix = Number(match?.[2]);
  if (address === null || prefix > 32) return null;
  const size = 2 ** (32 - prefix);
  const start = Math.floor(address / size) * size;
  const end = start + size - 1;
  const usable = prefix >= 31 ? { start, end } : { start: start + 1, end: end - 1 };
  return { start, end, prefix, usable };
}

export function formatCidr({ start, prefix }: Pick<Subnet, 'start' | 'prefix'>): string {
  return `${formatIp(start)}/${prefix}`;
}

export function sizeOf(range: Range): number {
  return range.end - range.start + 1;
}

export function contains(range: Range, address: number): boolean {
  return address >= range.start && address <= range.end;
}

export function overlaps(a: Range, b: Range): boolean {
  return a.start <= b.end && b.start <= a.end;
}
