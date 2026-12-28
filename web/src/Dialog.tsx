import { useEffect, useRef, type ReactNode } from 'react';

export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title} className={wide ? 'wide' : undefined}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}
