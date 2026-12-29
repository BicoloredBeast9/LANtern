import { asc, eq } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { rowSchemas, type ChangeRequest, type ChangeResponse, type EditableTable, type NetworkData, type StateResponse } from '../shared/model.ts';
import { compareAssignments, comparePools, compareSubnets } from '../shared/ip.ts';
import { findRuleViolation } from '../shared/rules.ts';
import type { Db } from './db/open.ts';
import * as schema from './db/schema.ts';

export class ChangeError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

type Row = Record<string, unknown> & { id: string };
type Operations = ChangeRequest['operations'];

/** What happens to rows that refer to a deleted row. */
const references: Partial<Record<EditableTable, { table: EditableTable; field: string; onDelete: 'delete' | 'clear' }[]>> = {
  devices: [
    { table: 'devices', field: 'hostId', onDelete: 'clear' },
    { table: 'ports', field: 'deviceId', onDelete: 'delete' },
    { table: 'positions', field: 'deviceId', onDelete: 'delete' },
    { table: 'ssidAccessPoints', field: 'deviceId', onDelete: 'delete' },
    { table: 'ipAssignments', field: 'deviceId', onDelete: 'delete' },
  ],
  ports: [
    { table: 'links', field: 'portAId', onDelete: 'delete' },
    { table: 'links', field: 'portBId', onDelete: 'delete' },
    { table: 'portTaggedVlans', field: 'portId', onDelete: 'delete' },
  ],
  vlans: [
    { table: 'ports', field: 'untaggedVlanId', onDelete: 'clear' },
    { table: 'portTaggedVlans', field: 'vlanId', onDelete: 'delete' },
    { table: 'ssids', field: 'vlanId', onDelete: 'clear' },
    { table: 'subnets', field: 'vlanId', onDelete: 'clear' },
    { table: 'zones', field: 'vlanId', onDelete: 'clear' },
  ],
  ssids: [
    { table: 'links', field: 'ssidId', onDelete: 'clear' },
    { table: 'ssidAccessPoints', field: 'ssidId', onDelete: 'delete' },
  ],
  subnets: [
    { table: 'pools', field: 'subnetId', onDelete: 'delete' },
    { table: 'ipAssignments', field: 'subnetId', onDelete: 'delete' },
  ],
};

export function readState(db: Db): StateResponse {
  return {
    revision: db.select().from(schema.meta).get()!.revision,
    data: {
      canvases: db.select().from(schema.canvases).all(),
      devices: db.select().from(schema.devices).orderBy(asc(schema.devices.name)).all(),
      positions: db.select().from(schema.positions).all(),
      zones: db.select().from(schema.zones).all(),
      ports: db.select().from(schema.ports).orderBy(asc(schema.ports.sortOrder), asc(schema.ports.name)).all(),
      links: db.select().from(schema.links).all(),
      vlans: db.select().from(schema.vlans).orderBy(asc(schema.vlans.vid)).all(),
      portTaggedVlans: db.select().from(schema.portTaggedVlans).all(),
      ssids: db.select().from(schema.ssids).orderBy(asc(schema.ssids.name)).all(),
      ssidAccessPoints: db.select().from(schema.ssidAccessPoints).all(),
      subnets: db.select().from(schema.subnets).all().sort(compareSubnets as never),
      pools: db.select().from(schema.pools).all().sort(comparePools as never),
      ipAssignments: db.select().from(schema.ipAssignments).all().sort(compareAssignments as never),
    } as NetworkData,
  };
}

