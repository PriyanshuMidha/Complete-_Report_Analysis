import '@fontsource/anek-latin/400.css';
import '@fontsource/anek-latin/500.css';
import '@fontsource/anek-latin/600.css';
import './styles.css';
import { useCallback, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { GitCompare, LayoutDashboard, LogOut, Shirt, Target, Upload, Users } from 'lucide-react';
import { api } from './api.js';
import { Button, DatesProvider } from './ui.jsx';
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
  ['/items', 'Items & places', Shirt], ['/targets', 'Targets', Target], ['/uploads', 'Uploads', Upload],
];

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
            {NAV.map(([to, label, Icon]) => <NavLink key={to} to={to} end={to === '/'}><Icon size={18} aria-hidden />{label}</NavLink>)}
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
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </DatesProvider>
  );
}

createRoot(document.getElementById('root')).render(<BrowserRouter><App /></BrowserRouter>);
