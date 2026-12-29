import { contains, formatIp, overlaps, parseCidr, parseIp, sizeOf, type Range, type Subnet as SubnetRange } from './ipv4.ts';
import { displayName, type IpAssignment, type NetworkData, type Pool, type Subnet } from './model.ts';

// Stored values are validated, so they always parse.
export const ip = (text: string) => parseIp(text)!;
export const cidr = (text: string) => parseCidr(text)!;
const rangeOf = (pool: Pool): Range => ({ start: ip(pool.start), end: ip(pool.end) });
const rangeText = (pool: Pool) => `${pool.start} – ${pool.end}`;

export const compareSubnets = (a: Subnet, b: Subnet) => cidr(a.cidr).start - cidr(b.cidr).start || cidr(a.cidr).prefix - cidr(b.cidr).prefix;
export const comparePools = (a: Pool, b: Pool) => ip(a.start) - ip(b.start);
/** Assignments without an address come last. */
export const compareAssignments = (a: IpAssignment, b: IpAssignment) =>
  (a.address ? ip(a.address) : Infinity) - (b.address ? ip(b.address) : Infinity) || 0;

export interface IpProblem {
  title: string;
  message: string;
  /** Devices to show. Without devices, the problem belongs to the subnet itself. */
  deviceIds: string[];
  subnetId: string;
}

export function findIpProblems(data: NetworkData): IpProblem[] {
  const problems: IpProblem[] = [];
  const deviceName = (id: string) => displayName(data.devices.find((device) => device.id === id)!);
  const subnets = data.subnets.map((subnet) => ({ subnet, range: cidr(subnet.cidr) }));

  subnets.forEach(({ subnet, range }, i) => {
    const report = (message: string) => problems.push({ title: `Subnet ${subnet.cidr}`, message, deviceIds: [], subnetId: subnet.id });
    for (const other of subnets.slice(i + 1)) {
      if (overlaps(range, other.range)) report(`Overlaps with subnet ${other.subnet.cidr}.`);
    }

    const pools = data.pools.filter((pool) => pool.subnetId === subnet.id);
    pools.forEach((pool, j) => {
      const poolRange = rangeOf(pool);
      if (!contains(range.usable, poolRange.start) || !contains(range.usable, poolRange.end)) {
        report(`Pool ${rangeText(pool)} is not completely inside the usable addresses of this subnet.`);
      }
      for (const other of pools.slice(j + 1)) {
        if (overlaps(poolRange, rangeOf(other))) report(`Pools ${rangeText(pool)} and ${rangeText(other)} overlap.`);
      }
    });

    if (subnet.gateway) {
      const gateway = ip(subnet.gateway);
      if (!contains(range.usable, gateway)) report(`Gateway ${subnet.gateway} is not a usable address in this subnet.`);
      const isReported = data.ipAssignments.some((item) => item.type === 'static' && item.address === subnet.gateway);
      const pool = pools.find((item) => item.type === 'dynamic' && contains(rangeOf(item), gateway));
      if (pool && !isReported) report(`Gateway ${subnet.gateway} is inside dynamic pool ${rangeText(pool)}.`);
    }
  });

  const byAddress = Map.groupBy(data.ipAssignments.filter((item) => item.address), (item) => item.address!);
  for (const [address, items] of byAddress) {
    if (items.length > 1) {
      const deviceIds = [...new Set(items.map((item) => item.deviceId))];
      problems.push({
        title: `IP address ${address}`,
        message: deviceIds.length > 1
          ? `Used by more than one device: ${deviceIds.map(deviceName).join(', ')}.`
          : `Assigned ${items.length} times to ${deviceName(deviceIds[0]!)}.`,
        deviceIds,
        subnetId: items[0]!.subnetId,
      });
    }
    for (const item of items) {
      const report = (message: string) =>
        problems.push({ title: `${deviceName(item.deviceId)}, ${address}`, message, deviceIds: [item.deviceId], subnetId: item.subnetId });
      const { subnet, range } = subnets.find((entry) => entry.subnet.id === item.subnetId)!;
      const value = ip(address);
      if (!contains(range, value)) report(`This address is outside subnet ${subnet.cidr}.`);
      else if (!contains(range.usable, value)) report(`This is the ${value === range.start ? 'network' : 'broadcast'} address of ${subnet.cidr}.`);
      const pool = data.pools.find((entry) => entry.type === 'dynamic' && contains(rangeOf(entry), value));
      if (item.type === 'static' && pool) report(`This static address is inside dynamic pool ${rangeText(pool)}, so DHCP may give it to another device.`);
    }
  }
  return problems;
}

export interface Segment extends Range {
  pools: Pool[];
  /** Assignments at this address. Only filled for segments of one address. */
  assignments: IpAssignment[];
  isGateway: boolean;
}

export const isFree = (segment: Segment) => segment.assignments.length === 0 && !segment.isGateway;

/** Splits the usable addresses into used addresses and free ranges, so large subnets stay cheap. */
export function buildOverview(data: NetworkData, subnet: Subnet): Segment[] {
  const { usable }: SubnetRange = cidr(subnet.cidr);
  const pools = data.pools.filter((pool) => pool.subnetId === subnet.id).map((pool) => ({ pool, range: rangeOf(pool) }));
  const used = Map.groupBy(
    data.ipAssignments.filter((item) => item.address && contains(usable, ip(item.address))),
    (item) => ip(item.address!),
  );
  const gateway = subnet.gateway ? ip(subnet.gateway) : null;

  const cuts = new Set([usable.start, usable.end + 1]);
  const cut = ({ start, end }: Range) => {
    if (contains(usable, start)) cuts.add(start);
    if (contains(usable, end)) cuts.add(end + 1);
  };
  pools.forEach(({ range }) => cut(range));
  for (const address of used.keys()) cut({ start: address, end: address });
  if (gateway !== null) cut({ start: gateway, end: gateway });

  const starts = [...cuts].sort((a, b) => a - b);
  return starts.slice(0, -1).map((start, i) => ({
    start,
    end: starts[i + 1]! - 1,
    pools: pools.filter(({ range }) => contains(range, start)).map(({ pool }) => pool),
    assignments: used.get(start) ?? [],
    isGateway: start === gateway,
  }));
}

export function countFree(segments: Segment[]): number {
  return segments.filter(isFree).reduce((total, segment) => total + sizeOf(segment), 0);
}

/** First free address for a fixed IP: from a static pool if possible, never from a dynamic pool. */
export function suggestAddress(data: NetworkData, subnet: Subnet): string | null {
  const free = buildOverview(data, subnet).filter((segment) => isFree(segment) && !segment.pools.some((pool) => pool.type === 'dynamic'));
  const best = free.find((segment) => segment.pools.length > 0) ?? free[0];
  return best ? formatIp(best.start) : null;
}
