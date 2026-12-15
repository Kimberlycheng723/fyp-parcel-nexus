import { useLayoutEffect, useRef } from 'react';

export function isChatSendKey(event) {
  return event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing && event.keyCode !== 229;
}

export function useChatTextarea(ref, value, active = true) {
  useLayoutEffect(() => {
    const input = ref.current;
    if (!input || !active) return;
    function resize() {
      if (!input.getClientRects().length) return;
      const style = getComputedStyle(input);
      const border = parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth);
      const maximum = parseFloat(style.maxHeight);
      input.style.height = '0px';
      input.style.height = `${Math.min(input.scrollHeight + border, maximum)}px`;
      input.style.overflowY = input.scrollHeight > input.clientHeight ? 'auto' : 'hidden';
    }
    resize();
    let width = input.clientWidth;
    const observer = new ResizeObserver(() => {
      if (input.clientWidth === width) return;
      width = input.clientWidth;
      resize();
    });
    observer.observe(input);
    return () => observer.disconnect();
  }, [ref, value, active]);
}

export function useChatScroll(root, messages, active, userId, listSelector = '.staff-conversation-list') {
  const position = useRef({ atEnd: true, lastId: null });
  useLayoutEffect(() => {
    const list = root.current?.querySelector(listSelector);
    if (!active || !list || !list.clientHeight) return;
    const latest = messages.at(-1);
    if (latest?.message_id !== position.current.lastId) {
      if (position.current.atEnd || latest?.sender?.user_id === userId) list.scrollTop = list.scrollHeight;
      position.current.lastId = latest?.message_id;
    }
    const track = () => { position.current.atEnd = list.scrollHeight - list.scrollTop - list.clientHeight < 48; };
    const stickToEnd = () => { if (position.current.atEnd) list.scrollTop = list.scrollHeight; };
    const observer = new ResizeObserver(stickToEnd);
    observer.observe(list);
    list.addEventListener('scroll', track, { passive: true });
    // Photos load after the first scroll and make the chat taller; keep the newest message in view.
    list.addEventListener('load', stickToEnd, true);
    return () => { observer.disconnect(); list.removeEventListener('scroll', track); list.removeEventListener('load', stickToEnd, true); };
  }, [root, messages, active, userId, listSelector]);
}
