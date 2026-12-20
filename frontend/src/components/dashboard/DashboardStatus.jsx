import { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext.jsx';
import { dashboardGreeting } from '../../utils/adminDashboard.js';
import { formatParcelTableDateTime } from '../../utils/parcelTableDateTime.js';

const GREETING_ARTWORK = {
  'Good morning': 'morning',
  'Good afternoon': 'afternoon',
  'Good evening': 'evening'
};

export function DashboardGreeting({ trailing = <MalaysiaClock /> } = {}) {
  const { user } = useAuth();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const name = user?.role === 'RESIDENT' ? user.first_name?.trim() : undefined;
  return <DashboardGreetingView greeting={dashboardGreeting(now)} name={name} trailing={trailing} />;
}

export function DashboardGreetingView({ greeting, name, trailing }) {
  const copy = greeting.replace(/ (Morning|Afternoon|Evening)$/, part => part.toLowerCase());
  return <div className="dashboard-welcome-row"><h2 className="dashboard-greeting"><span className={'dashboard-greeting-artwork ' + GREETING_ARTWORK[greeting]} aria-hidden="true" /><span className="dashboard-greeting-copy">{copy}{name ? ', ' + name : ''}{'\u00a0!'}</span></h2>{trailing}</div>;
}

function MalaysiaClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const weekday = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kuala_Lumpur', weekday: 'long' }).format(now);
  const label = weekday + ', ' + formatParcelTableDateTime(now);
  return <time className="dashboard-malaysia-clock" dateTime={now.toISOString()} title="Malaysia time">{label}</time>;
}
