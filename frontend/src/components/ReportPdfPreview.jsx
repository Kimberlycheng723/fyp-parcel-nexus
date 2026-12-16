import { useEffect, useRef, useState } from 'react';

export default function ReportPdfPreview({ result, onReady }) {
  const canvas = useRef(null);
  const [status, setStatus] = useState('loading');
  const [pageRatio, setPageRatio] = useState(210 / 297);

  useEffect(() => {
    let cancelled = false, loadingTask, renderTask;
    const element = canvas.current;
    async function renderPreview() {
      try {
        const [pdfjs, worker, buffer] = await Promise.all([
          import('pdfjs-dist'),
          import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
          result.blob.arrayBuffer()
        ]);
        if (cancelled) return;
        pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
        loadingTask = pdfjs.getDocument({ data: buffer });
        const document = await loadingTask.promise;
        const page = await document.getPage(1);
        if (cancelled) return;
        const viewport = page.getViewport({ scale: 2 });
        element.width = Math.ceil(viewport.width);
        element.height = Math.ceil(viewport.height);
        renderTask = page.render({ canvas: element, viewport });
        await renderTask.promise;
        if (!cancelled) { setPageRatio(viewport.width / viewport.height); setStatus('ready'); }
      } catch {
        if (!cancelled) setStatus('error');
      }
      if (!cancelled) onReady(result);
    }
    renderPreview();
    return () => {
      cancelled = true;
      renderTask?.cancel();
      loadingTask?.destroy().catch(() => {});
    };
  }, [result, onReady]);

  return <>
    <div className="analytics-report-paper" hidden={status !== 'ready'} style={{ '--report-page-ratio': pageRatio }}>
      <div className="analytics-report-paper-feed">
        <div className="analytics-report-paper-window">
          <canvas ref={canvas} role="img" aria-label="Dashboard report PDF, page 1" />
        </div>
      </div>
    </div>
    {status === 'loading' && <span className="sr-only" role="status">Rendering report preview...</span>}
    {status === 'error' && <p className="analytics-report-preview-state" role="status">The preview couldn’t be displayed. You can still download the PDF.</p>}
  </>;
}
