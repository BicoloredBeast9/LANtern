import { useReactFlow } from '@xyflow/react';
import { DEVICE_TYPE_LABELS, Icon } from './icons.tsx';
import { addDevice, freeSpot, useApp } from './store.ts';

export const TEMPLATE_MIME = 'application/x-device-template';

export function Library() {
  const library = useApp((state) => state.library);
  const error = useApp((state) => state.libraryError);
  const { screenToFlowPosition } = useReactFlow();

  function centreOfCanvas() {
    const box = document.querySelector('.canvas')!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    return { x: Math.round(x - 110), y: Math.round(y - 80) };
  }

  return (
    <aside className="library" aria-label="Device library">
      <h2>Devices</h2>
      <p className="hint">Click to add, or drag onto the canvas.</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <ul>
        {library.map((template) => (
          <li key={template.id}>
            <button
              type="button"
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(TEMPLATE_MIME, template.id);
                event.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => void addDevice(template, freeSpot(centreOfCanvas(), template.ports.length))}
            >
              <Icon name={template.type} size={20} />
              <span>
                <strong>{template.name}</strong>
                <small>{DEVICE_TYPE_LABELS[template.type]}, {template.ports.length} {template.ports.length === 1 ? 'port' : 'ports'}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  );
}
