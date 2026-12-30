import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AimHelp } from '../game/aim';
import type { BotLevel } from '../game/bot';
import type { Member } from '../game/cast';
import type { GyroMode, GyroState } from '../game/gyro';
import { fatesOf, ranked } from '../game/fates';
import { Session, type Note, type Status } from '../game/session';
import { lastClass } from '../net/last';
import { DUSTER, PEN, REWARD, RULES, SUPPLIES } from '../sim/world';
import { Cheer } from './Cheer';
import { Away, canGoOnline, forgetInvite, Friends, hasInvite, invite, Lobby, People } from './Class';
import { Editor, useWhich } from './Editor';
import { Ending, FATE } from './Ending';
import { SupplyIcon } from './icons';
import { loadLayout, saveLayout, spot, type Screen } from './layout';
import { Endings, WhatIfs } from './WhatIf';
import { Line } from './Line';
import { loadProfile, ProfileCard, saveProfile } from './Profile';
import { Touch } from './Touch';
import { Who } from './Who';

const LEVELS: { id: BotLevel; name: string }[] = [{ id: 'easy', name: 'Easy' }, { id: 'normal', name: 'Normal' }, { id: 'hard', name: 'Hard' }];
const AIMS: { id: AimHelp; name: string }[] = [{ id: 'off', name: 'Off' }, { id: 'normal', name: 'Normal' }, { id: 'strong', name: 'Strong' }];
const GYROS: { id: GyroMode; name: string }[] = [{ id: 'off', name: 'Off' }, { id: 'throwing', name: 'Throwing' }, { id: 'always', name: 'Always' }];
const SPEEDS = [0.5, 1, 2];
const WITH = ['a pencil', 'a paper ball', 'an eraser', 'an ink pen', 'a duster', 'a conical flask', 'a ruler'];
const SAVED = 'crumple-class';

