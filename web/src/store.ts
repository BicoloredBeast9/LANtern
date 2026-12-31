import { MarkerType, type Edge, type Node } from '@xyflow/react';
import { create } from 'zustand';
import { displayName } from '../../shared/model.ts';
import type { ChangeRequest, ChangeResponse, Device, DeviceTemplate, ImportResponse, Layer, LineShape, NetworkData, Operation, Port, StateResponse, Zone } from '../../shared/model.ts';
import { isInternet, isService, isSoftware, linksOfPorts, mediumOf, withInternetPoint, type Medium } from '../../shared/rules.ts';
import { compareAssignments, findIpProblems } from '../../shared/ip.ts';
import { flowClass, flowDistances } from '../../shared/flow.ts';
import { searchDevices, type SearchHit } from '../../shared/search.ts';
import { createVlanLookup, label, type PortVlans } from '../../shared/vlans.ts';
import { createExport } from '../../shared/transfer.ts';
import type { VlanAssignment } from './AssignVlanDialog.tsx';

export type Side = 'left' | 'right' | 'top' | 'bottom';
export type DeviceNode = Node<{ device: Device; ports: Port[]; sides: Record<string, Side>; connected: string[]; vlans: Record<string, PortVlans>; addresses: string[]; problems: string[]; foundPorts: string[]; hosted: string }, 'device'>;
export type ZoneNode = Node<{ zone: Zone; name: string; color: string }, 'zone'>;
export type LinkEdge = Edge<{ medium: Medium; problems: string[]; shape?: LineShape }>;

type Operations = ChangeRequest['operations'];

export interface Warning {
  title: string;
  message: string;
  target: { linkId: string } | { deviceIds: string[] } | { subnetId: string };
}

export type Panel = 'devices' | 'software' | 'vlans' | 'wifi' | 'ip';

interface Confirmation {
  title: string;
  details: string[];
  action: string;
  onConfirm: () => void;
}

interface AppState {
  data: NetworkData | null;
  revision: number;
  nodes: DeviceNode[];
  /** Kept apart from the devices, because they only share the canvas. */
  zoneNodes: ZoneNode[];
  edges: LinkEdge[];
  /** Port that is opened in the inspector. */
  openPortId: string | null;
  /** Device for which the "Add ports" dialog is open. */
  addPortsTo: string | null;
  /** VLAN whose connections are highlighted. The others are dimmed. */
  vlanFilter: string | null;
  /** Search text. Devices that match are highlighted on the canvas. */
  search: string;
  searchHits: SearchHit[];
  panel: Panel;
  /** Whether the platform and services are shown on the canvas. */
  showSoftware: boolean;
  showHardware: boolean;
  /** Whether the tunnels and the paths to public services are shown. */
  showPublic: boolean;
  /** Subnet that is opened in the IP panel. */
  openSubnetId: string | null;
  /** IP assignment that is opened in the inspector. */
  openAssignmentId: string | null;
  /** VLAN that is being assigned in the dialog. */
  assignVlan: VlanAssignment | null;
  warnings: Warning[];
  confirmation: Confirmation | null;
  library: DeviceTemplate[];
  libraryError: string | null;
  loadError: string | null;
  error: string | null;
  pending: number;
  undoStack: Operations[];
  redoStack: Operations[];
}


const LAYER_STATE = { hardware: 'showHardware', software: 'showSoftware', public: 'showPublic' } as const;
const layerOf = (type: Device['type']): Layer => type === 'tunnel' ? 'public' : isSoftware(type) ? 'software' : 'hardware';

function savedShown(layer: Layer): boolean {
  try {
    return localStorage.getItem(layer) !== 'off';
  } catch {
    return true;
  }
}

export const useApp = create<AppState>(() => ({
  data: null,
  revision: 0,
  nodes: [],
  zoneNodes: [],
  edges: [],
  openPortId: null,
  addPortsTo: null,
  vlanFilter: null,
  search: '',
  searchHits: [],
  panel: 'devices',
  showSoftware: savedShown('software'),
  showHardware: savedShown('hardware'),
  showPublic: savedShown('public'),
  openSubnetId: null,
  openAssignmentId: null,
  assignVlan: null,
  warnings: [],
  confirmation: null,
  library: [],
  libraryError: null,
  loadError: null,
  error: null,
  pending: 0,
  undoStack: [],
  redoStack: [],
}));

const { getState: get, setState: set } = useApp;

