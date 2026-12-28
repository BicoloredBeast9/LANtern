import type { DeviceType } from '../../shared/model.ts';

const paths: Record<DeviceType | 'undo' | 'redo' | 'up' | 'down' | 'plus' | 'poe' | 'close' | 'warning' | 'filter' | 'search' | 'export' | 'import', string> = {
  router: 'M3 14h18v6H3zM7 17h.01M11 17h.01M8 14V5M16 14V5',
  switch: 'M2 8h20v8H2zM6 12h.01M10 12h.01M14 12h.01M18 12h.01',
  'access-point': 'M5 19h14M12 19v-6M8.5 10.5a5 5 0 0 1 7 0M5.5 7.5a9 9 0 0 1 13 0',
  modem: 'M4 13h16v7H4zM8 16.5h.01M12 16.5h4M12 13V4M9 7l3-3 3 3',
  server: 'M4 4h16v7H4zM4 13h16v7H4zM8 7.5h.01M8 16.5h.01',
  vm: 'M3 3h13v13H3zM8 20h13V8',
  pc: 'M3 4h18v12H3zM8 20h8M12 16v4',
  laptop: 'M5 5h14v10H5zM2 19h20',
  phone: 'M7 2h10v20H7zM11 18h2',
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
  router: 'Router',
  switch: 'Switch',
  'access-point': 'Access point',
  modem: 'Modem / ONT',
  server: 'Server',
  vm: 'VM',
  pc: 'PC',
  laptop: 'Laptop',
  phone: 'Phone',
  other: 'Other',
};

export const PORT_TYPE_LABELS = { RJ45: 'RJ45', SFP: 'SFP', wifi: 'Wi-Fi', virtual: 'Virtual', other: 'Other' } as const;
export const POE_LABELS = { none: 'None', in: 'In', out: 'Out', 'in/out': 'In / out' } as const;
