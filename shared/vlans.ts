import { displayName, type Link, type NetworkData, type Port, type Vlan } from './model.ts';

export interface PortVlans {
  untagged: Vlan | null;
  tagged: Vlan[];
}

export interface LinkVlans extends PortVlans {
  /** What does not match between the two ends. Empty if everything is fine. */
  problems: string[];
}

/** Precomputes lookups, because the canvas needs the VLANs of every port and link at once. */
export function createVlanLookup(data: NetworkData) {
  const vlansById = new Map(data.vlans.map((vlan) => [vlan.id, vlan]));
  const portsById = new Map(data.ports.map((port) => [port.id, port]));
  const devicesById = new Map(data.devices.map((device) => [device.id, device]));
  const taggedByPort = new Map<string, Vlan[]>();
  for (const { portId, vlanId } of data.portTaggedVlans) {
    taggedByPort.set(portId, [...(taggedByPort.get(portId) ?? []), vlansById.get(vlanId)!].sort((a, b) => a.vid - b.vid));
  }

  function ofPort(port: Port): PortVlans {
    return {
      untagged: port.untaggedVlanId ? vlansById.get(port.untaggedVlanId)! : null,
      tagged: taggedByPort.get(port.id) ?? [],
    };
  }

  const nameOf = (port: Port) => `${displayName(devicesById.get(port.deviceId)!)} / ${port.name}`;

  function ofLink(link: Link): LinkVlans {
    const a = portsById.get(link.portAId)!;
    const b = portsById.get(link.portBId)!;
    if (a.type === 'wifi') return ofWifiLink(link, a, b);

    const vlansA = ofPort(a);
    const vlansB = ofPort(b);
    // A port without VLANs is one that was not filled in, such as a PC. It takes over the other end.
    if (isEmpty(vlansA)) return { ...vlansB, problems: [] };
    if (isEmpty(vlansB)) return { ...vlansA, problems: [] };

    const problems: string[] = [];
    if (vlansA.untagged?.id !== vlansB.untagged?.id) {
      problems.push(`Untagged VLAN differs: ${label(vlansA.untagged)} on ${nameOf(a)}, ${label(vlansB.untagged)} on ${nameOf(b)}.`);
    }
    for (const [here, there, herePort, therePort] of [[vlansA, vlansB, a, b], [vlansB, vlansA, b, a]] as const) {
      const missing = here.tagged.filter((vlan) => !there.tagged.includes(vlan));
      if (missing.length > 0) {
        problems.push(`Tagged on ${nameOf(herePort)} but not on ${nameOf(therePort)}: ${missing.map(label).join(', ')}.`);
      }
    }
    return {
      untagged: vlansA.untagged ?? vlansB.untagged,
      tagged: [...new Set([...vlansA.tagged, ...vlansB.tagged])].sort((x, y) => x.vid - y.vid),
      problems,
    };
  }

  function ofWifiLink(link: Link, a: Port, b: Port): LinkVlans {
    const ssid = data.ssids.find((item) => item.id === link.ssidId);
    if (!ssid) return { untagged: null, tagged: [], problems: [] };
    const isBroadcast = data.ssidAccessPoints.some(
      (item) => item.ssidId === ssid.id && (item.deviceId === a.deviceId || item.deviceId === b.deviceId),
    );
    return {
      untagged: ssid.vlanId ? vlansById.get(ssid.vlanId)! : null,
      tagged: [],
      problems: isBroadcast ? [] : [`SSID ${ssid.name} is not broadcast by ${nameOf(a)} or ${nameOf(b)}.`],
    };
  }

  return { ofPort, ofLink };
}

export function label(vlan: Vlan | null): string {
  return vlan ? `VLAN ${vlan.vid} (${vlan.name})` : 'none';
}

const isEmpty = ({ untagged, tagged }: PortVlans) => !untagged && tagged.length === 0;

/** Suggests a round, unused VLAN ID for a new VLAN. */
export function nextVid(used: number[]): number {
  const taken = new Set(used);
  for (let vid = 10; vid <= 4094; vid += 10) if (!taken.has(vid)) return vid;
  for (let vid = 1; vid <= 4094; vid++) if (!taken.has(vid)) return vid;
  return 1;
}
