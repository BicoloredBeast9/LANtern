import { parseIp } from './ipv4.ts';
import type { Device, DeviceType, NetworkData, Port, PortType } from './model.ts';

const WIFI_PORT_VLAN = 'Wi-Fi ports get their VLANs from the SSIDs, not from the port.';

export type Medium = 'cable' | 'wifi' | 'virtual';

/**
 * The software layers. Each one runs on something in a lower layer, and hardware is below them all.
 * The platform is what other things run on, the services are what you use.
 */
/** Containers and services can be reached over a port or a domain name. */
export const isService = (type: DeviceType) => type === 'container' || type === 'service';

const SOFTWARE_LAYERS: Partial<Record<DeviceType, number>> = { hypervisor: 1, vm: 2, container: 3, service: 3 };

export function isSoftware(type: DeviceType): boolean {
  return type in SOFTWARE_LAYERS;
}

export function canHost(host: DeviceType, guest: DeviceType): boolean {
  return host !== 'internet' && isSoftware(guest) && (SOFTWARE_LAYERS[host] ?? 0) < SOFTWARE_LAYERS[guest]!;
}

/** Why the guest cannot run on the host, or null if it can. */
export function hostingProblem(data: Pick<NetworkData, 'devices'>, hostId: string, guestId: string): string | null {
  const host = data.devices.find((device) => device.id === hostId);
  const guest = data.devices.find((device) => device.id === guestId);
  if (!host || !guest) return 'This device no longer exists.';
  return canHost(host.type, guest.type) ? null : `${guest.name} cannot run on ${host.name}.`;
}

export function mediumOf(type: PortType): Medium {
  return type === 'wifi' || type === 'virtual' ? type : 'cable';
}

export function canHavePoe(type: PortType): boolean {
  return mediumOf(type) === 'cable' && type !== 'SC/APC';
}

/**
 * The internet has no ports for the user, but a connection always runs between two ports. This is the
 * hidden port it connects to. It takes any number of cables and is saved with the first connection.
 */
export function internetPoint(device: Pick<Device, 'id'>): Port {
  return {
    id: `point-${device.id}`, deviceId: device.id, name: 'Internet', type: 'other', speed: null, poe: 'none', mac: null, notes: '', sortOrder: 0,
    untaggedVlanId: null,
  };
}

/** Adds the connection point of the internet if it was not saved yet. */
export function withInternetPoint<T extends Pick<NetworkData, 'devices' | 'ports'>>(data: T): T {
  const internet = data.devices.find((device) => device.type === 'internet');
  if (!internet || data.ports.some((port) => port.deviceId === internet.id)) return data;
  return { ...data, ports: [...data.ports, internetPoint(internet)] };
}

export function isInternet(data: Pick<NetworkData, 'devices'>, deviceId: string): boolean {
  return data.devices.some((device) => device.id === deviceId && device.type === 'internet');
}

type PortsAndLinks = Pick<NetworkData, 'devices' | 'ports' | 'links'>;

/** Returns why two ports cannot be connected, or null if they can. */
export function connectionProblem(data: PortsAndLinks, portAId: string, portBId: string): string | null {
  const a = data.ports.find((port) => port.id === portAId);
  const b = data.ports.find((port) => port.id === portBId);
  if (!a || !b) return 'This port no longer exists.';
  return pairProblem(data, a, b) ?? occupancyProblem(data, a, b);
}

function pairProblem(data: Pick<NetworkData, 'devices'>, a: Port, b: Port): string | null {
  if (a.deviceId === b.deviceId) return 'A port cannot be connected to a port on the same device.';
  if (mediumOf(a.type) !== mediumOf(b.type)) {
    if (isInternet(data, a.deviceId) || isInternet(data, b.deviceId)) return 'The internet can only be connected to a port for a cable.';
    return `${a.name} (${a.type}) cannot be connected to ${b.name} (${b.type}).`;
  }
  return null;
}

function occupancyProblem(data: PortsAndLinks, a: Port, b: Port): string | null {
  for (const link of data.links) {
    const ends = [link.portAId, link.portBId];
    if (ends.includes(a.id) && ends.includes(b.id)) return `${a.name} and ${b.name} are already connected.`;
    for (const port of [a, b]) {
      if (mediumOf(port.type) === 'cable' && ends.includes(port.id) && !isInternet(data, port.deviceId)) return `${port.name} already has a cable.`;
    }
  }
  return null;
}

