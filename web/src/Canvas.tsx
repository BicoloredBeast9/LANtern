import { Background, ConnectionMode, Controls, Panel, ReactFlow, useReactFlow, type Connection, type Edge } from '@xyflow/react';
import { useCallback, useMemo, useRef, type DragEvent } from 'react';
import type { Operation } from '../../shared/model.ts';
import { connectionProblem, hostingProblem, publishEnds, withInternetPoint } from '../../shared/rules.ts';
import { LinkLine } from './LinkLine.tsx';
import { DeviceNode } from './DeviceNode.tsx';
import { addAddress, dropSsid, dropVlan } from './assign.ts';
import { dragId, dragKind, dropTarget, highlight } from './drag.ts';
import { Icon } from './icons.tsx';
import { addDevice, addZone, commit, newId, setLayerShown, useApp, type DeviceNode as DeviceNodeType, type LinkEdge, type ZoneNode as ZoneNodeType } from './store.ts';
import { ZoneNode } from './ZoneNode.tsx';

type CanvasNode = DeviceNodeType | ZoneNodeType;

const nodeTypes = { device: DeviceNode, zone: ZoneNode };
const edgeTypes = { link: LinkLine };
const FIT_VIEW = { maxZoom: 1, padding: '60px' } as const;

/** The two devices of a "runs on" line, whichever end it was dragged from. Null for other connections. */
function hostingEnds(a: string, b: string): { hostId: string; guestId: string } | null {
  const [guest, host] = a.startsWith('guest-') ? [a, b] : [b, a];
  return host.startsWith('host-') && guest.startsWith('guest-') ? { hostId: host.slice(5), guestId: guest.slice(6) } : null;
}

const isPublishHandle = (id: string | null | undefined) => Boolean(id?.startsWith('pub-'));
const publishDevice = (handleId: string) => handleId.replace(/^pub-[a-z]+-/, '');

/** Draws a public line by saving what it means. Drawing one also marks a service as public. */
function publish(fromId: string, toId: string) {
  const { data } = useApp.getState();
  if (!data || fromId === toId) return;
  const ends = publishEnds(data.devices, fromId, toId);
  if (typeof ends === 'string') return useApp.setState({ error: ends });
  const tunnel = data.devices.find((device) => device.id === ends.id)!.type === 'tunnel';
  void commit([{ op: 'update', table: 'devices', id: ends.id, changes: tunnel ? { publishedViaId: ends.viaId } : { publishedViaId: ends.viaId, access: 'public' } }]);
}

function problemBetween(a: string | null | undefined, b: string | null | undefined): string | null {
  const { data } = useApp.getState();
  if (!data || !a || !b) return 'Connect an interface to another interface.';
  if (isPublishHandle(a) || isPublishHandle(b)) {
    if (!isPublishHandle(a) || !isPublishHandle(b)) return 'Drag from one orange point to another.';
    const ends = publishEnds(data.devices, publishDevice(a), publishDevice(b));
    return typeof ends === 'string' ? ends : null;
  }
  const hosting = hostingEnds(a, b);
  if (hosting) return hostingProblem(data, hosting.hostId, hosting.guestId);
  if ([a, b].some((id) => id.startsWith('host-') || id.startsWith('guest-'))) {
    return 'Drag from the bottom of a device to the top of what runs on it.';
  }
  return connectionProblem(withInternetPoint(data), a, b);
}

