import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REWARD, SUPPLIES } from '../sim/world';
import { SupplyIcon } from './icons';
import { ALL, BIGGEST, FAINTEST, PARTS, placeAt, readLayout, SMALLEST, spot, type Box, type Layout, type Part, type Place } from './layout';

const PRESSED: Part[] = ['throw', 'second', 'slap', 'again', 'duck', 'cards', 'pause'];

/** Goes by the shape of the screen, the same way as the style sheet does. */
export function useWhich(): 'wide' | 'tall' {
  const [tall, setTall] = useState(() => window.matchMedia('(orientation: portrait)').matches);
  useEffect(() => {
    const m = window.matchMedia('(orientation: portrait)');
    const change = () => setTall(m.matches);
    change();
    m.addEventListener('change', change);
    return () => m.removeEventListener('change', change);
  }, []);
  return tall ? 'tall' : 'wide';
}

/** Move and resize everything on a phone's screen. Nothing is kept until Save. */
export function Editor({ layout, save, close }: { layout: Layout; save: (l: Layout) => void; close: () => void }) {
  const which = useWhich();
  const [draft, setDraft] = useState(layout);
  const [chosen, setChosen] = useState<Part>('throw');
  const [clash, setClash] = useState('');
  const [low, setLow] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const safe = useRef<HTMLDivElement>(null);
  const parts = useRef<Partial<Record<Part, HTMLDivElement | null>>>({});
  const grab = useRef<{ id: number; x: number; y: number } | null>(null);
  const screen = draft[which];
  const place = screen[chosen];
  const { end } = place;

  const change = (part: Part, to: Partial<Place>) => setDraft((d) => ({ ...d, [which]: { ...d[which], [part]: { ...d[which][part], ...to } } }));

  // Without this, a phone scrolls, zooms or goes back a page while you drag.
  useEffect(() => {
    const el = root.current!;
    const stop = (e: TouchEvent) => { if ((e.target as Element).closest('.part')) e.preventDefault(); };
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);

  /** Edges of an element, measured from the corner of the screen. */
  const edges = (el: Element): Box => {
    const [a, b] = [root.current!.getBoundingClientRect(), el.getBoundingClientRect()];
    return { left: b.left - a.left, top: b.top - a.top, right: b.right - a.left, bottom: b.bottom - a.top };
  };

  // The panel gets out of the way of what you are moving. It belongs at the top, where there is usually nothing.
  useLayoutEffect(() => {
    const [box, all, own] = [edges(parts.current[chosen]!), root.current!.getBoundingClientRect(), edges(panel.current!)];
    const top = which === 'wide' ? 0 : all.height * 0.27;
    setLow(end === 'top' && box.right > own.left && box.left < own.right && box.top < top + own.bottom - own.top + 12 && box.bottom > top);
  }, [screen, chosen, which, end]);

  useLayoutEffect(() => {
    const boxes = PRESSED.filter((p) => screen[p].on).map((p) => ({ p, box: edges(parts.current[p]!) }));
    const area = (b: Box) => Math.max(0, b.right - b.left) * Math.max(0, b.bottom - b.top);
    for (const [i, { p, box: a }] of boxes.entries()) for (const { p: q, box: b } of boxes.slice(i + 1)) {
      const both = a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top
        ? area({ left: Math.max(a.left, b.left), top: Math.max(a.top, b.top), right: Math.min(a.right, b.right), bottom: Math.min(a.bottom, b.bottom) }) : 0;
      if (both > 0.3 * Math.min(area(a), area(b))) { setClash(`${PARTS[p].name} and ${PARTS[q].name} are on top of each other.`); return; }
    }
    setClash('');
  }, [screen]);

  const drag = (part: Part) => ({
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => {
      setChosen(part);
      if (!screen[part].on) { change(part, { on: true }); return; }
      if (grab.current) return; // a second finger does not take over
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger has already lifted */ }
      const box = e.currentTarget.getBoundingClientRect();
      grab.current = { id: e.pointerId, x: e.clientX - box.left, y: e.clientY - box.top };
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>) => {
      const g = grab.current;
      if (g?.id !== e.pointerId) return;
      const all = root.current!.getBoundingClientRect();
      const { width, height } = e.currentTarget.getBoundingClientRect();
      const left = Math.max(0, Math.min(all.width - width, e.clientX - all.left - g.x));
      const top = Math.max(0, Math.min(all.height - height, e.clientY - all.top - g.y));
      const to = placeAt({ left, top, right: left + width, bottom: top + height }, edges(safe.current!), all.width, all.height);
      if (to.side === 'middle' && Math.abs(to.x) < 7) to.x = 0; // easy to put exactly in the middle
      change(part, to);
    },
    onPointerUp: (e: React.PointerEvent) => { if (grab.current?.id === e.pointerId) grab.current = null; },
    onPointerCancel: (e: React.PointerEvent) => { if (grab.current?.id === e.pointerId) grab.current = null; },
  });
  const next = (by: number) => setChosen(ALL[(ALL.indexOf(chosen) + by + ALL.length) % ALL.length]);

  return (
    <div className="editor" ref={root}>
      <div className="safe" ref={safe} />
      {ALL.map((part) => (
        <div
          key={`${which}${part}`} ref={(el) => { parts.current[part] = el; }} {...drag(part)}
          className={`part${part === chosen ? ' chosen' : ''}${screen[part].on ? '' : ' missing'}`}
          style={{ ...spot(part, screen[part]), width: part === 'scores' ? undefined : PARTS[part].width, height: part === 'scores' ? undefined : PARTS[part].height }}
        ><Look part={part} on={screen[part].on} /></div>
      ))}
      <div ref={panel} className={low ? 'panel low' : 'panel'} role="group" aria-label="Change your buttons">
        <div className="which">
          <button aria-label="The one before" onClick={() => next(-1)}>‹</button>
          <b>{PARTS[chosen].name}</b>
          <button aria-label="The next one" onClick={() => next(1)}>›</button>
        </div>
        {place.on ? (
          <div className="sliders">
            <label htmlFor="size">Size</label><input id="size" type="range" min={SMALLEST} max={BIGGEST} step={0.05} value={place.size} onChange={(e) => change(chosen, { size: Number(e.target.value) })} />
            <label htmlFor="clear">Opacity</label><input id="clear" type="range" min={FAINTEST} max={1} step={0.05} value={place.clear} onChange={(e) => change(chosen, { clear: Number(e.target.value) })} />
          </div>
        ) : <button onClick={() => change(chosen, { on: true })}>Add this button</button>}
        {chosen === 'second' && place.on && <button onClick={() => change(chosen, { on: false })}>Remove this button</button>}
        <p className={clash ? 'small bad' : 'small'} role="status">{clash || (chosen === 'stick' ? 'Put it on the right to walk with your right thumb.' : 'Drag anything to where you want it.')}</p>
        <div className="ends">
          <button onClick={() => setDraft((d) => ({ ...d, [which]: readLayout(null)[which] }))}>Reset</button>
          <button onClick={close}>Cancel</button>
          <button className="main" onClick={() => save(draft)}>Save</button>
        </div>
      </div>
    </div>
  );
}

/** What each part looks like in the game. */
function Look({ part, on }: { part: Part; on: boolean }) {
  if (!on) return <span className="add">+ 2nd Throw</span>;
  if (part === 'stick') return <div className="stick"><i /></div>;
  if (part === 'cards') return <ul className="supplies">{SUPPLIES.slice(0, REWARD + 1).map((s, i) => <li key={s.name} className={i === 0 ? 'chosen' : ''}><SupplyIcon kind={i} /><b>{s.amount}</b></li>)}</ul>;
  if (part === 'health') return <div className="health"><svg viewBox="0 0 24 24"><path d="M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z" /></svg><div><span style={{ width: '100%' }} /></div><b>100</b></div>;
  if (part === 'scores') return <ul className="register">{['You', 'Classmate', 'Classmate', 'Classmate'].map((n, i) => <li key={i}><span className={i ? 'who bot' : 'who person'}><span>{n}</span></span><b>{3 - i}</b></li>)}</ul>;
  if (part === 'pause') return <div className="pause"><svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" /></svg></div>;
  return <div className={`knob ${part === 'second' ? 'throw second' : part}`}>{part === 'second' ? 'Throw' : PARTS[part].name}</div>;
}
