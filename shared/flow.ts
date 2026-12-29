import type { DeviceType, NetworkData } from './model.ts';

/** Where the traffic of a part of the network leaves it, if it is not connected to the internet. */
const GATEWAYS: DeviceType[] = ['ont', 'modem', 'router'];

/**
 * How many steps each device is from the internet, over cables, Wi-Fi and "runs on".
 * A part of the network without the internet counts from its ONT, modem or router.
 * A device that reaches none of these is left out, because nothing says which way its traffic goes.
 */
export function flowDistances(data: Pick<NetworkData, 'devices' | 'ports' | 'links'>): Map<string, number> {
  const neighbours = new Map<string, string[]>();
  const join = (a: string, b: string) => {
    neighbours.set(a, [...(neighbours.get(a) ?? []), b]);
    neighbours.set(b, [...(neighbours.get(b) ?? []), a]);
  };
  // The hidden port of a globe may not be saved yet, but then it has no links either.
  const deviceOfPort = new Map(data.ports.map((port) => [port.id, port.deviceId]));
  for (const link of data.links) join(deviceOfPort.get(link.portAId)!, deviceOfPort.get(link.portBId)!);
  for (const device of data.devices) if (device.hostId) join(device.id, device.hostId);

  const distances = new Map<string, number>();
  for (const type of ['internet', ...GATEWAYS] as DeviceType[]) {
    let next = data.devices.filter((device) => device.type === type && !distances.has(device.id)).map((device) => device.id);
    for (let step = 0; next.length > 0; step++) {
      for (const id of next) distances.set(id, step);
      next = [...new Set(next.flatMap((id) => neighbours.get(id) ?? []))].filter((id) => !distances.has(id));
    }
  }
  return distances;
}

/** The classes that make a line move away from the internet, for a line drawn from `sourceId` to `targetId`. */
export function flowClass(distances: Map<string, number>, sourceId: string, targetId: string): string {
  const source = distances.get(sourceId);
  const target = distances.get(targetId);
  if (source === undefined || target === undefined || source === target) return '';
  return source < target ? 'flow' : 'flow flow-back';
}
