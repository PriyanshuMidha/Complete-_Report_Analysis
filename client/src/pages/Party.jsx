import { useEffect, useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft, X } from 'lucide-react';
import { downloadCsv, query, useApi } from '../api.js';
import { Bars, Columns } from '../charts.jsx';
import { bandLabel, day, dayYear, inr, lakh, monthLabel, monthLong, monthName, num, ordinal, pct, plural, short, title } from '../format.js';
import { Button, Card, DateFilter, Header, Loaded, Stats, Table, Tag, partyUrl, useDates } from '../ui.jsx';
import { TargetStrip } from './Overview.jsx';

const TABS = [['', 'Summary', Summary], ['pattern', 'Buying pattern', Pattern], ['items', 'Items & prices', ItemsPrices]];

export default function Party() {
  const [params, setParams] = useSearchParams();
  const { filter } = useDates();
  const name = params.get('name') ?? '';
  const state = useApi(`/party${query({ ...filter, name })}`);
  const d = state.data?.party && state.data.name === name ? state.data : null;
  const [, , Tab] = TABS.find(([k]) => k === (params.get('tab') ?? '')) ?? TABS[0];
  const open = (key) => setParams((p) => {
    const n = new URLSearchParams(p);
    if (key) n.set('bill', key);
    else n.delete('bill');
    return n;
  });
  return (
    <>
      <Link className="back" to="/parties"><ArrowLeft size={16} aria-hidden />All parties</Link>
      <Header title={title(name)} tag={d && <Tag status={d.party.status} />}
        sub={d && [title(d.party.place), d.party.gst && `GST ${d.party.gst}`, d.party.via.length > 0 && `Billed to ${d.party.via.map(title).join(', ')}`, `First bill ${dayYear(d.party.first)}`].filter(Boolean).join('  |  ')}>
        <DateFilter />
        <Button to={`/party/report${query({ name })}`}>PDF report</Button>
        <Button primary to={`/compare${query({ party: name })}`}>Compare</Button>
      </Header>
      <nav className="tabs" aria-label="Party analysis">
        {TABS.map(([k, label, T]) => <Link key={k} to={partyUrl(name, k)} aria-current={T === Tab ? 'page' : undefined}>{label}</Link>)}
      </nav>
      <Loaded state={state.data && !state.data.empty && !d ? { loading: true } : state}>{(data) => <Tab d={data} onBill={open} />}</Loaded>
      {params.get('bill') && <BillDrawer billKey={params.get('bill')} onClose={() => open(null)} />}
    </>
  );
}

const upDown = (n) => (Math.abs(n) < 0.005 ? 'the same as' : `${pct(Math.abs(n))} ${n < 0 ? 'below' : 'above'}`);
const changeText = (c) => c && `${monthLong(c.to)} was ${upDown(c.party)} ${monthLong(c.from)}. All parties together ${c.all < 0 ? 'fell' : 'rose'} ${pct(Math.abs(c.all))}.`;