/** crypto.randomUUID only exists on HTTPS and localhost, and this app is used over plain HTTP. */
export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

class RequestError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, body === undefined ? { cache: 'no-store' } : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, 'The server cannot be reached.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, result?.message ?? 'The server returned an error.');
  return result as T;
}

// Changes run one at a time, so each one is based on the revision the previous one produced.
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  set((state) => ({ pending: state.pending + 1 }));
  const result = queue.then(task).finally(() => {
    set((state) => ({ pending: state.pending - 1 }));
    if (get().pending === 0) syncGraph();
  });
  queue = result.catch(() => {});
  return result;
}

function receive({ data, revision }: StateResponse) {
  set({ data, revision });
  syncGraph();
}

/** The name and colour a zone is shown with. */
function zoneLook(data: NetworkData, zone: Zone): { name: string; color: string } {
  const { name, color } = data.vlans.find((vlan) => vlan.id === zone.vlanId) ?? zone;
  return { name, color };
}

/** Everything that runs on a device, directly or inside one of its VMs. */
function guestsOf(data: NetworkData, deviceId: string): Device[] {
  return data.devices.filter((device) => device.hostId === deviceId).flatMap((guest) => [guest, ...guestsOf(data, guest.id)]);
}

function countSoftware(guests: Device[]): string {
  const count = (type: Device['type'], one: string, many: string) => {
    const total = guests.filter((guest) => guest.type === type).length;
    return total > 0 && `${total} ${total === 1 ? one : many}`;
  };
  return [count('hypervisor', 'hypervisor', 'hypervisors'), count('vm', 'VM', 'VMs'), count('container', 'container', 'containers'), count('service', 'service', 'services')].filter(Boolean).join(', ');
}

/** The sides a public line to the globe leaves and arrives at. */
function globeEnds(data: NetworkData, globeId: string, deviceId: string): [Side, Side] {
  const taken = globeSide(data, globeId);
  const into = sidesFacing(offsetFromGlobe(data, globeId, [deviceId])).find((side) => side !== taken)!;
  const opposite: Record<Side, Side> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top' };
  return [opposite[into], into];
}

/** The way out to the internet: from a service, through a reverse proxy and a tunnel. */
function publishEdges(data: NetworkData, hiddenIds: Set<string>, off: boolean, dimmed: boolean, old: Map<string, LinkEdge>): LinkEdge[] {
  const positions = new Map(data.positions.map((position) => [position.deviceId, position]));
  const middle = (device: Device) => {
    const { x = 0, y = 0 } = positions.get(device.id) ?? {};
    const half = device.type === 'internet' ? 60 : device.type === 'tunnel' ? TUNNEL_WIDTH / 2 : isSoftware(device.type) ? SOFTWARE_WIDTH / 2 : 110;
    return { x: x + half, y };
  };
  return data.devices.flatMap((device): LinkEdge[] => {
    const via = data.devices.find((item) => item.id === device.publishedViaId);
    if (!via) return [];
    const from = middle(device);
    const to = middle(via);
    // Leave and arrive on the sides that face each other.
    // On the globe, one side is taken by the cable point.
    const [out, into] = via.type === 'internet'
      ? globeEnds(data, via.id, device.id)
      : Math.abs(to.y - from.y) >= 90
      ? (to.y > from.y ? ['bottom', 'top'] : ['top', 'bottom'])
      : (to.x > from.x ? ['right', 'left'] : ['left', 'right']);
    // At the top, containers and services have a point on either side; take the one nearest the other end.
    const handle = (side: string, end: Device, other: Point) => `pub-${side === 'top' && isService(end.type) && other.x < middle(end).x ? 'corner' : side}-${end.id}`;
    return [{
      id: `publish-${device.id}`,
      source: device.id,
      sourceHandle: handle(out, device, to),
      target: via.id,
      targetHandle: handle(into, via, from),
      className: dimmed ? 'link-publish dimmed' : 'link-publish',
      markerStart: { type: MarkerType.ArrowClosed, color: 'var(--public)' },
      hidden: off || hiddenIds.has(via.id) || hiddenIds.has(device.id),
      selected: !off && !hiddenIds.has(via.id) && !hiddenIds.has(device.id) && (old.get(`publish-${device.id}`)?.selected ?? false),
      data: { medium: 'virtual', problems: [] },
    }];
  });
}

type Point = { x: number; y: number };

