import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, useApi } from '../api.js';
import { inr, num, plural, title } from '../format.js';
import { Header, Loaded, partyUrl } from '../ui.jsx';

const LOOKS_SAME = 'These look alike. Are they the same shop?';

export default function Confirm() {
  const state = useApi('/questions');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (kind, id, value) => {
    setError('');
    setBusy(true);
    try {
      await api('/questions', { method: 'PUT', body: { kind, id, value } });
      window.dispatchEvent(new Event('data-changed'));
    } catch (e) {
      setError(e.message);
    }
    setBusy(false);
    state.reload();
  };
  const props = { save, busy };
  return (
    <>
      <Header title="To confirm" sub={state.data?.remarks && (state.data.open ? `${plural(state.data.open, 'question')} for you. Your answers change party totals straight away, and you can change them later.` : 'Nothing is waiting for you.')} />
      {error && <p className="error gap-below" role="alert">{error}</p>}
      <Loaded state={state}>{(d) => <Questions d={d} {...props} />}</Loaded>
    </>
  );
}

function Questions({ d, ...props }) {
  const kinds = [['remark', d.remarks, RemarkRow], ['spelling', d.spellings, SpellingRow], ['name', d.names, NameRow], ['place', d.places, PlaceRow]];
  const list = (open) => kinds.flatMap(([kind, items, Row]) => items.filter((q) => q.open === open).map((q) => <Row key={kind + q.id} q={q} parties={d.parties} {...props} />));
  const [open, done] = [list(true), list(false)];
  return (
    <>
      <section className="panel">
        <div className="panel-head"><h2>Waiting for your answer</h2></div>
        {open.length ? <ul className="checks">{open}</ul> : <div className="message"><p>All done. New doubts from your next upload will show here.</p></div>}
      </section>
      {done.length > 0 && (
        <section className="panel">
          <div className="panel-head"><div><h2>Already decided</h2><p className="muted">By you, or by us when there was no doubt. Change any that are wrong.</p></div></div>
          <ul className="checks">{done}</ul>
        </section>
      )}
    </>
  );
}

function Choice({ label, options, value, onPick, busy }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([v, text]) => <button key={v} type="button" disabled={busy} aria-pressed={value === v} onClick={() => onPick(v)}>{text}</button>)}
    </div>
  );
}

function RemarkRow({ q, parties, save, busy }) {
  const [picking, setPicking] = useState(false);
  const [text, setText] = useState('');
  const current = q.answer?.as ?? (q.open ? null : q.guess);
  const listId = `parties-${q.id}`;
  const same = (name) => {
    setPicking(false);
    save('remark', q.id, { as: 'same', name });
  };
  const change = (v) => {
    setText(v);
    if (parties.includes(v)) same(v);
  };
  const others = q.similar.filter((n) => n !== q.counted);
  return (
    <li>
      <div>
        <b>{q.text}</b>
        <span className="muted">In Remarks on {q.bills.length === 1 ? `bill ${q.bills[0]}` : `bills ${q.bills.join(', ')}`}, billed to {title(q.party)}, {inr(q.sales)}</span>
        {q.open && <span>{q.guess === 'unsure' ? `Is this another shop, or ${title(q.party)} itself?` : LOOKS_SAME}</span>}
        <span className="muted">Counted now under <Link className="text-link" to={partyUrl(q.counted)}>{title(q.counted)}</Link></span>
      </div>
      <div className="answers">
        {q.open && others.map((n) => <button key={n} type="button" className="button" disabled={busy} onClick={() => same(n)}>Same as {title(n)}</button>)}
        <Choice label={q.text} busy={busy} value={picking ? 'same' : current} options={[['own', 'Own party'], ['note', q.guess === 'note' ? 'Only a note' : `Count under ${title(q.party)}`], ['same', 'Same as…']]}
          onPick={(v) => (v === 'same' ? setPicking(!picking) : save('remark', q.id, { as: v }))} />
        {picking && (
          <>
            <input autoFocus list={listId} aria-label={`${q.text} is the same as`} placeholder="Type a party name" value={text} onChange={(e) => change(e.target.value)} />
            <datalist id={listId}>{parties.filter((n) => n !== q.label).map((n) => <option key={n} value={n} />)}</datalist>
          </>
        )}
      </div>
    </li>
  );
}

function SpellingRow({ q, save, busy }) {
  return (
    <li>
      <div>
        <b>{title(q.from)} and {title(q.to)}{q.place && `, ${title(q.place)}`}</b>
        {q.shops.map((s) => <span className="muted" key={s.label}>{title(s.label)}: {s.gst ? `GST ${s.gst}` : 'no GST number'}, {plural(s.bills, 'bill')}, {inr(s.sales)}</span>)}
        {q.open && <span>{q.sharedGst ? 'Both names have the same GST number.' : 'These names look alike.'} Are they the same shop? If yes, all bills go under {title(q.to)}.</span>}
      </div>
      <Choice label={`${q.from} and ${q.to}`} busy={busy} value={q.answer} options={[['different', 'Different shops'], ['same', 'Same shop']]} onPick={(v) => save('spelling', q.id, v)} />
    </li>
  );
}

function NameRow({ q, save, busy }) {
  return (
    <li>
      <div>
        <b>{q.shops.map((s) => title(s.label)).join(' and ')}</b>
        {q.shops.map((s) => <span className="muted" key={s.label}>{title(s.label)}: {s.gst ? `GST ${s.gst}` : 'no GST number'}, {plural(s.bills, 'bill')}, {inr(s.sales)}</span>)}
        {q.open && <span>Same name in different towns. Are they the same shop?</span>}
      </div>
      <Choice label={q.id} busy={busy} value={q.answer ?? (q.open ? null : 'different')} options={[['different', 'Different shops'], ['same', 'Same shop']]} onPick={(v) => save('name', q.id, v)} />
    </li>
  );
}

function PlaceRow({ q, save, busy }) {
  return (
    <li>
      <div>
        <b>{q.from} and {q.to}</b>
        <span className="muted">{num(q.fromParties)} and {plural(q.toParties, 'party', 'parties')}. If merged, the name is {title(q.to)}.</span>
        {q.open && <span>Are these the same town?</span>}
      </div>
      <Choice label={`${q.from} and ${q.to}`} busy={busy} value={q.answer} options={[['separate', 'Keep separate'], ['merge', 'Merge']]} onPick={(v) => save('place', q.id, v)} />
    </li>
  );
}
