import { BaseEdge, getBezierPath, getSmoothStepPath, type EdgeProps } from '@xyflow/react';
import type { LinkEdge } from './store.ts';

/** A cable is a solid line, so the direction of the traffic is shown by dots that move over it. */
export function CableEdge(props: EdgeProps<LinkEdge>) {
  const { id, label, style, data } = props;
  const [path, labelX, labelY] = data!.step ? getSmoothStepPath(props) : getBezierPath(props);
  return (
    <>
      <BaseEdge id={id} path={path} labelX={labelX} labelY={labelY} label={label} style={style} />
      <path className="flow-dots" d={path} style={style} />
    </>
  );
}