function saved(): { sensitivity: number; level: BotLevel; aim: AimHelp; gyro: GyroMode; gyroSpeed: number; autoReload: boolean; sound: boolean } {
  const usual = { gyro: 'off' as GyroMode, gyroSpeed: 1.5, sensitivity: 1, level: 'easy' as BotLevel, aim: 'normal' as AimHelp, autoReload: true, sound: true };
  try {
    // What was saved can be old or damaged, so take over only what makes sense.
    const old = JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Record<string, unknown>;
    return {
      sensitivity: typeof old.sensitivity === 'number' && old.sensitivity >= 0.3 && old.sensitivity <= 2.5 ? old.sensitivity : usual.sensitivity,
      level: LEVELS.find((l) => l.id === old.level)?.id ?? usual.level,
      gyro: GYROS.find((g) => g.id === old.gyro)?.id ?? usual.gyro,
      gyroSpeed: typeof old.gyroSpeed === 'number' && old.gyroSpeed >= 0.5 && old.gyroSpeed <= 4 ? old.gyroSpeed : usual.gyroSpeed,
      aim: AIMS.find((a) => a.id === old.aim)?.id ?? usual.aim,
      autoReload: old.autoReload !== false,
      sound: old.sound !== false,
    };
  } catch { return usual; }
}

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const session = useRef<Session | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [level, setLevel] = useState<BotLevel>(() => saved().level);
  const [sensitivity, setSensitivity] = useState(() => saved().sensitivity);
  const [gyro, setGyro] = useState(() => saved().gyro);
  const [gyroSpeed, setGyroSpeed] = useState(() => saved().gyroSpeed);
  const [aim, setAim] = useState(() => saved().aim);
  const [autoReload, setAutoReload] = useState(() => saved().autoReload);
  const [sound, setSound] = useState(() => saved().sound);
  const [speed, setSpeed] = useState(1);
  const [touch, setTouch] = useState(() => window.matchMedia('(pointer: coarse)').matches);
  const [profile, setProfile] = useState(loadProfile);
  const [page, setPage] = useState<'home' | 'friends'>(invite ? 'friends' : 'home');
  const [failed, setFailed] = useState(false);
  const [broken, setBroken] = useState<Error | null>(null);
  if (broken) throw broken; // `Safe` shows what to do
  const [layout, setLayout] = useState(loadLayout);
  const [editing, setEditing] = useState(false);
  const screen = layout[useWhich()];

  useEffect(() => {
    let s: Session;
    try { s = new Session(canvas.current!, setStatus, setBroken); } catch (e) {
      console.error(e);
      // Only blame the graphics if it was the graphics
      if (/webgl/i.test(String(e))) setFailed(true); else setBroken(e instanceof Error ? e : new Error(String(e)));
      return;
    }
    session.current = s;
    if (import.meta.env.DEV) Object.assign(window, { session: s });
    return () => { s.destroy(); session.current = null; };
  }, []);

  useEffect(() => {
    if (session.current) { session.current.controls.sensitivity = sensitivity; session.current.aim.level = aim; session.current.gyro.speed = gyroSpeed; session.current.gyro.mode = touch ? gyro : 'off'; if (gyro === 'off') session.current.gyro.sleep(); session.current.autoReload = autoReload; session.current.sound.on = sound; }
    try { localStorage.setItem(SAVED, JSON.stringify({ sensitivity, level, aim, gyro, gyroSpeed, autoReload, sound })); } catch { /* private window */ }
  }, [sensitivity, level, aim, gyro, gyroSpeed, touch, autoReload, sound]);

  useEffect(() => saveProfile(profile), [profile]);

  // Add what happened since the last time. That can be more than one match, if they were played in the background.
  const counted = useRef({ finished: 0, won: 0, crumpled: 0 });
  useEffect(() => {
    if (!status || status.finished === counted.current.finished) return;
    const { finished, won, crumpled } = status;
    const before = counted.current;
    counted.current = { finished, won, crumpled };
    setProfile((p) => ({ ...p, played: p.played + finished - before.finished, won: p.won + won - before.won, crumpled: p.crumpled + crumpled - before.crumpled }));
  }, [status]);

  // Laptops with a touch screen can do both, so go by what was used last.
  useEffect(() => {
    const onDown = (e: PointerEvent) => setTouch(e.pointerType !== 'mouse');
    window.addEventListener('pointerdown', onDown, true);
    return () => window.removeEventListener('pointerdown', onDown, true);
  }, []);
  useEffect(() => { if (session.current) session.current.controls.touch = touch; }, [touch]);

  const phase = status?.phase ?? 'menu';
  const paused = status?.paused ?? false;
  // The next match of a class can begin while someone is still moving their buttons.
  useEffect(() => setEditing(false), [phase, paused]);

  useEffect(() => {
    // While the mouse is captured, the browser uses Esc to release it, and that pauses the game.
    const onKey = (e: KeyboardEvent) => {
      if ((e.code === 'Escape' || e.code === 'KeyP') && (phase === 'replay' || (phase === 'play' && !paused))) session.current?.pause(!paused);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, paused]);

  const start = useCallback(() => { (document.activeElement as HTMLElement | null)?.blur(); session.current?.start(level, profile); }, [level, profile]);
  const room = status?.room ?? null;
  // A second try is yours alone, even if the match it comes from was played with friends.
  const online = status?.trial ? null : room;
  const enter = (code: string | null) => { forgetInvite(); session.current?.enter({ name: profile.name, look: profile.look }, code); };
  const retry = () => session.current?.retry();
  const carryOn = () => session.current?.carryOn();
  // Looked up once: it is only for coming back after this page was closed, reloaded or left by accident.
  const last = useMemo(() => (room || phase !== 'menu' ? null : lastClass()), [room === null, phase]);
  const goBack = () => { forgetInvite(); if (last) session.current?.enter({ name: profile.name, look: profile.look }, last.code, last.hosting); };
  const startRoom = () => { (document.activeElement as HTMLElement | null)?.blur(); session.current?.startRoom(); };
  const leaveRoom = () => { session.current?.leaveRoom(); setPage('friends'); };
  const cast = status?.cast ?? [];
  const changeSpeed = (s: number) => { setSpeed(s); session.current?.setSpeed(s); };
  const watch = (from = 0) => { changeSpeed(1); session.current?.watch(from); };
  const toggleSound = () => { const s = session.current!.sound; s.on = !sound; s.wake(); setSound(!sound); };
  const fates = fatesOf(status?.scores ?? []);
  // An iPhone asks for permission, and it only does that right inside a tap.
  const chooseGyro = (mode: GyroMode) => { setGyro(mode); const g = session.current!.gyro; g.mode = mode; void g.wake(true); };
  const settings = <Settings sensitivity={sensitivity} setSensitivity={setSensitivity} sound={sound} toggleSound={toggleSound} touch={touch} aim={aim} setAim={setAim} gyro={gyro} setGyro={chooseGyro} gyroSpeed={gyroSpeed} setGyroSpeed={setGyroSpeed} gyroState={status?.gyro ?? 'unknown'} autoReload={autoReload} setAutoReload={setAutoReload} />;

  const lastButton = last && canGoOnline && !hasInvite() && <button className="back" onClick={goBack}>Go back to class {last.code}</button>;

  if (failed) return <main className="failed"><h1>Crumple Class</h1><p>This browser could not start 3D graphics.</p><ol><li>In Chrome or Edge, open Settings, then System, and turn on graphics acceleration.</li><li>Close the browser completely and open it again.</li><li>Still not working? Try another browser, or update your laptop’s graphics driver.</li></ol></main>;

  return (
    <main className={touch ? `${phase} fingers` : phase}>
      <canvas ref={canvas} role="img" aria-label="A classroom seen in 3D" />

      {status && !editing && (phase === 'play' || phase === 'replay') && <Hud status={status} small={touch} screen={touch ? screen : undefined} replay={phase === 'replay'} onChoose={touch && phase === 'play' ? (i) => { session.current!.controls.choose(i); } : undefined} />}
      {phase === 'play' && !paused && !status?.ended && touch && <Touch key={status?.trial ? 'try' : 'match'} screen={screen} choking={(status?.me?.cough ?? 0) > 0} controls={session.current!.controls} onPause={() => session.current?.pause(true)} />}

      {editing && <Editor layout={layout} save={(l) => { setLayout(l); saveLayout(l); setEditing(false); }} close={() => setEditing(false)} />}

      {phase === 'menu' && status && !editing && (
        <Page>
          {room ? <Lobby room={room} levels={LEVELS} setUp={(l, bots, seconds) => session.current?.setUpRoom(l, bots, seconds)} start={startRoom} leave={leaveRoom} lock={(on) => session.current?.lockRoom(on)} remove={(n, name) => session.current?.removeFromRoom(n, name)} retry={retry} carryOn={carryOn} />
            : page === 'friends' ? <><Friends extra={lastButton} enter={enter} back={() => { forgetInvite(); setPage('home'); }} /><ProfileCard profile={profile} change={setProfile} /></> : (
              <>
                <h1>Crumple Class</h1>
                <p>The teacher is out for three minutes. Whoever crumples the most classmates before the bell wins.</p>
                <ProfileCard profile={profile} change={setProfile} />
                {lastButton}
                <button className="main" onClick={start}>Play against bots</button>
                <div className="choice" role="group" aria-label="How good the bots are">
                  {LEVELS.map((l) => <button key={l.id} aria-pressed={level === l.id} onClick={() => setLevel(l.id)}>{l.name}</button>)}
                </div>
                <button onClick={() => setPage('friends')}>Play with friends</button>
                {touch && <p className="small upright">Turn your phone sideways to see more of the room.</p>}
                {touch && <button onClick={() => setEditing(true)}>Move the buttons</button>}
                {touch && <FullScreen />}
                <details><summary>How to play</summary><Keys touch={touch} lefty={screen.stick.side === 'right'} /></details>
              </>
            )}
        </Page>
      )}

      {phase === 'play' && paused && !editing && (
        <Page>
          <h2>{online ? 'Taking a break' : 'Paused'}</h2>
          {online && <p>The match carries on without you.</p>}
          {online && online.hosting && online.people.length > 1 && <People room={online} remove={(n, name) => session.current?.removeFromRoom(n, name)} />}
          <button className="main" onClick={(e) => { e.currentTarget.blur(); session.current?.pause(false); }}>Back to class</button>
          {status?.trial && <button onClick={(e) => { e.currentTarget.blur(); session.current?.tryAgain(); }}>Start this moment again</button>}
          {settings}
          {touch && <button onClick={() => setEditing(true)}>Move the buttons</button>}
          {touch && <FullScreen />}
          <Keys touch={touch} lefty={screen.stick.side === 'right'} />
          <button className="link" onClick={() => (status?.trial ? session.current?.showOriginal() : room ? leaveRoom() : session.current?.menu())}>{status?.trial ? 'Stop this second try' : !room ? 'Leave this match' : room.hosting && room.people.length > 1 ? 'Leave, and end the match for everyone' : 'Leave the class'}</button>
        </Page>
      )}

      {phase === 'play' && !paused && online?.away && <div className="lost"><Away room={online} carryOn={carryOn} /></div>}

      {phase === 'over' && status && status.scene >= 0 && <Ending scene={status.scene} scores={status.scores} cast={cast} mine={status.mine} skip={() => session.current?.skipScenes()} />}

      {phase === 'over' && status?.trial && <Page><Endings status={status} session={session.current!} watch={watch} /></Page>}

      {phase === 'over' && status && !status.trial && status.scene < 0 && (
        <Page>
          <h2>{status.winner < 0 ? 'It’s a tie' : status.winner === status.mine ? 'Top of the class' : `${cast[status.winner]?.name} wins`}</h2>
          <ol className={cast.length > 6 ? 'marks many' : 'marks'}>
            {ranked(status.scores).map((who) => (
              <li key={who}><Who member={cast[who]} />{who === status.mine && <em>you</em>}<i className={`fate ${fates[who]}`}>{FATE[fates[who]]}</i><span>{status.scores[who]}</span></li>
            ))}
          </ol>
          {!room ? <button className="main" onClick={start}>Play again</button>
            : room.state === 'closed' ? <><p role="alert">{room.problem}</p>{!room.final && <button className="main" onClick={retry}>Try to get back in</button>}</>
              : room.state === 'joining' ? <p role="status">{room.news} Getting back into class {room.code}…</p>
              : room.away ? <Away room={room} carryOn={carryOn} />
              : room.hosting ? <>{room.news && <p className="news" role="status">{room.news}</p>}{room.total < 2 ? <p role="status">Waiting for your friends to come back…</p> : <button className="main" onClick={startRoom}>Start the next match</button>}</>
                : <p role="status">Waiting for {room.people.find((p) => p.host)?.name ?? 'the host'} to start the next match.</p>}
          <WhatIfs session={session.current!} match={status.finished} />
          <button onClick={() => watch()}>Watch the replay</button>
          {room && room.state !== 'closed' ? <button className="link" onClick={() => session.current?.menu()}>Back to the class</button>
            : <button className="link" onClick={() => (room ? leaveRoom() : session.current?.menu())}>Back to the start</button>}
          {status.verdict && (status.verdict.exact
            ? <p className="small">Replay checked: it matches the match exactly.</p>
            : <p className="small bad">Replay check failed at {(status.verdict.tick / 60).toFixed(1)} seconds. {status.verdict.reason}</p>)}
        </Page>
      )}

      {phase === 'replay' && status && (
        <div className="player" role="group" aria-label="Replay controls">
          {status.ended ? <button className="main" onClick={() => watch()}>Watch again</button>
            : <button className="main" onClick={() => session.current?.pause(!paused)}>{paused ? 'Play' : 'Pause'}</button>}
          <Line session={session.current!} status={status} />
          <label>See through <select value={status.eyes} onChange={(e) => session.current?.look(Number(e.target.value))}>
            {cast.map((c, i) => <option key={i} value={i}>{c.name}</option>)}<option value={-1}>The whole room</option>
          </select></label>
          <div className="choice" role="group" aria-label="Speed">{SPEEDS.map((s) => <button key={s} aria-pressed={speed === s} onClick={() => changeSpeed(s)}>{s}×</button>)}</div>
          <button onClick={() => session.current?.leaveReplay()}>Close replay</button>
          {!status.ended && <button className="main over" onClick={(e) => { e.currentTarget.blur(); session.current?.playFromHere(); }}>{status.eyes < 0 || status.eyes === status.mine ? 'Take over from here' : `Play on as ${cast[status.eyes]?.name}`}</button>}
        </div>
      )}
    </main>
  );
}

