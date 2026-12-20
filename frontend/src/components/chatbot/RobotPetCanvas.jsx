import { useEffect, useRef, useState } from 'react';

export function RobotPetCanvas({ expression, fallback }) {
  const canvas = useRef(null), scene = useRef(null), expressionRef = useRef(expression);
  const [failed, setFailed] = useState(false);
  expressionRef.current = expression;
  useEffect(() => {
    let cancelled = false;
    const contextLost = event => { event.preventDefault(); scene.current?.dispose(); scene.current = null; setFailed(true); };
    const element = canvas.current;
    element.addEventListener('webglcontextlost', contextLost);
    import('./robotPetScene.js').then(({ createRobotPetScene }) => {
      if (cancelled) return;
      scene.current = createRobotPetScene(element);
      scene.current.setExpression(expressionRef.current);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => {
      cancelled = true; element.removeEventListener('webglcontextlost', contextLost);
      scene.current?.dispose(); scene.current = null;
    };
  }, []);
  useEffect(() => { scene.current?.setExpression(expression); }, [expression]);
  return failed ? fallback : <span className="parcel-assistant-robot pet-3d" aria-hidden="true">
    <canvas ref={canvas} data-expression={expression} />
  </span>;
}
