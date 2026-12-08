import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Icon from '../common/Icon.jsx';

/* Compact "⋯ More" menu for secondary row actions — keeps a table row down
   to one obviously-primary action (e.g. a trailing chevron to open the
   record) instead of a line of equally-weighted icon buttons.

   The panel is rendered through a portal at document.body, positioned from
   the trigger button's own bounding rect. A table row lives inside
   `.ta-table-scroll` (overflow-x: auto), which — per the CSS overflow spec —
   clips BOTH axes once either one is non-visible, so an absolutely
   positioned panel nested inside it got silently cut off for any row near
   the bottom of the table (or the whole menu for columns scrolled out of
   view). Rendering outside that container avoids the clipping entirely. */
export default function RowMenu({ items }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const panelRef = useRef(null);

  const place = () => {
    const btn = btnRef.current;
    if (!btn) return;
    const r = btn.getBoundingClientRect();
    const panelHeight = panelRef.current?.offsetHeight ?? 0;
    // Flip upward when there isn't room below (e.g. the table's last rows),
    // so the panel never renders off-screen.
    const openUp = r.bottom + panelHeight + 6 > window.innerHeight && r.top - panelHeight - 6 > 0;
    setPos({
      left: r.right,
      top: openUp ? r.top - 6 : r.bottom + 6,
      openUp,
    });
  };

  useLayoutEffect(() => {
    if (!open) return;
    place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (btnRef.current?.contains(e.target)) return;
      if (panelRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const esc = (e) => e.key === 'Escape' && setOpen(false);
    const reposition = () => place();
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    window.addEventListener('scroll', reposition, true);
    window.addEventListener('resize', reposition);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
      window.removeEventListener('scroll', reposition, true);
      window.removeEventListener('resize', reposition);
    };
  }, [open]);

  if (!items.length) return null;
  return (
    <span className="ta-rowmenu">
      <button
        ref={btnRef}
        type="button" className="ta-rowmenu__btn" aria-haspopup="menu" aria-expanded={open}
        title="More actions" onClick={() => setOpen((v) => !v)}
      >
        <Icon name="MoreHorizontal" size={15} />
      </button>
      {open && pos && createPortal(
        <span
          ref={panelRef}
          className="ta-rowmenu__panel ta-rowmenu__panel--portal"
          role="menu"
          style={{
            position: 'fixed',
            left: pos.left,
            top: pos.openUp ? undefined : pos.top,
            bottom: pos.openUp ? window.innerHeight - pos.top : undefined,
            transform: 'translateX(-100%)',
          }}
        >
          {items.map((it) => (
            <button
              key={it.label} type="button" role="menuitem"
              className={`ta-rowmenu__item${it.danger ? ' is-danger' : ''}`}
              disabled={it.disabled}
              onClick={() => { setOpen(false); it.onClick(); }}
            >
              {it.icon && <Icon name={it.icon} size={14} />} {it.label}
            </button>
          ))}
        </span>,
        document.body
      )}
    </span>
  );
}
