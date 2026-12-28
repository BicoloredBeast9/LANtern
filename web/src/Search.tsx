import { useReactFlow } from '@xyflow/react';
import { useState } from 'react';
import type { SearchHit } from '../../shared/search.ts';
import { Icon } from './icons.tsx';
import { selectDevice, setSearch, useApp } from './store.ts';

export function Search() {
  const search = useApp((state) => state.search);
  const hits = useApp((state) => state.searchHits);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(-1);
  const { fitView } = useReactFlow();

  function change(text: string) {
    setSearch(text);
    setCurrent(-1);
    setOpen(true);
  }

  function show(hit: SearchHit) {
    selectDevice(hit.deviceId, hit.portIds[0] ?? null);
    void fitView({ nodes: [{ id: hit.deviceId }], maxZoom: 1, padding: '80px', duration: 300 });
  }

  return (
    <search className="search" onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') return;
        change('');
        setOpen(false);
      }}>
      <Icon name="search" size={16} />
      <input
        id="search"
        type="text"
        value={search}
        placeholder="Name, IP or MAC"
        aria-label="Search devices (Ctrl+K)"
        title="Search devices (Ctrl+K)"
        autoComplete="off"
        spellCheck={false}
        onFocus={() => setOpen(true)}
        onChange={(event) => change(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || hits.length === 0) return;
          const next = (current + (event.shiftKey ? hits.length - 1 : 1)) % hits.length;
          setCurrent(next);
          show(hits[next]!);
        }}
      />
      {search && <button type="button" className="icon-button" onClick={() => change('')} aria-label="Clear search"><Icon name="close" size={14} /></button>}
      {open && search.trim() && (
        <div className="search-results">
          <p role="status">{hits.length === 0 ? 'No devices found' : `${hits.length} ${hits.length === 1 ? 'device' : 'devices'} found`}</p>
          <ul>
            {hits.map((hit, index) => (
              <li key={hit.deviceId}>
                <button type="button" className={index === current ? 'current' : undefined} onClick={() => { setCurrent(index); setOpen(false); show(hit); }}>
                  {hit.name}
                  {hit.matches.map((match) => <small key={match}>{match}</small>)}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </search>
  );
}
