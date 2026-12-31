import { createContext, useContext, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApi } from './api.js';
import { addMonths, dayYear, monthEnd, monthName } from './format.js';

export const Button = ({ primary, to, ...p }) => {
  const className = `button${primary ? ' primary' : ''}`;
  return to ? <Link className={className} to={to} {...p} /> : <button type="button" className={className} {...p} />;
};
export const STATUS_RULE = { Active: 'Up to 30 days', Slowing: '31 to 45 days', Quiet: 'Over 45 days' };
export const Tag = ({ status }) => <span className={`tag ${status.toLowerCase()}`}>{status}</span>;

export const Header = ({ title, sub, tag, children }) => (
  <header className="page-head">
    <div>
      <h1>{title}{tag}</h1>
      {sub && <p className="muted">{sub}</p>}
    </div>
    <div className="actions">{children}</div>
  </header>
);
export const Stats = ({ items }) => (
  <dl className="panel stats">
    {items.map(([label, value, note]) => (
      <div key={label}><dt>{label}</dt><dd>{value}</dd>{note && <dd className="note">{note}</dd>}</div>
    ))}
  </dl>
);
export const Card = ({ title, sub, className = '', children }) => (
  <section className={`panel card ${className}`}>
    <h2>{title}</h2>
    {sub && <p className="muted">{sub}</p>}
    <div className="card-body">{children}</div>
  </section>
);

/** columns: { label, num, strong, cell(row) } */
export function Table({ columns, rows, rowKey, onRow, caption }) {
  return (
    <div className="scroll">
      <table>
        {caption && <caption className="hidden">{caption}</caption>}
        <thead><tr>{columns.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{c.label}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={rowKey(r)} className={onRow ? 'link' : ''} onClick={onRow && ((e) => !e.target.closest('a,button,input,label') && onRow(r))}>
              {columns.map((c, i) => <td key={i} className={`${c.num ? 'num' : ''}${c.strong ? ' strong' : ''}`}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Loaded({ state, children }) {
  if (state.error) return <div className="panel message" role="alert"><p>{state.error}</p><Button onClick={state.reload}>Try again</Button></div>;
  if (!state.data) return <p className="muted loading">Loading…</p>;
  if (state.data.empty) {
    return (
      <div className="panel message">
        <h2>No sales data yet</h2>
        <p className="muted">Upload your sale report to see your analysis.</p>
        <Button primary to="/uploads">Upload report</Button>
      </div>
    );
  }
  return <div className={state.loading ? 'stale' : ''}>{children(state.data)}</div>;
}

const Dates = createContext(null);
export function DatesProvider({ children }) {
  const range = useApi('/range');
  const [filter, setFilter] = useState(() => JSON.parse(sessionStorage.getItem('dates') ?? '{}'));
  const save = (f) => {
    sessionStorage.setItem('dates', JSON.stringify(f));
    setFilter(f);
  };
  return <Dates.Provider value={{ range: range.data?.from ? range.data : null, reloadRange: range.reload, filter, setFilter: save }}>{children}</Dates.Provider>;
}
export const useDates = () => useContext(Dates);

export const monthsIn = ({ from, to }) => {
  const out = [];
  for (let m = to.slice(0, 7); m >= from.slice(0, 7); m = addMonths(m, -1)) out.push(m);
  return out;
};

export function DateFilter() {
  const { range, filter, setFilter } = useDates();
  const [custom, setCustom] = useState(false);
  if (!range) return null;
  const month = filter.from && filter.from.endsWith('-01') && filter.to === monthEnd(filter.from.slice(0, 7)) ? filter.from.slice(0, 7) : null;
  const value = custom ? 'custom' : month ?? (filter.from || filter.to ? 'custom' : '');
  const pick = (v) => {
    setCustom(v === 'custom');
    if (v === 'custom') setFilter({ from: filter.from ?? range.from, to: filter.to ?? range.to });
    else setFilter(v ? { from: `${v}-01`, to: monthEnd(v) } : {});
  };
  return (
    <div className="dates">
      <select aria-label="Dates" value={value} onChange={(e) => pick(e.target.value)}>
        <option value="">All dates</option>
        {monthsIn(range).map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
        <option value="custom">Choose dates</option>
      </select>
      {value === 'custom' && ['from', 'to'].map((k) => (
        <input key={k} type="date" aria-label={k === 'from' ? 'From' : 'To'} value={filter[k] ?? ''} min={k === 'to' ? filter.from : range.from} max={k === 'from' ? filter.to : range.to}
          onChange={(e) => e.target.value && setFilter({ ...filter, [k]: e.target.value })} />
      ))}
    </div>
  );
}

export const partyUrl = (name, tab) => `/party?${new URLSearchParams({ name, ...(tab && { tab }) })}`;
export const period = (d) => `${dayYear(d.from)} to ${dayYear(d.asOf)}`;
