import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { analyticsNumber as number, analyticsScale } from '../../utils/analytics.js';
import { courierBadgeStyle, courierCode } from '../../utils/courierBadges.js';

export function AnalyticsPanel({ id, title, note, tools, children, className = '', busy = false }) {
  const headingId = useId();
  return <section id={id} className={'analytics-panel ' + className} aria-labelledby={headingId} aria-busy={busy}><header><div><h2 id={headingId}>{title}</h2>{note && <p>{note}</p>}{busy && <span className="sr-only" role="status">Updating {title.toLowerCase()}...</span>}</div>{tools}</header>{children}</section>;
}

function lineGeometry(rows, field, x, y) {
  const segments = [];
  let points = [];
  rows.forEach((row, index) => {
    if (row[field] == null) { points = []; return; }
    if (!points.length) segments.push(points);
    points.push({ x: x(index), y: y(row[field]) });
  });
  const lines = segments.map(segment => segment.map((point, i) =>
    `${i === 0 ? 'M' : 'L'}${point.x},${point.y}`
  ).join(' '));
  return { path: lines.join(' '), segments, endpoint: segments.at(-1)?.at(-1) };
}

function tracePointAtX(segments, position) {
  const points = segments.find(segment => position >= segment[0].x && position <= segment.at(-1).x);
  if (!points) return null;
  const index = points.findIndex(point => point.x >= position);
  if (index === 0) return points[0];
  const before = points[index - 1], after = points[index];
  const ratio = (position - before.x) / (after.x - before.x);
  return { x: position, y: before.y + (after.y - before.y) * ratio };
}

function useLineSweep({ enabled, motionKey, left, right, traces }) {
  const clipRef = useRef(null), markersRef = useRef(null), geometry = useRef(null);
  useLayoutEffect(() => { geometry.current = { left, right, traces }; });
  useLayoutEffect(() => {
    const clip = clipRef.current;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!enabled || !clip?.animate || reduced.matches) return;
    const markers = new Map([...markersRef.current.querySelectorAll('circle')].map(dot => [dot.dataset.trace, dot]));
    const animation = clip.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: 1300, easing: 'cubic-bezier(.32,.18,.26,1)', fill: 'both',
    });
    let frame;
    function draw(progress) {
      const { left, right, traces } = geometry.current;
      // Match the padded clip edge so the dots stay on the revealed line.
      const position = left - 2 + (right - left + 4) * progress;
      for (const trace of traces) {
        const dot = markers.get(trace.field);
        if (!dot) continue;
        const point = progress === 1 ? trace.endpoint : tracePointAtX(trace.segments, Math.min(position, right));
        dot.setAttribute('visibility', point ? 'visible' : 'hidden');
        if (point) {
          dot.setAttribute('cx', point.x);
          dot.setAttribute('cy', point.y);
        }
      }
    }
    function step() {
      draw(animation.effect.getComputedTiming().progress ?? 0);
      frame = requestAnimationFrame(step);
    }
    function finish() {
      cancelAnimationFrame(frame);
      animation.onfinish = null;
      animation.cancel();
      draw(1);
    }
    function preferenceChanged() { if (reduced.matches) finish(); }
    animation.onfinish = finish;
    reduced.addEventListener('change', preferenceChanged);
    step();
    return () => { reduced.removeEventListener('change', preferenceChanged); finish(); };
  }, [enabled, motionKey]);
  return { clipRef, markersRef };
}