/** The sides of the globe, the one that faces the given direction first. */
function sidesFacing({ x, y }: Point): Side[] {
  const score: Record<Side, number> = { right: x, left: -x, bottom: y, top: -y };
  return (Object.keys(score) as Side[]).sort((a, b) => score[b] - score[a]);
}

/** Where the cable point of the globe goes: towards what it is connected to. */
function globeSide(data: NetworkData, globeId: string): Side {
  const point = withInternetPoint(data).ports.find((port) => port.deviceId === globeId);
  if (!point) return 'right';
  const others = data.links.flatMap((link) => link.portAId === point.id ? [link.portBId] : link.portBId === point.id ? [link.portAId] : [])
    .map((portId) => data.ports.find((port) => port.id === portId)!.deviceId);
  if (others.length === 0) return 'right';
  const offset = offsetFromGlobe(data, globeId, others);
  return sidesFacing(offset)[0]!;
}

/** The average direction from the middle of the globe to these devices. */
function offsetFromGlobe(data: NetworkData, globeId: string, deviceIds: string[]): Point {
  const positions = new Map(data.positions.map((position) => [position.deviceId, position]));
  const globe = positions.get(globeId) ?? { x: 0, y: 0 };
  const middles = deviceIds.map((id) => {
    const { x = 0, y = 0 } = positions.get(id) ?? {};
    const type = data.devices.find((device) => device.id === id)!.type;
    const half = type === 'tunnel' ? TUNNEL_WIDTH / 2 : isSoftware(type) ? SOFTWARE_WIDTH / 2 : 110;
    return { x: x + half - (globe.x + 60), y: y + 60 - (globe.y + 60) };
  });
  return { x: middles.reduce((sum, item) => sum + item.x, 0) / middles.length, y: middles.reduce((sum, item) => sum + item.y, 0) / middles.length };
}

/** Rebuilds the canvas from the saved data, keeping what only the canvas knows, such as the selection. */
/** How far to the right another tile has to be before there is room for a cable between the two. */
const TILE_CLEAR = 240;

