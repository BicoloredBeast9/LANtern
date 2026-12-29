import type { DragEvent } from 'react';

/** Kinds of items that can be dragged from the side panel onto the canvas. */
export type DragKind = 'template' | 'vlan' | 'subnet' | 'ssid';
const KINDS: DragKind[] = ['template', 'vlan', 'subnet', 'ssid'];

// During a drag the browser only reveals the type, not the data, so the kind is part of the type.
const mimeOf = (kind: DragKind) => `application/x-network-${kind}`;

export function draggable(kind: DragKind, id: string) {
  return {
    draggable: true,
    onDragStart: (event: DragEvent) => {
      event.dataTransfer.setData(mimeOf(kind), id);
      event.dataTransfer.effectAllowed = 'copy';
    },
  };
}

export function dragKind(event: DragEvent): DragKind | undefined {
  return KINDS.find((kind) => event.dataTransfer.types.includes(mimeOf(kind)));
}

export function dragId(event: DragEvent, kind: DragKind): string {
  return event.dataTransfer.getData(mimeOf(kind));
}

/** The canvas element that would receive the dragged item. */
export function dropTarget(event: DragEvent, kind: DragKind): Element | null {
  const target = event.target as Element;
  if (kind === 'template') return null;
  const port = kind === 'vlan' ? target.closest('.device li') : null;
  return port ?? target.closest('.react-flow__node-device') ?? (kind === 'subnet' ? null : target.closest('.react-flow__edge'));
}

let highlighted: Element | null = null;

export function highlight(element: Element | null) {
  if (highlighted === element) return;
  highlighted?.removeAttribute('data-drop');
  element?.setAttribute('data-drop', '');
  highlighted = element;
}
