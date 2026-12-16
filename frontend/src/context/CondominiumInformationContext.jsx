import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { DEFAULT_CONDOMINIUM_INFORMATION, setCurrentCondominiumInformation } from '../utils/condominiumInformation.js';

const Context = createContext({ information: DEFAULT_CONDOMINIUM_INFORMATION, updateInformation() {} });

export function CondominiumInformationProvider({ children }) {
  const [information, setInformation] = useState(DEFAULT_CONDOMINIUM_INFORMATION);
  const revision = useRef(0);
  const updateInformation = useCallback(next => {
    ++revision.current;
    setInformation(setCurrentCondominiumInformation(next));
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    async function refresh() {
      const request = ++revision.current;
      try {
        // Public login help must load without relying on an authenticated account.
        const response = await fetch(`${import.meta.env.VITE_API_BASE_URL || '/api'}/condominium-information`, { signal: controller.signal, cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        if (!controller.signal.aborted && request === revision.current && typeof data.information?.name === 'string'
          && typeof data.information.management_email === 'string') updateInformation(data.information);
      } catch { /* Keep the current information during temporary connectivity failures. */ }
    }
    void refresh();
    window.addEventListener('focus', refresh);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void refresh(); }, 60000);
    return () => { controller.abort(); window.clearInterval(timer); window.removeEventListener('focus', refresh); };
  }, [updateInformation]);
  return <Context.Provider value={{ information, updateInformation }}>{children}</Context.Provider>;
}

export function useCondominiumInformation() { return useContext(Context); }