function syncGraph() {
  const { data, nodes, edges, openPortId, addPortsTo, pending, showSoftware, showPublic } = get();
  // The internet is where public access starts, so unless it was put in one layer it also stays for that one.
  const isHidden = ({ type, layer }: Device) => !get()[LAYER_STATE[layer ?? layerOf(type)]] && !(type === 'internet' && !layer && showPublic);
  const hiddenIds = new Set(data?.devices.filter(isHidden).map((device) => device.id));
  if (!data) return;
  const vlanFilter = data.vlans.some((vlan) => vlan.id === get().vlanFilter) ? get().vlanFilter : null;
  const vlanLookup = createVlanLookup(data);
  const ipProblems = findIpProblems(data);
  const searchHits = searchDevices(data, get().search);
  const hitsById = new Map(searchHits.map((hit) => [hit.deviceId, hit]));
  const oldNodes = new Map(nodes.map((node) => [node.id, node]));
  const oldEdges = new Map(edges.map((edge) => [edge.id, edge]));
  const portsById = new Map(data.ports.map((port) => [port.id, port]));
  const positions = new Map(data.positions.map((position) => [position.deviceId, position]));

  const neighbours = new Map<string, string[]>();
  for (const { portAId, portBId } of data.links) {
    neighbours.set(portAId, [...(neighbours.get(portAId) ?? []), portsById.get(portBId)!.deviceId]);
    neighbours.set(portBId, [...(neighbours.get(portBId) ?? []), portsById.get(portAId)!.deviceId]);
  }

  const sideOf = new Map<string, Side>();
  const distances = flowDistances(data);
  const { ports: allPorts } = withInternetPoint(data);
  // The globe is narrower than a tile, so compare the middles.
  const middleOf = (deviceId: string) => (positions.get(deviceId)?.x ?? 0) + (isInternet(data, deviceId) ? 60 : 110);
  const oldZones = new Map(get().zoneNodes.map((node) => [node.id, node]));
  // Large zones first, so a zone inside another one stays on top of it.
  const zoneNodes = [...data.zones].sort((a, b) => b.width * b.height - a.width * a.height).map((zone): ZoneNode => {
    const old = oldZones.get(zone.id);
    const keepShape = old && (old.dragging || old.resizing || pending > 1);
    return {
      ...old,
      id: zone.id,
      type: 'zone',
      position: keepShape ? old.position : { x: zone.x, y: zone.y },
      width: keepShape ? old.width : zone.width,
      height: keepShape ? old.height : zone.height,
      // Behind the connections and devices, also while selected (which adds 1000).
      zIndex: -1001,
      draggable: !zone.locked,
      data: { zone, ...zoneLook(data, zone) },
    };
  });
  set({
    zoneNodes,
    nodes: data.devices.flatMap((device): DeviceNode[] => {
      const position = positions.get(device.id);
      if (!position) return [];
      const old = oldNodes.get(device.id);
      const ports = allPorts.filter((port) => port.deviceId === device.id);
      const sides: Record<string, Side> = {};
      for (const port of ports) {
        const others = neighbours.get(port.id) ?? [];
        // A cable only leaves on the right if the other tile is clear of this one there. Tiles that stand above
        // each other use the left side at both ends, or the cable would have to cross from one side to the other.
        const toLeft = others.filter((id) => middleOf(id) - middleOf(device.id) < (isInternet(data, id) ? 0 : TILE_CLEAR)).length;
        sides[port.id] = device.type === 'internet' ? globeSide(data, device.id) : toLeft > others.length / 2 ? 'left' : 'right';
        sideOf.set(port.id, sides[port.id]!);
      }
      const hidden = hiddenIds.has(device.id);
      // With the software hidden, the hardware it runs on stands in for it.
      const guests = showSoftware ? [] : guestsOf(data, device.id);
      const found = hitsById.has(device.id) || guests.some((guest) => hitsById.has(guest.id));
      // While a move is still being saved or made, the canvas is ahead of the saved position.
      const keepPosition = old && (old.dragging || pending > 1);
      return [{
        ...old,
        id: device.id,
        type: 'device',
        className: searchHits.length === 0 ? undefined : found ? 'search-hit' : 'dimmed',
        hidden,
        // What cannot be seen must not be deleted or moved along with a selection.
        selected: !hidden && (old?.selected ?? false),
        position: keepPosition ? old.position : { x: position.x, y: position.y },
        data: {
          device,
          ports,
          sides,
          connected: ports.filter((port) => neighbours.has(port.id)).map((port) => port.id),
          vlans: Object.fromEntries(ports.map((port) => [port.id, vlanLookup.ofPort(port)])),
          addresses: data.ipAssignments.filter((item) => item.deviceId === device.id).sort(compareAssignments).map((item) => item.address ?? 'DHCP'),
          problems: ipProblems.filter((problem) => problem.deviceIds.includes(device.id)).map((problem) => problem.message),
          foundPorts: hitsById.get(device.id)?.portIds ?? [],
          hosted: countSoftware(guests),
        },
      }];
    }),
    edges: [...data.links.map((link): LinkEdge => {
      const a = portsById.get(link.portAId)!;
      const b = portsById.get(link.portBId)!;
      const medium = mediumOf(a.type);
      const { untagged, tagged, problems } = vlanLookup.ofLink(link);
      const vlans = untagged ? [untagged, ...tagged] : tagged;
      const filtered = vlanFilter ? vlans.find((vlan) => vlan.id === vlanFilter) : undefined;
      // A trunk without an untagged VLAN has no single colour, unless it carries just one VLAN.
      const color = (filtered ?? untagged ?? (tagged.length === 1 ? tagged[0] : undefined))?.color;
      const ssid = data.ssids.find((item) => item.id === link.ssidId)?.name;
      const text = [problems.length > 0 && '⚠', link.cableType ?? ssid].filter(Boolean).join(' ');
      // Automatically: a curve, except between two ports on the same side, where it would run flat along the tiles.
      const shape = link.lineShape ?? (sideOf.get(a.id) === sideOf.get(b.id) ? 'square' : 'curved');
      return {
        id: link.id,
        source: a.deviceId,
        sourceHandle: a.id,
        target: b.deviceId,
        targetHandle: b.id,
        type: 'link',
        className: [`link-${medium}`, flowClass(distances, a.deviceId, b.deviceId), problems.length > 0 && 'has-problem', ((vlanFilter && !filtered) || searchHits.length > 0) && 'dimmed'].filter(Boolean).join(' '),
        style: color ? { stroke: color } : undefined,
        label: text || undefined,
        hidden: hiddenIds.has(a.deviceId) || hiddenIds.has(b.deviceId),
        selected: !hiddenIds.has(a.deviceId) && !hiddenIds.has(b.deviceId) && (oldEdges.get(link.id)?.selected ?? false),
        data: { medium, problems, shape },
      };
    }), ...data.devices.filter((device) => device.hostId).map((device): LinkEdge => ({
      id: `host-${device.id}`,
      source: device.hostId!,
      sourceHandle: `host-${device.hostId}`,
      target: device.id,
      targetHandle: `guest-${device.id}`,
      type: 'smoothstep',
      className: ['link-host', flowClass(distances, device.hostId!, device.id), (vlanFilter || searchHits.length > 0) && 'dimmed'].filter(Boolean).join(' '),
      hidden: hiddenIds.has(device.id) || hiddenIds.has(device.hostId!),
      selectable: false,
      focusable: false,
      data: { medium: 'virtual', problems: [] },
    })), ...publishEdges(data, hiddenIds, !showPublic, Boolean(vlanFilter) || searchHits.length > 0, oldEdges)],
    searchHits,
    vlanFilter,
    openPortId: openPortId && portsById.has(openPortId) ? openPortId : null,
    addPortsTo: addPortsTo && data.devices.some((device) => device.id === addPortsTo) ? addPortsTo : null,
  });
  set((state) => ({
    warnings: [
      ...state.edges.flatMap((edge) => edge.data!.problems.map((message): Warning => (
        { title: describeLink(data, edge.id), message, target: { linkId: edge.id } }
      ))),
      ...ipProblems.map(({ title, message, deviceIds, subnetId }): Warning => (
        { title, message, target: deviceIds.length > 0 ? { deviceIds } : { subnetId } }
      )),
    ],
  }));
}

