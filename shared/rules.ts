import { parseIp } from './ipv4.ts';
import type { Device, DeviceType, NetworkData, Port, PortType } from './model.ts';

const WIFI_PORT_VLAN = 'Wi-Fi interfaces get their VLANs from the SSIDs, not from the interface.';

export type Medium = 'cable' | 'wifi' | 'virtual';

/**
 * The software layers. Each one runs on something in a lower layer, and hardware is below them all.
 * The platform is what other things run on, the services are what you use.
 */
/** Containers and services can be reached over a port or a domain name. */
export const isService = (type: DeviceType) => type === 'container' || type === 'service';

/** What a service can be made public through: a tunnel, or another service that acts as a reverse proxy. */
export const isPublisher = (type: DeviceType) => type === 'tunnel' || isService(type);

/** Whether publishing a device through another one is possible, without the path leading back to itself. */
export function canPublishVia(devices: Device[], deviceId: string, viaId: string): boolean {
  const byId = new Map(devices.map((device) => [device.id, device]));
  const device = byId.get(deviceId);
  const via = byId.get(viaId);
  if (!device || !via) return false;
  // A tunnel only leads to the internet, and only a tunnel does.
  if (device.type === 'tunnel') return via.type === 'internet';
  if (!isService(device.type) || !isPublisher(via.type)) return false;
  const seen = new Set([deviceId]);
  for (let next: Device | undefined = via; next; next = next.publishedViaId ? byId.get(next.publishedViaId) : undefined) {
    if (seen.has(next.id)) return false;
    seen.add(next.id);
  }
  return true;
}

/**
 * What a line drawn between two devices means, whichever end it was started from: which device gets
 * published through which. Between two services, the one it was dragged to goes through the other.
 */
export function publishEnds(devices: Device[], fromId: string, toId: string): { id: string; viaId: string } | string {
  const from = devices.find((device) => device.id === fromId);
  const to = devices.find((device) => device.id === toId);
  if (!from || !to) return 'This device no longer exists.';
  const rank = (type: DeviceType) => type === 'internet' ? 2 : type === 'tunnel' ? 1 : 0;
  // Lines are drawn the way the traffic flows, from the internet outwards. Only the internet and tunnels have one possible end.
  const [id, viaId] = rank(to.type) > rank(from.type) ? [from.id, to.id] : [to.id, from.id];
  return canPublishVia(devices, id, viaId) ? { id, viaId } : 'Draw these lines from a service to a proxy or tunnel, and from a tunnel to the internet.';
}

const SOFTWARE_LAYERS: Partial<Record<DeviceType, number>> = { hypervisor: 1, vm: 2, container: 3, service: 3 };

export function isSoftware(type: DeviceType): boolean {
  return type in SOFTWARE_LAYERS;
}

export function canHost(host: DeviceType, guest: DeviceType): boolean {
  return host !== 'internet' && host !== 'tunnel' && isSoftware(guest) && (SOFTWARE_LAYERS[host] ?? 0) < SOFTWARE_LAYERS[guest]!;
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
  const missing = data.devices.filter((device) => device.type === 'internet' && !data.ports.some((port) => port.deviceId === device.id));
  return missing.length === 0 ? data : { ...data, ports: [...data.ports, ...missing.map(internetPoint)] };
}

export function isInternet(data: Pick<NetworkData, 'devices'>, deviceId: string): boolean {
  return data.devices.some((device) => device.id === deviceId && device.type === 'internet');
}

type PortsAndLinks = Pick<NetworkData, 'devices' | 'ports' | 'links'>;

/** Returns why two ports cannot be connected, or null if they can. */
export function connectionProblem(data: PortsAndLinks, portAId: string, portBId: string): string | null {
  const a = data.ports.find((port) => port.id === portAId);
  const b = data.ports.find((port) => port.id === portBId);
  if (!a || !b) return 'This interface no longer exists.';
  return pairProblem(data, a, b) ?? occupancyProblem(data, a, b);
}

function pairProblem(data: Pick<NetworkData, 'devices'>, a: Port, b: Port): string | null {
  if (a.deviceId === b.deviceId) return 'An interface cannot be connected to an interface on the same device.';
  if (isInternet(data, a.deviceId) && isInternet(data, b.deviceId)) return 'Two internet globes cannot be connected.';
  if (mediumOf(a.type) !== mediumOf(b.type)) {
    if (isInternet(data, a.deviceId) || isInternet(data, b.deviceId)) return 'The internet can only be connected to an interface for a cable.';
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
  const internets = new Set(data.devices.filter((device) => device.type === 'internet').map((device) => device.id));
  if ([...internets].some((id) => data.ports.filter((port) => port.deviceId === id).length > 1)) return 'The internet cannot have interfaces.';

  const devicesById = new Map(data.devices.map((device) => [device.id, device]));
  for (const { name, type, hostId } of data.devices) {
    if (!hostId) continue;
    if (!isSoftware(type)) return 'Only software can run on another device.';
    const host = devicesById.get(hostId);
    if (!host) return 'A device runs on a device that does not exist.';
    if (!canHost(host.type, type)) return `${name} cannot run on ${host.name}.`;
  }

  for (const { id, name, type, publishedViaId } of data.devices) {
    if (!publishedViaId) continue;
    if (!isService(type) && type !== 'tunnel') return 'Only a container or service can be published.';
    if (!canPublishVia(data.devices, id, publishedViaId)) return `${name} cannot be published this way.`;
  }

  const portsById = new Map(data.ports.map((port) => [port.id, port]));
  const namesByDevice = new Map<string, Set<string>>();
  for (const port of data.ports) {
    const names = namesByDevice.get(port.deviceId) ?? new Set<string>();
    namesByDevice.set(port.deviceId, names);
    const key = port.name.toLowerCase();
    if (names.has(key)) return `This device already has an interface named ${port.name}.`;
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
    if (!a || !b) return 'A connection refers to an interface that does not exist.';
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
      if (internets.has(port.deviceId)) continue;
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
