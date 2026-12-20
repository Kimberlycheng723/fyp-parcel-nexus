import '../../styles/loading.css';

export function Spinner({ label = 'Loading' }) {
  return <span className="sr-only" role="status">{label}</span>;
}

export function LoadingSkeleton({ label }) {
  return <Spinner label={label} />;
}

export function PageLoading({ label }) {
  return <main className="loading-page workspace-theme-surface"><LoadingSkeleton label={label} variant="page" /></main>;
}
