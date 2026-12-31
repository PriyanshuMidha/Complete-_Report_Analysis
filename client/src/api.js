import { useCallback, useEffect, useState } from 'react';

export async function api(path, { method = 'GET', body, form } = {}) {
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: form ?? (body && JSON.stringify(body)) });
  } catch {
    throw new Error('Cannot reach the server. Check that it is running.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !['/login', '/me'].includes(path)) window.dispatchEvent(new Event('signed-out'));
  if (!res.ok) throw new Error(data.error ?? 'Something went wrong. Try again.');
  return data;
}

/** Loads a path and reloads when it changes. Old data stays on screen while new data loads. */
export function useApi(path) {
  const [state, setState] = useState({ loading: true });
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (!path) return undefined;
    let current = true;
    setState((s) => ({ ...s, loading: true }));
    api(path).then(
      (data) => current && setState({ data, loading: false }),
      (e) => current && setState({ error: e.message, loading: false }),
    );
    return () => {
      current = false;
    };
  }, [path, turn]);
  return { ...state, reload: useCallback(() => setTurn((t) => t + 1), []) };
}

export const query = (params) => {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) for (const x of [v].flat()) if (x !== undefined && x !== null && x !== '') q.append(k, x);
  const s = q.toString();
  return s ? `?${s}` : '';
};

/** Downloads rows as a CSV that Excel opens correctly. Text that looks like a formula is made safe. */
export function downloadCsv(name, rows) {
  const cell = (v) => {
    const s = typeof v === 'number' ? String(Math.round(v * 100) / 100) : String(v ?? '').replace(/^([=+\-@\t\r])/, "'$1");
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const url = URL.createObjectURL(new Blob([`\ufeff${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`], { type: 'text/csv' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  a.click();
  URL.revokeObjectURL(url);
}
