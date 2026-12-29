import { useState } from 'react';
import { Icon } from './icons.tsx';

type Theme = 'auto' | 'light' | 'dark';
const LABELS: Record<Theme, string> = { auto: 'automatic', light: 'light', dark: 'dark' };

// index.html applies the saved theme before the first paint and uses the same key.
const KEY = 'theme';

function savedTheme(): Theme {
  try {
    const value = localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : 'auto';
  } catch {
    return 'auto';
  }
}

export function ThemeButton() {
  const [theme, setTheme] = useState(savedTheme);

  function next() {
    // From automatic, start with the theme that is not visible now, so the first click always changes something.
    const first: Theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'light' : 'dark';
    const order: Theme[] = ['auto', first, first === 'light' ? 'dark' : 'light'];
    const value = order[(order.indexOf(theme) + 1) % order.length]!;
    setTheme(value);
    if (value === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = value;
    try {
      if (value === 'auto') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, value);
    } catch {
      // The browser blocks storage: the choice lasts until the page is reloaded.
    }
  }

  const label = `Theme: ${LABELS[theme]}`;
  return <button type="button" className="icon-button" onClick={next} title={label} aria-label={label}><Icon name={theme} /></button>;
}
