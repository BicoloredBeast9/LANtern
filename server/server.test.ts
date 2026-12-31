import Database from 'better-sqlite3';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { ChangeRequest, ChangeResponse, NetworkData } from '../shared/model.ts';
import { deviceSchema } from '../shared/model.ts';
import { publishEnds } from '../shared/rules.ts';
import { buildApp, isLocalHost } from './app.ts';
import { ensureInternet, readState } from './changes.ts';
import { openDatabase, type Db } from './db/open.ts';

let dir: string;
let db: Db;
let app: ReturnType<typeof buildApp>;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'network-app-'));
  db = openDatabase({ dataDir: dir, migrationsDir: 'drizzle' });
  app = buildApp({ db, dataDir: dir, libraryFile: 'library/devices.json' });
});

afterEach(async () => {
  await app.close();
  db.$client.close();
  fs.rmSync(dir, { recursive: true });
});

type Operations = ChangeRequest['operations'];

async function getState() {
  return (await app.inject('/api/state')).json<{ revision: number; data: NetworkData }>();
}

async function post(operations: Operations, baseRevision?: number) {
  const revision = baseRevision ?? (await getState()).revision;
  return app.inject({ method: 'POST', url: '/api/changes', payload: { baseRevision: revision, operations } });
}

async function change(operations: Operations): Promise<ChangeResponse> {
  const response = await post(operations);
  expect(response.statusCode, response.body).toBe(200);
  return response.json();
}

const device = (id: string): Operations => [
  { op: 'insert', table: 'devices', row: { id, name: id, type: 'other', notes: '' } },
  { op: 'insert', table: 'positions', row: { id: `pos-${id}`, canvasId: 'main', deviceId: id, x: 0, y: 0 } },
];
const port = (id: string, deviceId: string, type = 'RJ45'): Operations[number] => ({
  op: 'insert',
  table: 'ports',
  row: { id, deviceId, name: id, type, speed: null, poe: 'none', mac: null, notes: '', sortOrder: 0, untaggedVlanId: null },
});
const link = (id: string, portAId: string, portBId: string, cableType: string | null = null, ssidId: string | null = null): Operations[number] => ({
  op: 'insert',
  table: 'links',
  row: { id, portAId, portBId, cableType, ssidId },
});

