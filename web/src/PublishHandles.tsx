import { Handle, Position } from '@xyflow/react';
import { useApp } from './store.ts';

const ALL_SIDES = [Position.Top, Position.Right, Position.Bottom, Position.Left];

/** The orange points that public lines are drawn between. */
export function PublishHandles({ id, sides = ALL_SIDES, corner = false }: { id: string; sides?: Position[]; corner?: boolean }) {
  const shown = useApp((state) => state.showPublic);
  const point = (name: string, side: Position, className: string) => (
    <Handle key={name} id={`pub-${name}-${id}`} type="source" position={side} className={className} isConnectable={shown} title="Drag to draw a public line" />
  );
  return (
    <>
      {sides.map((side) => point(side, side, 'pub-handle'))}
      {/* Containers and services have a second point at the top, on the left of "runs on". */}
      {corner && point('corner', Position.Top, 'pub-handle pub-corner')}
    </>
  );
}
