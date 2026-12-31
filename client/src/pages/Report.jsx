import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { query } from '../api.js';
import { title } from '../format.js';
import { DateFilter, Header, Button, partyUrl, useDates } from '../ui.jsx';

const SECTIONS = [['summary', 'Key numbers'], ['months', 'Sales by month'], ['items', 'Items'], ['pattern', 'Buying pattern'], ['bills', 'All bills'], ['target', 'Target progress'], ['comparison', 'Comparison with others']];
const PRIVATE = ['pattern', 'target', 'comparison'];

export default function Report() {
  const [params] = useSearchParams();
  const { filter } = useDates();
  const name = params.get('name') ?? '';
  const [on, setOn] = useState(['summary', 'months', 'items', 'pattern', 'bills']);
  const [message, setMessage] = useState('');
  const url = `/api/party/report.pdf${query({ ...filter, name, sections: SECTIONS.map(([k]) => k).filter((k) => on.includes(k)).join(',') })}`;
  const fileName = `${title(name)} report.pdf`;
  const toggle = (k) => setOn(on.includes(k) ? on.filter((x) => x !== k) : [...on, k]);
  const share = async () => {
    setMessage('');
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error();
      const file = new File([await res.blob()], fileName, { type: 'application/pdf' });
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: fileName });
      else setMessage('This browser cannot share files. Download the PDF, then attach it in WhatsApp.');
    } catch (e) {
      if (e.name !== 'AbortError') setMessage('Sharing did not work. Download the PDF, then attach it in WhatsApp.');
    }
  };
  return (
    <>
      <Link className="back" to={partyUrl(name)}><ArrowLeft size={16} aria-hidden />{title(name)}</Link>
      <Header title="Party report" sub="Check it, then download or share">
        <Button onClick={share} disabled={!on.length}>Share</Button>
        {on.length > 0 && <a className="button primary" href={url} download={fileName}>Download PDF</a>}
      </Header>
      {message && <p className="gap-below" role="status">{message}</p>}
      <div className="report">
        <section className="panel card">
          <h2>What to include</h2>
          <div className="card-body">
            <DateFilter />
            {SECTIONS.map(([k, label]) => <label className="check" key={k}><input type="checkbox" checked={on.includes(k)} onChange={() => toggle(k)} />{label}</label>)}
            {on.length > 0 && <a className="text-link" href={url} target="_blank" rel="noreferrer">Open preview in a new tab</a>}
            {PRIVATE.some((k) => on.includes(k)) && <p className="muted">Sending this to the party? Turn off {SECTIONS.filter(([k]) => PRIVATE.includes(k) && on.includes(k)).map(([, l]) => l.toLowerCase()).join(', ')}.</p>}
          </div>
        </section>
        {on.length ? <iframe title="PDF preview" src={`${url}#toolbar=0&view=FitH`} /> : <div className="panel message"><p>Choose at least one section.</p></div>}
      </div>
    </>
  );
}