function Page({ children }: { children: React.ReactNode }) {
  return <div className="page">{children}</div>;
}

function Settings({ sensitivity, setSensitivity, sound, toggleSound, touch, aim, setAim, gyro, setGyro, gyroSpeed, setGyroSpeed, gyroState, autoReload, setAutoReload }: { gyro: GyroMode; setGyro: (m: GyroMode) => void; gyroSpeed: number; setGyroSpeed: (n: number) => void; gyroState: GyroState; touch: boolean; aim: AimHelp; setAim: (a: AimHelp) => void; autoReload: boolean; setAutoReload: (on: boolean) => void; sensitivity: number; setSensitivity: (n: number) => void; sound: boolean; toggleSound: () => void }) {
  return (
    <div className="settings">
      <label htmlFor="speed">{touch ? 'Turning speed' : 'Mouse speed'}</label>
      <input id="speed" type="range" min={0.3} max={2.5} step={0.1} value={sensitivity} onChange={(e) => setSensitivity(Number(e.target.value))} />
      {touch && <div className="aims"><span id="aim">Aim help</span><div className="choice" role="group" aria-labelledby="aim">{AIMS.map((a) => <button key={a.id} aria-pressed={aim === a.id} onClick={() => setAim(a.id)}>{a.name}</button>)}</div></div>}
      {touch && (
        <div className="aims">
          <span id="gyro">Gyro</span><div className="choice" role="group" aria-labelledby="gyro">{GYROS.map((g) => <button key={g.id} aria-pressed={gyro === g.id} onClick={() => setGyro(g.id)}>{g.name}</button>)}</div>
          {gyro !== 'off' && <><label htmlFor="tilt">Gyro speed</label><input id="tilt" type="range" min={0.5} max={4} step={0.1} value={gyroSpeed} onChange={(e) => setGyroSpeed(Number(e.target.value))} /></>}
          <p className={gyroState === 'refused' || gyroState === 'missing' ? 'small bad' : 'small'} role="status">{gyro === 'off' ? 'Aim by turning your phone.'
            : gyroState === 'refused' ? 'Your phone said no. Close this tab, open the game again, and choose Allow when it asks about motion.'
              : gyroState === 'missing' ? 'This phone or browser does not share its gyro.'
                : gyro === 'throwing' ? 'Hold Throw and turn your phone to aim.' : 'Turn your phone to look around.'}</p>
        </div>
      )}
      <div className="toggles">
        <button onClick={() => setAutoReload(!autoReload)}>{autoReload ? 'Auto reload on' : 'Auto reload off'}</button>
        <button onClick={toggleSound}>{sound ? 'Sound on' : 'Sound off'}</button>
      </div>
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

function Keys({ touch, lefty }: { touch: boolean; lefty: boolean }) {
  if (touch) return (
    <dl className="keys">
      <div><dt>{lefty ? 'Right thumb' : 'Left thumb'}</dt><dd>drag to walk</dd></div>
      <div><dt>{lefty ? 'Left thumb' : 'Right thumb'}</dt><dd>drag to look, swipe fast to spin round</dd></div>
      <div><dt>Throw</dt><dd>hold, and drag to aim</dd></div>
      <div><dt>Ruler</dt><dd>slap, or bat things back</dd></div>
      <div><dt>Bottom cards</dt><dd>choose what to throw. The last one is your reward for {RULES.streak} in a row: it fills the area with smoke, and nobody but you can throw in it</dd></div>
    </dl>
  );
  return (
    <dl className="keys">
      <div><dt>Mouse</dt><dd>look, click to throw</dd></div>
      <div><dt>W A S D</dt><dd>walk</dd></div>
      <div><dt>1 to 4</dt><dd>choose what to throw</dd></div>
      <div><dt>5</dt><dd>your reward for {RULES.streak} in a row</dd></div>
      <div><dt>R</dt><dd>reload (it also happens by itself)</dd></div>
      <div><dt>Right click or F</dt><dd>ruler: slap, or bat things back</dd></div>
      <div><dt>Shift</dt><dd>duck behind a desk</dd></div>
    </dl>
  );
}

function Hud({ status, replay, small, onChoose, screen }: { screen?: Screen; status: Status; small: boolean; replay: boolean; onChoose?: (slot: number) => void }) {
  const { me, eyes, cast } = status;
  // With many players, a phone only has room for the leaders and you.
  let rows = status.scores.map((_, i) => i);
  if (rows.length > 6) {
    rows.sort((a, b) => status.scores[b] - status.scores[a] || a - b);
    if (small) rows = [...rows.slice(0, 4), ...rows.slice(4).filter((i) => i === eyes)];
  }
  // A phone has no room for news about everyone: only who you crumpled, or a reward somebody earned, one at a time.
  const news = small ? status.notes.filter((n) => n.streak > 0 || (n.by === eyes && n.who !== eyes)).slice(-1) : status.notes;
  const time = Math.max(0, status.secondsLeft);
  const reloading = me ? me.reload[me.slot] : 0;
  return (
    <div className="hud">
      {me && me.cough === 2 && <div className={status.reward === DUSTER ? 'haze' : 'haze green'} aria-hidden="true" />}
      {me && me.cough > 0 && <p className="choke" role="status"><strong>{me.cough === 2 ? 'Cough! Cough!' : 'Phew…'}</strong>{me.cough === 2 ? 'You can’t throw in here. Get out of the smoke!' : 'Catching your breath'}</p>}
      <ul className="register" style={screen && spot('scores', screen.scores)}>
        {rows.map((i) => <li key={i} className={i === eyes ? 'mine' : ''}><Who member={cast[i]} /><b>{status.scores[i]}</b></li>)}
      </ul>
      <time className={time <= 15 ? 'low' : ''}>{Math.floor(time / 60)}:{String(time % 60).padStart(2, '0')}</time>
      <ul className="notes" aria-live="polite">{news.map((n) => <li key={n.id}><Told note={n} cast={cast} you={eyes} /></li>)}</ul>

      {me && me.out === 0 && (
        <>
          <div className={`cross${status.onTarget ? ' on' : ''}${me.slot === PEN ? ' wide' : ''}`} aria-hidden="true" />
          {reloading > 0 && <div className="reload"><span>{SUPPLIES[me.slot].reloading}…</span><i style={{ width: `${reloading * 100}%` }} /></div>}
          <div className="health" style={screen && spot('health', screen.health)} role="img" aria-label={`Health ${me.hp} of ${RULES.hp}`}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20 4 12a5 5 0 0 1 8-6 5 5 0 0 1 8 6z" /></svg>
            <div><span className={me.hp <= 30 ? 'low' : me.hp <= 60 ? 'half' : ''} style={{ width: `${me.hp}%` }} /></div><b>{me.hp}</b>
          </div>
          <ul className={me.cough > 0 ? 'supplies choking' : 'supplies'} style={screen && spot('cards', screen.cards)}>
            {SUPPLIES.slice(0, REWARD).map((s, i) => (
              <li key={s.name} className={i === me.slot ? 'chosen' : ''} aria-current={i === me.slot} onPointerDown={onChoose && (() => onChoose(i))}>
                <kbd>{i + 1}</kbd><SupplyIcon kind={i} /><span>{s.name}</span><b>{me.ammo[i]}</b>
                {me.reload[i] > 0 && <i style={{ width: `${me.reload[i] * 100}%` }} />}
              </li>
            ))}
            <li className={`reward${me.ammo[REWARD] > 0 ? ' ready' : ''}${me.slot === REWARD ? ' chosen' : ''}`} aria-current={me.slot === REWARD} onPointerDown={onChoose && (() => onChoose(REWARD))}
              aria-label={me.ammo[REWARD] > 0 ? `${SUPPLIES[status.reward].name}, ready to throw` : `${SUPPLIES[status.reward].name}: crumple ${RULES.streak} in a row to earn it. ${me.streak % RULES.streak} so far.`}>
              <kbd>5</kbd><SupplyIcon kind={status.reward} />
              {me.ammo[REWARD] > 0 ? <><span>{SUPPLIES[status.reward].name}</span><b>{me.ammo[REWARD]}</b></> : <em>{Array.from({ length: RULES.streak }, (_, i) => <i key={i} className={i < me.streak % RULES.streak ? 'on' : ''} />)}</em>}
            </li>
          </ul>
        </>
      )}
      {me && me.out === 0 && !replay && (status.cheer.count < RULES.streak || me.ammo[REWARD] > 0) && cast[eyes] && <Cheer cheer={status.cheer} member={cast[eyes]} reward={status.reward} small={small} />}
      {status.inked > 0 && me && me.out === 0 && <div key={`ink${status.inked}`} className="inked" aria-hidden="true">{[0, 1, 2, 3].map((i) => <svg key={i} viewBox="0 0 100 100"><path d="M50 14c9 0 8 12 17 15s17-6 21 3-9 13-8 22 13 14 7 22-15-1-22 5-4 17-14 16-8-13-17-16-18 5-22-4 9-13 7-22-14-13-9-21 15 1 22-5 8-15 18-15z" /><circle cx="90" cy="14" r="5" /><circle cx="10" cy="88" r="7" /></svg>)}</div>}
      {status.taken > 0 && me && <div key={status.taken} className="ouch" aria-hidden="true"><i style={{ rotate: `${status.hurtFrom}deg` }} /></div>}
      {status.near.left && <svg className="near left" viewBox="0 0 24 40" role="img" aria-label="Someone is close on your left"><path d="M19 5 6 20l13 15" /></svg>}
      {status.near.right && <svg className="near right" viewBox="0 0 24 40" role="img" aria-label="Someone is close on your right"><path d="m5 5 13 15L5 35" /></svg>}
      {me && me.out > 0 && status.lastOut && (
        <div className="outed">
          <strong>{status.lastOut.by === eyes ? 'You crumpled yourself' : `Crumpled by ${cast[status.lastOut.by]?.name}`}</strong>
          <span>with {WITH[status.lastOut.how]}. Unfolding in {me.out}</span>
          {status.lostStreak >= 2 && <em>You had {status.lostStreak} in a row. Getting crumpled starts it again, so stay sneaky!</em>}
        </div>
      )}
      {status.waiting && !status.room?.away ? <p className="hint" role="status">Waiting for the host…</p> : status.loose && !status.ended && <p className="hint">Click to look around with your mouse</p>}
      {replay && <strong className="stamp">Replay</strong>}
      {status.trial && !replay && <strong className="stamp what">{status.trial.count > 0 ? 'What if' : status.trial.copying ? 'What if: everyone repeats their real moves' : 'What if: anything can happen now'}</strong>}
      {status.trial && status.trial.count > 0 && <p key={status.trial.count} className="count" role="status">{status.trial.count}</p>}
    </div>
  );
}

/** Who crumpled whom, in one short line: a name, what they used, and the other name. */
function Told({ note: { by, who, how, streak }, cast, you }: { note: Note; cast: Member[]; you: number }) {
  const name = (i: number) => <Who member={cast[i] && (i === you ? { ...cast[i], name: 'You' } : cast[i])} />;
  const using = <span className="using" role="img" aria-label={streak > 0 ? `got ${WITH[how]}` : `crumpled with ${WITH[how]}`}><SupplyIcon kind={how} /></span>;
  if (streak > 0) return <>{name(who)}<b>{streak} in a row</b>{using}</>;
  return by === who ? <>{name(who)}{using}<b>Oops!</b></> : <>{name(by)}{using}{name(who)}</>;
}
