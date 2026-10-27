import { useEffect, useState } from 'react';
import { getQueryParam } from '../utils/navigation.js';

function readIssueId() {
  const id = getQueryParam('dispute_id');
  return /^[0-9a-f-]{36}$/i.test(id || '') ? id : null;
}

export function useIssueSelection() {
  const [selected, setSelected] = useState(readIssueId);
  useEffect(() => {
    const sync = () => setSelected(readIssueId());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);
  return [selected, setSelected];
}
