import { Background, ConnectionMode, Controls, ReactFlow, useReactFlow, type Connection, type Edge } from '@xyflow/react';
import { useCallback, type DragEvent } from 'react';
import type { Operation } from '../../shared/model.ts';
import { connectionProblem } from '../../shared/rules.ts';
import { DeviceNode } from './DeviceNode.tsx';
import { TEMPLATE_MIME } from './Library.tsx';
import { addDevice, commit, newId, useApp, type DeviceNode as DeviceNodeType, type LinkEdge } from './store.ts';

const nodeTypes = { device: DeviceNode };
const FIT_VIEW = { maxZoom: 1, padding: '60px' } as const;

function problemBetween(a: string | null | undefined, b: string | null | undefined): string | null {
  const { data } = useApp.getState();
  return data && a && b ? connectionProblem(data, a, b) : 'Connect a port to another port.';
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
    void commit([{ op: 'insert', table: 'links', row: { id: newId(), portAId: sourceHandle, portBId: targetHandle, cableType: null, ssidId: null } }]);
  }

  function drop(event: DragEvent) {
    const template = useApp.getState().library.find((item) => item.id === event.dataTransfer.getData(TEMPLATE_MIME));
    if (!template) return;
    event.preventDefault();
    void addDevice(template, screenToFlowPosition({ x: event.clientX, y: event.clientY }));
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
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes(TEMPLATE_MIME)) event.preventDefault();
      }}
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