export function setVlanFilter(vlanId: string | null) {
  set({ vlanFilter: vlanId });
  syncGraph();
}

export function setSearch(search: string) {
  set({ search });
  syncGraph();
}

export async function load() {
  await enqueue(async () => {
    try {
      receive(await request<StateResponse>('/api/state'));
      set({ loadError: null });
    } catch (error) {
      set({ loadError: (error as Error).message });
    }
  });
  try {
    set({ library: (await request<{ templates: DeviceTemplate[] }>('/api/library')).templates, libraryError: null });
  } catch (error) {
    set({ libraryError: (error as Error).message });
  }
}

/** Picks up changes made in another window. */
export function refresh() {
  if (get().pending > 0 || !get().data) return;
  void enqueue(async () => {
    const state = await request<StateResponse>('/api/state').catch(() => null);
    if (state && state.revision !== get().revision) {
      receive(state);
      set({ undoStack: [], redoStack: [] });
    }
  });
}

async function send(operations: Operations): Promise<Operations | null> {
  try {
    const response = await request<ChangeResponse>('/api/changes', { baseRevision: get().revision, operations });
    receive(response);
    set({ error: null });
    return response.inverse;
  } catch (error) {
    set({ error: (error as Error).message });
    if (error instanceof RequestError && error.status === 409) {
      const state = await request<StateResponse>('/api/state').catch(() => null);
      if (state) receive(state);
      set({ undoStack: [], redoStack: [] });
    }
    return null;
  }
}

/** Saves a change as one undo step. Resolves to whether it was saved. */
export function commit(operations: Operation[]): Promise<boolean> {
  if (operations.length === 0) return Promise.resolve(true);
  return enqueue(async () => {
    const inverse = await send(operations as Operations);
    if (inverse) set((state) => ({ undoStack: [...state.undoStack, inverse].slice(-200), redoStack: [] }));
    return inverse !== null;
  });
}

/** Replaces all data. Resolves to the file name of the backup, or null if nothing was imported. */
export function importData(data: NetworkData): Promise<string | null> {
  return enqueue(async () => {
    try {
      const { backup, ...state } = await request<ImportResponse>('/api/import', createExport(data));
      receive(state);
      // Undo steps refer to data that is gone.
      set({ undoStack: [], redoStack: [], error: null });
      return backup;
    } catch (error) {
      set({ error: (error as Error).message });
      return null;
    }
  });
}

export const undo = () => step('undoStack', 'redoStack');
export const redo = () => step('redoStack', 'undoStack');

function step(from: 'undoStack' | 'redoStack', to: 'undoStack' | 'redoStack') {
  return enqueue(async () => {
    const operations = get()[from].at(-1);
    if (!operations) return;
    const inverse = await send(operations);
    if (inverse) set((state) => ({ ...state, [from]: state[from].slice(0, -1), [to]: [...state[to], inverse] }));
  });
}

