import { z } from 'zod';
import { formatCidr, formatIp, parseCidr, parseIp } from './ipv4.ts';

export const DEVICE_TYPES = [
  'internet', 'router', 'switch', 'access-point', 'modem', 'ont', 'server', 'sbc', 'hypervisor', 'vm', 'container', 'service', 'tunnel', 'pc', 'laptop', 'phone',
  'camera', 'doorbell', 'hub', 'plug', 'lamp', 'sensor', 'thermostat', 'speaker', 'tv', 'other',
] as const;
export const PORT_TYPES = ['RJ45', 'SFP', 'SC/APC', 'wifi', 'virtual', 'other'] as const;
export const PORT_SPEEDS = ['10M', '100M', '1G', '2.5G', '5G', '10G', '25G', '40G', '100G'] as const;
export const POE_MODES = ['none', 'in', 'out', 'in/out'] as const;
/** How a connection is drawn; without a choice the canvas picks. */
/** The layers of the canvas that can be hidden. */
export const LAYERS = ['hardware', 'software', 'public'] as const;
export type Layer = (typeof LAYERS)[number];

export const LINE_SHAPES = ['curved', 'square', 'straight'] as const;
export type LineShape = (typeof LINE_SHAPES)[number];
export const CABLE_TYPES = ['Cat5e', 'Cat6', 'Cat6a', 'Cat7', 'Cat8', 'Fiber', 'DAC', 'Other'] as const;
export const WIFI_BANDS = ['2.4 GHz', '5 GHz', '2.4 + 5 GHz'] as const;
export const POOL_TYPES = ['dynamic', 'static'] as const;
export const ASSIGNMENT_TYPES = ['static', 'dhcp-reservation', 'dynamic'] as const;
export const ACCESS_TYPES = ['local', 'public'] as const;

export type DeviceType = (typeof DEVICE_TYPES)[number];
export type PortType = (typeof PORT_TYPES)[number];

/** Normalises common MAC notations to AA:BB:CC:DD:EE:FF. Returns null if it is not a MAC address. */
export function normalizeMac(input: string): string | null {
  const value = input.trim();
  const isMac =
    /^[0-9a-f]{12}$/i.test(value) ||
    /^[0-9a-f]{2}([:-])[0-9a-f]{2}(\1[0-9a-f]{2}){4}$/i.test(value) ||
    /^[0-9a-f]{4}(\.[0-9a-f]{4}){2}$/i.test(value);
  if (!isMac) return null;
  return value.replace(/[^0-9a-f]/gi, '').toUpperCase().match(/../g)!.join(':');
}

const id = z.string().min(1).max(64);
const name = z.string().trim().min(1, 'Name is required').max(100, 'Name is too long');
const notes = z.string().max(5000, 'Notes are too long');
const coordinate = z.number().min(-1_000_000).max(1_000_000);
const mac = z.string().nullable().transform((value, ctx) => {
  if (value === null || value.trim() === '') return null;
  const normalized = normalizeMac(value);
  if (normalized) return normalized;
  ctx.addIssue({ code: 'custom', message: 'MAC address must look like AA:BB:CC:DD:EE:FF' });
  return z.NEVER;
});

const ipAddress = z.string().transform((value, ctx) => {
  const parsed = parseIp(value);
  if (parsed !== null) return formatIp(parsed);
  ctx.addIssue({ code: 'custom', message: 'The IP address must look like 192.168.1.10' });
  return z.NEVER;
});
const cidr = z.string().transform((value, ctx) => {
  const parsed = parseCidr(value);
  if (parsed) return formatCidr(parsed);
  ctx.addIssue({ code: 'custom', message: 'The subnet must look like 192.168.1.0/24' });
  return z.NEVER;
});

const PORT_NUMBER = 'The port must be a number from 1 to 65535';
/** A pasted address such as https://app.example.com/ is stored as just the name. */
const domain = z.string().transform((value, ctx) => {
  const host = value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (host === '' || (host.length <= 253 && /^[a-z0-9_-]{1,63}(\.[a-z0-9_-]{1,63})*$/.test(host))) return host;
  ctx.addIssue({ code: 'custom', message: 'The domain name must look like app.example.com' });
  return z.NEVER;
});