/** Checks the whole network. Returns the first broken rule, or null if everything is valid. */
export function findRuleViolation(data: NetworkData): string | null {
  const [internet, secondInternet] = data.devices.filter((device) => device.type === 'internet');
  if (secondInternet) return 'The internet can only be on the canvas once.';
  if (internet && data.ports.filter((port) => port.deviceId === internet.id).length > 1) return 'The internet cannot have ports.';

  const devicesById = new Map(data.devices.map((device) => [device.id, device]));
  for (const { name, type, hostId } of data.devices) {
    if (!hostId) continue;
    if (!isSoftware(type)) return 'Only software can run on another device.';
    const host = devicesById.get(hostId);
    if (!host) return 'A device runs on a device that does not exist.';
    if (!canHost(host.type, type)) return `${name} cannot run on ${host.name}.`;
  }

  const portsById = new Map(data.ports.map((port) => [port.id, port]));
  const namesByDevice = new Map<string, Set<string>>();
  for (const port of data.ports) {
    const names = namesByDevice.get(port.deviceId) ?? new Set<string>();
    namesByDevice.set(port.deviceId, names);
    const key = port.name.toLowerCase();
    if (names.has(key)) return `This device already has a port named ${port.name}.`;
    names.add(key);
  }

  const vids = new Set<number>();
  for (const { vid } of data.vlans) {
    if (vids.has(vid)) return `VLAN ${vid} already exists.`;
    vids.add(vid);
  }
  for (const port of data.ports) {
    if (port.type === 'wifi' && port.untaggedVlanId) return WIFI_PORT_VLAN;
  }
  for (const { portId, vlanId } of data.portTaggedVlans) {
    const port = portsById.get(portId);
    if (port?.type === 'wifi') return WIFI_PORT_VLAN;
    if (port?.untaggedVlanId === vlanId) return `A VLAN cannot be both tagged and untagged on ${port.name}.`;
  }

  for (const pool of data.pools) {
    if (parseIp(pool.start)! > parseIp(pool.end)!) return `Pool ${pool.start} – ${pool.end} ends before it starts.`;
  }
  for (const { address, type } of data.ipAssignments) {
    if (address === null && type !== 'dynamic') return 'Only a dynamic assignment can be saved without an IP address.';
  }

  const cabled = new Set<string>();
  const pairs = new Set<string>();
  for (const link of data.links) {
    const a = portsById.get(link.portAId);
    const b = portsById.get(link.portBId);
    if (!a || !b) return 'A connection refers to a port that does not exist.';
    const problem = pairProblem(data, a, b);
    if (problem) return problem;
    const pair = [a.id, b.id].sort().join('|');
    if (pairs.has(pair)) return `${a.name} and ${b.name} are already connected.`;
    pairs.add(pair);
    if (mediumOf(a.type) !== 'cable') {
      if (link.cableType !== null) return 'Only physical connections can have a cable type.';
      if (link.ssidId !== null && a.type !== 'wifi') return 'Only Wi-Fi connections can have an SSID.';
      continue;
    }
    if (link.ssidId !== null) return 'Only Wi-Fi connections can have an SSID.';
    for (const port of [a, b]) {
      if (port.deviceId === internet?.id) continue;
      if (cabled.has(port.id)) return `${port.name} already has a cable.`;
      cabled.add(port.id);
    }
  }
  return null;
}

export function linksOfPorts(data: Pick<NetworkData, 'links'>, portIds: Iterable<string>) {
  const ids = new Set(portIds);
  return data.links.filter((link) => ids.has(link.portAId) || ids.has(link.portBId));
}

/** First number from which `count` new names with this prefix do not clash with existing names. */
export function nextStartNumber(existingNames: string[], prefix: string, count: number): number {
  const taken = new Set(existingNames.map((name) => name.trim().toLowerCase()));
  let start = 1;
  for (let i = 0; i < count; i++) {
    if (taken.has(`${prefix}${start + i}`.trim().toLowerCase())) {
      start += i + 1;
      i = -1;
    }
  }
  return start;
}
