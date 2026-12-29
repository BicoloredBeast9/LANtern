import { Background, ConnectionMode, Controls, Panel, ReactFlow, useReactFlow, type Connection, type Edge } from '@xyflow/react';
import { useCallback, useMemo, useRef, type DragEvent } from 'react';
import type { Operation } from '../../shared/model.ts';
import { connectionProblem, withInternetPoint } from '../../shared/rules.ts';
import { DeviceNode } from './DeviceNode.tsx';
import { addAddress, dropSsid, dropVlan } from './assign.ts';
import { dragId, dragKind, dropTarget, highlight } from './drag.ts';
import { Icon } from './icons.tsx';
import { addDevice, addZone, commit, newId, useApp, type DeviceNode as DeviceNodeType, type LinkEdge, type ZoneNode as ZoneNodeType } from './store.ts';
import { ZoneNode } from './ZoneNode.tsx';

type CanvasNode = DeviceNodeType | ZoneNodeType;

const nodeTypes = { device: DeviceNode, zone: ZoneNode };
const FIT_VIEW = { maxZoom: 1, padding: '60px' } as const;

function problemBetween(a: string | null | undefined, b: string | null | undefined): string | null {
  const { data } = useApp.getState();
  return data && a && b ? connectionProblem(withInternetPoint(data), a, b) : 'Connect a port to another port.';
}

export function Canvas() {
  const deviceNodes = useApp((state) => state.nodes);
  const zoneNodes = useApp((state) => state.zoneNodes);
  const nodes = useMemo((): CanvasNode[] => [...zoneNodes, ...deviceNodes], [zoneNodes, deviceNodes]);
  const canvas = useRef<HTMLDivElement>(null);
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
    if (!sourceHandle || !targetHandle) return;
    const data = useApp.getState().data!;
    const newPorts = withInternetPoint(data).ports.filter((port) => [sourceHandle, targetHandle].includes(port.id) && !data.ports.includes(port));
    void commit([
      ...newPorts.map((row): Operation => ({ op: 'insert', table: 'ports', row })),
      { op: 'insert', table: 'links', row: { id: newId(), portAId: sourceHandle, portBId: targetHandle, cableType: null, ssidId: null } },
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
      onConnectEnd={(_event, { isValid, fromHandle, toHandle }) => {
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
      <Panel position="top-left">
        <button type="button" onClick={addZoneInView}><Icon name="plus" size={14} /> Add zone</button>
      </Panel>
      <Controls showInteractive={false} fitViewOptions={FIT_VIEW} />
    </ReactFlow>
  );
}

