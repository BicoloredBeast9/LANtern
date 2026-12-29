import { SubnetList } from './IpPanel.tsx';
import { Library, SoftwareLibrary } from './Library.tsx';
import { SsidList, VlanList } from './Networks.tsx';
import { useApp, type Panel } from './store.ts';

interface Tab {
  id: Panel;
  label: string;
  Content: () => React.JSX.Element;
}

/** What can be placed on the canvas. */
const CANVAS_TABS: Tab[] = [
  { id: 'devices', label: 'Devices', Content: Library },
  { id: 'software', label: 'Software', Content: SoftwareLibrary },
];

const NETWORK_TABS: Tab[] = [
  { id: 'vlans', label: 'VLANs', Content: VlanList },
  { id: 'wifi', label: 'Wi-Fi', Content: SsidList },
  { id: 'ip', label: 'IP', Content: SubnetList },
];

const onCanvasTab = (panel: Panel) => CANVAS_TABS.some((tab) => tab.id === panel);

/** The main choice in the top bar. It decides what the side panel shows; the canvas stays in view. */
export function MainNav() {
  const active = useApp((state) => state.panel);
  const canvas = onCanvasTab(active);
  return (
    <nav className="main-nav" aria-label="Main">
      <button type="button" aria-pressed={canvas} onClick={() => { if (!canvas) useApp.setState({ panel: 'devices' }); }}>Canvas</button>
      {NETWORK_TABS.map((tab) => (
        <button key={tab.id} type="button" aria-pressed={tab.id === active} onClick={() => useApp.setState({ panel: tab.id })}>{tab.label}</button>
      ))}
    </nav>
  );
}

export function SidePanel() {
  const active = useApp((state) => state.panel);
  const { label, Content } = [...CANVAS_TABS, ...NETWORK_TABS].find((tab) => tab.id === active)!;
  return (
    <aside className="side-panel" aria-label={label}>
      {onCanvasTab(active) && (
        <nav className="tabs">
          {CANVAS_TABS.map((tab) => (
            <button key={tab.id} type="button" aria-pressed={tab.id === active} onClick={() => useApp.setState({ panel: tab.id })}>{tab.label}</button>
          ))}
        </nav>
      )}
      <Content />
    </aside>
  );
}