export function AnalyticsChart({ rows = [], field = 'count', label, color = 'var(--analytics-main)', line = false, horizontal = false, unit = 'parcels', series, rowHref, badges = false, plotHeight, lineReveal, animateReveal = true, showReadout = true }) {
  const defaultHeight = plotHeight ?? (line ? 270 : 230);
  const svgRef = useRef(null), [size, setSize] = useState(null), [active, setActive] = useState(null), helpId = useId();
  const pointerSelected = useRef(false);
  useEffect(() => {
    if (!svgRef.current) return;
    const observer = new ResizeObserver(([{ contentRect }]) => {
      if (contentRect.width && contentRect.height) setSize({ width: contentRect.width, height: contentRect.height });
    });
    observer.observe(svgRef.current);
    return () => observer.disconnect();
  }, [horizontal]);
  useEffect(() => { setActive(null); }, [rows]);
  const fields = series?.length ? series : [{ field, label: '', color }];
  const { ceiling, ticks } = analyticsScale(rows.flatMap(row => fields.map(item => row[item.field])));
  const chosen = active === null ? null : rows[active];
  const { width = 480, height = defaultHeight } = size || {};
  const left = 36, right = Math.max(left + 1, width - 14), top = 14, bottom = height - 36;
  const y = value => bottom - Number(value || 0) / ceiling * (bottom - top);
  const x = index => left + (line ? rows.length === 1 ? .5 : index / (rows.length - 1) : (index + .5) / Math.max(1, rows.length)) * (right - left);
  const labelStep = Math.max(1, Math.ceil(rows.length / Math.max(3, Math.floor(width / (line ? 85 : 58)))));
  const hasData = rows.some(row => fields.some(item => row[item.field] > 0));
  const reveal = line && lineReveal !== undefined;
  const clipId = helpId + '-reveal';
  const traces = line ? fields.map(item => ({ ...item, ...lineGeometry(rows, item.field, x, y) })) : [];
  const { clipRef, markersRef } = useLineSweep({ enabled: reveal && animateReveal, motionKey: lineReveal, left, right, traces });
  const pointX = chosen ? x(active) : 0;
  function keyDown(event) {
    if (!rows.length || !['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','Escape'].includes(event.key)) return;
    event.preventDefault();
    pointerSelected.current = false;
    if (event.key === 'Escape') setActive(null);
    else if (event.key === 'Home') setActive(0);
    else if (event.key === 'End') setActive(rows.length - 1);
    else setActive(index => Math.max(0, Math.min(rows.length - 1, (index ?? -1) + (['ArrowRight','ArrowDown'].includes(event.key) ? 1 : -1))));
  }
  function pointer(event) {
    const bounds = event.currentTarget.getBoundingClientRect();
    const offset = (event.clientX - bounds.left - left) / (right - left);
    pointerSelected.current = true;
    setActive(Math.max(0, Math.min(rows.length - 1, Math.round(offset * (line ? rows.length - 1 : rows.length) - (line ? 0 : .5)))));
  }
  const values = row => fields.map(item => (item.label ? item.label + ': ' : '') + number(row[item.field]) + (fields.length === 1 ? ' ' + unit : '')).join(' · ');
  return <div className="analytics-chart" tabIndex={0} role="group" aria-label={label} aria-describedby={helpId} onKeyDown={keyDown}
    onFocus={event => { if (event.target === event.currentTarget && rows.length) setActive(index => index ?? 0); }} onBlur={() => setActive(null)}
    onPointerLeave={event => { if (!event.currentTarget.contains(document.activeElement)) setActive(null); }}>
    <span className="sr-only" id={helpId}>Use arrow keys to inspect values. Home and End select the first and last value. Escape hides the value.</span>
    {series?.length > 1 && <div className={line ? 'analytics-chart-legend is-line' : 'analytics-chart-legend'}>{fields.map(item => <span key={item.field}><i style={{ background: item.color }} aria-hidden="true" />{item.label}</span>)}</div>}
    {horizontal ? <div className="analytics-horizontal-bars" style={{ '--analytics-bar-digits': number(ceiling).length + 'ch' }}>
      <div className="analytics-horizontal-plot">
        <div className="analytics-horizontal-guides" aria-hidden="true">
          {ticks.map(tick => <i key={tick} style={{ left: (tick / ceiling * 100) + '%' }} />)}
        </div>
        {rows.map((row, index) => {
          const href = rowHref?.(row, index), Tag = href ? 'a' : 'div';
          return <Tag key={row.courier_id || row.issue_type || row.label} href={href} className={'analytics-horizontal-row' + (active === index ? ' is-active' : '')}
            onPointerEnter={() => setActive(index)} onClick={() => setActive(index)} onFocus={() => setActive(index)} aria-label={href ? row.label + ': ' + number(row[field]) + ' ' + unit + '. View parcels' : undefined}>
            <span className="analytics-horizontal-label">{badges && <i className="analytics-courier-badge" style={courierBadgeStyle(row)} aria-hidden="true">{courierCode({ ...row, courier_name: row.label })}</i>}<span>{row.label}</span></span>
            <span className="analytics-horizontal-track" style={{ '--analytics-bar-end': (Number(row[field] || 0) / ceiling * 100) + '%', '--analytics-bar-delay': Math.min(index, 5) * 36 + 'ms' }}>
              <i className="analytics-horizontal-bar" aria-hidden="true" style={{ background: row.late ? 'var(--analytics-late)' : color }} />
              <strong className="analytics-horizontal-value">{number(row[field])}</strong>
            </span>
          </Tag>;
        })}
      </div>
      <div className="analytics-horizontal-axis" aria-hidden="true">
        {ticks.map(tick => <span key={tick} style={{ left: (tick / ceiling * 100) + '%' }}>{number(tick)}</span>)}
      </div>
    </div> : <div className="analytics-plot">
    <svg ref={svgRef} style={{ height: 'var(--analytics-plot-height, ' + defaultHeight + 'px)' }} viewBox={'0 0 ' + width + ' ' + height} role="img" aria-label={label} onPointerMove={pointer} onClick={pointer}
      onPointerLeave={event => { if (line && event.pointerType === 'mouse' && pointerSelected.current) setActive(null); }}>
      <title>{label}</title>
      {reveal && <defs>
        <clipPath id={clipId}><rect ref={clipRef} key={lineReveal} className="analytics-line-reveal" x={left - 2} y={0} width={right - left + 4} height={height} /></clipPath>
      </defs>}
      {ticks.map(tick => <g key={tick}><line x1={left} x2={right} y1={y(tick)} y2={y(tick)} className="analytics-gridline" /><text x={left - 9} y={y(tick) + 4} textAnchor="end">{number(tick)}</text></g>)}
      {line ? <>
        <g clipPath={reveal ? `url(#${clipId})` : undefined}>
          {traces.map(item => <g key={item.field} data-series={item.field}><path d={item.path} stroke={item.color} strokeWidth="2" fill="none" strokeLinejoin="miter" strokeLinecap="round" /></g>)}
        </g>
        {reveal && <g ref={markersRef} key={lineReveal + '-endpoints'} className="analytics-line-endpoints" aria-hidden="true">
          {traces.map(item => item.endpoint && <circle key={item.field} data-trace={item.field} cx={item.endpoint.x} cy={item.endpoint.y} r="3.5" stroke="var(--workspace-surface)" strokeWidth="1.5" style={{ fill: item.color }} />)}
        </g>}
        {traces.map(item => {
          const markerIndex = rows.length === 1 && !reveal ? 0 : active;
          const marker = rows[markerIndex]?.[item.field];
          return marker != null && <circle key={item.field} cx={x(markerIndex)} cy={y(marker)} r="3.5" style={{ fill: item.color }} />;
        })}
      </> : rows.map((row,index) => {
        const step = (right - left) / Math.max(1, rows.length), groupWidth = Math.min(48, step * .8), gap = Math.min(3, step * .08), barWidth = (groupWidth - gap * (fields.length - 1)) / fields.length;
        return <g key={row.block ?? row.key ?? row.label}>{fields.map((item,itemIndex) => <rect key={item.field} data-series={item.field} x={x(index) - groupWidth / 2 + itemIndex * (barWidth + gap)} y={y(row[item.field])} width={barWidth} height={Math.max(0, bottom - y(row[item.field]))} rx="4" fill={item.color} />)}<title>{row.label + ': ' + values(row)}</title></g>;
      })}
      {chosen && <line x1={x(active)} x2={x(active)} y1={top} y2={bottom} className="analytics-crosshair" />}
      {rows.map((row,index) => {
        const last = index === rows.length - 1;
        if (index && !last && (index % labelStep !== 0 || right - x(index) < 65)) return null;
        const anchor = line && rows.length > 1 ? last ? 'end' : index === 0 ? 'start' : 'middle' : 'middle';
        return <text key={row.key || row.label} x={x(index)} y={height - 12} textAnchor={anchor}>{row.short_label || row.label.replace('Week of ', '')}</text>;
      })}
    </svg>
    {line && <div role="status" aria-live="polite" aria-atomic="true" className="analytics-point-readout">
      {chosen && <div className="analytics-point-tooltip" data-side={pointX > width / 2 ? 'left' : 'right'} style={{ '--point-x': (pointX / width * 100) + '%' }}>
        <strong>{chosen.label}</strong>
        <dl>{fields.map(item => <div key={item.field}>
          <dt><i style={{ background: item.color }} aria-hidden="true" />{item.label || unit}</dt>
          <dd>{chosen[item.field] == null ? '\u2014' : number(chosen[item.field])}</dd>
        </div>)}</dl>
      </div>}
    </div>}
    </div>}
    {!line && <div className={showReadout ? 'analytics-chart-readout' : 'sr-only'} role="status" aria-live="polite">{chosen ? <><span>{chosen.label}</span><strong>{values(chosen)}</strong></> : <span>{hasData ? 'Number of ' + unit : 'No ' + unit + ' recorded for this period.'}</span>}</div>}
  </div>;
}