describe('changes', () => {
  beforeEach(async () => {
    await change([
      ...device('a'), ...device('b'), ...device('c'),
      port('a1', 'a'), port('b1', 'b'), port('c1', 'c'),
      port('aw', 'a', 'wifi'), port('bw', 'b', 'wifi'), port('cw', 'c', 'wifi'),
    ]);
  });

  test('a physical port takes one cable, a wifi port takes several', async () => {
    await change([link('l1', 'a1', 'b1', 'Cat6')]);
    const second = await post([link('l2', 'a1', 'c1')]);
    expect(second.statusCode).toBe(422);
    expect(second.json().message).toBe('a1 already has a cable.');
    expect((await getState()).data.links).toHaveLength(1);

    await change([link('w1', 'aw', 'bw'), link('w2', 'cw', 'aw')]);
    expect((await post([link('w3', 'bw', 'aw')])).statusCode).toBe(422);
  });

  test('refuses mixed media, the same device and unknown ports', async () => {
    expect((await post([link('l', 'a1', 'bw')])).statusCode).toBe(422);
    expect((await post([link('l', 'a1', 'aw')])).statusCode).toBe(422);
    expect((await post([link('l', 'a1', 'nope')])).statusCode).toBe(422);
  });

  test('there can be more globes, but the last one stays', async () => {
    ensureInternet(db);
    const [first] = (await getState()).data.devices.filter((item) => item.type === 'internet');
    await change([{ op: 'insert', table: 'devices', row: { id: 'second', name: 'Internet', type: 'internet', notes: '' } }]);
    await change([{ op: 'delete', table: 'devices', id: first!.id }]);
    const response = await post([{ op: 'delete', table: 'devices', id: 'second' }]);
    expect(response.json().message).toBe('The internet is always on the canvas.');
  });

  test('the internet is added once and cannot be deleted', async () => {
    ensureInternet(db);
    ensureInternet(db);
    const [internet, ...rest] = (await getState()).data.devices.filter((item) => item.type === 'internet');
    expect(rest).toEqual([]);
    expect((await getState()).data.positions.filter((item) => item.deviceId === internet!.id)).toHaveLength(1);
    const response = await post([{ op: 'delete', table: 'devices', id: internet!.id }]);
    expect(response.json().message).toBe('The internet is always on the canvas.');
  });

  test('only the internet may go without a name', () => {
    const row = { id: 'x', name: ' ', notes: '' };
    expect(deviceSchema.parse({ ...row, type: 'internet' }).name).toBe('');
    expect(deviceSchema.safeParse({ ...row, type: 'other' }).success).toBe(false);
  });

  test('the internet takes several cables on one hidden point, but no ports or Wi-Fi', async () => {
    await change([{ op: 'insert', table: 'devices', row: { id: 'net', name: 'Internet', type: 'internet', notes: '' } }, port('point', 'net', 'other')]);
    await change([link('l1', 'point', 'a1', 'Fiber')]);
    await change([link('l2', 'b1', 'point')]);
    expect((await post([link('l3', 'a1', 'c1')])).json().message).toBe('a1 already has a cable.');
    expect((await post([link('l3', 'point', 'cw')])).json().message).toMatch(/interface for a cable/);
    expect((await post([port('extra', 'net')])).json().message).toBe('The internet cannot have interfaces.');
  });

  test('accepts an SC/APC port and connects it with a cable', async () => {
    await change([port('fiber', 'a', 'SC/APC'), link('l1', 'fiber', 'b1', 'Fiber')]);
    expect((await post([link('l2', 'fiber', 'c1')])).statusCode).toBe(422);
  });

  test('a wifi port with several connections cannot become RJ45', async () => {
    await change([link('w1', 'aw', 'bw'), link('w2', 'cw', 'aw')]);
    expect((await post([{ op: 'update', table: 'ports', id: 'aw', changes: { type: 'RJ45' } }])).statusCode).toBe(422);
  });

  test('undo restores a deleted device with its ports and links, redo deletes it again', async () => {
    await change([link('l1', 'a1', 'b1', 'Cat6'), link('w1', 'aw', 'bw')]);
    const before = (await getState()).data;
    const removed = await change([{ op: 'delete', table: 'devices', id: 'a' }]);
    expect(removed.data.links).toEqual([]);
    expect(removed.data.ports.filter((p) => p.deviceId === 'a')).toEqual([]);

    const undone = await change(removed.inverse);
    const sorted = (data: NetworkData) =>
      Object.fromEntries(Object.entries(data).map(([k, rows]) => [k, [...rows].sort((x, y) => x.id.localeCompare(y.id))]));
    expect(sorted(undone.data)).toEqual(sorted(before));

    const redone = await change(undone.inverse);
    expect(redone.data).toEqual(removed.data);
  });

  test('an update only touches the given fields and stores a normalised MAC', async () => {
    const result = await change([{ op: 'update', table: 'ports', id: 'a1', changes: { mac: 'aabbccddeeff' } }]);
    expect(result.data.ports.find((p) => p.id === 'a1')).toMatchObject({ mac: 'AA:BB:CC:DD:EE:FF', name: 'a1' });
    expect(result.inverse).toEqual([{ op: 'update', table: 'ports', id: 'a1', changes: { mac: null } }]);
  });

  test('a failing operation rolls back the whole change', async () => {
    const before = await getState();
    const response = await post([...device('d'), { op: 'update', table: 'ports', id: 'a1', changes: { mac: 'nope' } }]);
    expect(response.statusCode).toBe(422);
    expect(await getState()).toEqual(before);
  });

  test('rejects stale revisions, duplicate port names and malformed requests', async () => {
    expect((await post(device('d'), 0)).statusCode).toBe(409);
    expect((await post([{ op: 'update', table: 'ports', id: 'aw', changes: { name: 'A1' } }])).statusCode).toBe(422);
    expect((await post([{ op: 'delete', table: 'canvases', id: 'main' } as never])).statusCode).toBe(400);
  });
});

