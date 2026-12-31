import { BaseEdge, getBezierPath, getSmoothStepPath, getStraightPath, type EdgeProps } from '@xyflow/react';
import type { LinkEdge } from './store.ts';

const PATHS = { curved: getBezierPath, square: getSmoothStepPath, straight: getStraightPath };

/** A connection in the chosen shape. Over a solid cable, moving dots show the direction of the traffic. */
export function LinkLine(props: EdgeProps<LinkEdge>) {
  const { id, label, style, data } = props;
  const [path, labelX, labelY] = PATHS[data?.shape ?? 'curved'](props);
  return (
    <>
      <BaseEdge id={id} path={path} labelX={labelX} labelY={labelY} label={label} style={style} />
      <path className="flow-dots" d={path} style={style} />
    </>
  );
}
