import { z } from 'zod';
import { canvasSchema, rowSchemas, type NetworkData } from './model.ts';
import { findRuleViolation } from './rules.ts';

const APP = 'network-app';
/** Raise this when the data model changes, and convert older files in parseExport. */
const FORMAT_VERSION = 7;

export interface ExportFile {
  app: typeof APP;
  formatVersion: number;
  exportedAt: string;
  data: NetworkData;
}

export function createExport(data: NetworkData): ExportFile {
  return { app: APP, formatVersion: FORMAT_VERSION, exportedAt: new Date().toISOString(), data };
}

const envelopeSchema = z.object({ app: z.literal(APP), formatVersion: z.number().int(), data: z.unknown() });

const dataSchema = z.strictObject({
  canvases: z.array(canvasSchema.extend({ id: z.literal('main') })).length(1),
  ...(Object.fromEntries(Object.entries(rowSchemas).map(([table, schema]) => [table, z.array(schema)])) as {
    [T in keyof typeof rowSchemas]: z.ZodArray<(typeof rowSchemas)[T]>;
  }),
});

/** Checks an export file completely, except for references between rows. Throws an error that can be shown to the user. */
export function parseExport(json: unknown): NetworkData {
  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) throw new Error('This file is not an export of this app.');
  if (envelope.data.formatVersion > FORMAT_VERSION) {
    throw new Error('This file was exported by a newer version of this app. Update the app first.');
  }
  let input = envelope.data.data;
  if (typeof input === 'object' && input !== null) {
    // Version 3 added zones.
    if (envelope.data.formatVersion < 3) input = { zones: [], ...input };
    // Version 4 gave zones a VLAN, a pattern and a lock.
    const { zones } = input as { zones?: unknown };
    if (envelope.data.formatVersion < 4 && Array.isArray(zones)) {
      input = { ...(input as object), zones: zones.map((zone) => ({ vlanId: null, pattern: 'none', locked: false, ...(zone as object) })) };
    }
  }
  const parsed = dataSchema.safeParse(input);
  if (!parsed.success) {
    const { path, message } = parsed.error.issues[0]!;
    throw new Error(`The file contains invalid data (${path.join('.') || 'data'}): ${message}`);
  }
  const data: NetworkData = parsed.data;
  const placed = new Set(data.positions.map((position) => position.deviceId));
  const missing = data.devices.find((device) => !placed.has(device.id));
  if (missing) throw new Error(`The file contains invalid data: ${missing.name} has no position on the canvas.`);
  const violation = findRuleViolation(data);
  if (violation) throw new Error(`The file contains invalid data: ${violation}`);
  return data;
}
