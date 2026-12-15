import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';

export default function JellyRadio({
  items = [], value, defaultValue, onChange, disabled = false, ariaLabel = 'Options', className = '', inset = 4
}) {
  const list = items.map(item => typeof item === 'string' ? { value: item, label: item } : item);
  const [inner, setInner] = useState(() => defaultValue ?? list[0]?.value);
  const current = value ?? inner;
  const at = Math.max(0, list.findIndex(item => item.value === current));
  const reduce = useReducedMotion();
  const groupRef = useRef(null), chipRefs = useRef([]);
  const applied = useRef(at), interaction = useRef(null), reduced = useRef(reduce);
  reduced.current = reduce;
  const left = useMotionValue(0), right = useMotionValue(0), trackWidth = useMotionValue(0);
  const clipPath = useTransform(() => `inset(${inset}px ${Math.max(0, trackWidth.get() - right.get())}px ${inset}px ${Math.max(0, left.get())}px round 999px)`);
  const itemsKey = JSON.stringify(list.map(item => item.value));

  function apply(selected, instant) {
    const group = groupRef.current, chip = chipRefs.current[selected];
    if (!group || !chip) return;
    const start = chip.offsetLeft, end = start + chip.offsetWidth;
    trackWidth.jump(group.clientWidth);
    if (instant || reduced.current) {
      left.jump(start); right.jump(end);
      return;
    }
    const forward = start > left.get();
    const moving = left.isAnimating() || right.isAnimating();
    const leading = { duration: .2, ease: [.22, 1, .36, 1] };
    const trailing = { duration: .28, ease: [.22, 1, .36, 1], delay: moving ? 0 : .025 };
    // The leading edge arrives first, stretching the shared pill without moving labels.
    animate(left, start, forward ? trailing : leading);
    animate(right, end, forward ? leading : trailing);
  }

  useLayoutEffect(() => {
    let active = true;
    function settle() {
      if (!active || !groupRef.current) return;
      apply(applied.current, true);
    }
    settle();
    const observer = new ResizeObserver(settle);
    if (groupRef.current) observer.observe(groupRef.current);
    chipRefs.current.slice(0, list.length).forEach(node => { if (node) observer.observe(node); });
    document.fonts?.ready.then(settle);
    return () => { active = false; observer.disconnect(); };
  }, [itemsKey]);

  useLayoutEffect(() => {
    if (applied.current === at) return;
    applied.current = at;
    apply(at, interaction.current ?? true);
    interaction.current = null;
  }, [at]);

  useEffect(() => {
    if (reduce) apply(applied.current, true);
  }, [reduce]);

  useEffect(() => () => {
    left.stop(); right.stop();
  }, []);

  function commit(index, instant) {
    if (disabled || index === at || !list[index] || list[index].disabled) return;
    interaction.current = instant;
    if (value === undefined) setInner(list[index].value);
    onChange?.(list[index].value, index);
  }

  function stepFrom(index, direction) {
    for (let tries = 0; tries < list.length; tries++) {
      index = (index + direction + list.length) % list.length;
      if (!list[index].disabled) return index;
    }
    return at;
  }

  function onKeyDown(event, index) {
    const rtl = getComputedStyle(groupRef.current).direction === 'rtl';
    let next;
    if (event.key === 'ArrowRight') next = stepFrom(index, rtl ? -1 : 1);
    else if (event.key === 'ArrowLeft') next = stepFrom(index, rtl ? 1 : -1);
    else if (event.key === 'ArrowDown') next = stepFrom(index, 1);
    else if (event.key === 'ArrowUp') next = stepFrom(index, -1);
    else if (event.key === 'Home') next = stepFrom(-1, 1);
    else if (event.key === 'End') next = stepFrom(list.length, -1);
    else if (event.key === ' ' || event.key === 'Enter') next = index;
    else return;
    event.preventDefault();
    commit(next, true);
    chipRefs.current[next]?.focus();
  }

  return <div ref={groupRef} role="radiogroup" aria-label={ariaLabel} aria-disabled={disabled || undefined}
    className={'jelly-radio' + (className ? ' ' + className : '')}>
    <motion.span className="jelly-radio__indicator" aria-hidden="true" style={{ clipPath }} />
    {list.map((item, index) => <button key={item.value}
      ref={node => { chipRefs.current[index] = node; }} type="button" role="radio"
      aria-checked={index === at} tabIndex={!disabled && index === at ? 0 : -1}
      disabled={disabled || !!item.disabled} className="jelly-radio__chip"
      onClick={event => commit(index, event.detail === 0)} onKeyDown={event => onKeyDown(event, index)}>
      <span className="jelly-radio__surface">{item.icon && <span aria-hidden="true">{item.icon}</span>}<span>{item.label}</span></span>
    </button>)}
  </div>;
}