export function selectDevice(deviceId: string, portId: string | null = null) {
  selectDevices([deviceId], portId);
}

export function selectDevices(deviceIds: string[], portId: string | null = null) {
  // Search results and warnings can point at something in a hidden layer.
  for (const device of get().data?.devices ?? []) {
    // A globe that was not put in one layer also shows as part of public access.
    if (deviceIds.includes(device.id) && !(device.type === 'internet' && !device.layer && get().showPublic)) setLayerShown(device.layer ?? layerOf(device.type), true);
  }
  set((state) => ({
    nodes: state.nodes.map((node) => ({ ...node, selected: deviceIds.includes(node.id) })),
    zoneNodes: state.zoneNodes.map((node) => ({ ...node, selected: false })),
    edges: state.edges.map((edge) => ({ ...edge, selected: false })),
    openPortId: portId,
  }));
}

export function setLayerShown(layer: Layer, shown: boolean) {
  const key = LAYER_STATE[layer];
  if (shown === get()[key]) return;
  set({ [key]: shown } as Partial<AppState>);
  try {
    localStorage.setItem(layer, shown ? 'on' : 'off');
  } catch {
    // The browser blocks storage: the choice lasts until the page is reloaded.
  }
  syncGraph();
}

/** Finds the free spot nearest to the given one, so new devices do not cover others. */
export function freeSpot(near: { x: number; y: number }, portCount: number) {
  const width = 220;
  const height = 65 + portCount * 26;
  const gap = 40;
  const steps = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5];
  const candidates = steps
    .flatMap((column) => steps.map((row) => ({ x: near.x + column * (width + gap), y: near.y + row * 100 })))
    .sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y));
  const isFree = ({ x, y }: { x: number; y: number }) => get().nodes.every(({ position, measured }) =>
    x + width + gap <= position.x || position.x + (measured?.width ?? width) + gap <= x ||
    y + height + gap <= position.y || position.y + (measured?.height ?? 300) + gap <= y);
  return candidates.find(isFree) ?? near;
}

export async function addDevice(template: DeviceTemplate, at: { x: number; y: number }) {
  const { data } = get();
  if (!data) return;
  const names = new Set(data.devices.map((device) => device.name));
  let name = template.name;
  // Globes are all the same internet, so they are not numbered.
  for (let i = 2; template.type !== 'internet' && names.has(name); i++) name = `${template.name} ${i}`;
  const { x, y } = at;

  const deviceId = newId();
  const saved = await commit([
    { op: 'insert', table: 'devices', row: { id: deviceId, name, type: template.type, notes: template.notes, firmware: '', vendor: '', model: '', layer: null, servicePort: null, domain: '', access: null, publishedViaId: null, hostId: null } },
    { op: 'insert', table: 'positions', row: { id: newId(), canvasId: data.canvases[0]!.id, deviceId, x, y } },
    ...template.ports.map((port, sortOrder): Operation => ({
      op: 'insert',
      table: 'ports',
      row: { ...port, id: newId(), deviceId, mac: null, notes: '', sortOrder, untaggedVlanId: null },
    })),
  ]);
  if (saved) selectDevice(deviceId);
}

const ZONE_COLORS = ['#2f7ed8', '#2e9e5b', '#d9731a', '#b04fc4', '#d64550', '#1a9aa0'];

/** Adds a zone with its middle at the given spot, and opens it so it can be named. */
export async function addZone(middle: { x: number; y: number }) {
  const { data } = get();
  if (!data) return;
  const names = new Set(data.zones.map((zone) => zone.name));
  let name = 'New zone';
  for (let i = 2; names.has(name); i++) name = `New zone ${i}`;
  const color = ZONE_COLORS.find((item) => data.zones.every((zone) => zone.color !== item)) ?? ZONE_COLORS[data.zones.length % ZONE_COLORS.length]!;
  const width = 480;
  const height = 320;
  let x = Math.round(middle.x - width / 2);
  let y = Math.round(middle.y - height / 2);
  // Not exactly on top of another zone, which would hide it.
  while (data.zones.some((zone) => zone.x === x && zone.y === y)) {
    x += 40;
    y += 40;
  }

  const id = newId();
  if (await commit([{ op: 'insert', table: 'zones', row: { id, canvasId: data.canvases[0]!.id, name, color, x, y, width, height, vlanId: null, pattern: 'none', locked: false } }])) {
    set((state) => ({
      nodes: state.nodes.map((node) => ({ ...node, selected: false })),
      zoneNodes: state.zoneNodes.map((node) => ({ ...node, selected: node.id === id })),
      edges: state.edges.map((edge) => ({ ...edge, selected: false })),
      openPortId: null,
    }));
  }
}

