import { Icon } from './icons.tsx';
import { PublishHandles } from './PublishHandles.tsx';
import type { DeviceNode } from './store.ts';

/** A tunnel is drawn as seen from above: two walls with a wide mouth at each end and a road through it. */
export function TunnelNode({ device, addresses, problems }: DeviceNode['data']) {
  return (
    <div className="device tunnel">
      <PublishHandles id={device.id} />
      <TopView />
      <div className="caption aside">
        <strong title={device.name}>{device.name}</strong>
        {addresses.length > 0 && <span title={addresses.join('\n')}>{addresses[0]}{addresses.length > 1 && ` +${addresses.length - 1}`}</span>}
        {problems.length > 0 && <i className="device-warning" title={problems.join('\n')}><Icon name="warning" size={16} /></i>}
      </div>
    </div>
  );
}

function TopView() {
  return (
    <svg className="portal" viewBox="0 0 80 96" aria-hidden="true">
      <path className="hole" d="M10 3C20 7 22 12 22 20v56c0 8-2 13-12 17h60c-10-4-12-9-12-17V20c0-8 2-13 12-17z" />
      <path className="depth" d="M24 24h32M24 36h32M24 48h32M24 60h32M24 72h32" />
      <path className="road" d="M40 6v84" />
      <path className="wall" d="M8 3c10 4 14 9 14 17v56c0 8-4 13-14 17M72 3c-10 4-14 9-14 17v56c0 8 4 13 14 17" />
    </svg>
  );
}
