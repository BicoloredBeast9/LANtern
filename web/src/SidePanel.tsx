import { useState } from 'react';
import { Library } from './Library.tsx';
import { SsidList, VlanList } from './Networks.tsx';

const TABS = [
  { id: 'devices', label: 'Devices', Content: Library },
  { id: 'vlans', label: 'VLANs', Content: VlanList },
  { id: 'wifi', label: 'Wi-Fi', Content: SsidList },
] as const;

export function SidePanel() {
  const [active, setActive] = useState<(typeof TABS)[number]['id']>('devices');
  const { label, Content } = TABS.find((tab) => tab.id === active)!;
  return (
    <aside className="side-panel" aria-label={label}>
      <nav className="tabs">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={tab.id === active} onClick={() => setActive(tab.id)}>{tab.label}</button>
        ))}
      </nav>
      <Content />
    </aside>
  );
}
