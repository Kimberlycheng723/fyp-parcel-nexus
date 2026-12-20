import { useEffect, useRef, useState } from 'react';
import { ParcelQuickActionArt } from '../landing/ParcelQuickActionArt.jsx';

export function CollectionQrAnimation() {
  const rootRef = useRef(null);
  const [state, setState] = useState('idle');

  useEffect(() => {
    const button = rootRef.current?.closest('button');
    const reduce = matchMedia('(prefers-reduced-motion: reduce)');
    const pointer = matchMedia('(hover: hover) and (pointer: fine)');
    function reset() { setState('idle'); }
    function start() {
      if (reduce.matches || !pointer.matches) return;
      setState('scanning');
    }
    button?.addEventListener('pointerenter', start);
    button?.addEventListener('pointerleave', reset);
    reduce.addEventListener('change', reset);
    pointer.addEventListener('change', reset);
    return () => {
      button?.removeEventListener('pointerenter', start);
      button?.removeEventListener('pointerleave', reset);
      reduce.removeEventListener('change', reset);
      pointer.removeEventListener('change', reset);
    };
  }, []);

  return <span ref={rootRef} className="guard-qr-scan" data-state={state} aria-hidden="true">
    <ParcelQuickActionArt kind="phone" />
    <span className="guard-qr-sweep"><span /></span>
  </span>;
}