// Also set in styles.css.
const SOFTWARE_WIDTH = 180;
const TUNNEL_WIDTH = 80;

/** The width of a block, also before it has been measured. */
function widthOf({ measured, data }: DeviceNode): number {
  return measured?.width ?? (data.device.type === 'tunnel' ? TUNNEL_WIDTH : isSoftware(data.device.type) ? SOFTWARE_WIDTH : 220);
}

/** Siblings go side by side: one below the other would look as if the lower one runs on the upper one. */
function spotBelow(near: { x: number; y: number }) {
  const step = SOFTWARE_WIDTH + 20;
  const isFree = ({ x, y }: { x: number; y: number }) => get().nodes.every((node) => {
    const { position, measured } = node;
    return x + step <= position.x || position.x + widthOf(node) + 20 <= x ||
      y + 85 <= position.y || position.y + (measured?.height ?? 100) + 20 <= y;
  });
  const spots = [0, 1, 2, 3].flatMap((row) => [0, 1, -1, 2, -2, 3, -3].map((column) => ({ x: near.x + column * step, y: near.y + row * 100 })));
  return spots.find(isFree) ?? near;
}

/** Adds software that runs on the given device, just below it. */
export async function addSoftware(hostId: string, type: Device['type']) {
  const { data, nodes } = get();
  const host = nodes.find((node) => node.id === hostId);
  if (!data || !host) return;
  setLayerShown('software', true);
  const base = `New ${type === 'vm' ? 'VM' : type}`;
  const names = new Set(data.devices.map((device) => device.name));
  let name = base;
  for (let i = 2; names.has(name); i++) name = `${base} ${i}`;
  const { x, y } = spotBelow({ x: host.position.x + (widthOf(host) - SOFTWARE_WIDTH) / 2, y: host.position.y + (host.measured?.height ?? 100) + 60 });

  const deviceId = newId();
  const saved = await commit([
    { op: 'insert', table: 'devices', row: { id: deviceId, name, type, notes: '', firmware: '', vendor: '', model: '', layer: null, servicePort: null, domain: '', access: null, publishedViaId: null, hostId } },
    { op: 'insert', table: 'positions', row: { id: newId(), canvasId: data.canvases[0]!.id, deviceId, x, y } },
  ]);
  if (saved) selectDevice(deviceId);
}

export function selectLink(linkId: string) {
  set((state) => ({
    nodes: state.nodes.map((node) => ({ ...node, selected: false })),
    zoneNodes: state.zoneNodes.map((node) => ({ ...node, selected: false })),
    edges: state.edges.map((edge) => ({ ...edge, selected: edge.id === linkId })),
    openPortId: null,
  }));
}

export function describePort(data: NetworkData, portId: string): string {
  const port = data.ports.find((item) => item.id === portId)!;
  const name = displayName(data.devices.find((device) => device.id === port.deviceId)!);
  return isInternet(data, port.deviceId) ? name : `${name} / ${port.name}`;
}

export function describeLink(data: NetworkData, linkId: string): string {
  const link = data.links.find((item) => item.id === linkId)!;
  return `${describePort(data, link.portAId)} – ${describePort(data, link.portBId)}`;
}

const DELETABLE = ['links', 'ports', 'devices', 'zones', 'ssids', 'ipAssignments', 'pools', 'subnets', 'vlans'] as const;
type Deletion = Partial<Record<(typeof DELETABLE)[number], string[]>>;

export const PUBLISH_EDGE = 'publish-';

