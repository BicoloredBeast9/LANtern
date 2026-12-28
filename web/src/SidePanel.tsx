import { SubnetList } from './IpPanel.tsx';
import { Library } from './Library.tsx';
import { SsidList, VlanList } from './Networks.tsx';
import { useApp } from './store.ts';

const TABS = [
  { id: 'devices', label: 'Devices', Content: Library },
  { id: 'vlans', label: 'VLANs', Content: VlanList },
  { id: 'wifi', label: 'Wi-Fi', Content: SsidList },
  { id: 'ip', label: 'IP', Content: SubnetList },
] as const;

export function SidePanel() {
  const active = useApp((state) => state.panel);
  const { label, Content } = TABS.find((tab) => tab.id === active)!;
  return (
    <aside className="side-panel" aria-label={label}>
      <nav className="tabs">
        {TABS.map((tab) => (
          <button key={tab.id} type="button" aria-pressed={tab.id === active} onClick={() => useApp.setState({ panel: tab.id })}>{tab.label}</button>
        ))}
      </nav>
      <Content />
    </aside>
  );
}
