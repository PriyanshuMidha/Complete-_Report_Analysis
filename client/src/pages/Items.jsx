import { useState } from 'react';
import { downloadCsv, query, useApi } from '../api.js';
import { Bars, Columns } from '../charts.jsx';
import { bandLabel, inr, lakh, num, plural, short, title } from '../format.js';
import { Button, Card, DateFilter, Header, Loaded, useDates } from '../ui.jsx';

export default function Items() {
  const { filter } = useDates();
  const [party, setParty] = useState('');
  const [allPlaces, setAllPlaces] = useState(false);
  const list = useApi('/parties');
  const state = useApi(`/items${query({ ...filter, party })}`);
  const exportAll = ({ items, places }) => downloadCsv('Items and places', [['Item', 'Pieces', 'Average rate', 'Sales before tax'], ...items.map((i) => [i.item, i.pieces, i.averageRate, i.value]), [], ['Place', 'Parties', 'Bills', 'Sales including tax'], ...places.map((p) => [p.place, p.parties, p.bills, p.sales])]);
  return (
    <>
      <Header title="Items & places" sub="What sells, where it sells and at what price">
        {list.data?.rows && <select aria-label="Party" value={party} onChange={(e) => setParty(e.target.value)}><option value="">All parties</option>{[...list.data.rows].sort((a, b) => a.name.localeCompare(b.name)).map((p) => <option key={p.name} value={p.name}>{title(p.name)}</option>)}</select>}
        <DateFilter />
        {state.data?.items?.length > 0 && <Button onClick={() => exportAll(state.data)}>Export</Button>}
      </Header>
      <Loaded state={state}>
        {({ items, places, bands }) => (items.length === 0 ? <div className="panel message"><p>No bills in these dates.</p></div> : (
          <>
            <div className="grid even">
              <Card title="Items" sub="Sales before tax">
                <Bars rows={items.slice(0, 12).map((i) => ({ name: i.item, value: i.value, text: short(i.value), note: `${plural(i.pieces, 'piece')} at ${inr(i.averageRate)} average` }))} />
              </Card>
              <Card title="Places" sub={`Sales including tax${places.length > 8 && !allPlaces ? `, top 8 of ${num(places.length)} places` : ''}`}>
                <Bars rows={places.slice(0, allPlaces ? undefined : 8).map((p) => ({ name: title(p.place), value: p.sales, text: short(p.sales) }))} />
                {places.length > 8 && <button type="button" className="text-link" onClick={() => setAllPlaces(!allPlaces)}>{allPlaces ? 'Show top 8' : 'Show all places'}</button>}
              </Card>
            </div>
            <Card title="Sales by price per piece" sub="Sales before tax">
              <Columns label="Sales by price per piece" labels={bands.map(bandLabel)} format={lakh} tip={inr} series={[{ name: 'Sales', color: 'brand', values: bands.map((b) => b.value) }]} />
            </Card>
          </>
        ))}
      </Loaded>
    </>
  );
}
