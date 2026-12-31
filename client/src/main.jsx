import '@fontsource/anek-latin/400.css';
import '@fontsource/anek-latin/500.css';
import '@fontsource/anek-latin/600.css';
import './styles.css';
import { Fragment, useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { CircleHelp, GitCompare, LayoutDashboard, LogOut, Shirt, Target, Upload, Users } from 'lucide-react';
import { api, useApi } from './api.js';
import { Button, DatesProvider } from './ui.jsx';
import Confirm from './pages/Confirm.jsx';
import Compare from './pages/Compare.jsx';
import Items from './pages/Items.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Parties from './pages/Parties.jsx';
import Party from './pages/Party.jsx';
import Report from './pages/Report.jsx';
import Targets from './pages/Targets.jsx';
import { CheckFile, Uploads } from './pages/Uploads.jsx';

const NAV = [
  ['/', 'Overview', LayoutDashboard], ['/parties', 'Parties', Users], ['/compare', 'Compare', GitCompare],
  ['/items', 'Items & places', Shirt], ['/targets', 'Targets', Target], ['/uploads', 'Uploads', Upload], ['/confirm', 'To confirm', CircleHelp],
];

/** Active, Slowing and Quiet under Parties. Keeps the search and other filters when switching. */
function StatusLinks() {
  const { pathname, search } = useLocation();
  const here = pathname === '/parties';
  const params = new URLSearchParams(here ? search : '');
  const current = here ? params.get('status') : null;
  params.delete('page');
  return ['Active', 'Slowing', 'Quiet'].map((s) => {
    params.set('status', s);
    return <Link key={s} className={`sub ${s.toLowerCase()}`} aria-current={current === s ? 'page' : undefined} to={`/parties?${params}`}>{s}</Link>;
  });
}

/** How many questions are waiting for an answer. */
function OpenCount() {
  const { data, reload } = useApi('/questions');
  useEffect(() => {
    window.addEventListener('data-changed', reload);
    return () => window.removeEventListener('data-changed', reload);
  }, [reload]);
  return data?.open > 0 ? <span className="badge">{data.open}<span className="hidden"> to answer</span></span> : null;
}

function App() {
  const [session, setSession] = useState(null);
  const [error, setError] = useState('');
  const refresh = useCallback(() => {
    setError('');
    api('/me').then(setSession, (e) => setError(e.message));
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener('signed-out', refresh);
    return () => window.removeEventListener('signed-out', refresh);
  }, [refresh]);

  if (error) return <div className="center" role="alert"><p>{error}</p><Button onClick={refresh}>Try again</Button></div>;
  if (!session) return null;
  if (!session.user) return <Login setup={session.needsSetup} onDone={refresh} />;
  const logout = async () => {
    await api('/logout', { method: 'POST' }).catch(() => {});
    sessionStorage.clear();
    refresh();
  };
  return (
    <DatesProvider>
      <div className="shell">
        <aside>
          <div className="site-name"><b>Onaira</b><span>Sales analytics</span></div>
          <nav aria-label="Main">
            {NAV.map(([to, label, Icon]) => (
              <Fragment key={to}>
                <NavLink to={to} end={to === '/'}><Icon size={18} aria-hidden />{label}{to === '/confirm' && <OpenCount />}</NavLink>
                {to === '/parties' && <StatusLinks />}
              </Fragment>
            ))}
          </nav>
          <button type="button" className="logout" onClick={logout} title={session.user.email}><LogOut size={18} aria-hidden />Log out</button>
        </aside>
        <main>
          <Routes>
            <Route path="/" element={<Overview />} />
            <Route path="/parties" element={<Parties />} />
            <Route path="/party" element={<Party />} />
            <Route path="/party/report" element={<Report />} />
            <Route path="/compare" element={<Compare />} />
            <Route path="/items" element={<Items />} />
            <Route path="/targets" element={<Targets />} />
            <Route path="/uploads" element={<Uploads />} />
            <Route path="/uploads/:id" element={<CheckFile />} />
            <Route path="/confirm" element={<Confirm />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </DatesProvider>
  );
}

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