describe('VLANs and SSIDs', () => {
  const insert = (table: 'vlans' | 'portTaggedVlans' | 'ssids' | 'ssidAccessPoints', row: Record<string, unknown>): Operations[number] =>
    ({ op: 'insert', table, row });
  const vlan = (id: string, vid: number) => insert('vlans', { id, vid, name: id, color: '#336699' });
  const update = (table: 'ports' | 'links', id: string, changes: Record<string, unknown>): Operations[number] =>
    ({ op: 'update', table, id, changes });

  beforeEach(async () => {
    await change([
      ...device('a'), ...device('b'), port('a1', 'a'), port('b1', 'b'), port('aw', 'a', 'wifi'), port('bw', 'b', 'wifi'),
      vlan('v10', 10), vlan('v20', 20),
      insert('ssids', { id: 's', name: 'IoT', vlanId: 'v10', band: '2.4 GHz' }),
      insert('ssidAccessPoints', { id: 'sa', ssidId: 's', deviceId: 'a' }),
      insert('portTaggedVlans', { id: 't', portId: 'b1', vlanId: 'v10' }),
      update('ports', 'a1', { untaggedVlanId: 'v10' }),
      link('w', 'aw', 'bw', null, 's'),
    ]);
  });

  test.each([
    ['vlans', 'v10'],
    ['ssids', 's'],
    ['devices', 'a'],
  ] as const)('deleting from %s clears every reference and undo restores them', async (table, id) => {
    const before = (await getState()).data;
    const removed = await change([{ op: 'delete', table, id }]);
    expect(JSON.stringify(removed.data)).not.toContain(`"${id}"`);
    const sort = (data: NetworkData) => Object.values(data).map((rows) => [...rows].sort((x, y) => x.id.localeCompare(y.id)));
    expect(sort((await change(removed.inverse)).data)).toEqual(sort(before));
  });

  test('refuses invalid VLAN settings', async () => {
    const refused = async (operation: Operations[number]) => {
      const response = await post([operation]);
      expect(response.statusCode).toBe(422);
      return response.json().message;
    };
    expect(await refused(vlan('x', 20))).toBe('VLAN 20 already exists.');
    expect(await refused(vlan('x', 4095))).toMatch('1 to 4094');
    expect(await refused(insert('portTaggedVlans', { id: 'x', portId: 'a1', vlanId: 'v10' }))).toMatch('both tagged and untagged');
    expect(await refused(insert('portTaggedVlans', { id: 'x', portId: 'b1', vlanId: 'v10' }))).toMatch('duplicate');
    expect(await refused(update('ports', 'aw', { untaggedVlanId: 'v10' }))).toMatch('Wi-Fi interfaces');
    expect(await refused(update('ports', 'a1', { untaggedVlanId: 'nope' }))).toMatch('missing data');
    expect(await refused(link('x', 'a1', 'b1', null, 's'))).toMatch('Only Wi-Fi');
  });
});

