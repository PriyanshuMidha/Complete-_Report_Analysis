// Dates are 'YYYY-MM-DD' strings everywhere; all arithmetic is in UTC so time zones never shift a bill.
const DAY = 86400000;
const toMs = (d) => Date.parse(`${d}T00:00:00Z`);
const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);

export const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY);
export const addDays = (d, n) => fromMs(toMs(d) + n * DAY);
export const monthOf = (d) => d.slice(0, 7);
export const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const daysInMonth = (month) => {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};
export const monthEnd = (month) => `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
export const mondayOf = (d) => addDays(d, -((new Date(toMs(d)).getUTCDay() + 6) % 7));
export const monthsBetween = (from, to) => {
  const out = [];
  for (let m = monthOf(from); m <= monthOf(to); m = addMonths(m, 1)) out.push(m);
  return out;
};
/** Indian financial year (April to March) that a date falls in, e.g. '2026-27'. */
export const financialYear = (d) => {
  const [y, m] = d.split('-').map(Number);
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`;
};
export const isDate = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toMs(s)) && fromMs(toMs(s)) === s;
export const isMonth = (s) => typeof s === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(s);
export const fromExcelSerial = (n) => fromMs(Date.UTC(1899, 11, 30) + Math.floor(n) * DAY);