function Summary({ d, onBill }) {
  const { party: p } = d;
  const rate = p.averageRate - d.allAverageRate;
  const exportBills = () => downloadCsv(`${d.name} bills`, [['Bill no.', 'Date', 'Pieces', 'Average rate', 'Before tax', 'Tax', 'Bill amount'], ...d.bills.map((b) => [b.no, b.date, b.pieces, b.averageRate, b.gross, b.tax, b.amount])]);
  return (
    <>
      <Stats items={[
        ['Sales', inr(p.sales), `${p.rank === 1 ? 'Largest party' : `${ordinal(p.rank)} of ${num(d.parties)} parties`}, ${pct(p.share, 1)} of sales`],
        ['Bills', num(p.bills), `${inr(p.averageBill)} average bill`], ['Pieces', num(p.pieces), `${num(p.pieces / p.bills)} per bill`],
        ['Average rate', inr(p.averageRate), Math.round(rate) === 0 ? 'Same as all parties' : `${inr(Math.abs(rate))} ${rate > 0 ? 'above' : 'below'} all parties`],
        ['Last bill', day(p.last), d.lastDayBills > 1 ? `${d.lastDayBills} bills that day` : p.gap === 0 ? '' : `${plural(p.gap, 'day')} before ${day(d.asOf)}`],
      ]} />
      {d.target && <TargetStrip {...d.target} party />}
      <div className="grid">
        <Card title="Sales by month" sub={changeText(d.change)}>
          <Columns label="Sales by month" labels={d.byMonth.map(monthLabel)} format={lakh} tip={inr} series={[{ name: 'Sales', color: 'brand', values: d.byMonth.map((m) => m.sales) }]} />
        </Card>
        <Card title="What they buy" sub="Sales before tax, by item">
          <Bars rows={d.items.slice(0, 8).map((i) => ({ name: i.item, value: i.value, text: short(i.value) }))} />
          <p>{d.items[0].item} is {pct(d.items[0].share)} of what they buy. {d.rates.min === d.rates.max ? `The rate was ${inr(d.rates.min)}.` : `Rates run from ${inr(d.rates.min)} to ${inr(d.rates.max)}.`}</p>
        </Card>
      </div>
      <section className="panel">
        <div className="panel-head"><h2>Bills</h2><Button onClick={exportBills}>Export</Button></div>
        <Table caption="Bills" rows={d.bills} rowKey={(b) => b.key} onRow={(b) => onBill(b.key)} columns={[
          { label: 'Bill no.', strong: 1, cell: (b) => <button type="button" className="text-link" onClick={() => onBill(b.key)}>{b.no}</button> },
          { label: 'Date', cell: (b) => dayYear(b.date) }, { label: 'Pieces', num: 1, cell: (b) => num(b.pieces) }, { label: 'Average rate', num: 1, cell: (b) => inr(b.averageRate) },
          { label: 'Before tax', num: 1, cell: (b) => inr(b.gross) }, { label: 'Tax', num: 1, cell: (b) => inr(b.tax) }, { label: 'Bill amount', num: 1, strong: 1, cell: (b) => inr(b.amount) },
        ]} />
      </section>
    </>
  );
}

function insights(d) {
  const { pattern: o, change: c } = d;
  const out = [];
  if (o.usual) {
    const times = o.latest.days / o.usual;
    if (times >= 1.5) out.push(['Orders are coming slower', `The latest gap was ${o.latest.days} days, about ${times.toFixed(times < 2.5 ? 1 : 0)} times the usual one.`]);
    else if (times <= 0.67) out.push(['Orders are coming faster', `The latest gap was ${o.latest.days} days. The usual one is ${o.usual}.`]);
    else out.push(['Ordering as usual', `The latest gap was ${o.latest.days} days, close to the usual ${o.usual}.`]);
  }
  if (c) {
    const rate = c.rateFrom && c.rateTo ? c.rateTo / c.rateFrom - 1 : 0;
    out.push([`${c.piecesTo < c.piecesFrom ? 'Fewer' : c.piecesTo > c.piecesFrom ? 'More' : 'Same number of'} pieces${c.piecesTo ? `, ${Math.abs(rate) < 0.05 ? 'similar' : rate > 0 ? 'higher' : 'lower'} price` : ''}`,
      `${plural(c.piecesFrom, 'piece')} at ${inr(c.rateFrom)} in ${monthLong(c.from)}. ${c.piecesTo ? `${num(c.piecesTo)} at ${inr(c.rateTo)}` : 'None'} in ${monthLong(c.to)}.`]);
    const [head] = [c.party < 0 ? (c.party > c.all ? 'Down, but less than others' : 'Down more than others') : c.party > c.all ? 'Doing better than others' : 'Up, but less than others'];
    out.push([head, changeText(c)]);
  }
  if (o.next) out.push(o.late ? ['Call now', `An order was due around ${day(o.next)}.`] : [`Call by ${day(o.next)}`, 'That is when the next order is due.']);
  return out;
}

