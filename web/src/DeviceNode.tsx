import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { memo, useEffect, useRef } from 'react';
import { mediumOf } from '../../shared/rules.ts';
import { label, type PortVlans } from '../../shared/vlans.ts';
import { addAddress } from './assign.ts';
import { DEVICE_TYPE_LABELS, Icon, POE_LABELS, PORT_TYPE_LABELS } from './icons.tsx';
import { selectDevice, useApp, type DeviceNode as DeviceNodeType } from './store.ts';

export const DeviceNode = memo(function DeviceNode({ id, data }: NodeProps<DeviceNodeType>) {
  const { device, ports, sides, connected, vlans, addresses, problems, foundPorts } = data;
  const openPortId = useApp((state) => state.openPortId);

  // Moving a connection point does not resize the tile, so React Flow has to be told. Not on mount:
  // that would make the initial fitView run before all tiles are measured.
  const updateNodeInternals = useUpdateNodeInternals();
  const layout = ports.map((port) => `${port.id}:${sides[port.id]}`).join();
  const knownLayout = useRef(layout);
  useEffect(() => {
    if (knownLayout.current === layout) return;
    knownLayout.current = layout;
    updateNodeInternals(id);
  }, [id, layout, updateNodeInternals]);

  return (
    <div className="device">
      <header>
        <Icon name={device.type} size={20} />
        <div>
          <strong title={device.name}>{device.name}</strong>
          <span title={addresses.join('\n') || undefined}>
            {addresses.length === 0 ? DEVICE_TYPE_LABELS[device.type] : addresses[0]}{addresses.length > 1 && ` +${addresses.length - 1}`}
          </span>
        </div>
        {problems.length > 0 && <i className="device-warning" title={problems.join('\n')}><Icon name="warning" size={16} /></i>}
      </header>
      {ports.length > 0 && (
        <ul>
          {ports.map((port) => (
            <li
              key={port.id}
              data-port={port.id}
              className={[port.id === openPortId && 'open', foundPorts.includes(port.id) && 'found'].filter(Boolean).join(' ') || undefined}
              onClick={(event) => {
                event.stopPropagation();
                if (!(event.target as Element).closest('.react-flow__handle')) selectDevice(id, port.id);
              }}
            >
              <span className="port-name" title={port.name}>{port.name}</span>
              {port.poe !== 'none' && (
                <span className="poe" title={`PoE ${POE_LABELS[port.poe].toLowerCase()}`}><Icon name="poe" size={11} />{port.poe}</span>
              )}
              <VlanChips {...vlans[port.id]!} />
              <span className="port-info">{port.speed ?? PORT_TYPE_LABELS[port.type]}</span>
              <Handle
                id={port.id}
                type="source"
                position={sides[port.id] === 'left' ? Position.Left : Position.Right}
                className={`port-${mediumOf(port.type)}${connected.includes(port.id) ? ' connected' : ''}`}
                title={`Drag to connect ${port.name}`}
              />
            </li>
          ))}
        </ul>
      )}
      <footer className="nodrag">
        <button type="button" onClick={(event) => { event.stopPropagation(); useApp.setState({ addPortsTo: id }); }}>
          <Icon name="plus" size={14} /> Add ports
        </button>
        <button type="button" onClick={(event) => { event.stopPropagation(); void addAddress(id); }}>
          <Icon name="plus" size={14} /> Add IP
        </button>
      </footer>
    </div>
  );
});

/** The untagged VLAN as a dot with its number, tagged VLANs as open dots. */
function VlanChips({ untagged, tagged }: PortVlans) {
  if (!untagged && tagged.length === 0) return null;
  const title = [`Untagged: ${label(untagged)}`, tagged.length > 0 && `Tagged: ${tagged.map(label).join(', ')}`].filter(Boolean).join('\n');
  return (
    <span className="vlan-chips" title={title}>
      {untagged && <><i className="swatch" style={{ background: untagged.color }} />{untagged.vid}</>}
      {tagged.slice(0, 4).map((vlan) => <i key={vlan.id} className="swatch tagged" style={{ borderColor: vlan.color }} />)}
      {tagged.length > 4 && `+${tagged.length - 4}`}
    </span>
  );
}
