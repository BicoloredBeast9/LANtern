import { Background, ConnectionMode, Controls, ReactFlow, useReactFlow, type Connection, type Edge } from '@xyflow/react';
import { useCallback, type DragEvent } from 'react';
import type { Operation } from '../../shared/model.ts';
import { connectionProblem, withInternetPoint } from '../../shared/rules.ts';
import { DeviceNode } from './DeviceNode.tsx';
import { addAddress, dropSsid, dropVlan } from './assign.ts';
import { dragId, dragKind, dropTarget, highlight } from './drag.ts';
import { addDevice, commit, newId, useApp, type DeviceNode as DeviceNodeType, type LinkEdge } from './store.ts';

const nodeTypes = { device: DeviceNode };
const FIT_VIEW = { maxZoom: 1, padding: '60px' } as const;

function problemBetween(a: string | null | undefined, b: string | null | undefined): string | null {
  const { data } = useApp.getState();
  return data && a && b ? connectionProblem(withInternetPoint(data), a, b) : 'Connect a port to another port.';
}

export function Canvas() {
  const nodes = useApp((state) => state.nodes);
  const edges = useApp((state) => state.edges);
  const { screenToFlowPosition } = useReactFlow();

  const isValidConnection = useCallback(
    (edge: Connection | Edge) => problemBetween(edge.sourceHandle, edge.targetHandle) === null,
    [],
  );

  function savePositions(moved: DeviceNodeType[]) {
    const { data } = useApp.getState();
    void commit(moved.flatMap((node): Operation[] => {
      const saved = data?.positions.find((position) => position.deviceId === node.id);
      const { x, y } = node.position;
      if (!saved || (saved.x === x && saved.y === y)) return [];
      return [{ op: 'update', table: 'positions', id: saved.id, changes: { x, y } }];
    }));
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
    const deviceId = element.closest('.react-flow__node')?.getAttribute('data-id') ?? undefined;
    const linkId = element.closest('.react-flow__edge')?.getAttribute('data-id') ?? undefined;
    if (kind === 'vlan') dropVlan(id, portId ? { portId } : { deviceId, linkId });
    else if (kind === 'ssid') void dropSsid(id, { deviceId, linkId });
    else if (deviceId) void addAddress(deviceId, id);
    else useApp.setState({ error: 'Drop a subnet on a device to give it an IP address.' });
  }

  return (
    <ReactFlow<DeviceNodeType, LinkEdge>
      nodes={nodes}
      edges={edges}
      nodeTypes={nodeTypes}
      connectionMode={ConnectionMode.Loose}
      onNodesChange={(changes) => useApp.setState((state) => ({ nodes: changes.applyTo(state.nodes) }))}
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
      <Controls showInteractive={false} fitViewOptions={FIT_VIEW} />
    </ReactFlow>
  );
}