function Pattern({ d }) {
  const { pattern: o } = d;
  const now = d.byMonth.at(-1);
  const facts = insights(d);
  const gaps = o.gaps.slice(-14);
  return (
    <>
      <Stats items={[
        ['Usual gap between orders', o.usual ? plural(o.usual, 'day') : 'Not known', o.usual ? `Middle of the ${o.gaps.length - 1} earlier gaps` : 'Needs at least 4 orders'],
        ['Latest gap', o.latest ? plural(o.latest.days, 'day') : 'None yet', o.latest && `${day(o.latest.since)} to ${day(o.latest.date)}`],
        ['Orders', num(o.orders), `${plural(d.party.bills, 'bill')} on ${plural(o.billDays, 'day')}`],
        ['Next order expected', o.next ? day(o.next) : 'Not known', o.next ? (o.late ? 'Late' : 'Last order plus usual gap') : `Last bill ${day(o.last)}`],
        [`${monthLong(now.month)} rank`, now.rank ? ordinal(now.rank) : 'No bills', d.byMonth.length > 1 && d.byMonth[0].rank ? `${ordinal(d.byMonth[0].rank)} in ${monthLong(d.byMonth[0].month)}` : ''],
      ]} />
      <div className="grid">
        <Card title="Days between orders" sub="Each bar is the wait before that order. Bills on back-to-back days count as one order.">
          {gaps.length ? <Columns label="Days between orders" labels={gaps.map((g) => day(g.date))} format={String} tip={(v) => plural(v, 'day')} series={[{ name: 'Gap', color: 'brand', values: gaps.map((g) => g.days), tips: gaps.map((g) => `${day(g.since)} to ${day(g.date)}`) }]} />
            : <p>Only one order so far, so there is no gap to show.</p>}
        </Card>
        <Card title="What changed" sub="Compared with their own past buying">
          {facts.length ? <ul className="facts">{facts.map(([a, b]) => <li key={a}><b>{a}</b><span className="muted">{b}</span></li>)}</ul> : <p>There are not enough orders yet to compare.</p>}
        </Card>
      </div>
      <section className="panel">
        <div className="panel-head"><h2>Month by month</h2></div>
        <Table caption="Month by month" rows={d.byMonth} rowKey={(m) => m.month} columns={[
          { label: 'Month', strong: 1, cell: (m) => monthName(m.month) + (m.startsOn ? ` (from ${day(m.startsOn)})` : m.endsOn ? ` (to ${day(m.endsOn)})` : '') },
          { label: 'Sales', num: 1, strong: 1, cell: (m) => (m.sales ? inr(m.sales) : 'None') }, { label: 'Share of all sales', num: 1, cell: (m) => pct(m.share, 1) },
          { label: 'Rank', num: 1, cell: (m) => m.rank ?? '' }, { label: 'Bills', num: 1, cell: (m) => num(m.bills) }, { label: 'Pieces', num: 1, cell: (m) => num(m.pieces) },
          { label: 'Average rate', num: 1, cell: (m) => (m.pieces ? inr(m.averageRate) : '') },
        ]} />
      </section>
    </>
  );
}

const ADVICE = { first: 'Offer this first.', next: 'Worth offering.', low: 'Lower priority.' };

