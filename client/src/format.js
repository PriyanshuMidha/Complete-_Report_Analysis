const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export const num = (n) => Math.round(n).toLocaleString('en-IN');
export const inr = (n) => `₹${num(n)}`;
export const short = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : inr(n));
export const lakh = (n) => (n === 0 ? 'None' : n < 5000 ? inr(n) : `${(n / 1e5).toFixed(1)} L`);
export const pct = (n, digits = 0) => `${(n * 100).toFixed(digits)}%`;
export const day = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const dayYear = (d) => `${day(d)} ${d.slice(0, 4)}`;
export const monthName = (m) => `${LONG[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}`;
export const monthLong = (m) => LONG[Number(m.slice(5)) - 1];
export const monthLabel = ({ month, startsOn, endsOn }) =>
  `${MONTHS[Number(month.slice(5)) - 1]}${startsOn ? ` (from ${Number(startsOn.slice(8))})` : endsOn ? ` (to ${Number(endsOn.slice(8))})` : ''}`;
export const plural = (n, one, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;
export const ordinal = (n) => {
  const t = n % 100;
  return `${n}${t > 10 && t < 14 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th')}`;
};
/** 'HAZARIBAGH' to 'Hazaribagh'. Names already in mixed case are left alone. */
export const title = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[^a-z'])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s);
export const bandLabel = ({ min, max }) => (max === null ? `Above ${inr(min)}` : min === 0 ? `Up to ${inr(max)}` : `${inr(min + 1)} to ${num(max)}`);

export const addMonths = (m, n) => {
  const [y, mo] = m.split('-').map(Number);
  return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7);
};
export const monthEnd = (m) => {
  const [y, mo] = m.split('-').map(Number);
  return `${m}-${new Date(Date.UTC(y, mo, 0)).getUTCDate()}`;
};
