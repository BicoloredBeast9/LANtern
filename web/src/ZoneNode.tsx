import { NodeResizer, type NodeProps } from '@xyflow/react';
import type { CSSProperties } from 'react';
import { ZONE_MIN_HEIGHT, ZONE_MIN_WIDTH } from '../../shared/model.ts';
import { Icon } from './icons.tsx';
import { commit, type ZoneNode as ZoneNodeType } from './store.ts';

/** A coloured area behind the devices. It can be dragged anywhere to move it, and resized by its edges, unless it is locked. */
export function ZoneNode({ data: { zone, name, color }, selected }: NodeProps<ZoneNodeType>) {
  const lockLabel = zone.locked ? 'Unlock zone' : 'Lock zone';
  return (
    <div className={`zone pattern-${zone.pattern}`} style={{ '--zone': color } as CSSProperties}>
      <NodeResizer
        isVisible={selected && !zone.locked}
        minWidth={ZONE_MIN_WIDTH}
        minHeight={ZONE_MIN_HEIGHT}
        onResizeEnd={(_event, { x, y, width, height }) =>
          void commit([{ op: 'update', table: 'zones', id: zone.id, changes: { x, y, width, height } }])}
      />
      <strong title={name}>{name}</strong>
      <button
        type="button"
        className="zone-lock nodrag nopan"
        aria-pressed={zone.locked}
        aria-label={lockLabel}
        title={lockLabel}
        onClick={(event) => {
          event.stopPropagation();
          void commit([{ op: 'update', table: 'zones', id: zone.id, changes: { locked: !zone.locked } }]);
        }}
      >
        <Icon name={zone.locked ? 'lock' : 'unlock'} size={16} />
      </button>
    </div>
  );
}
