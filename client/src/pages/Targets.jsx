import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { Columns, Meter } from '../charts.jsx';
import { addMonths, inr, lakh, monthLong, monthName, num, pct, short, title } from '../format.js';
import { Button, Card, Header, Loaded, Stats, Table, monthsIn, partyUrl, useDates } from '../ui.jsx';

const toNumber = (s) => Number(String(s ?? '').replace(/[,\s₹]/g, '') || 0);

export default function Targets() {
  const { range } = useDates();
  const [params, setParams] = useSearchParams();
  const month = params.get('month') ?? range?.to.slice(0, 7);
  const state = useApi(month ? `/targets?month=${month}` : '/targets');
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => setDraft(null), [month]);
  const d = state.data?.month === month ? state.data : null;
  const months = range ? [addMonths(range.to.slice(0, 7), 1), ...monthsIn(range)] : [];

  const edit = () => setDraft({ total: d.total || '', parties: Object.fromEntries(d.parties.filter((p) => p.target).map((p) => [p.name, p.target])) });
  const suggest = () => setDraft((x) => ({ total: toNumber(x.total) || d.suggestedTotal, parties: Object.fromEntries(d.parties.map((p) => [p.name, toNumber(x.parties[p.name]) || p.suggested || ''])) }));
  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api('/targets', { method: 'PUT', body: { month, total: toNumber(draft.total), parties: Object.fromEntries(Object.entries(draft.parties).map(([k, v]) => [k, toNumber(v)])) } });
      setDraft(null);
      state.reload();
    } catch (err) {
      setError(err.message);
    }
  };
  return (
    <>
      <Header title="Targets" sub={month && monthName(month)}>
        {range && <select aria-label="Month" value={month} onChange={(e) => setParams({ month: e.target.value })}>{months.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}</select>}
        {d && !draft && <Button primary onClick={edit}>{d.total ? 'Edit targets' : 'Set targets'}</Button>}
      </Header>
      <Loaded state={state.data && !state.data.empty && !d ? { loading: true } : state}>
        {(t) => (draft ? <Editor t={t} draft={draft} setDraft={setDraft} suggest={suggest} save={save} error={error} cancel={() => setDraft(null)} /> : <Progress t={t} onSet={edit} />)}
      </Loaded>
    </>
  );
}

function Progress({ t, onSet }) {
  const parties = t.parties.filter((p) => p.target);
  const past = t.past.filter((m) => m.total);
  if (!t.total && !parties.length) {
    return <div className="panel message"><h2>No target for {monthName(t.month)}</h2><p className="muted">Sales in this month: {inr(t.done)}. Set a target to follow your progress.</p><Button primary onClick={onSet}>Set targets</Button></div>;
  }
  const needed = t.ended ? t.total : (t.total * t.upTo) / t.days;
  const behind = needed - t.done;
  return (
    <>
      {t.total > 0 && (
        <>
          <Stats items={[
            ['Target', short(t.total), 'Sales including tax'], ['Done', short(t.done), `${pct(t.done / t.total)} of target`],
            t.done >= t.total ? ['Above target by', short(t.done - t.total), 'Target met'] : [t.ended ? 'Short by' : 'Still to go', short(t.total - t.done), t.ended ? 'Month has ended' : `${t.days - t.upTo} days left`],
            t.ended ? ['Result', t.done >= t.total ? 'Met' : 'Not met', monthName(t.month)] : ['Pace', t.upTo === 0 ? 'Not started' : behind > 0 ? 'Behind' : 'Ahead', t.upTo === 0 ? 'No bills uploaded yet' : `By ${short(Math.abs(behind))} on day ${t.upTo}`],
          ]} />
          <div className="grid">
            <Card title={`${monthLong(t.month)}, day by day`} sub="Running total of sales against the target">
              <Columns label="Running total against target" labels={t.pace.map((p) => `${p.day} ${monthLong(t.month).slice(0, 3)}`)} format={lakh} tip={inr} series={[{ name: 'Sales so far', color: 'brand', values: t.pace.map((p) => p.done) }, { name: 'Needed by this day', color: 'blue', values: t.pace.map((p) => p.needed) }]} />
            </Card>
            <Card title="Recent months" sub="Sales against target">
              <ul className="months">{past.map((m) => <li key={m.month}><b>{monthLong(m.month)}</b><span className="muted">{short(m.done)} of {short(m.total)}</span><Meter value={m.done / m.total} label={pct(m.done / m.total)} /><b className="num">{pct(m.done / m.total)}</b></li>)}</ul>
            </Card>
          </div>
        </>
      )}
      <section className="panel">
        <div className="panel-head"><h2>Party targets</h2></div>
        {parties.length === 0 ? <div className="message"><p>No party targets for this month.</p><Button onClick={onSet}>Add party targets</Button></div> : (
          <Table caption="Party targets" rows={parties} rowKey={(p) => p.name} columns={[
            { label: 'Party', strong: 1, cell: (p) => <Link to={partyUrl(p.name)}>{title(p.name)}</Link> }, { label: 'Target', num: 1, cell: (p) => inr(p.target) }, { label: 'Done', num: 1, strong: 1, cell: (p) => inr(p.done) },
            { label: 'Progress', cell: (p) => <Meter value={p.done / p.target} label={pct(p.done / p.target)} /> }, { label: '', num: 1, cell: (p) => pct(p.done / p.target) },
            { label: 'Result', num: 1, cell: (p) => (p.done >= p.target ? <b className="good">Target met</b> : p.done === 0 ? <b className="bad">No bills this month</b> : <b className="warn">{inr(p.target - p.done)} {t.ended ? 'short' : 'to go'}</b>) },
          ]} />
        )}
      </section>
    </>
  );
}

function Editor({ t, draft, setDraft, suggest, save, cancel, error }) {
  const sum = Object.values(draft.parties).reduce((s, v) => s + (toNumber(v) || 0), 0);
  const field = (value, onChange, label) => <input className="amount" inputMode="numeric" aria-label={label} value={value === '' || value === undefined ? '' : /^\d+$/.test(String(value)) ? num(Number(value)) : value} onChange={(e) => onChange(e.target.value.replace(/[^\d]/g, ''))} />;
  return (
    <form onSubmit={save}>
      <section className="panel edit-total">
        <label><b>Target for {monthName(t.month)}</b>{field(draft.total, (v) => setDraft({ ...draft, total: v }), 'Monthly target')}</label>
        <p className="muted">{t.suggestedTotal ? `Average of the earlier months (up to 3): ${inr(t.suggestedTotal)}` : 'No earlier months to suggest from.'}</p>
        <div className="actions"><Button onClick={suggest}>Fill suggested targets</Button></div>
      </section>
      <section className="panel">
        <div className="panel-head"><div><h2>Party targets</h2><p className="muted">Optional. They add up to {inr(sum)}.</p></div></div>
        <Table caption="Edit party targets" rows={t.parties} rowKey={(p) => p.name} columns={[
          { label: 'Party', strong: 1, cell: (p) => title(p.name) }, { label: 'Suggested', num: 1, cell: (p) => (p.suggested ? inr(p.suggested) : '') },
          { label: 'Target', num: 1, cell: (p) => field(draft.parties[p.name], (v) => setDraft({ ...draft, parties: { ...draft.parties, [p.name]: v } }), `Target for ${p.name}`) },
        ]} />
      </section>
      <div className="save-bar">{error && <span className="error" role="alert">{error}</span>}<Button onClick={cancel}>Cancel</Button><button className="button primary">Save targets</button></div>
    </form>
  );
}
