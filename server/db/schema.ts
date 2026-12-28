import { index, integer, real, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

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
  },
  (table) => [index('links_port_a').on(table.portAId), index('links_port_b').on(table.portBId)],
);