/** Deletes items, asking first if anything else is affected. */
export function requestDelete(deletion: Deletion) {
  const { data } = get();
  // One globe always stays on the canvas, also when all of them are part of a selection that is deleted.
  const globes = data?.devices.filter((device) => device.type === 'internet').map((device) => device.id) ?? [];
  const stays = globes.every((id) => deletion.devices?.includes(id)) ? globes[0] : undefined;
  const devices = deletion.devices?.filter((id) => id !== stays);
  const kept = { ...deletion, devices };
  // A public line is not a row of its own: removing it empties "published via".
  const published = kept.links?.filter((id) => id.startsWith(PUBLISH_EDGE)) ?? [];
  kept.links = kept.links?.filter((id) => !id.startsWith(PUBLISH_EDGE));
  const items = DELETABLE.flatMap((table) => (kept[table] ?? []).map((id) => ({ table, id })));
  if (!data || items.length + published.length === 0) return;
  const run = () => void commit([
    ...published.map((edgeId): Operation => ({ op: 'update', table: 'devices', id: edgeId.slice(PUBLISH_EDGE.length), changes: { publishedViaId: null } })),
    ...items.map(({ table, id }): Operation => ({ op: 'delete', table, id })),
  ]);
  const details = sideEffects(data, kept);
  if (details.length === 0) return run();
  set({
    confirmation: {
      title: items.length === 1 ? `Delete ${nameOf(data, items[0]!)}?` : `Delete ${items.length} items?`,
      details,
      action: 'Delete',
      onConfirm: run,
    },
  });
}

function nameOf(data: NetworkData, { table, id }: { table: (typeof DELETABLE)[number]; id: string }): string {
  if (table === 'links') return describeLink(data, id);
  if (table === 'vlans') return label(data.vlans.find((vlan) => vlan.id === id)!);
  if (table === 'subnets') return `subnet ${data.subnets.find((subnet) => subnet.id === id)!.cidr}`;
  if (table === 'pools') {
    const pool = data.pools.find((item) => item.id === id)!;
    return `pool ${pool.start} – ${pool.end}`;
  }
  if (table === 'ipAssignments') return data.ipAssignments.find((item) => item.id === id)!.address ?? 'dynamic address';
  return data[table].find((item) => item.id === id)!.name;
}

/** Describes what deleting these items does to other items. */
function sideEffects(data: NetworkData, { links = [], ports = [], devices = [], ssids = [], vlans = [], subnets = [] }: Deletion): string[] {
  const allPorts = [...ports, ...data.ports.filter((port) => devices.includes(port.deviceId)).map((port) => port.id)];
  const isUsed = (vlanId: string | null) => vlanId !== null && vlans.includes(vlanId);
  const ssidName = (id: string) => data.ssids.find((ssid) => ssid.id === id)!.name;
  const deviceName = (id: string) => displayName(data.devices.find((device) => device.id === id)!);
  return [
    ...linksOfPorts(data, allPorts).filter((link) => !links.includes(link.id)).map((link) => `${describeLink(data, link.id)}: connection is deleted`),
    ...data.devices.filter((device) => device.hostId && devices.includes(device.hostId) && !devices.includes(device.id))
      .map((device) => `${device.name}: no longer runs on ${deviceName(device.hostId!)}`),
    ...data.ssidAccessPoints.filter((item) => devices.includes(item.deviceId)).map((item) => `SSID ${ssidName(item.ssidId)}: loses an access point`),
    ...data.ipAssignments.filter((item) => item.address && devices.includes(item.deviceId)).map((item) => `${item.address}: IP address is released`),
    ...data.ipAssignments.filter((item) => subnets.includes(item.subnetId)).map((item) => `${deviceName(item.deviceId)}: loses ${item.address ?? 'its dynamic address'}`),
    ...data.pools.filter((pool) => subnets.includes(pool.subnetId)).map((pool) => `Pool ${pool.start} – ${pool.end}: is deleted`),
    ...data.zones.filter((zone) => isUsed(zone.vlanId)).map((zone) => `Zone ${zoneLook(data, zone).name}: loses its VLAN and is named ${zone.name} again`),
    ...data.subnets.filter((subnet) => isUsed(subnet.vlanId)).map((subnet) => `Subnet ${subnet.cidr}: loses its VLAN`),
    ...data.links.filter((link) => link.ssidId && ssids.includes(link.ssidId)).map((link) => `${describeLink(data, link.id)}: loses its SSID`),
    ...data.ssids.filter((ssid) => isUsed(ssid.vlanId)).map((ssid) => `SSID ${ssid.name}: loses its VLAN`),
    ...data.ports.filter((port) => isUsed(port.untaggedVlanId)).map((port) => `${describePort(data, port.id)}: loses its untagged VLAN`),
    ...data.portTaggedVlans.filter((item) => isUsed(item.vlanId)).map((item) => `${describePort(data, item.portId)}: loses a tagged VLAN`),
  ];
}
