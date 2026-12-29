import { Handle, Position, useUpdateNodeInternals, type NodeProps } from '@xyflow/react';
import { memo, useEffect, useRef } from 'react';
import { isPublisher, isService, isSoftware, mediumOf } from '../../shared/rules.ts';
import { label, type PortVlans } from '../../shared/vlans.ts';
import { ACCESS_LABELS, DEVICE_TYPE_LABELS, Icon, POE_LABELS, PORT_TYPE_LABELS } from './icons.tsx';
import { InternetNode } from './InternetNode.tsx';
import { PublishHandles } from './PublishHandles.tsx';
import { selectDevice, useApp, type DeviceNode as DeviceNodeType } from './store.ts';
import { TunnelNode } from './TunnelNode.tsx';

export const DeviceNode = memo(function DeviceNode({ id, data }: NodeProps<DeviceNodeType>) {
  const { device, ports, sides, connected, vlans, addresses, problems, foundPorts, hosted } = data;
  const openPortId = useApp((state) => state.openPortId);
  const showSoftware = useApp((state) => state.showSoftware);

  // Moving a connection point does not resize the tile, so React Flow has to be told. Not on mount:
  // that would make the initial fitView run before all tiles are measured.
  const updateNodeInternals = useUpdateNodeInternals();
  const layout = ports.map((port) => `${port.id}:${sides[port.id]}`).join() + device.type;
  const knownLayout = useRef(layout);
  useEffect(() => {
    if (knownLayout.current === layout) return;
    knownLayout.current = layout;
    updateNodeInternals(id);
  }, [id, layout, updateNodeInternals]);

  if (device.type === 'internet') return <InternetNode {...data} />;
  if (device.type === 'tunnel') return <TunnelNode {...data} />;

  return (
    <div className={isSoftware(device.type) ? `device software ${device.type}` : 'device'}>
      {isPublisher(device.type) && <PublishHandles id={id} corner={isSoftware(device.type)} />}
      {/* The ends of the "runs on" lines. Dragging from one to the other says what runs on what. */}
      {isSoftware(device.type) && <Handle id={`guest-${id}`} type="target" position={Position.Top} className="host-handle" isConnectable={showSoftware} title="Drag to what this runs on" />}
      {!isPublisher(device.type) && <Handle id={`host-${id}`} type="source" position={Position.Bottom} className="host-handle" isConnectable={showSoftware} title="Drag to what runs on this" />}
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
      {hosted && <p className="hosted">{hosted}</p>}
      {isService(device.type) && (device.domain || device.servicePort || device.access) && (
        <p className="access">
          {device.domain && <span className="domain" title={device.domain}>{device.domain}</span>}
          {device.servicePort && <span>:{device.servicePort}</span>}
          {device.access && <span className={`badge ${device.access}`}>{ACCESS_LABELS[device.access]}</span>}
        </p>
      )}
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
