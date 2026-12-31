import { Link } from 'react-router-dom';

/** Column chart. series: [{ name, color, values, tips? }]. Every column has a tooltip; values are printed unless `sparse`. */
export function Columns({ labels, series, format, tip = format, height = 200, sparse, label }) {
  const max = Math.max(...series.flatMap((s) => s.values.map((v) => v ?? 0))) || 1;
  const peak = series[0].values.indexOf(Math.max(...series[0].values));
  const showValue = (i) => !sparse || i === peak || i === labels.length - 1;
  const step = sparse ? Math.ceil(labels.length / 9) : 1;
  return (
    <figure className="chart" role="group" aria-label={label}>
      {series.length > 1 && <figcaption className="legend">{series.map((s) => <span key={s.name}><i className={s.color} />{s.name}</span>)}</figcaption>}
      <div className="scroll">
        <div className={`columns${series.length > 1 ? ' grouped' : ''}${sparse ? ' sparse' : ''}`} style={{ height: height + 46, minWidth: labels.length * (series.length > 1 ? 34 * series.length + 14 : sparse ? 18 : 52) }}>
          {labels.map((l, i) => (
            <div className="slot" key={`${l}${i}`}>
              <div className="bars">
                {series.map((s) => {
                  const v = s.values[i];
                  return (
                    <div className="column" key={s.name} tabIndex={0} aria-label={`${s.name}, ${l}: ${v === null ? 'no data yet' : tip(v)}`}>
                      <span className="tip">{s.tips?.[i] ?? l}<b>{v === null ? 'No data yet' : tip(v)}</b>{series.length > 1 && s.name}</span>
                      {showValue(i) && v !== null && <span className="value">{format(v)}</span>}
                      <div className={`fill ${s.color}`} style={{ height: v > 0 ? Math.max(2, (height * v) / max) : 0 }} />
                    </div>
                  );
                })}
              </div>
              <span className="tick">{i % step === 0 ? l : ''}</span>
            </div>
          ))}
        </div>
      </div>
    </figure>
  );
}

export const Meter = ({ value, label }) => (
  <div className="meter" role="img" aria-label={label}><div style={{ width: `${Math.min(100, Math.max(0, value * 100))}%` }} /></div>
);

/** Horizontal bars. rows: [{ name, value, text, note?, to? }] */
export function Bars({ rows, wide }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className={`hbars${wide ? ' wide' : ''}`}>
      {rows.map((r) => (
        <li key={r.name}>
          {r.to ? <Link to={r.to} title={r.name}>{r.name}</Link> : <span title={r.name}>{r.name}</span>}
          <Meter value={r.value / max} label={`${r.name}: ${r.text}`} />
          <b>{r.text}</b>
          {r.note && <small>{r.note}</small>}
        </li>
      ))}
    </ul>
  );
}
