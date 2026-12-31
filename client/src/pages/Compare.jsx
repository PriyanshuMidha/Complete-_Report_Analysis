import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { downloadCsv, query, useApi } from '../api.js';
import { Columns } from '../charts.jsx';
import { day, inr, lakh, monthLabel, num, pct, title } from '../format.js';
import { Button, Card, DateFilter, Header, Loaded, Table, Tag, partyUrl, useDates } from '../ui.jsx';

const COLORS = ['brand', 'blue', 'teal'];

export default function Compare() {
  const [params, setParams] = useSearchParams();
  const { filter } = useDates();
  const names = [...new Set(params.getAll('party'))].slice(0, 3);
  const list = useApi('/parties');
  const state = useApi(`/compare${query({ ...filter, party: names })}`);
  const setNames = (n) => setParams(n.map((x) => ['party', x]), { replace: true });
  const found = state.data?.parties ?? [];
  const missing = state.loading ? [] : names.filter((n) => !found.some((p) => p.name === n));
  // A party keeps its colour even when another one has no bills in these dates.
  const color = (n) => COLORS[names.indexOf(n)] ?? 'brand';
  const metrics = [
    ['Sales', (p) => inr(p.sales)], ['Bills', (p) => num(p.bills)], ['Pieces', (p) => num(p.pieces)], ['Average bill', (p) => inr(p.averageBill)], ['Average rate', (p) => inr(p.averageRate)],
    ['Top item', (p) => `${p.topItem.item}, ${pct(p.topItem.share)}`], ['Last bill', (p) => day(p.last)], ['Status', (p) => p.status],
  ];
  return (
    <>
      <Header title="Compare parties" sub="Up to 3 parties side by side">
        <DateFilter />
        {found.length > 0 && <Button onClick={() => downloadCsv('Compare parties', [['', ...found.map((p) => p.name)], ...metrics.map(([l, f]) => [l, ...found.map(f)])])}>Export</Button>}
      </Header>
      <Loaded state={state}>
        {() => (
          <>
            <div className="chips">
              {names.map((n) => <span className="chip" key={n}><i className={color(n)} />{title(n)}<button type="button" aria-label={`Remove ${n}`} onClick={() => setNames(names.filter((x) => x !== n))}><X size={14} /></button></span>)}
              {names.length < 3 && <Picker parties={(list.data?.rows ?? []).map((p) => p.name).filter((n) => !names.includes(n))} onPick={(n) => setNames([...names, n])} />}
            </div>
            {missing.length > 0 && <p className="muted gap-below">No bills in these dates: {missing.map(title).join(', ')}.</p>}
            {found.length > 0 ? (
              <>
                <Card title="Sales by month">
                  <Columns label="Sales by month" labels={found[0].months.map(monthLabel)} format={lakh} tip={inr} series={found.map((p) => ({ name: title(p.name), color: color(p.name), values: p.months.map((m) => m.sales) }))} />
                </Card>
                <section className="panel">
                  <Table caption="Comparison" rows={metrics} rowKey={(m) => m[0]} columns={[{ label: '', cell: (m) => m[0] },
                    ...found.map((p) => ({ label: <Link to={partyUrl(p.name)}>{title(p.name)}</Link>, num: 1, cell: (m) => (m[0] === 'Status' ? <Tag status={p.status} /> : m[1](p)) }))]} />
                </section>
              </>
            ) : names.length === 0 && <div className="panel message"><h2>Choose parties to compare</h2><p className="muted">Search for a party above to start.</p></div>}
          </>
        )}
      </Loaded>
    </>
  );
}

function Picker({ parties, onPick }) {
  const [text, setText] = useState('');
  const change = (v) => {
    setText(v);
    if (parties.includes(v)) {
      onPick(v);
      setText('');
    }
  };
  return (
    <>
      <input className="picker" list="party-names" aria-label="Add a party" placeholder="Add a party" value={text} onChange={(e) => change(e.target.value)} />
      <datalist id="party-names">{parties.map((n) => <option key={n} value={n} />)}</datalist>
    </>
  );
}