const color = z.string().regex(/^#[0-9a-f]{6}$/i, 'The colour must look like #1a2b3c');
export const ZONE_PATTERNS = ['none', 'dots', 'stripes', 'grid'] as const;
export const ZONE_MIN_WIDTH = 160;
export const ZONE_MIN_HEIGHT = 100;
const zoneSize = (min: number) => z.number().min(min, 'The zone is too small').max(100_000, 'The zone is too large');

export const canvasSchema = z.strictObject({ id, name });
/** A named, coloured area on the canvas. It is only drawn, so it has no tie to the devices inside it. */
export const zoneSchema = z.strictObject({
  id,
  canvasId: id,
  name,
  color,
  x: coordinate,
  y: coordinate,
  width: zoneSize(ZONE_MIN_WIDTH),
  height: zoneSize(ZONE_MIN_HEIGHT),
  /** A zone with a VLAN takes the name and colour of that VLAN. Its own are kept for without one. */
  vlanId: id.nullable(),
  pattern: z.enum(ZONE_PATTERNS),
  /** A locked zone cannot be moved or resized. */
  locked: z.boolean(),
});
export const deviceSchema = z.strictObject({
  id,
  /** Only the internet may go without a name. */
  name: z.string().trim().max(100, 'Name is too long'),
  type: z.enum(DEVICE_TYPES),
  notes,
  vendor: z.string().trim().max(100, 'The manufacturer name is too long').default(''),
  /** Only for the internet, which can be put in one layer. Without it, it shows with the hardware and with public access. */
  layer: z.enum(LAYERS).nullable().default(null),
  model: z.string().trim().max(100, 'The model name is too long').default(''),
  firmware: z.string().trim().max(100, 'The firmware version is too long').default(''),
  /** The device that software runs on. */
  hostId: id.nullable().default(null),
  /** How a container or service is reached. */
  servicePort: z.number({ error: PORT_NUMBER }).int(PORT_NUMBER).min(1, PORT_NUMBER).max(65535, PORT_NUMBER).nullable().default(null),
  domain: domain.default(''),
  access: z.enum(ACCESS_TYPES).nullable().default(null),
  /** The tunnel or reverse proxy that makes a container or service public. */
  publishedViaId: id.nullable().default(null),
}).refine((device) => device.type === 'internet' || device.name !== '', { message: 'Name is required', path: ['name'] });
/** What to call a device in lists and messages. */
export const displayName = (device: { name: string }) => device.name || 'Internet';

export const positionSchema = z.strictObject({ id, canvasId: id, deviceId: id, x: coordinate, y: coordinate });
export const portSchema = z.strictObject({
  id,
  deviceId: id,
  name,
  type: z.enum(PORT_TYPES),
  speed: z.enum(PORT_SPEEDS).nullable(),
  poe: z.enum(POE_MODES),
  mac,
  notes,
  sortOrder: z.number().int().min(0),
  untaggedVlanId: id.nullable(),
});
export const linkSchema = z.strictObject({
  id,
  portAId: id,
  portBId: id,
  cableType: z.enum(CABLE_TYPES).nullable(),
  lineShape: z.enum(LINE_SHAPES).nullable().default(null),
  /** Which SSID a Wi-Fi connection uses. */
  ssidId: id.nullable(),
});
export const vlanSchema = z.strictObject({
  id,
  vid: z.number({ error: 'The VLAN ID must be a number from 1 to 4094' })
    .int('The VLAN ID must be a whole number')
    .min(1, 'The VLAN ID must be a number from 1 to 4094')
    .max(4094, 'The VLAN ID must be a number from 1 to 4094'),
  name,
  color,
});
export const portTaggedVlanSchema = z.strictObject({ id, portId: id, vlanId: id });
export const ssidSchema = z.strictObject({
  id,
  name: z.string().min(1, 'Name is required').max(32, 'An SSID has at most 32 characters'),
  vlanId: id.nullable(),
  band: z.enum(WIFI_BANDS),
});
export const ssidAccessPointSchema = z.strictObject({ id, ssidId: id, deviceId: id });
export const subnetSchema = z.strictObject({ id, cidr, gateway: ipAddress.nullable(), vlanId: id.nullable() });
export const poolSchema = z.strictObject({ id, subnetId: id, start: ipAddress, end: ipAddress, type: z.enum(POOL_TYPES) });
export const ipAssignmentSchema = z.strictObject({
  id,
  deviceId: id,
  subnetId: id,
  /** Only a dynamic assignment may have no address, because it is often unknown. */
  address: ipAddress.nullable(),
  type: z.enum(ASSIGNMENT_TYPES),
});

export type Canvas = z.infer<typeof canvasSchema>;
export type Device = z.infer<typeof deviceSchema>;
export type Position = z.infer<typeof positionSchema>;
export type Zone = z.infer<typeof zoneSchema>;
export type Port = z.infer<typeof portSchema>;
export type Link = z.infer<typeof linkSchema>;
export type Vlan = z.infer<typeof vlanSchema>;
export type PortTaggedVlan = z.infer<typeof portTaggedVlanSchema>;
export type Ssid = z.infer<typeof ssidSchema>;
export type SsidAccessPoint = z.infer<typeof ssidAccessPointSchema>;
export type Subnet = z.infer<typeof subnetSchema>;
export type Pool = z.infer<typeof poolSchema>;
export type IpAssignment = z.infer<typeof ipAssignmentSchema>;

export interface NetworkData {
  canvases: Canvas[];
  devices: Device[];
  positions: Position[];
  zones: Zone[];
  ports: Port[];
  links: Link[];
  vlans: Vlan[];
  portTaggedVlans: PortTaggedVlan[];
  ssids: Ssid[];
  ssidAccessPoints: SsidAccessPoint[];
  subnets: Subnet[];
  pools: Pool[];
  ipAssignments: IpAssignment[];
}

export interface StateResponse {
  revision: number;
  data: NetworkData;
}

/** Tables that can be changed through the API, with the schema of a complete row. */
export const rowSchemas = {
  devices: deviceSchema,
  positions: positionSchema,
  zones: zoneSchema,
  ports: portSchema,
  links: linkSchema,
  vlans: vlanSchema,
  portTaggedVlans: portTaggedVlanSchema,
  ssids: ssidSchema,
  ssidAccessPoints: ssidAccessPointSchema,
  subnets: subnetSchema,
  pools: poolSchema,
  ipAssignments: ipAssignmentSchema,
} as const;

export type EditableTable = keyof typeof rowSchemas;

export interface TableRows {
  devices: Device;
  positions: Position;
  zones: Zone;
  ports: Port;
  links: Link;
  vlans: Vlan;
  portTaggedVlans: PortTaggedVlan;
  ssids: Ssid;
  ssidAccessPoints: SsidAccessPoint;
  subnets: Subnet;
  pools: Pool;
  ipAssignments: IpAssignment;
}

export type Operation = {
  [T in EditableTable]:
    | { op: 'insert'; table: T; row: TableRows[T] }
    | { op: 'update'; table: T; id: string; changes: Partial<Omit<TableRows[T], 'id'>> }
    | { op: 'delete'; table: T; id: string };
}[EditableTable];

const tableSchema = z.enum(Object.keys(rowSchemas) as [EditableTable, ...EditableTable[]]);

/** Only checks the envelope. Rows are checked against rowSchemas when they are applied. */
export const changeRequestSchema = z.strictObject({
  baseRevision: z.number().int(),
  operations: z
    .array(
      z.discriminatedUnion('op', [
        z.strictObject({ op: z.literal('insert'), table: tableSchema, row: z.record(z.string(), z.unknown()) }),
        z.strictObject({ op: z.literal('update'), table: tableSchema, id, changes: z.record(z.string(), z.unknown()) }),
        z.strictObject({ op: z.literal('delete'), table: tableSchema, id }),
      ]),
    )
    .min(1)
    .max(5000),
});
export type ChangeRequest = z.infer<typeof changeRequestSchema>;

export interface ChangeResponse extends StateResponse {
  /** Operations that revert this change. Used for undo and redo. */
  inverse: ChangeRequest['operations'];
}

export interface ImportResponse extends StateResponse {
  /** File name of the backup that holds the replaced data. */
  backup: string;
}

const portTemplateFields = {
  type: z.enum(PORT_TYPES),
  speed: z.enum(PORT_SPEEDS).nullable().default(null),
  poe: z.enum(POE_MODES).default('none'),
};

export const librarySchema = z.strictObject({
  templates: z
    .array(
      z.strictObject({
        id,
        name,
        type: z.enum(DEVICE_TYPES),
        notes: notes.default(''),
        ports: z.array(
          z.union([
            z.strictObject({ name, ...portTemplateFields }),
            z.strictObject({
              prefix: z.string().max(80),
              start: z.number().int().min(0).max(9999).default(1),
              count: z.number().int().min(1).max(128),
              ...portTemplateFields,
            }),
          ]),
        ),
      }),
    )
    .refine((items) => new Set(items.map((item) => item.id)).size === items.length, 'Template ids must be unique'),
});

export interface DeviceTemplate {
  id: string;
  name: string;
  type: DeviceType;
  notes: string;
  ports: Pick<Port, 'name' | 'type' | 'speed' | 'poe'>[];
}

/** Parses the library file and expands numbered port ranges into individual ports. */
export function parseLibrary(json: unknown): DeviceTemplate[] {
  return librarySchema.parse(json).templates.map((template) => ({
    ...template,
    ports: template.ports.flatMap((port) => {
      const { type, speed, poe } = port;
      if ('name' in port) return [{ name: port.name, type, speed, poe }];
      return Array.from({ length: port.count }, (_, i) => ({ name: `${port.prefix}${port.start + i}`, type, speed, poe }));
    }),
  }));
}
