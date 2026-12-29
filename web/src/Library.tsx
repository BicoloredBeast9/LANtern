import { useReactFlow } from '@xyflow/react';
import { Fragment } from 'react';
import type { DeviceTemplate, DeviceType } from '../../shared/model.ts';
import { isSoftware } from '../../shared/rules.ts';
import { draggable } from './drag.ts';
import { DEVICE_TYPE_LABELS, Icon } from './icons.tsx';
import { addDevice, freeSpot, useApp } from './store.ts';

/** The hardware: what takes cables and ports. */
export function Library() {
  return <Templates groups={[{ types: (type) => !isSoftware(type) }]} />;
}

export function SoftwareLibrary() {
  return (
    <Templates groups={[
      { title: 'Platform', types: (type) => type === 'hypervisor' || type === 'vm' },
      { title: 'Services', types: (type) => type === 'container' || type === 'service' },
    ]} />
  );
}

function Templates({ groups }: { groups: { title?: string; types: (type: DeviceType) => boolean }[] }) {
  const library = useApp((state) => state.library);
  const error = useApp((state) => state.libraryError);
  const hasInternet = useApp((state) => state.data!.devices.some((device) => device.type === 'internet'));
  const { screenToFlowPosition } = useReactFlow();

  function centreOfCanvas() {
    const box = document.querySelector('.canvas')!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    return { x: Math.round(x - 110), y: Math.round(y - 80) };
  }

  function row(template: DeviceTemplate) {
    const placed = template.type === 'internet' && hasInternet;
    return (
      <li key={template.id}>
        <button
          type="button"
          disabled={placed}
          {...(!placed && draggable('template', template.id))}
          onClick={() => void addDevice(template, freeSpot(centreOfCanvas(), template.ports.length))}
        >
          <Icon name={template.type} size={20} />
          <span>
            <strong>{template.name}</strong>
            <small>{placed ? 'Already on the canvas' : template.type === 'internet' ? DEVICE_TYPE_LABELS.internet : template.ports.length === 0 ? DEVICE_TYPE_LABELS[template.type] : `${DEVICE_TYPE_LABELS[template.type]}, ${template.ports.length} ${template.ports.length === 1 ? 'port' : 'ports'}`}</small>
          </span>
        </button>
      </li>
    );
  }

  return (
    <div className="library">
      <p className="hint">Click to add, or drag onto the canvas.</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
      {groups.map(({ title, types }) => (
        <Fragment key={title ?? ''}>
          {title && <h3>{title}</h3>}
          <ul>{library.filter((template) => types(template.type)).map(row)}</ul>
        </Fragment>
      ))}
    </div>
  );
}
