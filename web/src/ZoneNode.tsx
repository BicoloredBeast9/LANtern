import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { ZONE_MIN_HEIGHT, ZONE_MIN_WIDTH } from '../../shared/model.ts';
import { commit, type ZoneNode as ZoneNodeType } from './store.ts';

/**
 * A coloured area behind the devices. Only its name and resize handles react to the mouse, so the canvas
 * can still be moved and devices selected from inside the zone.
 */
export function ZoneNode({ data: { zone }, selected }: NodeProps<ZoneNodeType>) {
  return (
    <div className="zone" style={{ '--zone': zone.color } as CSSProperties}>
      <NodeResizer
        isVisible={selected}
        minWidth={ZONE_MIN_WIDTH}
        minHeight={ZONE_MIN_HEIGHT}
        onResizeEnd={(_event, { x, y, width, height }) =>
          void commit([{ op: 'update', table: 'zones', id: zone.id, changes: { x, y, width, height } }])}
      />
      <strong title="Drag to move the zone">{zone.name}</strong>
    </div>
  );
}