function ItemsPrices({ d }) {
  const s = d.similar;
  const p = d.party;
  const high = (k) => d.bands.slice(5).reduce((t, b) => t + b[k], 0);
  const diff = high('share') - high('all');
  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>Items by month, before tax</h2></div>
        <Table caption="Items by month" rows={d.items} rowKey={(i) => i.item} columns={[
          { label: 'Item', strong: 1, cell: (i) => i.item },
          ...d.byMonth.map((m, x) => ({ label: monthLabel(m), num: 1, cell: (i) => (i.byMonth[x] ? inr(i.byMonth[x]) : 'None') })),
          { label: 'Total', num: 1, strong: 1, cell: (i) => inr(i.value) }, { label: 'Average rate', num: 1, cell: (i) => inr(i.averageRate) },
          { label: 'Last bought', num: 1, cell: (i) => day(i.last) }, { label: 'Status', num: 1, cell: (i) => <Tag status={i.status} /> },
        ]} />
      </section>
      <div className="grid">
        <Card title="Price range they buy" sub={`Share of sales by price per piece.${Math.abs(diff) >= 0.05 ? ` They buy ${diff > 0 ? 'more' : 'less'} above ₹1,500 than others do.` : ''}`}>
          <Columns label="Price range" labels={d.bands.map(bandLabel)} format={pct} tip={(v) => pct(v, 1)} series={[{ name: title(d.name), color: 'brand', values: d.bands.map((b) => b.share) }, { name: 'All parties', color: 'blue', values: d.bands.map((b) => b.all) }]} />
        </Card>
        {s && (
          <Card title="Against similar parties" sub={`Average of the ${s.count} parties closest in sales`}>
            <Table caption="Against similar parties" rowKey={(r) => r[0]} rows={[
              ['Average bill', inr(p.averageBill), inr(s.averageBill)], ['Pieces per bill', num(p.pieces / p.bills), num(s.piecesPerBill)], ['Average rate', inr(p.averageRate), inr(s.averageRate)],
              ['Bills', num(p.bills), s.billsPerParty.toFixed(1)], ['Item types', num(d.items.length), s.itemTypes.toFixed(1)],
            ]} columns={[{ label: '', cell: (r) => r[0] }, { label: 'This party', num: 1, strong: 1, cell: (r) => r[1] }, { label: 'Similar', num: 1, cell: (r) => r[2] }]} />
          </Card>
        )}
      </div>
      <Card title="What to offer next" sub="Items they have not bought in 45 days or never bought, checked against what similar parties buy now">
        {d.offers.length === 0 && <p>Nothing stands out. They are buying what similar parties buy.</p>}
        <ul className="facts offers">
          {d.offers.map((o) => (
            <li key={o.item}><b>{o.item}</b><span className="muted">{ADVICE[o.priority]} {o.last ? `They bought ${short(o.value)}, last on ${day(o.last)}.` : 'They have never bought it.'} {o.buyers} of {o.count} similar parties bought it after {day(o.after)}.</span></li>
          ))}
        </ul>
      </Card>
    </>
  );
}

function BillDrawer({ billKey, onClose }) {
  const state = useApi(`/bill${query({ key: billKey })}`);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  const exportBill = (b) => downloadCsv(`Bill ${b.no}`, [['Item', 'HSN', 'Pieces', 'Rate', 'Amount'], ...b.lines.map((l) => [l.item, l.hsn, l.qty, l.rate, l.qty * l.rate])]);
  return (
    <dialog ref={ref} className="drawer" aria-label="Bill" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}>
      <div className="drawer-body">
        <button type="button" className="close" aria-label="Close" onClick={onClose}><X size={20} /></button>
        <Loaded state={state}>
          {(b) => {
            const other = b.amount - b.gross - b.tax;
            return (
              <>
                <h1>Bill {b.no}</h1>
                <p className="muted"><button type="button" className="text-link" onClick={() => navigate(partyUrl(b.party))}>{title(b.party)}</button>, {dayYear(b.date)}</p>
                {b.via && <p className="muted">Billed to {title(b.via)}</p>}
                {b.remarks && <p className="muted">Remarks: {b.remarks}</p>}
                <Table caption="Item lines" rows={b.lines.map((l, i) => ({ ...l, i }))} rowKey={(l) => l.i} columns={[
                  { label: 'Item', strong: 1, cell: (l) => l.item }, { label: 'HSN', cell: (l) => l.hsn }, { label: 'Pieces', num: 1, cell: (l) => num(l.qty) },
                  { label: 'Rate', num: 1, cell: (l) => inr(l.rate) }, { label: 'Amount', num: 1, cell: (l) => inr(l.qty * l.rate) },
                ]} />
                <dl className="totals">
                  <div><dt>Pieces</dt><dd>{num(b.qty)}</dd></div><div><dt>Before tax</dt><dd>{inr(b.gross)}</dd></div><div><dt>GST</dt><dd>{inr(b.tax)}</dd></div>
                  {Math.abs(other) > 2 && <div><dt>{other < 0 ? 'Less' : 'Added'} on bill</dt><dd>{inr(Math.abs(other))}</dd></div>}
                  <div className="grand"><dt>Bill amount</dt><dd>{inr(b.amount)}</dd></div>
                </dl>
                <Button onClick={() => exportBill(b)}>Export bill</Button>
              </>
            );
          }}
        </Loaded>
      </div>
    </dialog>
  );
}