/** Applies all operations or none, and returns the operations that revert them. */
export function applyChanges(db: Db, request: ChangeRequest): ChangeResponse {
  const run = db.$client.transaction((): ChangeResponse => {
    // Undo may restore rows in any order, so references are checked at commit.
    db.$client.pragma('defer_foreign_keys = ON');
    const { revision } = db.select().from(schema.meta).get()!;
    if (revision !== request.baseRevision) {
      throw new ChangeError(409, 'The data was changed in another window. The latest version has been loaded; please try again.');
    }

    const inverse: Operations = [];
    const deleted = new Set<string>();
    for (const operation of request.operations) {
      if (operation.op === 'insert') insertRow(db, operation.table, operation.row, inverse);
      else if (operation.op === 'update') updateRow(db, operation.table, operation.id, operation.changes, inverse);
      else deleteRow(db, operation.table, operation.id, inverse, deleted);
    }

    db.update(schema.meta).set({ revision: revision + 1 }).run();
    const state = readState(db);
    const violation = findRuleViolation(state.data);
    if (violation) throw new ChangeError(422, violation);
    return { ...state, inverse };
  });

  return runChecked(run, 'This change refers to missing data or creates a duplicate.');
}

/** Replaces all data. The caller is responsible for making a backup first. */
export function replaceAll(db: Db, data: NetworkData): StateResponse {
  const run = db.$client.transaction((): StateResponse => {
    db.$client.pragma('defer_foreign_keys = ON');
    const { revision } = db.select().from(schema.meta).get()!;
    for (const table of Object.keys(data) as (keyof NetworkData)[]) {
      db.delete(schema[table]).run();
      for (const row of data[table]) db.insert(schema[table]).values(row as never).run();
    }
    db.update(schema.meta).set({ revision: revision + 1 }).run();
    return readState(db);
  });
  return runChecked(run, 'The file refers to missing data or contains duplicates.');
}

function runChecked<T>(run: { immediate: () => T }, constraintMessage: string): T {
  try {
    return run.immediate();
  } catch (error) {
    const code = (error as { code?: string }).code ?? (error as { cause?: { code?: string } }).cause?.code;
    if (code?.startsWith('SQLITE_CONSTRAINT')) throw new ChangeError(422, constraintMessage);
    throw error;
  }
}

function parseRow(table: EditableTable, row: Record<string, unknown>): Row {
  const result = rowSchemas[table].safeParse(row);
  if (!result.success) throw new ChangeError(422, result.error.issues[0]?.message ?? 'Invalid data');
  return result.data as Row;
}

function getRow(db: Db, table: EditableTable, id: string): Row | undefined {
  return db.select().from(schema[table]).where(eq(schema[table].id, id)).get() as Row | undefined;
}

function insertRow(db: Db, table: EditableTable, input: Record<string, unknown>, inverse: Operations) {
  const row = parseRow(table, input);
  db.insert(schema[table]).values(row as never).run();
  inverse.unshift({ op: 'delete', table, id: row.id });
}

function updateRow(db: Db, table: EditableTable, id: string, changes: Record<string, unknown>, inverse: Operations) {
  const before = getRow(db, table, id);
  if (!before) throw new ChangeError(404, 'This item no longer exists.');
  if ('id' in changes) throw new ChangeError(422, 'An id cannot be changed.');
  const after = parseRow(table, { ...before, ...changes });
  db.update(schema[table]).set(after as never).where(eq(schema[table].id, id)).run();
  const previous = Object.fromEntries(Object.keys(changes).map((key) => [key, before[key]]));
  inverse.unshift({ op: 'update', table, id, changes: previous });
}

/** Also deletes or clears what refers to the row, so that the inverse can restore all of it. */
function deleteRow(db: Db, table: EditableTable, id: string, inverse: Operations, deleted: Set<string>) {
  const key = `${table}:${id}`;
  if (deleted.has(key)) return;
  const row = getRow(db, table, id);
  if (!row) throw new ChangeError(404, 'This item no longer exists.');
  deleted.add(key);

  for (const reference of references[table] ?? []) {
    const { table: child, field, onDelete } = reference;
    const column = (schema[child] as unknown as Record<string, SQLiteColumn>)[field]!;
    for (const { id: childId } of db.select({ id: schema[child].id }).from(schema[child]).where(eq(column, id)).all()) {
      if (onDelete === 'delete') deleteRow(db, child, childId, inverse, deleted);
      else updateRow(db, child, childId, { [field]: null }, inverse);
    }
  }

  db.delete(schema[table]).where(eq(schema[table].id, id)).run();
  inverse.unshift({ op: 'insert', table, row });
}
