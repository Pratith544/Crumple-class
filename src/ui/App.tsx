import { useCallback, useEffect, useRef, useState } from 'react';
import type { BotLevel } from '../game/bot';
import { Session, type Note, type Status } from '../game/session';
import { RULES, SUPPLIES } from '../sim/world';
import { COLOURS, NAMES } from '../view/papers';
import { SupplyIcon } from './icons';
import { Touch } from './Touch';

const LEVELS: { id: BotLevel; name: string }[] = [{ id: 'easy', name: 'Easy' }, { id: 'normal', name: 'Normal' }, { id: 'hard', name: 'Hard' }];
const SPEEDS = [0.5, 1, 2];
const WITH = ['a pencil', 'a paper ball', 'an eraser', 'a sharpener', 'a ruler'];
const SAVED = 'crumple-class';

function saved(): { sensitivity: number; level: BotLevel } {
  try { return { sensitivity: 1, level: 'easy', ...JSON.parse(localStorage.getItem(SAVED) ?? '{}') }; } catch { return { sensitivity: 1, level: 'easy' }; }
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const session = useRef<Session | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [level, setLevel] = useState<BotLevel>(() => saved().level);
  const [sensitivity, setSensitivity] = useState(() => saved().sensitivity);
  const [sound, setSound] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [touch, setTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let s: Session;
    try { s = new Session(canvas.current!, setStatus); } catch { setFailed(true); return; }
    session.current = s;
    if (import.meta.env.DEV) Object.assign(window, { session: s });
    return () => { s.destroy(); session.current = null; };
  }, []);

  useEffect(() => {
    if (session.current) session.current.controls.sensitivity = sensitivity;
    try { localStorage.setItem(SAVED, JSON.stringify({ sensitivity, level })); } catch { /* private window */ }
  }, [sensitivity, level]);

  // Laptops with a touch screen can do both, so go by what was used last.
  useEffect(() => {
    const onDown = (e: PointerEvent) => setTouch(e.pointerType !== 'mouse');
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);
  useEffect(() => { if (session.current) session.current.controls.touch = touch; }, [touch]);

  const phase = status?.phase ?? 'menu';
  const paused = status?.paused ?? false;

  useEffect(() => {
    // While the mouse is captured, the browser uses Esc to release it, and that pauses the game.
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'replay' || (phase === 'play' && !paused))) session.current?.pause(!paused);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, paused]);

  const start = useCallback(() => { (document.activeElement as HTMLElement | null)?.blur(); session.current?.start(level); }, [level]);
  const changeSpeed = (s: number) => { setSpeed(s); session.current?.setSpeed(s); };
  const watch = () => { changeSpeed(1); session.current?.watch(); };
  const toggleSound = () => { const s = session.current!.sound; s.on = !sound; s.wake(); setSound(!sound); };
  const settings = <Settings sensitivity={sensitivity} setSensitivity={setSensitivity} sound={sound} toggleSound={toggleSound} touch={touch} />;

  if (failed) return <main className="failed"><h1>Crumple Class</h1><p>This browser could not start 3D graphics. Turn on hardware acceleration in its settings, or try another browser.</p></main>;

  return (
    <main className={touch ? `${phase} fingers` : phase}>
      <canvas ref={canvas} role="img" aria-label="A classroom seen in 3D" />

      {status && (phase === 'play' || phase === 'replay') && <Hud status={status} replay={phase === 'replay'} onChoose={touch && phase === 'play' ? (i) => { session.current!.controls.slot = i; } : undefined} />}
      {phase === 'play' && !paused && !status?.ended && touch && <Touch controls={session.current!.controls} onPause={() => session.current?.pause(true)} />}

      {phase === 'menu' && (
        <Page>
          <h1>Crumple Class</h1>
          <p>The teacher is out for three minutes. Crumple {RULES.winScore} classmates before the bell.</p>
          <div className="choice" role="group" aria-label="How good the others are">
            {LEVELS.map((l) => <button key={l.id} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>{l.name}</button>)}
          </div>
          <button className="main" onClick={start}>Start the paper fight</button>
          {touch && <FullScreen />}
          <Keys touch={touch} />
        </Page>
      )}

      {phase === 'play' && paused && (
        <Page>
          <h2>Paused</h2>
          <button className="main" onClick={(e) => { e.currentTarget.blur(); session.current?.pause(false); }}>Back to class</button>
          {settings}
          {touch && <FullScreen />}
          <Keys touch={touch} />
          <button className="link" onClick={() => session.current?.menu()}>Leave this match</button>
        </Page>
      )}

      {phase === 'over' && status && (
        <Page>
          <h2>{status.winner < 0 ? 'It’s a tie' : status.winner === 0 ? 'Top of the class' : `${NAMES[status.winner]} wins`}</h2>
          <ol className="marks">
            {status.scores.map((score, who) => ({ score, who })).sort((a, b) => b.score - a.score).map(({ score, who }) => (
              <li key={who}><b style={{ color: COLOURS[who] }}>{NAMES[who]}</b><span>{score}</span></li>
            ))}
          </ol>
          <button className="main" onClick={start}>Play again</button>
          <button onClick={watch}>Watch the replay</button>
          <button className="link" onClick={() => session.current?.menu()}>Back to the start</button>
          {status.verdict && (status.verdict.exact
            ? <p className="small">Replay checked: it matches the match exactly.</p>
            : <p className="small bad">Replay check failed at {(status.verdict.tick / 60).toFixed(1)} seconds. {status.verdict.reason}</p>)}
        </Page>
      )}

      {phase === 'replay' && status && (
        <div className="player" role="group" aria-label="Replay controls">
          {status.ended ? <button className="main" onClick={watch}>Watch again</button>
            : <button className="main" onClick={() => session.current?.pause(!paused)}>{paused ? 'Play' : 'Pause'}</button>}
          <div className="track" role="progressbar" aria-label="Replay progress" aria-valuenow={Math.round(status.progress * 100)}><i style={{ width: `${status.progress * 100}%` }} /></div>
          <label>See through <select value={status.eyes} onChange={(e) => session.current?.look(Number(e.target.value))}>
            {NAMES.map((n, i) => <option key={n} value={i}>{n}</option>)}<option value={-1}>The whole room</option>
          </select></label>
          <div className="choice" role="group" aria-label="Speed">{SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} onClick={() => changeSpeed(s)}>{s}×</button>)}</div>
          <button onClick={() => session.current?.leaveReplay()}>Close replay</button>
        </div>
      )}
    </main>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <div className="page">{children}</div>;
}