export function Canvas() {
  const deviceNodes = useApp((state) => state.nodes);
  const zoneNodes = useApp((state) => state.zoneNodes);
  const nodes = useMemo((): CanvasNode[] => [...zoneNodes, ...deviceNodes], [zoneNodes, deviceNodes]);
  const canvas = useRef<HTMLDivElement>(null);
  const showSoftware = useApp((state) => state.showSoftware);
  const showHardware = useApp((state) => state.showHardware);
  const showPublic = useApp((state) => state.showPublic);
  const edges = useApp((state) => state.edges);
  const { screenToFlowPosition } = useReactFlow();

  const isValidConnection = useCallback(
    (edge: Connection | Edge) => problemBetween(edge.sourceHandle, edge.targetHandle) === null,
    [],
  );

  function savePositions(moved: CanvasNode[]) {
    const { data } = useApp.getState();
    void commit(moved.flatMap((node): Operation[] => {
      const table = node.type === 'zone' ? 'zones' : 'positions';
      const saved = node.type === 'zone'
        ? data?.zones.find((zone) => zone.id === node.id)
        : data?.positions.find((position) => position.deviceId === node.id);
      const { x, y } = node.position;
      if (!saved || (saved.x === x && saved.y === y)) return [];
      return [{ op: 'update', table, id: saved.id, changes: { x, y } }];
    }));
  }

  function addZoneInView() {
    const box = canvas.current!.getBoundingClientRect();
    void addZone(screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 }));
  }

  function connect({ sourceHandle, targetHandle }: Connection) {
    // Public lines are handled when the drag ends, because they can also be dropped on a block.
    if (!sourceHandle || !targetHandle || isPublishHandle(sourceHandle)) return;
    const hosting = hostingEnds(sourceHandle, targetHandle);
    if (hosting) {
      void commit([{ op: 'update', table: 'devices', id: hosting.guestId, changes: { hostId: hosting.hostId } }]);
      return;
    }
    const data = useApp.getState().data!;
    const newPorts = withInternetPoint(data).ports.filter((port) => [sourceHandle, targetHandle].includes(port.id) && !data.ports.includes(port));
    void commit([
      ...newPorts.map((row): Operation => ({ op: 'insert', table: 'ports', row })),
      { op: 'insert', table: 'links', row: { id: newId(), portAId: sourceHandle, portBId: targetHandle, cableType: null, ssidId: null, lineShape: null } },
    ]);
  }

  function dragOver(event: DragEvent) {
    const kind = dragKind(event);
    if (!kind) return;
    event.preventDefault();
    highlight(dropTarget(event, kind));
  }

  function drop(event: DragEvent) {
    highlight(null);
    const kind = dragKind(event);
    if (!kind) return;
    event.preventDefault();
    const id = dragId(event, kind);
    if (kind === 'template') {
      const template = useApp.getState().library.find((item) => item.id === id);
      if (template) void addDevice(template, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
      return;
    }
    const element = event.target as Element;
    const portId = element.closest('[data-port]')?.getAttribute('data-port') ?? undefined;
    const deviceId = element.closest('.react-flow__node-device')?.getAttribute('data-id') ?? undefined;
    const linkId = element.closest('.react-flow__edge')?.getAttribute('data-id') ?? undefined;
    if (kind === 'vlan') dropVlan(id, portId ? { portId } : { deviceId, linkId });
    else if (kind === 'ssid') void dropSsid(id, { deviceId, linkId });
    else if (deviceId) void addAddress(deviceId, id);
    else useApp.setState({ error: 'Drop a subnet on a device to give it an IP address.' });
  }

  return (
    <ReactFlow<CanvasNode, LinkEdge>
      ref={canvas}
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      edgeTypes={edgeTypes}
      connectionMode={ConnectionMode.Loose}
      // Each list only picks up the changes to its own ids.
      onNodesChange={(changes) => useApp.setState((state) => ({
        nodes: changes.applyTo(state.nodes) as DeviceNodeType[],
        zoneNodes: changes.applyTo(state.zoneNodes) as ZoneNodeType[],
      }))}
      onEdgesChange={(changes) => useApp.setState((state) => ({ edges: changes.applyTo(state.edges) }))}
      onNodeDragStop={(_event, _node, moved) => savePositions(moved)}
      onSelectionDragStop={(_event, moved) => savePositions(moved)}
      onNodeClick={() => useApp.setState({ openPortId: null })}
      isValidConnection={isValidConnection}
      onConnect={connect}
      onConnectEnd={(event, { isValid, fromHandle, toHandle }) => {
        if (isPublishHandle(fromHandle?.id)) {
          const { clientX, clientY } = 'changedTouches' in event ? event.changedTouches[0]! : event;
          const under = document.elementFromPoint(clientX, clientY)?.closest('.react-flow__node-device')?.getAttribute('data-id');
          const toId = toHandle?.nodeId ?? under;
          if (toId) publish(fromHandle!.nodeId, toId);
          return;
        }
        if (isValid || !toHandle || fromHandle?.id === toHandle.id) return;
        useApp.setState({ error: problemBetween(fromHandle?.id, toHandle.id) });
      }}
      onDragOver={dragOver}
      onDragLeave={() => highlight(null)}
      onDrop={drop}
      connectionLineStyle={{ stroke: 'var(--accent)', strokeWidth: 2 }}
      deleteKeyCode={null}
      minZoom={0.2}
      fitView
      fitViewOptions={FIT_VIEW}
    >
      <Background gap={20} />
      <Panel position="top-left" className="canvas-tools">
        <button type="button" onClick={addZoneInView}><Icon name="plus" size={14} /> Add zone</button>
        <button type="button" aria-pressed={showHardware} title="Show or hide the hardware and its cables" onClick={() => setLayerShown('hardware', !showHardware)}>
          <Icon name="server" size={14} /> Hardware
        </button>
        <button type="button" aria-pressed={showSoftware} title="Show or hide the platform and services" onClick={() => setLayerShown('software', !showSoftware)}>
          <Icon name="container" size={14} /> Software
        </button>
        <button type="button" aria-pressed={showPublic} title="Show or hide how services are reached from the internet" onClick={() => setLayerShown('public', !showPublic)}>
          <Icon name="tunnel" size={14} /> Public access
        </button>
      </Panel>
      <Controls showInteractive={false} fitViewOptions={FIT_VIEW} />
    </ReactFlow>
  );
}

