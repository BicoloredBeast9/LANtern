import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';
import type { DeviceTemplate, DeviceType } from '../../shared/model.ts';
import { draggable } from './drag.ts';
import { DEVICE_TYPE_LABELS, Icon } from './icons.tsx';
import { addDevice, freeSpot, useApp } from './store.ts';

const NETWORK: DeviceType[] = ['modem', 'ont', 'router', 'switch', 'access-point'];
const COMPUTERS: DeviceType[] = ['server', 'sbc', 'pc', 'laptop', 'phone'];
const IOT: DeviceType[] = ['camera', 'doorbell', 'hub', 'plug', 'lamp', 'sensor', 'thermostat', 'speaker', 'tv'];

/** The hardware: what takes cables and ports. */
export function Library() {
  return (
    <Templates groups={[
      { title: 'Network', types: (type) => NETWORK.includes(type) },
      { title: 'Computers', types: (type) => COMPUTERS.includes(type) },
      { title: 'IoT', types: (type) => IOT.includes(type) },
      { title: 'Other', types: (type) => type === 'other' },
    ]} />
  );
}

export function SoftwareLibrary() {
  return (
    <Templates groups={[
      { title: 'Platform', types: (type) => type === 'hypervisor' || type === 'vm' },
      { title: 'Services', types: (type) => type === 'container' || type === 'service' },
      { title: 'Public access', types: (type) => type === 'tunnel' || type === 'internet' },
    ]} />
  );
}

/** The categories that are folded shut, remembered in this browser. */
const CLOSED_KEY = 'closedGroups';
const closedGroups = (): string[] => JSON.parse(localStorage.getItem(CLOSED_KEY) ?? '[]') as string[];

function Group({ title, children }: { title: string; children: React.ReactNode }) {
  const [open, setOpen] = useState(() => !closedGroups().includes(title));

  function remember(now: boolean) {
    setOpen(now);
    const others = closedGroups().filter((item) => item !== title);
    localStorage.setItem(CLOSED_KEY, JSON.stringify(now ? others : [...others, title]));
  }

  return (
    <details open={open} onToggle={(event) => remember(event.currentTarget.open)}>
      <summary><h3>{title}</h3></summary>
      {children}
    </details>
  );
}

function Templates({ groups }: { groups: { title: string; types: (type: DeviceType) => boolean }[] }) {
  const library = useApp((state) => state.library);
  const error = useApp((state) => state.libraryError);
  const { screenToFlowPosition } = useReactFlow();

  function centreOfCanvas() {
    const box = document.querySelector('.canvas')!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    return { x: Math.round(x - 110), y: Math.round(y - 80) };
  }

  function row(template: DeviceTemplate) {
    return (
      <li key={template.id}>
        <button
          type="button"
          {...draggable('template', template.id)}
          onClick={() => void addDevice(template, freeSpot(centreOfCanvas(), template.type === 'internet' ? 4 : template.ports.length))}
        >
          <Icon name={template.type} size={20} />
          <span>
            <strong>{template.name}</strong>
            <small>{template.ports.length === 0 ? DEVICE_TYPE_LABELS[template.type] : `${DEVICE_TYPE_LABELS[template.type]}, ${template.ports.length} ${template.ports.length === 1 ? 'interface' : 'interfaces'}`}</small>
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
        <Group key={title} title={title}>
          <ul>{library.filter((template) => types(template.type)).map(row)}</ul>
        </Group>
      ))}
    </div>
  );
}
