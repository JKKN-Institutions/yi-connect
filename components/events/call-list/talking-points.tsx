'use client';

/**
 * "This year" box on a call card: 2-4 lines a desk prepared from chapter
 * records (what this member took part in, organized or contributed), so the
 * caller can refer to it on the call. Shows the first 2 lines; "more" opens
 * the rest. Renders nothing when there is no text.
 */

import { useEffect, useRef, useState } from 'react';

export function TalkingPoints({ text }: { text?: string | null }) {
  const body = text?.trim();
  const ref = useRef<HTMLParagraphElement>(null);
  const [open, setOpen] = useState(false);
  const [overflows, setOverflows] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el || open) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [body, open]);

  if (!body) return null;

  return (
    <div
      className='rounded-md border border-dashed bg-muted/40 px-3 py-2 text-sm text-muted-foreground'
      data-testid='talking-points'
    >
      <div className='mb-0.5 text-xs font-medium uppercase tracking-wide text-foreground/70'>This year</div>
      <p ref={ref} className={`whitespace-pre-line break-words ${open ? '' : 'line-clamp-2'}`}>
        {body}
      </p>
      {(overflows || open) && (
        <button
          type='button'
          className='mt-1 text-xs font-medium text-orange-700 underline-offset-2 hover:underline'
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {open ? 'less' : 'more'}
        </button>
      )}
    </div>
  );
}
