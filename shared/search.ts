import { displayName, type NetworkData } from './model.ts';

export interface SearchHit {
  deviceId: string;
  name: string;
  /** The addresses that match, empty if only the name does. */
  matches: string[];
  /** Ports whose MAC address matches. */
  portIds: string[];
}

/** Finds devices by part of their name, IP address or MAC address. Exact matches come first. */
export function searchDevices(data: NetworkData, query: string): SearchHit[] {
  const text = query.trim().toLowerCase();
  if (!text) return [];
  const macPattern = macSearch(text);

  return data.devices
    .map((device) => {
      const addresses = data.ipAssignments.flatMap((item) => (item.deviceId === device.id && item.address?.includes(text) ? [item.address] : []));
      const ports = data.ports.filter((port) => port.deviceId === device.id && port.mac && macPattern?.test(port.mac.replaceAll(':', '')));
      const name = displayName(device).toLowerCase();
      return {
        hit: { deviceId: device.id, name: displayName(device), matches: [...addresses, ...ports.map((port) => `${port.name}: ${port.mac}`)], portIds: ports.map((port) => port.id) },
        found: name.includes(text) || addresses.length > 0 || ports.length > 0,
        exact: name === text || addresses.includes(text),
      };
    })
    .filter(({ found }) => found)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || a.hit.name.localeCompare(b.hit.name, 'en', { numeric: true }))
    .map(({ hit }) => hit);
}

/**
 * A pattern for MAC addresses without separators, from input in any notation. It only matches from the
 * start of a byte. Short input without separators is skipped, because something like "de" is part of
 * many MAC addresses.
 */
function macSearch(text: string): RegExp | null {
  const isMac = /^[0-9a-f]{4,12}$/.test(text) || /^[0-9a-f]{2}([:-][0-9a-f]{0,2}){1,5}$/.test(text) || /^[0-9a-f]{4}(\.[0-9a-f]{0,4}){1,2}$/.test(text);
  return isMac ? new RegExp(`^(..)*${text.replace(/[^0-9a-f]/g, '')}`, 'i') : null;
}
