import '@xyflow/react/style.css';
import { ReactFlowProvider } from '@xyflow/react';
import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { AssignVlanDialog } from './AssignVlanDialog.tsx';
import { Canvas } from './Canvas.tsx';
import { AddPortsDialog, ConfirmDialog, WarningsDialog } from './dialogs.tsx';
import { Icon, Logo } from './icons.tsx';
import { Inspector } from './Inspector.tsx';
import { Search } from './Search.tsx';
import { MainNav, SidePanel } from './SidePanel.tsx';
import { load, redo, refresh, requestDelete, undo, useApp } from './store.ts';
import { ThemeButton } from './ThemeButton.tsx';
import { Transfer } from './Transfer.tsx';
import './styles.css';

function handleShortcut(event: KeyboardEvent) {
  const target = event.target as Element;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
    event.preventDefault();
    document.querySelector<HTMLInputElement>('#search')?.select();
    return;
  }
  if (target.closest('input, textarea, select, [contenteditable]') || document.querySelector('dialog[open]')) return;
  const key = event.key.toLowerCase();
  if (event.ctrlKey || event.metaKey) {
    if (key === 'z') void (event.shiftKey ? redo() : undo());
    else if (key === 'y') void redo();
    else return;
    event.preventDefault();
  } else if ((key === 'delete' || key === 'backspace') && !target.closest('.inspector, .side-panel, .topbar')) {
    const { nodes, zoneNodes, edges } = useApp.getState();
    requestDelete({
      devices: nodes.filter((node) => node.selected).map((node) => node.id),
      zones: zoneNodes.filter((node) => node.selected).map((node) => node.id),
      links: edges.filter((edge) => edge.selected).map((edge) => edge.id),
    });
  }
}

function Toolbar() {
  const canUndo = useApp((state) => state.undoStack.length > 0);
  const canRedo = useApp((state) => state.redoStack.length > 0);
  const warnings = useApp((state) => state.warnings.length);
  const [showWarnings, setShowWarnings] = useState(false);
  return (
    <header className="topbar">
      <h1><Logo />Netsteading</h1>
      <MainNav />
      <button type="button" className="icon-button" onClick={() => void undo()} disabled={!canUndo} title="Undo (Ctrl+Z)" aria-label="Undo"><Icon name="undo" /></button>
      <button type="button" className="icon-button" onClick={() => void redo()} disabled={!canRedo} title="Redo (Ctrl+Y)" aria-label="Redo"><Icon name="redo" /></button>
      {warnings > 0 && (
        <button type="button" className="warning-button" onClick={() => setShowWarnings(true)}>
          <Icon name="warning" size={16} /> {warnings} {warnings === 1 ? 'warning' : 'warnings'}
        </button>
      )}
      <Search />
      <Transfer />
      <ThemeButton />
      {showWarnings && <WarningsDialog onClose={() => setShowWarnings(false)} />}
    </header>
  );
}

function ErrorMessage() {
  const error = useApp((state) => state.error);
  const dismiss = () => useApp.setState({ error: null });
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(dismiss, 8000);
    return () => clearTimeout(timer);
  }, [error]);
  return (
    <div className="toast-area" role="alert">
      {error && (
        <div className="toast">
          <span>{error}</span>
          <button type="button" className="icon-button" onClick={dismiss} aria-label="Dismiss"><Icon name="close" size={16} /></button>
        </div>
      )}
    </div>
  );
}

function App() {
  const loaded = useApp((state) => state.data !== null);
  const loadError = useApp((state) => state.loadError);
  const isEmpty = useApp((state) => state.data?.devices.every((device) => device.type === 'internet') && state.data.zones.length === 0);

  useEffect(() => {
    void load();
    window.addEventListener('keydown', handleShortcut);
    window.addEventListener('focus', refresh);
    return () => {
      window.removeEventListener('keydown', handleShortcut);
      window.removeEventListener('focus', refresh);
    };
  }, []);

  if (!loaded) {
    return (
      <main className="loading">
        {loadError ? (
          <>
            <p>{loadError}</p>
            <button type="button" className="primary" onClick={() => void load()}>Try again</button>
          </>
        ) : <p>Loading…</p>}
      </main>
    );
  }
  return (
    <ReactFlowProvider>
      <div className="app">
        <Toolbar />
        <SidePanel />
        <main className="canvas">
          <Canvas />
          {isEmpty && <p className="empty">Your canvas is empty. Pick a device from the list on the left to start.</p>}
          <ErrorMessage />
        </main>
        <Inspector />
      </div>
      <AddPortsDialog />
      <ConfirmDialog />
      <AssignVlanDialog />
    </ReactFlowProvider>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
