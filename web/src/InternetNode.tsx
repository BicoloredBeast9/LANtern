import { Handle, Position, useConnection } from '@xyflow/react';
import { Icon } from './icons.tsx';
import { PublishHandles } from './PublishHandles.tsx';
import { useApp, type DeviceNode } from './store.ts';

/** The internet is drawn as a globe without ports. Connections end on the edge of the globe itself. */
export function InternetNode({ device, ports, sides, addresses, problems }: DeviceNode['data']) {
  // While a connection is being dragged, it can be dropped anywhere on the globe.
  const connecting = useConnection((connection) => connection.inProgress && !connection.fromHandle.id?.startsWith('pub-'));
  // With a tunnel on show, its line arrives at the bottom of the globe.
  const aside = useApp((state) => state.showPublic && state.data!.devices.some((item) => item.type === 'tunnel')) || sides[ports[0]!.id] === 'bottom';
  const point = ports[0]!;
  const side = sides[point.id]!;
  // The green point is for the cable, the other three sides are for public lines.
  const others = Object.values(Position).filter((position) => position !== side);
  return (
    <div className="device internet">
      <Globe />
      <PublishHandles id={device.id} sides={others} />
      <Handle
        id={point.id}
        type="source"
        position={side as Position}
        className={`globe-point ${side}${connecting ? ' connecting' : ''}`}
        title="Drag to connect the internet"
      />
      <div className={aside ? 'caption aside' : 'caption'}>
        {device.name && <strong title={device.name}>{device.name}</strong>}
        {addresses.length > 0 && <span title={addresses.join('\n')}>{addresses[0]}{addresses.length > 1 && ` +${addresses.length - 1}`}</span>}
        {problems.length > 0 && <i className="device-warning" title={problems.join('\n')}><Icon name="warning" size={16} /></i>}
      </div>
    </div>
  );
}

function Globe() {
  return (
    <svg className="globe" viewBox="0 0 120 120" aria-hidden="true">
      <clipPath id="globe-edge"><circle cx="60" cy="60" r="58" /></clipPath>
      <circle className="sea" cx="60" cy="60" r="58" />
      <g clipPath="url(#globe-edge)">
        <g className="land">
          <path d="M12 24 25 13l16-5 9 5-5 8 7 5-3 8-8 3-4 8-7 3-2 7 6 3 6 6-5 1-9-6-7-9-7-8-6-9z" />
          <path d="M37 63l9-3 9 4 10 7-2 9-7 7-4 10-6 10-5-3-1-14-6-11z" />
          <path d="M53 6l12-3 6 5-6 8-8 1z" />
          <path d="M77 29l5-7 7-6 12 0 14 8 8 14-9 3-9-2-7 4-6-4-6 3-8 1-3-5z" />
          <path d="M77 49l10-4 12 3 9 6 3 9 8 1-7 11-4 13-9 11-7-3-2-13-4-8-10-3-5-10z" />
        </g>
        <path className="grid" d="M2 60h116M10 31h100M10 89h100M60 2v116M60 2c-38 28-38 88 0 116M60 2c38 28 38 88 0 116" />
      </g>
      <circle className="edge" cx="60" cy="60" r="58" />
    </svg>
  );
}