describe('IP management', () => {
  const insert = (table: 'vlans' | 'subnets' | 'pools' | 'ipAssignments', row: Record<string, unknown>): Operations[number] =>
    ({ op: 'insert', table, row });
  const ipOf = (id: string, address: string | null, type = 'static') =>
    insert('ipAssignments', { id, deviceId: 'a', subnetId: 'net', address, type });

  beforeEach(async () => {
    await change([
      ...device('a'),
      insert('vlans', { id: 'v', vid: 10, name: 'Main', color: '#336699' }),
      insert('subnets', { id: 'net', cidr: '192.168.88.7/24', gateway: '192.168.88.1', vlanId: 'v' }),
      insert('pools', { id: 'p', subnetId: 'net', start: '192.168.88.100', end: '192.168.88.200', type: 'dynamic' }),
      ipOf('ip10', '192.168.88.10'), ipOf('ip9', '192.168.88.9'), ipOf('unknown', null, 'dynamic'),
    ]);
  });

  test('stores the network address and sorts addresses numerically', async () => {
    const { data } = await getState();
    expect(data.subnets[0]!.cidr).toBe('192.168.88.0/24');
    expect(data.ipAssignments.map((item) => item.id)).toEqual(['ip9', 'ip10', 'unknown']);
  });

  test.each([
    ['subnets', 'net'],
    ['devices', 'a'],
    ['vlans', 'v'],
  ] as const)('deleting from %s clears every reference and undo restores them', async (table, id) => {
    const before = (await getState()).data;
    const removed = await change([{ op: 'delete', table, id }]);
    expect(JSON.stringify(removed.data)).not.toContain(`"${id}"`);
    expect((await change(removed.inverse)).data).toEqual(before);
  });

  test('refuses invalid values, but allows conflicts that only give a warning', async () => {
    const message = async (operation: Operations[number]) => (await post([operation])).json().message;
    expect(await message(ipOf('x', '192.168.88.300'))).toMatch('must look like');
    expect(await message(ipOf('x', null))).toMatch('without an IP address');
    expect(await message(insert('subnets', { id: 'x', cidr: '10.0.0.0', gateway: null, vlanId: null }))).toMatch('must look like');
    expect(await message(insert('pools', { id: 'x', subnetId: 'net', start: '192.168.88.9', end: '192.168.88.8', type: 'static' }))).toMatch('ends before');
    await change([ipOf('duplicate', '192.168.88.10'), ipOf('in-pool', '192.168.88.150')]);
  });
});

