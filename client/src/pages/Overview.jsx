import { Link } from 'react-router-dom';
import { downloadCsv, query, useApi } from '../api.js';
import { Bars, Columns, Meter } from '../charts.jsx';
import { day, inr, lakh, monthLong, num, pct, short, title } from '../format.js';
import { Button, Card, DateFilter, Header, Loaded, Stats, Tag, partyUrl, period, useDates } from '../ui.jsx';

const RULE = { Active: 'Up to 30 days', Slowing: '31 to 45 days', Quiet: 'Over 45 days' };

export default function Overview() {
  const { filter } = useDates();
  const state = useApi(`/overview${query(filter)}`);
  const d = state.data?.totals && state.data;
  const exportWeeks = () => downloadCsv('Sales by week', [['From', 'To', 'Sales'], ...d.weeks.map((w) => [w.from, w.to, w.sales])]);
  return (
    <>
      <Header title="Overview" sub={d && period(d)}>
        <DateFilter />
        {d && <Button onClick={exportWeeks}>Export</Button>}
        <Button primary to="/uploads">Upload report</Button>
      </Header>
      <Loaded state={state}>{(o) => <Content {...o} />}</Loaded>
    </>
  );
}

function Content({ totals: t, weeks, status, top, quiet, target, asOf }) {
  if (!t.bills) return <div className="panel message"><p>No bills in these dates.</p></div>;
  const quietGroup = status[2];
  return (
    <>
      <Stats items={[
        ['Total sales', short(t.sales), 'Including tax'], ['Bills', num(t.bills), `${inr(t.averageBill)} average bill`],
        ['Parties', num(t.parties), `${num(t.oneBill)} with only one bill`], ['Pieces sold', num(t.pieces), `${inr(t.averageRate)} average rate`],
      ]} />
      <TargetStrip {...target} />
      <div className="grid">
        <Card title="Sales by week" sub="Weeks run Monday to Sunday. The first and last can be part weeks.">
          <Columns label="Sales by week" sparse height={210} labels={weeks.map((w) => day(w.from))} format={lakh} tip={inr}
            series={[{ name: 'Sales', color: 'brand', values: weeks.map((w) => w.sales), tips: weeks.map((w) => `${day(w.from)} to ${day(w.to)}`) }]} />
        </Card>
        <Card title="Are parties still buying?" sub={`Days since last bill, counted from ${day(asOf)}`}>
          <div className="split" aria-hidden>{status.map((s) => s.parties > 0 && <i key={s.name} className={s.name.toLowerCase()} style={{ flexGrow: s.parties }} />)}</div>
          <ul className="status-list">
            {status.map((s) => <li key={s.name}><Tag status={s.name} /><span className="muted">{RULE[s.name]}</span><Link to={`/parties?status=${s.name}`}>{num(s.parties)}</Link></li>)}
          </ul>
          {quietGroup.parties > 0 && <p>Quiet parties bought {short(quietGroup.sales)} in this period, {pct(quietGroup.sales / t.sales)} of all sales.</p>}
        </Card>
        <Card title="Top parties" sub="Click a party to see its full history">
          <Bars rows={top.map((p) => ({ name: title(p.name), value: p.sales, text: short(p.sales), to: partyUrl(p.name) }))} />
        </Card>
        <Card title="Quiet parties to call" sub="Biggest repeat buyers with no bill in 45 days">
          {quiet.length === 0 && <p>None right now.</p>}
          <ul className="calls">
            {quiet.map((p) => (
              <li key={p.name}><Link to={partyUrl(p.name)}><span><b>{title(p.name)}</b><small className="muted">{title(p.place)}</small></span><span className="num"><b>{short(p.sales)}</b><small className="bad">{p.gap} days ago</small></span></Link></li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}

export function TargetStrip({ month, target, done, party }) {
  const to = `/targets?month=${month}`;
  if (!target) {
    return party ? null : <div className="panel target"><div><b>No target for {monthLong(month)}</b><span className="muted">Set one to follow your progress here.</span></div><Button to={to}>Set target</Button></div>;
  }
  return (
    <div className="panel target">
      <div><b>{monthLong(month)} target {short(target)}</b><span className="muted">{short(done)} done{done < target ? `, ${short(target - done)} to go` : ''}</span></div>
      <Meter value={done / target} label={`${pct(done / target)} of target`} />
      <strong>{pct(done / target)}</strong>
      {!party && <Button to={to}>See targets</Button>}
    </div>
  );
}
