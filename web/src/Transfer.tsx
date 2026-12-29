import { useReactFlow } from '@xyflow/react';
import { useRef, useState } from 'react';
import type { NetworkData } from '../../shared/model.ts';
import { parseExport } from '../../shared/transfer.ts';
import { Dialog } from './Dialog.tsx';
import { Icon } from './icons.tsx';
import { importData, useApp } from './store.ts';

export function Transfer() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<{ name: string; data: NetworkData } | null>(null);

  async function read(selected: File) {
    try {
      let json: unknown;
      try {
        json = JSON.parse(await selected.text());
      } catch {
        throw new Error(`${selected.name} is not a JSON file.`);
      }
      setFile({ name: selected.name, data: parseExport(json) });
      useApp.setState({ error: null });
    } catch (error) {
      useApp.setState({ error: (error as Error).message });
    }
  }

  return (
    <div className="transfer">
      <a className="button" href="/api/export" download title="Save all data as a JSON file"><Icon name="export" size={16} /> <span>Export</span></a>
      <button type="button" onClick={() => input.current!.click()} title="Replace all data with an exported file"><Icon name="import" size={16} /> <span>Import</span></button>
      <input ref={input} type="file" accept=".json,application/json" hidden aria-label="Import file" onChange={(event) => {
        const selected = event.target.files?.[0];
        event.target.value = '';
        if (selected) void read(selected);
      }} />
      {file && <ImportDialog {...file} onClose={() => setFile(null)} />}
    </div>
  );
}

function summary({ devices, zones, links, vlans, ssids, subnets, ipAssignments }: NetworkData): string {
  const count = (rows: unknown[], one: string, many: string) => `${rows.length} ${rows.length === 1 ? one : many}`;
  return [
    count(devices, 'device', 'devices'), count(links, 'connection', 'connections'), count(vlans, 'VLAN', 'VLANs'),
    count(zones, 'zone', 'zones'),
    count(ssids, 'SSID', 'SSIDs'), count(subnets, 'subnet', 'subnets'), count(ipAssignments, 'IP address', 'IP addresses'),
  ].join(', ');
}

function ImportDialog({ name, data, onClose }: { name: string; data: NetworkData; onClose: () => void }) {
  const current = useApp((state) => state.data)!;
  const [busy, setBusy] = useState(false);
  const [backup, setBackup] = useState<string | null>(null);
  const { fitView } = useReactFlow();

  async function run() {
    setBusy(true);
    const result = await importData(data);
    if (!result) return onClose();
    setBackup(result);
  }

  if (backup) {
    // Not right after the import: the new tiles have to be measured first.
    const finish = () => {
      onClose();
      void fitView({ maxZoom: 1, padding: 0.15 });
    };
    return (
      <Dialog title="Import finished" onClose={finish}>
        <p>{name} was imported. The replaced data is in this backup on the server:</p>
        <p><code>{backup}</code></p>
        <div className="actions"><button type="button" className="primary" autoFocus onClick={finish}>Close</button></div>
      </Dialog>
    );
  }
  return (
    <Dialog title={`Replace everything with ${name}?`} onClose={onClose}>
      <dl className="compare">
        <dt>Now</dt><dd>{summary(current)}</dd>
        <dt>In the file</dt><dd>{summary(data)}</dd>
      </dl>
      <p>All current data is replaced. The app makes a backup first, but Undo cannot revert an import.</p>
      <div className="actions">
        <button type="button" autoFocus onClick={onClose}>Cancel</button>
        <button type="button" className="danger solid" disabled={busy} onClick={() => void run()}>Replace</button>
      </div>
    </Dialog>
  );
}