function Settings({ sensitivity, setSensitivity, sound, toggleSound, touch }: { touch: boolean; sensitivity: number; setSensitivity: (n: number) => void; sound: boolean; toggleSound: () => void }) {
  return (
    <div className="settings">
      <label htmlFor="speed">{touch ? 'Turning speed' : 'Mouse speed'}</label>
      <input id="speed" type="range" min={0.3} max={2.5} step={0.1} value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} />
      <button aria-pressed={sound} onClick={toggleSound}>{sound ? 'Sound on' : 'Sound off'}</button>
    </div>
  );
}

/** A phone's browser bars take a lot of room. iPhones do not allow this, so the button is left out there. */
function FullScreen() {
  const [on, setOn] = useState(() => document.fullscreenElement !== null);
  useEffect(() => {
    const change = () => setOn(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', change);
    return () => document.removeEventListener('fullscreenchange', change);
  }, []);
  if (!document.fullscreenEnabled) return null;
  return <button onClick={() => void (on ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {})}>{on ? 'Leave full screen' : 'Full screen'}</button>;
}

function Keys({ touch }: { touch: boolean }) {
  if (touch) return (
    <dl className="keys">
      <div><dt>Left thumb</dt><dd>drag to walk</dd></div>
      <div><dt>Right thumb</dt><dd>drag to look around</dd></div>
      <div><dt>Throw</dt><dd>hold, and drag to aim</dd></div>
      <div><dt>Ruler</dt><dd>slap, or bat things back</dd></div>
      <div><dt>Bottom cards</dt><dd>tap to choose what to throw</dd></div>
    </dl>
  );
  return (
    <dl className="keys">
      <div><dt>Mouse</dt><dd>look, click to throw</dd></div>
      <div><dt>W A S D</dt><dd>walk</dd></div>
      <div><dt>1 to 4</dt><dd>choose what to throw</dd></div>
      <div><dt>R</dt><dd>reload</dd></div>
      <div><dt>Right click or F</dt><dd>ruler: slap, or bat things back</dd></div>
      <div><dt>Shift</dt><dd>duck behind a desk</dd></div>
    </dl>
  );
}

function Hud({ status, replay, onChoose }: { status: Status; replay: boolean; onChoose?: (slot: number) => void }) {
  const { me, eyes } = status;
  const time = Math.max(0, status.secondsLeft);
  const reloading = me ? me.reload[me.slot] : 0;
  return (
    <div className="hud">
      <ul className="register">
        {status.scores.map((s, i) => <li key={i} className={i === eyes ? 'mine' : ''}><i style={{ background: COLOURS[i] }} />{NAMES[i]}<b>{s}</b></li>)}
      </ul>
      <time className={time <= 15 ? 'low' : ''}>{Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}</time>
      <ul className="notes" aria-live="polite">{status.notes.map((n) => <li key={n.id}><Told note={n} /></li>)}</ul>

      {me && me.out === 0 && (
        <>
          <div className="cross" aria-hidden="true" />
          {status.landed > 0 && <svg key={status.landed} className={status.landedBig ? 'tick big' : 'tick'} viewBox="0 0 40 40" aria-hidden="true"><path d="M8 21 L17 31 L34 7" /></svg>}
          {reloading > 0 && <div className="reload"><span>{SUPPLIES[me.slot].reloading}…</span><i style={{ width: `${reloading * 100}%` }} /></div>}
          <div className="health" role="img" aria-label={`Health ${me.hp} of ${RULES.hp}`}>
            <span className={me.hp <= 30 ? 'low' : ''} style={{ width: `${me.hp}%` }} /><b>{me.hp}</b>
          </div>
          <ul className="supplies">
            {SUPPLIES.map((s, i) => (
              <li key={s.name} className={i === me.slot ? 'chosen' : ''} aria-current={i === me.slot} onPointerDown={onChoose && (() => onChoose(i))}>
                <kbd>{i + 1}</kbd><SupplyIcon kind={i} /><span>{s.name}</span><b>{me.ammo[i]}</b>
                {me.reload[i] > 0 && <i style={{ width: `${me.reload[i] * 100}%` }} />}
              </li>
            ))}
          </ul>
        </>
      )}
      {status.taken > 0 && me && <div key={status.taken} className="ouch" aria-hidden="true" />}
      {me && me.out > 0 && status.lastOut && (
        <div className="outed">
          <strong>{status.lastOut.by === eyes ? 'You crumpled yourself' : `Crumpled by ${NAMES[status.lastOut.by]}`}</strong>
          <span>with {WITH[status.lastOut.how]}. Unfolding in {me.out}</span>
        </div>
      )}
      {replay && <strong className="stamp">Replay</strong>}
    </div>
  );
}

function Told({ note: { by, who, how } }: { note: Note }) {
  const name = (i: number) => <b style={{ color: COLOURS[i] }}>{NAMES[i]}</b>;
  return by === who ? <>{name(who)} got caught by their own {WITH[how].split(' ').slice(1).join(' ')}</> : <>{name(by)} crumpled {name(who)} with {WITH[how]}</>;
}
