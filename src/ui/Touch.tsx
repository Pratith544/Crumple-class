import { useEffect, useRef, useState } from 'react';
import type { Controls } from '../game/input';
import { Button } from '../sim/world';
import { spot, type Screen } from './layout';

const REACH = 52;

/** Thumb controls. The side with the stick walks, the rest looks, and every button can be dragged to keep aiming. */
export function Touch({ controls, onPause, choking, screen }: { screen: Screen; choking: boolean; controls: Controls; onPause: () => void }) {
  const stick = useRef<HTMLDivElement>(null);
  const walk = useRef<{ id: number; x: number; y: number } | null>(null);
  const looks = useRef(new Map<number, { x: number; y: number; at: number }>());
  const pads = useRef<HTMLDivElement>(null);
  const [ducking, setDucking] = useState(false);
  const { size } = screen.stick;
  const reach = REACH * size;

  useEffect(() => () => controls.letGo(), [controls]);
  // When something else takes the screen for a moment, such as a call, every button is let go. Duck has to show that.
  useEffect(() => {
    const up = () => setDucking(false);
    window.addEventListener('blur', up);
    return () => window.removeEventListener('blur', up);
  }, []);
  // Stops the browser from using a finger for its own things: going back a page, zooming or selecting text.
  useEffect(() => {
    const stop = (e: TouchEvent) => { if (!(e.target as Element).closest('.pause')) e.preventDefault(); };
    const el = pads.current!;
    el.addEventListener('touchstart', stop, { passive: false });
    return () => el.removeEventListener('touchstart', stop);
  }, []);

  const place = (x: number, y: number, dx: number, dy: number, on: boolean) => {
    const s = stick.current!;
    s.classList.toggle('on', on);
    // While a thumb is on it, the stick is under the thumb. After that it goes back to its own place.
    Object.assign(s.style, on ? { left: `${x}px`, top: `${y}px`, right: 'auto', bottom: 'auto', transform: `translate(-50%, -50%) scale(${size})`, transformOrigin: 'center' } : spot('stick', screen.stick));
    (s.firstChild as HTMLElement).style.transform = `translate(${dx / size}px, ${dy / size}px)`;
  };
  const look = {
    begin: (e: React.PointerEvent) => { looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp }); },
    move: (e: React.PointerEvent) => {
      const from = looks.current.get(e.pointerId);
      if (!from) return;
      controls.drag(e.clientX - from.x, e.clientY - from.y, (e.timeStamp - from.at) / 1000);
      looks.current.set(e.pointerId, { x: e.clientX, y: e.clientY, at: e.timeStamp });
    },
    end: (e: React.PointerEvent) => { looks.current.delete(e.pointerId); },
  };
  const capture = (e: React.PointerEvent) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* the finger has already lifted */ } };

  const hold = (button: number) => ({
    onPointerDown: (e: React.PointerEvent) => { capture(e); controls.press(button, true); look.begin(e); },
    onPointerMove: look.move,
    onPointerUp: (e: React.PointerEvent) => { controls.press(button, false); look.end(e); },
    onPointerCancel: (e: React.PointerEvent) => { controls.press(button, false); look.end(e); },
  });

  return (
    <div className="pads" ref={pads}>
      <div
        className="field"
        onPointerDown={(e) => {
          capture(e);
          const box = e.currentTarget.getBoundingClientRect();
          const across = screen.stick.side === 'right' ? box.right - e.clientX : e.clientX - box.left;
          if (across < box.width * 0.42) {
            // A new thumb on the walking side always takes over, even if the phone never said that the last one was lifted.
            looks.current.delete(e.pointerId);
            walk.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
            place(e.clientX - box.left, e.clientY - box.top, 0, 0, true);
          } else look.begin(e);
        }}
        onPointerMove={(e) => {
          const w = walk.current;
          if (w?.id !== e.pointerId) { look.move(e); return; }
          let dx = e.clientX - w.x;
          let dy = e.clientY - w.y;
          const far = Math.hypot(dx, dy);
          if (far > reach) { dx *= reach / far; dy *= reach / far; }
          const box = e.currentTarget.getBoundingClientRect();
          place(w.x - box.left, w.y - box.top, dx, dy, true);
          controls.walk(dx / reach, dy / reach);
        }}
        onPointerUp={lift} onPointerCancel={lift}
      />
      <div className="stick" ref={stick} style={spot('stick', screen.stick)} aria-hidden="true"><i /></div>
      <button className="pause" style={spot('pause', screen.pause)} aria-label="Pause" onClick={onPause}><svg viewBox="0 0 24 24"><path d="M8 5v14M16 5v14" /></svg></button>
      <button className={choking ? 'knob throw choking' : 'knob throw'} style={spot('throw', screen.throw)} {...hold(Button.throw)}>Throw</button>
      {screen.second.on && <button className={choking ? 'knob throw second choking' : 'knob throw second'} style={spot('second', screen.second)} {...hold(Button.throw)}>Throw</button>}
      <button className="knob slap" style={spot('slap', screen.slap)} {...hold(Button.ruler)}>Ruler</button>
      <button className="knob again" style={spot('again', screen.again)} {...hold(Button.reload)}>Reload</button>
      <button className="knob duck" style={spot('duck', screen.duck)} aria-pressed={ducking} onPointerDown={(e) => { capture(e); look.begin(e); controls.press(Button.crouch, !ducking); setDucking(!ducking); }} onPointerMove={look.move} onPointerUp={look.end} onPointerCancel={look.end}>{ducking ? 'Stand' : 'Duck'}</button>
    </div>
  );

  function lift(e: React.PointerEvent) {
    if (walk.current?.id !== e.pointerId) { look.end(e); return; }
    walk.current = null;
    controls.walk(0, 0);
    place(0, 0, 0, 0, false);
  }
}
