import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { downloadCsv, query, useApi } from '../api.js';
import { day, inr, num, pct, title } from '../format.js';
import { Button, DateFilter, Header, Loaded, Table, Tag, STATUS_RULE, partyUrl, useDates } from '../ui.jsx';

const PAGE = 20;
const SALES = [['', 'Any sales'], ['500000-', '₹5 lakh and above'], ['200000-500000', '₹2 lakh to ₹5 lakh'], ['50000-200000', '₹50,000 to ₹2 lakh'], ['-50000', 'Under ₹50,000']];

export default function Parties() {
  const { filter } = useDates();
  const [params, setParams] = useSearchParams();
  const [picked, setPicked] = useState([]);
  const navigate = useNavigate();
  const get = (k) => params.get(k) ?? '';
  const set = (k, v) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (v) n.set(k, v);
    else n.delete(k);
    if (k !== 'page') n.delete('page');
    return n;
  }, { replace: k !== 'page' });
  const [min, max] = get('sales').split('-');
  const state = useApi(`/parties${query({ ...filter, q: get('q'), place: get('place'), status: get('status'), min, max })}`);
  const rows = state.data?.rows ?? [];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(pages, Math.max(1, Number(get('page')) || 1));
  const toggle = (name) => setPicked((p) => (p.includes(name) ? p.filter((x) => x !== name) : [...p, name]));
  const columns = [
    { label: <span className="hidden">Select to compare</span>, cell: (p) => <label className="check"><input type="checkbox" checked={picked.includes(p.name)} disabled={!picked.includes(p.name) && picked.length >= 3} onChange={() => toggle(p.name)} /><span className="hidden">Compare {p.name}</span></label> },
    { label: 'Party', strong: 1, cell: (p) => <><Link to={partyUrl(p.name)}>{title(p.name)}</Link>{p.via.length > 0 && <small className="via">Billed to {p.via.map(title).join(', ')}</small>}</> },
    { label: 'Place', cell: (p) => title(p.place) },
    { label: 'Bills', num: 1, cell: (p) => num(p.bills) },
    { label: 'Pieces', num: 1, cell: (p) => num(p.pieces) },
    { label: 'Average bill', num: 1, cell: (p) => inr(p.averageBill) },
    { label: 'Sales', num: 1, strong: 1, cell: (p) => inr(p.sales) },
    { label: 'Share', num: 1, cell: (p) => pct(p.share, 1) },
    { label: 'Last bill', num: 1, cell: (p) => day(p.last) },
    { label: 'Status', num: 1, cell: (p) => <Tag status={p.status} /> },
  ];
  const exportRows = () => downloadCsv('Parties', [
    ['Party', 'Place', 'GST number', 'Billed to', 'Bills', 'Pieces', 'Average bill', 'Sales', 'Last bill', 'Days since last bill', 'Status'],
    ...rows.map((p) => [p.name, p.place, p.gst, p.via.join(', '), p.bills, p.pieces, p.averageBill, p.sales, p.last, p.gap, p.status]),
  ]);
  return (
    <>
      <Header title="Parties" sub={state.data?.rows && `${rows.length === state.data.total ? '' : `${num(rows.length)} of `}${num(state.data.total)} parties, highest sales first`}>
        {rows.length > 0 && <Button onClick={exportRows}>Export</Button>}
        <Button primary disabled={picked.length < 2} onClick={() => navigate(`/compare${query({ party: picked })}`)}>{picked.length ? `Compare ${picked.length} selected` : 'Compare parties'}</Button>
      </Header>
      <Loaded state={state}>
        {(d) => (
          <>
            <div className="status-tabs" role="group" aria-label="Status">
              {['', 'Active', 'Slowing', 'Quiet'].map((s) => (
                <button key={s} type="button" className={s.toLowerCase()} aria-pressed={get('status') === s} title={s ? STATUS_RULE[s] : undefined} onClick={() => set('status', s)}>
                  {s || 'All'}<b>{num(d.counts[s || 'All'])}</b>
                </button>
              ))}
              {get('status') && <span className="muted">Last bill {STATUS_RULE[get('status')]?.toLowerCase()} ago</span>}
            </div>
            <div className="filters">
              <label className="search"><Search size={16} aria-hidden /><span className="hidden">Search</span><input type="search" placeholder="Search party, place or GST number" value={get('q')} onChange={(e) => set('q', e.target.value)} /></label>
              <DateFilter />
              <select aria-label="Place" value={get('place')} onChange={(e) => set('place', e.target.value)}><option value="">All places</option>{d.places.map((p) => <option key={p} value={p}>{title(p)}</option>)}</select>
              <select aria-label="Sales" value={get('sales')} onChange={(e) => set('sales', e.target.value)}>{SALES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
            </div>
            <section className="panel">
              {rows.length === 0 ? <div className="message"><p>No parties match. Try a different search or filter.</p></div>
                : <Table caption="Parties" columns={columns} rows={rows.slice((page - 1) * PAGE, page * PAGE)} rowKey={(p) => p.name} onRow={(p) => navigate(partyUrl(p.name))} />}
              {rows.length > PAGE && (
                <div className="pager"><span className="muted">{(page - 1) * PAGE + 1} to {Math.min(page * PAGE, rows.length)} of {num(rows.length)}</span>
                  <div className="actions"><Button disabled={page <= 1} onClick={() => set('page', String(page - 1))}>Previous</Button><Button disabled={page >= pages} onClick={() => set('page', String(page + 1))}>Next</Button></div>
                </div>
              )}
            </section>
          </>
        )}
      </Loaded>
    </>
  );
}