describe('export and import', () => {
  const exportFile = async () => (await app.inject('/api/export')).json();
  const importFile = (payload: object) => app.inject({ method: 'POST', url: '/api/import', payload });
  const backupDir = () => path.join(dir, 'backups');
  const row = (table: string, values: Record<string, unknown>) => ({ op: 'insert', table, row: values }) as Operations[number];

  beforeEach(async () => {
    await change([
      row('vlans', { id: 'v', vid: 10, name: 'Main', color: '#112233' }),
      row('vlans', { id: 'v2', vid: 20, name: 'Guest', color: '#445566' }),
      row('zones', { id: 'z', canvasId: 'main', name: 'Garage', color: '#112233', x: 0, y: 0, width: 400, height: 300, vlanId: 'v', pattern: 'dots', locked: true }),
      row('ssids', { id: 'w', name: 'Home', vlanId: 'v', band: '5 GHz' }),
      row('subnets', { id: 's', cidr: '10.0.0.0/24', gateway: '10.0.0.1', vlanId: 'v' }),
      row('pools', { id: 'p', subnetId: 's', start: '10.0.0.100', end: '10.0.0.200', type: 'dynamic' }),
      ...device('a'), ...device('b'), port('a1', 'a'), port('b1', 'b'), port('aw', 'a', 'wifi'), port('bw', 'b', 'wifi'),
      row('portTaggedVlans', { id: 't', portId: 'a1', vlanId: 'v2' }),
      row('ssidAccessPoints', { id: 'ap', ssidId: 'w', deviceId: 'a' }),
      row('ipAssignments', { id: 'i', deviceId: 'a', subnetId: 's', address: '10.0.0.2', type: 'static' }),
      link('l', 'a1', 'b1', 'Cat6'), link('lw', 'aw', 'bw', null, 'w'),
    ]);
    // The running app always has the internet on the canvas.
    ensureInternet(db);
  });

  test('an export restores every table after everything was deleted or changed', async () => {
    const before = (await getState()).data;
    for (const [table, rows] of Object.entries(before)) expect(rows, table).not.toHaveLength(0);
    const file = await exportFile();

    await change([{ op: 'delete', table: 'devices', id: 'a' }, { op: 'delete', table: 'vlans', id: 'v' }, ...device('new')]);
    const { revision, data: replaced } = await getState();
    const response = await importFile(file);
    expect(response.statusCode, response.body).toBe(200);
    expect((await getState())).toEqual({ revision: revision + 1, data: before });

    const backup = new Database(path.join(backupDir(), response.json().backup), { readonly: true });
    const names = backup.prepare('SELECT name FROM devices ORDER BY name').pluck().all();
    backup.close();
    expect(names).toEqual(replaced.devices.map((item) => item.name));
  });

  test('imports a file from before zones existed', async () => {
    const file = await exportFile();
    const { zones: _zones, ...data } = file.data;
    const response = await importFile({ ...file, formatVersion: 2, data });
    expect(response.statusCode, response.body).toBe(200);
    expect((await getState()).data.zones).toEqual([]);
  });

  test('a zone from before VLANs, patterns and locks imports with none of them', async () => {
    const file = await exportFile();
    const zones = file.data.zones.map(({ vlanId: _v, pattern: _p, locked: _l, ...zone }: Record<string, unknown>) => zone);
    const response = await importFile({ ...file, formatVersion: 3, data: { ...file.data, zones } });
    expect(response.statusCode, response.body).toBe(200);
    expect((await getState()).data.zones[0]).toMatchObject({ vlanId: null, pattern: 'none', locked: false });
  });

  test('deleting a VLAN unlinks it from a zone, and undo links it again', async () => {
    const before = (await getState()).data;
    const removed = await change([{ op: 'delete', table: 'vlans', id: 'v' }]);
    expect(removed.data.zones[0]!.vlanId).toBeNull();
    expect((await change(removed.inverse)).data).toEqual(before);
  });

  test('a VM and a container run on a host, and losing the host keeps them', async () => {
    const run = (id: string, type: string, hostId: string): Operations[number] =>
      ({ op: 'update', table: 'devices', id, changes: { type, hostId } });
    await change([...device('vm'), ...device('app')]);
    await change([run('vm', 'vm', 'b'), run('app', 'container', 'vm')]);

    const wrong = await post([run('vm', 'vm', 'app')]);
    expect(wrong.statusCode).toBe(422);
    expect(wrong.json().message).toBe('vm cannot run on app.');

    const before = (await getState()).data;
    const removed = await change([{ op: 'delete', table: 'devices', id: 'b' }]);
    expect(removed.data.devices.find((item) => item.id === 'vm')!.hostId).toBeNull();
    expect(removed.data.devices.find((item) => item.id === 'app')!.hostId).toBe('vm');
    expect((await change(removed.inverse)).data.devices).toEqual(before.devices);
  });

  test('a service keeps its port, a cleaned domain name and who can reach it', () => {
    const row = { id: 'app', name: 'app', type: 'container', notes: '' };
    expect(deviceSchema.parse({ ...row, servicePort: 8080, domain: ' https://App.Example.com/ ', access: 'public' }))
      .toMatchObject({ servicePort: 8080, domain: 'app.example.com', access: 'public' });
    expect(deviceSchema.parse(row)).toMatchObject({ servicePort: null, domain: '', access: null, publishedViaId: null });
    for (const bad of [{ servicePort: 0 }, { servicePort: 70000 }, { domain: 'not a name' }, { access: 'everyone' }]) {
      expect(deviceSchema.safeParse({ ...row, ...bad }).success, JSON.stringify(bad)).toBe(false);
    }
  });

  test('a service is published through a tunnel or a proxy, without loops', async () => {
    const add = (id: string, type: string): Operations => [{ op: 'insert', table: 'devices', row: { id, name: id, type, notes: '' } }];
    const publish = (id: string, publishedViaId: string): Operations[number] => ({ op: 'update', table: 'devices', id, changes: { publishedViaId } });
    await change([...add('cf', 'tunnel'), ...add('proxy', 'container'), ...add('web', 'container'), publish('proxy', 'cf'), publish('web', 'proxy')]);
    expect((await post([publish('proxy', 'web')])).statusCode).toBe(422);
    expect((await post([publish('a', 'cf')])).json().message).toBe('Only a container or service can be published.');
    ensureInternet(db);
    const net = (await getState()).data.devices.find((item) => item.type === 'internet')!.id;
    expect((await post([publish('web', net)])).statusCode).toBe(422);
    await change([publish('cf', net)]);
    const { devices } = (await getState()).data;
    // A line means the same whichever end it was dragged from.
    expect(publishEnds(devices, net, 'cf')).toEqual({ id: 'cf', viaId: net });
    expect(publishEnds(devices, 'cf', 'proxy')).toEqual({ id: 'proxy', viaId: 'cf' });
    expect(publishEnds(devices, 'proxy', 'web')).toEqual({ id: 'web', viaId: 'proxy' });
    expect(publishEnds(devices, 'web', net)).toMatch('Draw these lines');

    const removed = await change([{ op: 'delete', table: 'devices', id: 'cf' }]);
    expect(removed.data.devices.find((item) => item.id === 'proxy')!.publishedViaId).toBeNull();
    expect((await change(removed.inverse)).data.devices.find((item) => item.id === 'proxy')!.publishedViaId).toBe('cf');
  });

  test('the layers stack as hardware, hypervisor, VM and container', async () => {
    await change([...device('hv'), ...device('vm'), ...device('app')]);
    const run = (id: string, type: string, hostId: string): Operations[number] =>
      ({ op: 'update', table: 'devices', id, changes: { type, hostId } });
    await change([run('hv', 'hypervisor', 'b'), run('vm', 'vm', 'hv'), run('app', 'container', 'hv')]);

    for (const wrong of [run('hv', 'hypervisor', 'vm'), run('vm', 'vm', 'app')]) {
      expect((await post([wrong])).statusCode).toBe(422);
    }
  });

  test('a zone can be changed and undone, but not made too small', async () => {
    const before = (await getState()).data;
    const changed = await change([{ op: 'update', table: 'zones', id: 'z', changes: { name: 'Attic', color: '#abcdef', width: 600 } }]);
    expect(changed.data.zones[0]).toMatchObject({ name: 'Attic', color: '#abcdef', width: 600, height: 300 });
    expect((await change(changed.inverse)).data).toEqual(before);

    const tooSmall = await post([{ op: 'update', table: 'zones', id: 'z', changes: { width: 10 } }]);
    expect(tooSmall.statusCode).toBe(422);
    expect(tooSmall.json().message).toBe('The zone is too small');
  });

  test('refuses files that are not valid, and keeps the data', async () => {
    const before = await getState();
    const file = await exportFile();
    const withData = (changes: object) => ({ ...file, data: { ...file.data, ...changes } });
    const cases: [object, RegExp][] = [
      [{ hello: 'world' }, /not an export/],
      [{ ...file, formatVersion: 99 }, /newer version/],
      [withData({ devices: undefined }), /devices/],
      [withData({ canvases: [] }), /canvases/],
      [withData({ ssids: [{ ...file.data.ssids[0], password: 'secret' }] }), /password/],
      [withData({ positions: [] }), /no position/],
      [withData({ links: [...file.data.links, { ...file.data.links[0], id: 'l2' }] }), /already connected/],
      [withData({ subnets: [] }), /missing data/],
      [withData({ vlans: [...file.data.vlans, { ...file.data.vlans[0], vid: 30 }] }), /duplicates/],
    ];
    for (const [payload, message] of cases) {
      const response = await importFile(payload);
      expect(response.statusCode).toBe(422);
      expect(response.json().message).toMatch(message);
    }
    expect(await getState()).toEqual(before);
  });

  test('does not import when the backup fails', async () => {
    const file = await exportFile();
    await change(device('c'));
    fs.writeFileSync(backupDir(), 'in the way');
    expect((await importFile(file)).statusCode).toBe(500);
    expect((await getState()).data.devices).toHaveLength(4);
  });
});

