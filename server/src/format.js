const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
export const lakh = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(2)} L` : inr(n));
export const percent = (n) => `${Math.round(n * 100)}%`;
export const date = (d) => `${Number(d.slice(8))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
export const dateYear = (d) => `${date(d)} ${d.slice(0, 4)}`;
export const monthLabel = ({ month, startsOn }, short) => {
  const m = MONTHS[Number(month.slice(5)) - 1];
  return startsOn && !short ? `${m} (from ${date(startsOn)})` : `${m} ${month.slice(0, 4)}`;
};
/** 'HAZARIBAGH' to 'Hazaribagh'. Names already in mixed case are left alone. */
export const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[^a-z'])([a-z])/g, (_, a, b) => a + b.toUpperCase()) : s);
