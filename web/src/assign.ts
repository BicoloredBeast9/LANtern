import { suggestAddress } from '../../shared/ip.ts';
import type { Device, NetworkData, Operation, Subnet } from '../../shared/model.ts';
import { isInternet } from '../../shared/rules.ts';
import { commit, newId, selectDevice, selectLink, useApp } from './store.ts';

/** Devices that normally only use Wi-Fi, so they do not broadcast an SSID. */
const CLIENT_TYPES = ['pc', 'laptop', 'phone', 'hypervisor', 'vm', 'container', 'service',
  'camera', 'doorbell', 'plug', 'lamp', 'sensor', 'thermostat', 'speaker', 'tv'];

export function canBroadcast(data: NetworkData, device: Device): boolean {
  return !CLIENT_TYPES.includes(device.type) && data.ports.some((port) => port.deviceId === device.id && port.type === 'wifi');
}

const fail = (error: string) => useApp.setState({ error });

/** Gives a device a free address and opens it in the inspector. */
export async function addAddress(deviceId: string, subnetId?: string) {
  const data = useApp.getState().data!;
  if (data.subnets.length === 0) {
    useApp.setState({ panel: 'ip', error: 'Add a subnet first. Then you can give devices an IP address.' });
    return;
  }
  const subnet = data.subnets.find((item) => item.id === subnetId) ?? likelySubnet(deviceId, data);
  const address = suggestAddress(data, subnet);
  const id = newId();
  const saved = await commit([{
    op: 'insert',
    table: 'ipAssignments',
    row: { id, deviceId, subnetId: subnet.id, address, type: address ? 'static' : 'dynamic' },
  }]);
  if (!saved) return;
  selectDevice(deviceId);
  useApp.setState({ openAssignmentId: id });
}

/** The subnet of an untagged VLAN on this device, or else the first subnet. */
function likelySubnet(deviceId: string, data: NetworkData): Subnet {
  const vlanIds = data.ports.filter((port) => port.deviceId === deviceId).map((port) => port.untaggedVlanId);
  return data.subnets.find((subnet) => subnet.vlanId && vlanIds.includes(subnet.vlanId)) ?? data.subnets[0]!;
}

/** Opens the dialog to assign a VLAN to the dropped port, device or connection. */
export function dropVlan(vlanId: string, target: { portId?: string; deviceId?: string; linkId?: string }) {
  const data = useApp.getState().data!;
  if (target.deviceId && isInternet(data, target.deviceId)) return fail('The internet has no interfaces, so it cannot get a VLAN.');
  const link = data.links.find((item) => item.id === target.linkId);
  const preselected = data.ports.filter((port) => !isInternet(data, port.deviceId) && (port.id === target.portId || port.id === link?.portAId || port.id === link?.portBId));
  const deviceIds = target.deviceId ? [target.deviceId] : [...new Set(preselected.map((port) => port.deviceId))];
  if (deviceIds.length === 0) return fail('Drop a VLAN on an interface, device or connection.');
  if (preselected.some((port) => port.type === 'wifi')) {
    return fail('Wi-Fi gets its VLAN from the SSID. Set the VLAN of the SSID on the Wi-Fi tab.');
  }
  if (!data.ports.some((port) => deviceIds.includes(port.deviceId) && port.type !== 'wifi')) {
    return fail('This device has no interfaces that can carry a VLAN. Add an interface first.');
  }
  useApp.setState({ assignVlan: { vlanId, deviceIds, preselected: preselected.map((port) => port.id) } });
}

/** An SSID on a connection is the one in use there. On a device it means the device broadcasts it. */
export async function dropSsid(ssidId: string, target: { deviceId?: string; linkId?: string }) {
  const data = useApp.getState().data!;
  const link = data.links.find((item) => item.id === target.linkId);
  if (link) {
    const ends = data.ports.filter((port) => port.id === link.portAId || port.id === link.portBId);
    if (ends[0]!.type !== 'wifi') return fail('Only Wi-Fi connections can have an SSID.');
    if (await commit([{ op: 'update', table: 'links', id: link.id, changes: { ssidId } }])) selectLink(link.id);
    return;
  }
  const device = data.devices.find((item) => item.id === target.deviceId);
  if (!device) return fail('Drop an SSID on an access point or a Wi-Fi connection.');
  if (!canBroadcast(data, device)) return fail(`${device.name} cannot broadcast an SSID. Drop it on a router or access point with a Wi-Fi interface.`);
  if (data.ssidAccessPoints.some((item) => item.ssidId === ssidId && item.deviceId === device.id)) return fail(`${device.name} already broadcasts this SSID.`);
  const operation: Operation = { op: 'insert', table: 'ssidAccessPoints', row: { id: newId(), ssidId, deviceId: device.id } };
  if (await commit([operation])) selectDevice(device.id);
}
