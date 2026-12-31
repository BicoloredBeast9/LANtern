import { index, integer, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';

export const meta = sqliteTable('meta', {
  id: integer().primaryKey(),
  revision: integer().notNull(),
});

export const canvases = sqliteTable('canvases', {
  id: text().primaryKey(),
  name: text().notNull(),
});

export const devices = sqliteTable('devices', {
  id: text().primaryKey(),
  name: text().notNull(),
  type: text().notNull(),
  notes: text().notNull(),
  firmware: text().notNull().default(''),
  vendor: text().notNull().default(''),
  layer: text(),
  model: text().notNull().default(''),
  servicePort: integer('service_port'),
  domain: text().notNull().default(''),
  access: text(),
  publishedViaId: text('published_via_id').references((): AnySQLiteColumn => devices.id),
  hostId: text('host_id').references((): AnySQLiteColumn => devices.id),
});

export const positions = sqliteTable(
  'positions',
  {
    id: text().primaryKey(),
    canvasId: text('canvas_id').notNull().references(() => canvases.id),
    deviceId: text('device_id').notNull().references(() => devices.id),
    x: real().notNull(),
    y: real().notNull(),
  },
  (table) => [uniqueIndex('positions_canvas_device').on(table.canvasId, table.deviceId)],
);

export const zones = sqliteTable('zones', {
  id: text().primaryKey(),
  canvasId: text('canvas_id').notNull().references(() => canvases.id),
  name: text().notNull(),
  color: text().notNull(),
  x: real().notNull(),
  y: real().notNull(),
  width: real().notNull(),
  height: real().notNull(),
  vlanId: text('vlan_id').references(() => vlans.id),
  pattern: text().notNull().default('none'),
  locked: integer({ mode: 'boolean' }).notNull().default(false),
});

export const vlans = sqliteTable('vlans', {
  id: text().primaryKey(),
  vid: integer().notNull(),
  name: text().notNull(),
  color: text().notNull(),
});

export const ports = sqliteTable(
  'ports',
  {
    id: text().primaryKey(),
    deviceId: text('device_id').notNull().references(() => devices.id),
    name: text().notNull(),
    type: text().notNull(),
    speed: text(),
    poe: text().notNull(),
    mac: text(),
    notes: text().notNull(),
    sortOrder: integer('sort_order').notNull(),
    untaggedVlanId: text('untagged_vlan_id').references(() => vlans.id),
  },
  (table) => [index('ports_device').on(table.deviceId)],
);

export const links = sqliteTable(
  'links',
  {
    id: text().primaryKey(),
    portAId: text('port_a_id').notNull().references(() => ports.id),
    portBId: text('port_b_id').notNull().references(() => ports.id),
    cableType: text('cable_type'),
    lineShape: text('line_shape'),
    ssidId: text('ssid_id').references(() => ssids.id),
  },
  (table) => [index('links_port_a').on(table.portAId), index('links_port_b').on(table.portBId)],
);

export const portTaggedVlans = sqliteTable(
  'port_tagged_vlans',
  {
    id: text().primaryKey(),
    portId: text('port_id').notNull().references(() => ports.id),
    vlanId: text('vlan_id').notNull().references(() => vlans.id),
  },
  (table) => [uniqueIndex('port_tagged_vlans_port_vlan').on(table.portId, table.vlanId)],
);

export const ssids = sqliteTable('ssids', {
  id: text().primaryKey(),
  name: text().notNull(),
  vlanId: text('vlan_id').references(() => vlans.id),
  band: text().notNull(),
});

export const ssidAccessPoints = sqliteTable(
  'ssid_access_points',
  {
    id: text().primaryKey(),
    ssidId: text('ssid_id').notNull().references(() => ssids.id),
    deviceId: text('device_id').notNull().references(() => devices.id),
  },
  (table) => [uniqueIndex('ssid_access_points_ssid_device').on(table.ssidId, table.deviceId)],
);

export const subnets = sqliteTable('subnets', {
  id: text().primaryKey(),
  cidr: text().notNull(),
  gateway: text(),
  vlanId: text('vlan_id').references(() => vlans.id),
});

export const pools = sqliteTable(
  'pools',
  {
    id: text().primaryKey(),
    subnetId: text('subnet_id').notNull().references(() => subnets.id),
    start: text().notNull(),
    end: text().notNull(),
    type: text().notNull(),
  },
  (table) => [index('pools_subnet').on(table.subnetId)],
);

export const ipAssignments = sqliteTable(
  'ip_assignments',
  {
    id: text().primaryKey(),
    deviceId: text('device_id').notNull().references(() => devices.id),
    subnetId: text('subnet_id').notNull().references(() => subnets.id),
    address: text(),
    type: text().notNull(),
  },
  (table) => [index('ip_assignments_device').on(table.deviceId), index('ip_assignments_subnet').on(table.subnetId)],
);
