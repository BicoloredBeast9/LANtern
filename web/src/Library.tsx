import { useReactFlow } from '@xyflow/react';
import { draggable } from './drag.ts';
import { DEVICE_TYPE_LABELS, Icon } from './icons.tsx';
import { addDevice, freeSpot, useApp } from './store.ts';

export function Library() {
  const library = useApp((state) => state.library);
  const error = useApp((state) => state.libraryError);
  const hasInternet = useApp((state) => state.data!.devices.some((device) => device.type === 'internet'));
  const { screenToFlowPosition } = useReactFlow();

  function centreOfCanvas() {
    const box = document.querySelector('.canvas')!.getBoundingClientRect();
    const { x, y } = screenToFlowPosition({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    return { x: Math.round(x - 110), y: Math.round(y - 80) };
  }

  return (
    <div className="library">
      <p className="hint">Click to add, or drag onto the canvas.</p>
      {error && <p className="inline-error" role="alert">{error}</p>}
      <ul>
        {library.map((template) => {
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
                  <small>{placed ? 'Already on the canvas' : template.type === 'internet' ? DEVICE_TYPE_LABELS.internet : `${DEVICE_TYPE_LABELS[template.type]}, ${template.ports.length} ${template.ports.length === 1 ? 'port' : 'ports'}`}</small>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
