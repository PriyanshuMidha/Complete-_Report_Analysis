import { useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Check, TriangleAlert, Upload } from 'lucide-react';
import { api, useApi } from '../api.js';
import { dayYear, inr, num, plural, short, title } from '../format.js';
import { Button, Header, Loaded, Stats, Table, useDates } from '../ui.jsx';

export function Uploads() {
  const input = useRef(null);
  const navigate = useNavigate();
  const history = useApi('/uploads');
  const [state, setState] = useState({});
  const [over, setOver] = useState(false);
  const send = async (file) => {
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) return setState({ error: 'Choose an Excel .xlsx file. If yours is .xls, open it in Excel and save it as .xlsx.' });
    setState({ busy: true });
    const form = new FormData();
    form.append('file', file);
    try {
      const { id } = await api('/uploads', { method: 'POST', form });
      navigate(`/uploads/${id}`);
    } catch (e) {
      setState({ error: e.message });
    }
  };
  return (
    <>
      <Header title="Uploads" sub="Add a sale report to update your analytics" />
      <div className={`drop${over ? ' over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}>
        <Upload size={32} aria-hidden />
        <h2>{state.busy ? 'Reading your report…' : 'Drop your sale report here'}</h2>
        <p className="muted">Excel file (.xlsx) exported from your billing software</p>
        <input ref={input} type="file" accept=".xlsx" hidden onChange={(e) => { send(e.target.files[0]); e.target.value = ''; }} />
        <Button primary disabled={state.busy} onClick={() => input.current.click()}>Choose file</Button>
        {state.error && <p className="error" role="alert">{state.error}</p>}
      </div>
      <div className="notes">
        <div><b>Bills are never counted twice</b><p className="muted">Upload the same or a newer report any time. Existing bills are updated and new bills are added.</p></div>
        <div><b>Headings are found for you</b><p className="muted">The company name and date rows at the top are skipped.</p></div>
        <div><b>You check before it saves</b><p className="muted">See totals and any problems first. Nothing changes until you import.</p></div>
      </div>
      {history.data?.uploads?.length > 0 && (
        <section className="panel">
          <div className="panel-head"><h2>Past uploads</h2></div>
          <Table caption="Past uploads" rows={history.data.uploads} rowKey={(u) => u.id} columns={[
            { label: 'File', strong: 1, cell: (u) => u.file }, { label: 'Bills dated', cell: (u) => `${dayYear(u.date_from)} to ${dayYear(u.date_to)}` }, { label: 'Bills', num: 1, cell: (u) => num(u.bills) },
            { label: 'Parties', num: 1, cell: (u) => num(u.parties) }, { label: 'Sales', num: 1, cell: (u) => inr(u.sales) }, { label: 'Uploaded', num: 1, cell: (u) => new Date(u.uploaded_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) },
          ]} />
        </section>
      )}
    </>
  );
}

function checksOf(c) {
  const list = [
    [true, 'Each bill counted once', c.columnTotal > c.sales ? `The bill amount repeats on every item line. Adding the column would show ${short(c.columnTotal)} instead of ${short(c.sales)}.` : 'No repeated amounts were added.'],
    c.lineMismatches ? [false, `${plural(c.lineMismatches, 'bill')} do not match their item lines`, 'Quantity × rate does not add up to the gross amount.'] : [true, 'Item lines match their bills', `Quantity × rate adds up to the gross amount on ${c.bills === 1 ? 'the bill' : `all ${num(c.bills)} bills`}.`],
    c.missingCount ? [false, `${plural(c.missingCount, 'bill number')} missing`, `Missing: ${c.missingNos.join(', ')}${c.missingCount > c.missingNos.length ? ' and more' : ''}. They may be cancelled bills.`] : [true, 'No missing bill numbers', `Bills ${c.firstNo} to ${c.lastNo} are all here.`],
  ];
  if (c.updated) list.push([true, `${plural(c.updated, 'bill')} already saved`, `They will be updated, not added again. ${plural(c.bills - c.updated, 'bill')} will be new.`]);
  if (c.totalMismatches) list.push([false, `${plural(c.totalMismatches, 'bill')} do not equal gross + tax`, `${c.explainedByDiscount ? `Only ${num(c.explainedByDiscount)} are explained by the discount column.` : 'The discount column does not explain them.'} We use the bill amount as the sale.`]);
  if (c.parties > c.partiesWithGst) list.push([false, `${plural(c.parties - c.partiesWithGst, 'party', 'parties')} without a GST number`, 'They will be imported and matched by party name.']);
  if (c.sameName.length) list.push([true, 'Different shops with the same name are kept apart', `No GST number or place in common, so the place is added to the name: ${c.sameName.map(title).join(', ')}.`]);
  if (c.remarkShops) list.push([true, `${plural(c.remarkShops, 'shop')} named in Remarks`, `${plural(c.remarkBills, 'bill')} will be counted under those shops, not the party the bill was made out to.`]);
  if (c.toConfirm) list.push([false, `${plural(c.toConfirm, 'party name', 'party names')} to confirm`, 'We will ask you about them right after the import.']);
  if (c.severalGst.length) list.push([false, `${plural(c.severalGst.length, 'party', 'parties')} with more than one GST number`, `Same name and same place, so each is counted as one party: ${c.severalGst.slice(0, 5).map(title).join(', ')}.`]);
  if (c.conflicts.length) list.push([false, 'Same bill number, different details', `Bills ${c.conflicts.slice(0, 10).join(', ')} have lines with a different party, date or amount. The first line is used.`]);
  if (c.skipped) list.push([false, `${plural(c.skipped, 'row')} skipped`, 'They have no valid bill number, date or amount.']);
  return list;
}

export function CheckFile() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { reloadRange } = useDates();
  const state = useApi(`/uploads/${id}`);
  const [merges, setMerges] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const c = state.data?.check;
  const run = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/uploads/${id}/import`, { method: 'POST', body: { merges } });
      reloadRange();
      window.dispatchEvent(new Event('data-changed'));
      navigate(c.toConfirm ? '/confirm' : '/');
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  };
  return (
    <>
      <Header title="Check before importing" sub={state.data?.file}>
        <Button to="/uploads">Cancel</Button>
        {c && <Button primary disabled={busy} onClick={run}>{busy ? 'Importing…' : `Import ${plural(c.bills, 'bill')}`}</Button>}
      </Header>
      {error && <p className="error gap-below" role="alert">{error}</p>}
      <Loaded state={state}>
        {() => (
          <>
            <Stats items={[['Sales found', inr(c.sales), 'Including tax'], ['Bills', num(c.bills), `${dayYear(c.from)} to ${dayYear(c.to)}`], ['Parties', num(c.parties), `${num(c.partiesWithGst)} with a GST number`], ['Item lines', num(c.lines), plural(c.pieces, 'piece')]]} />
            {c.places.length > 0 && (
              <section className="panel">
                <div className="panel-head"><div><h2>Are these the same place?</h2><p className="muted">Merge only if both names are one town. Places you leave open stay separate, and we ask again next time.</p></div></div>
                <ul className="checks">
                  {c.places.map((p, i) => (
                    <li key={`${p.from}|${p.to}`}>
                      <div><b>{p.from} and {p.to}</b><span className="muted">{plural(p.fromParties, 'party', 'parties')} and {plural(p.toParties, 'party', 'parties')}. Merged name: {title(p.to)}.</span></div>
                      <div className="choice" role="group" aria-label={`${p.from} and ${p.to}`}>
                        {[[false, 'Keep separate'], [true, 'Merge']].map(([v, l]) => <button key={l} type="button" aria-pressed={merges[i] === v} onClick={() => setMerges({ ...merges, [i]: merges[i] === v ? undefined : v })}>{l}</button>)}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className="panel">
              <div className="panel-head"><h2>Checks</h2></div>
              <ul className="checks">{checksOf(c).map(([ok, a, b]) => <li key={a}>{ok ? <Check className="good" size={20} aria-label="Fine" /> : <TriangleAlert className="warn" size={20} aria-label="Note" />}<div><b>{a}</b><span className="muted">{b}</span></div></li>)}</ul>
            </section>
          </>
        )}
      </Loaded>
    </>
  );
}
