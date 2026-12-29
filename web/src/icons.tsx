import type { DeviceType } from '../../shared/model.ts';

const paths: Record<DeviceType | 'undo' | 'redo' | 'up' | 'down' | 'plus' | 'poe' | 'close' | 'warning' | 'filter' | 'search' | 'export' | 'import' | 'auto' | 'light' | 'dark' | 'lock' | 'unlock', string> = {
  internet: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM3 12h18M12 3c-5 5-5 13 0 18M12 3c5 5 5 13 0 18',
  router: 'M3 14h18v6H3zM7 17h.01M11 17h.01M8 14V5M16 14V5',
  switch: 'M2 8h20v8H2zM6 12h.01M10 12h.01M14 12h.01M18 12h.01',
  'access-point': 'M5 19h14M12 19v-6M8.5 10.5a5 5 0 0 1 7 0M5.5 7.5a9 9 0 0 1 13 0',
  modem: 'M4 13h16v7H4zM8 16.5h.01M12 16.5h4M12 13V4M9 7l3-3 3 3',
  ont: 'M3 13h18v7H3zM7 16.5h.01M11 16.5h.01M17 13V9a5 5 0 0 0-5-5H4M4 2v4',
  server: 'M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01',
  sbc: 'M2 5h20v14H2zM7 9h6v6H7zM17 9h2M17 12h2M17 15h2',
  vm: 'M3 3h13v13H3zM8 20h13V8',
  hypervisor: 'M12 3l9 4-9 4-9-4zM3 12l9 4 9-4M3 17l9 4 9-4',
  service: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2',
  container: 'M3 7h18v11H3zM7.5 10v5M12 10v5M16.5 10v5',
  tunnel: 'M7 18h10a4 4 0 0 0 .5-8A6 6 0 0 0 6 9.5 4.3 4.3 0 0 0 7 18z',
  pc: 'M3 4h18v12H3zM8 20h8M12 16v4',
  laptop: 'M5 5h14v10H5zM2 19h20',
  phone: 'M7 2h10v20H7zM11 18h2',
  camera: 'M3 8h4l2-3h6l2 3h4v11H3zM12 10a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
  doorbell: 'M7 2h10v20H7zM12 6a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM12 15.5a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z',
  hub: 'M12 9a3 3 0 1 1 0 6 3 3 0 0 1 0-6zM12 9V5M9.4 13.5L6 16M14.6 13.5L18 16M12 3h.01M4.5 17h.01M19.5 17h.01',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  lamp: 'M9 17h6M10 21h4M12 3a6 6 0 0 0-3 11v3h6v-3a6 6 0 0 0-3-11z',
  sensor: 'M12 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4zM8 8a6 6 0 0 0 0 8M16 8a6 6 0 0 1 0 8M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14',
  thermostat: 'M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0zM12 9v8',
  speaker: 'M6 3h12v18H6zM12 11a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 7h.01',
  tv: 'M3 5h18v12H3zM8 21h8M9 2l3 3 3-3',
  other: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
  undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3',
  redo: 'M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  poe: 'M13 2L5 14h6l-1 8 8-12h-6z',
  close: 'M6 6l12 12M18 6L6 18',
  warning: 'M12 4L2.5 20h19zM12 10v4M12 17h.01',
  filter: 'M3 5h18l-7 8v6l-4 2v-8z',
  search: 'M10.5 4a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13zM15.5 15.5L21 21',
  export: 'M12 15V4M8 8l4-4 4 4M4 15v5h16v-5',
  import: 'M12 4v11M8 11l4 4 4-4M4 15v5h16v-5',
  lock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4',
  unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 0 1 7.5-2',
  auto: 'M12 3a9 9 0 1 1 0 18 9 9 0 0 1 0-18zM12 3v18M12 8l6.5-2M12 12.5l8.8-2.5M12 17l7.5-2.5',
  light: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.4 1.4M17.6 17.6L19 19M19 5l-1.4 1.4M6.4 17.6L5 19',
  dark: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z',
};

export function Icon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return (
    <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={paths[name]} />
    </svg>
  );
}

export const DEVICE_TYPE_LABELS: Record<DeviceType, string> = {
  internet: 'Internet connection',
  router: 'Router',
  switch: 'Switch',
  'access-point': 'Access point',
  modem: 'Modem',
  ont: 'ONT',
  server: 'Server',
  sbc: 'Single-board computer',
  vm: 'VM',
  hypervisor: 'Hypervisor',
  container: 'Container',
  service: 'Service',
  tunnel: 'Tunnel',
  pc: 'PC',
  laptop: 'Laptop',
  phone: 'Phone',
  camera: 'Camera',
  doorbell: 'Video doorbell',
  hub: 'Smart home hub',
  plug: 'Smart plug',
  lamp: 'Smart light',
  sensor: 'Sensor',
  thermostat: 'Thermostat',
  speaker: 'Smart speaker',
  tv: 'TV',
  other: 'Other',
};

export const PORT_TYPE_LABELS = { RJ45: 'RJ45', SFP: 'SFP', 'SC/APC': 'SC/APC', wifi: 'Wi-Fi', virtual: 'Virtual', other: 'Other' } as const;
export const POE_LABELS = { none: 'None', in: 'In', out: 'Out', 'in/out': 'In / out' } as const;

/** The app logo: a house built from connected nodes. */
export function Logo() {
  return (
    <svg className="logo" viewBox="56 41 128 138" fill="currentColor" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path fill="none" strokeWidth="8" d="M70 100 120 55l50 45v65H70zM120 165v-40l-22-17M120 125l22-17" />
      {[[120, 55], [70, 100], [170, 100], [70, 165], [170, 165], [120, 125]].map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="11" stroke="none" />)}
      <circle cx="98" cy="108" r="8" stroke="none" />
      <circle cx="142" cy="108" r="8" stroke="none" />
    </svg>
  );
}

export const ACCESS_LABELS = { local: 'Local only', public: 'Public' } as const;
