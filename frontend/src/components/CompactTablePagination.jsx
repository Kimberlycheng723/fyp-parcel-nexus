import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Fragment } from 'react';

export function PageNumberNavigation({ page, pages, onPage, loading, label, mobileOnly = false }) {
  const visiblePages = [...new Set([1, page - 1, page, page + 1, pages])].filter(number => number >= 1 && number <= pages).sort((a, b) => a - b);
  return <nav className={`page-number-nav${mobileOnly ? ' is-mobile-only' : ''}`} aria-label={label}>
      <button type="button" aria-label="Previous page" title="Previous page" disabled={loading || page === 1} onClick={() => onPage(page - 1)}><ChevronLeft size={18} /></button>
      {visiblePages.map((number, index) => <Fragment key={number}>
        {index > 0 && number - visiblePages[index - 1] > 1 && <span aria-hidden="true">...</span>}
        <button type="button" aria-label={`Page ${number}`} aria-current={page === number ? 'page' : undefined} disabled={loading} onClick={() => onPage(number)}>{number}</button>
      </Fragment>)}
      <button type="button" aria-label="Next page" title="Next page" disabled={loading || page >= pages} onClick={() => onPage(page + 1)}><ChevronRight size={18} /></button>
    </nav>;
}

export function CompactTablePagination({ pagination, shown, page, pageSize, loading, onPage, onPageSize, pageSizes = [10, 30, 50], label = 'Table pages', className = '' }) {
  const total = Number(pagination?.total) || 0, pages = Math.max(1, Math.ceil(total / pageSize));
  const start = shown ? (page - 1) * pageSize + 1 : 0, end = shown ? start + shown - 1 : 0;
  return <footer className={`compact-list-pagination compact-table-footer ${className}`}>
    <label>Rows per page:<select aria-label="Rows per page" value={pageSize} disabled={loading} onChange={event => onPageSize(Number(event.target.value))}>
      {pageSizes.map(size => <option value={size} key={size}>{size}</option>)}
    </select></label>
    <span aria-live="polite">{start}-{end} of {total}</span>
    <PageNumberNavigation page={page} pages={pages} onPage={onPage} loading={loading} label={label} />
  </footer>;
}
