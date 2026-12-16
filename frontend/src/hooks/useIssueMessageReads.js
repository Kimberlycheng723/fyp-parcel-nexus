import { useEffect, useRef, useState } from 'react';
import { markDisputeMessagesRead } from '../services/api.js';
import { getAccessToken } from '../services/tokenStorage.js';

export function useIssueMessageReads({ root, disputeId, userId, token, active, messages, onMessagesRead, trackStaffReplies = false, trackMentions = false }) {
  const acknowledged = useRef(new Set());
  const [visible, setVisible] = useState(() => document.visibilityState === 'visible');
  useEffect(() => {
    const changed = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', changed);
    return () => document.removeEventListener('visibilitychange', changed);
  }, []);
  useEffect(() => { acknowledged.current.clear(); }, [disputeId, userId]);
  useEffect(() => {
    if (!active || !visible || !root.current) return;
    const controller = new AbortController();
    const pending = new Set();
    const marker = trackMentions ? 'data-unread-mention-id' : trackStaffReplies ? 'data-staff-reply-id' : 'data-resident-message-id';
    const observer = new IntersectionObserver(entries => {
      if (document.visibilityState !== 'visible' || controller.signal.aborted) return;
      const ids = entries.filter(entry => entry.isIntersecting && entry.intersectionRatio >= .1 && entry.target.getClientRects().length)
        .map(entry => entry.target.getAttribute(marker))
        .filter(id => id && !acknowledged.current.has(id) && !pending.has(id));
      for (let index = 0; index < ids.length; index += 100) {
        const batch = ids.slice(index, index + 100);
        batch.forEach(id => pending.add(id));
        void markDisputeMessagesRead(disputeId, batch, { accessToken: token, signal: controller.signal, scope: trackMentions ? 'staff' : undefined }).then(result => {
          if (controller.signal.aborted || getAccessToken() !== token) return;
          batch.forEach(id => acknowledged.current.add(id));
          if (trackMentions || result.read_count > 0) onMessagesRead?.(batch);
        }).catch(() => {
          // Keep messages unread on failure; retry when the conversation is viewed again.
        }).finally(() => batch.forEach(id => pending.delete(id)));
      }
    }, { threshold: .1 });
    root.current.querySelectorAll(`[${marker}]`).forEach(node => observer.observe(node));
    return () => { controller.abort(); observer.disconnect(); };
  }, [root, disputeId, userId, token, active, visible, messages, onMessagesRead, trackStaffReplies, trackMentions]);
}