describe('host and origin checks', () => {
  test('accepts IP addresses and local names only', () => {
    for (const host of ['192.168.1.10:8080', 'localhost:8080', '[fe80::1]:80', 'nas', 'nas.lan', 'net.home.arpa']) {
      expect(isLocalHost(host), host).toBe(true);
    }
    for (const host of [undefined, 'evil.com', '192.168.1.10.evil.com', 'local.evil.com:8080']) {
      expect(isLocalHost(host), host).toBe(false);
    }
    expect(isLocalHost('net.example.com', ['net.example.com'])).toBe(true);
  });

  test('refuses writes from another website', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/changes',
      headers: { origin: 'https://evil.com' },
      payload: { baseRevision: 0, operations: device('x') },
    });
    expect(response.statusCode).toBe(403);
  });
});

describe('migrations', () => {
  test('data from phase 1 survives the VLAN migration, with a backup', () => {
    const oldMigrations = path.join(dir, 'old-migrations');
    const oldData = path.join(dir, 'old-data');
    fs.cpSync('drizzle', oldMigrations, { recursive: true });
    const journalFile = path.join(oldMigrations, 'meta/_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'));
    fs.writeFileSync(journalFile, JSON.stringify({ ...journal, entries: journal.entries.slice(0, 1) }));
    const old = openDatabase({ dataDir: oldData, migrationsDir: oldMigrations });
    old.$client.exec(`
      INSERT INTO devices VALUES ('a', 'A', 'other', ''), ('b', 'B', 'other', '');
      INSERT INTO ports VALUES ('a1', 'a', 'a1', 'RJ45', '1G', 'none', NULL, '', 0), ('b1', 'b', 'b1', 'RJ45', NULL, 'none', NULL, '', 0);
      INSERT INTO links VALUES ('l', 'a1', 'b1', 'Cat6');
    `);
    old.$client.close();

    const migrated = openDatabase({ dataDir: oldData, migrationsDir: 'drizzle' });
    const { data } = readState(migrated);
    migrated.$client.close();
    expect(data.links).toEqual([{ id: 'l', portAId: 'a1', portBId: 'b1', cableType: 'Cat6', ssidId: null, lineShape: null }]);
    expect(data.ports).toHaveLength(2);
    expect(data.ports[0]).toMatchObject({ speed: '1G', untaggedVlanId: null });
    expect(fs.readdirSync(path.join(oldData, 'backups'))).toHaveLength(1);
  });

  function addMigration(sql: string): string {
    const migrations = path.join(dir, 'migrations');
    fs.cpSync('drizzle', migrations, { recursive: true });
    const journalFile = path.join(migrations, 'meta/_journal.json');
    const journal = JSON.parse(fs.readFileSync(journalFile, 'utf8'));
    journal.entries.push({ idx: 99, version: '6', when: Date.now() + 1000, tag: '9999_test', breakpoints: true });
    fs.writeFileSync(journalFile, JSON.stringify(journal));
    fs.writeFileSync(path.join(migrations, '9999_test.sql'), sql);
    return migrations;
  }
  const backups = () => (fs.existsSync(path.join(dir, 'backups')) ? fs.readdirSync(path.join(dir, 'backups')) : []);

  test('only a pending migration creates a backup, holding the old data', async () => {
    await change(device('a'));
    db.$client.close();
    db = openDatabase({ dataDir: dir, migrationsDir: 'drizzle' });
    expect(backups()).toEqual([]);

    db.$client.close();
    db = openDatabase({ dataDir: dir, migrationsDir: addMigration('ALTER TABLE devices ADD extra text;') });
    expect(backups()).toHaveLength(1);
    const copy = new Database(path.join(dir, 'backups', backups()[0]!), { readonly: true });
    expect(copy.prepare('SELECT * FROM devices').all()).toEqual([{ id: 'a', name: 'a', type: 'other', notes: '', firmware: '', vendor: '', model: '', host_id: null, service_port: null, domain: '', access: null, published_via_id: null, layer: null }]);
    copy.close();
  });

  test('does not migrate when the backup fails', () => {
    db.$client.close();
    fs.writeFileSync(path.join(dir, 'backups'), 'in the way');
    expect(() => openDatabase({ dataDir: dir, migrationsDir: addMigration('DROP TABLE links;') })).toThrow();
    db = openDatabase({ dataDir: dir, migrationsDir: 'drizzle' });
    expect(db.$client.prepare('SELECT count(*) AS n FROM links').get()).toEqual({ n: 0 });
  });

  test('refuses a database from a newer version', () => {
    db.$client.close();
    openDatabase({ dataDir: dir, migrationsDir: addMigration('ALTER TABLE devices ADD extra text;') }).$client.close();
    expect(() => openDatabase({ dataDir: dir, migrationsDir: 'drizzle' })).toThrow(/newer version/);
    db = openDatabase({ dataDir: dir, migrationsDir: path.join(dir, 'migrations') });
  });
});
