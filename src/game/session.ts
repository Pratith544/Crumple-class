import { GuestMatch, HostMatch, stepsFrom } from '../net/match';
import { forgetClass, ownId, rememberClass } from '../net/last';
import { Room, type Before, type Me, type RoomView } from '../net/room';
import { LONGEST, packSteps } from '../net/wire';
import { M, metres } from '../sim/maths';
import { clear, ROOMS } from '../sim/room';
import { inputsAt, type Verdict } from '../sim/replay';
import { step, type GameEvent } from '../sim/step';
import { Button, cloudAround, createWorld, eyeOf, fingerprint, heightOf, IDLE, kindOf, LENGTH, PEN, REWARD, RULES, SUPPLIES, TICKS, type Input, type World } from '../sim/world';
import { capture, View, type Moment } from '../view/view';
import { Aim, pointing } from './aim';
import { Gyro, type GyroState } from './gyro';
import { Bot, type BotLevel } from './bot';
import { castFor, type Member } from './cast';
import { scenesOf } from './fates';
import { Controls } from './input';
import { Sound } from './sound';
import { SecondTry, startFrom } from './secondtry';
import { facing, Timeline, type Mark } from './timeline';
import { shouldTopUp } from './topup';
import { whatIfs, type WhatIf } from './whatif';

/** A finished match, ready to be watched. */
export interface Match {
  timeline: Timeline; cast: Member[]; mine: number; verdict: Verdict; level: BotLevel;
  /** The step you came in at. Before it, a bot had your place. */
  since: number;
  /** Set if this is a second try: the match it began in, and from when. */
  began: { match: Match; from: number } | null;
}

export type Phase = 'menu' | 'play' | 'over' | 'replay';
/** A line in the message feed: someone crumpled someone, or earned a reward for a streak. */
export interface Note { id: number; by: number; who: number; how: number; at: number; streak: number }

/** What the React screens need to know. A new object is sent only when something in it changes. */
export interface Status {
  phase: Phase;
  paused: boolean;
  secondsLeft: number;
  cast: Member[];
  scores: number[];
  /** Your own place in the match, and the place you are looking from. */
  mine: number;
  eyes: number;
  me: { hp: number; slot: number; ammo: number[]; reload: number[]; out: number; shielded: boolean; streak: number; /** 1: catching your breath, 2: standing in smoke. */ cough: 0 | 1 | 2 } | null;
  /** After the match: which of the teacher's scenes is on, or -1. */
  scene: number;
  /** What a streak earns in this room. */
  reward: number;
  /** Goes up in `id` with each classmate you crumple. `count` is how many in a row, starting again after each reward. */
  cheer: { id: number; count: number };
  /** How long your streak was when you were last crumpled. */
  lostStreak: number;
  notes: Note[];
  /** Counts up with every hit you take, so the screen can react to each one. */
  taken: number;
  /** Counts up each time the pen gets you, for the ink on your screen. */
  inked: number;
  /** Where the last hit came from, in degrees: 0 is ahead, 90 is to your right. */
  hurtFrom: number;
  /** The cross is on someone. Only told when playing alone on Easy. */
  onTarget: boolean;
  /** Someone is close by, but outside your view on that side. */
  near: { left: boolean; right: boolean };
  lastOut: { by: number; how: number } | null;
  winner: number;
  verdict: Verdict | null;
  progress: number;
  gyro: GyroState;
  ended: boolean;
  /** Playing, but the mouse is not captured yet, because the browser wants a click first. */
  loose: boolean;
  /** Online: nothing has come from the host for a while. */
  waiting: boolean;
  room: RoomView | null;
  /** In a second try, or on its results page. `count` runs from 3 to 0 before it starts, and `copying` tells that the others still repeat their real moves. */
  trial: { count: number; copying: boolean; from: number; real: number[] } | null;
  /** Since the page was opened: matches finished, how many of them you won, and whom you crumpled in them. For your profile. */
  finished: number; won: number; crumpled: number;
}

const STEP = 1 / TICKS;

const GHOST = '’s ghost';
const ghostOf = (name: string) => name + GHOST;

/** Runs one match or replay: reads input, advances the rules at a fixed pace and draws the result. */
export class Session {
  readonly sound = new Sound();
  readonly controls: Controls;
  readonly aim = new Aim();
  readonly gyro: Gyro;
  autoReload = true;
  private sinceThrow = 0;
  private view: View;
  private world!: World;
  private before!: Moment;
  private cast: Member[] = [];
  private phase: Phase = 'menu';
  private bots: Bot[] = [];
  private host: HostMatch | null = null;
  private guest: GuestMatch | null = null;
  private room: Room | null = null;
  private me: Me = { name: '', look: 0 };
  private remembered = 0;
  /** The finished match on the results page, or in the replay. */
  private match: Match | null = null;
  /** The match as it was really played, while `match` may be a second try. */
  private original: Match | null = null;
  private trial: SecondTry | null = null;
  /** Seconds until a second try starts. */
  private count = 0;
  private level: BotLevel = 'normal';
  private mine = 0;
  private eyes = -1;
  private paused = false;
  private inked = 0;
  private speed = 1;
  /** Seconds since the teacher came back. Infinity once it has been watched or skipped. */
  private after = Infinity;
  private scene = -1;
  private owed = 0;
  private last = 0;
  private frame = 0;
  private overFor = 0;
  private notes: Note[] = [];
  private noteId = 0;
  private taken = 0;
  private hurtFrom = 0;
  private redCross = false;
  private cheer = { id: 0, count: 0 };
  private lostStreak = 0;
  private inARow = 0;
  private lastOut: Status['lastOut'] = null;
  /** Matches that count for the profile, and what came of them. They add up, so none is lost while nobody is looking. */
  private finished = 0;
  private won = 0;
  private crumpled = 0;
  /** Pictures in a row that could not be drawn, and seconds without any graphics. */
  private failures = 0;
  private dark = 0;
  private sent = '';
  /** Host: the first step not sent yet. Guest: presses not sent yet, and when missing steps were last asked for. */
  private sentUpTo = 0;
  private unsent: { from: number; inputs: Input[] } = { from: 0, inputs: [] };
  private quiet = 0;
  /** Guest: seconds since asking for lost steps, and the first step that was asked for. */
  private asked = 9;
  private askedFor = -1e9;
  private stranded = 0;
  private since = 0;
  /** The replay of the match being played. It grows along with the match. */
  private growing: Timeline | null = null;
  private watcher: ResizeObserver;
  private ticker: Worker | null = null;

  constructor(canvas: HTMLCanvasElement, private onStatus: (s: Status) => void, private onBroken: (why: Error) => void = () => {}) {
    this.view = new View(canvas, window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    this.controls = new Controls(canvas, () => this.pause(true));
    this.gyro = new Gyro(this.controls);
    this.watcher = new ResizeObserver(() => this.view.resize());
    this.watcher.observe(canvas);
    document.addEventListener('visibilitychange', this.hidden);
    window.addEventListener('pagehide', this.gone);
    window.addEventListener('online', this.back);
    window.addEventListener('pointerdown', this.touched, true);
    window.addEventListener('keydown', this.touched, true);
    window.addEventListener('click', this.tapped, true);
    this.menu();
    this.frame = requestAnimationFrame(this.loop);
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.ticker?.terminate();
    this.room?.leave();
    this.watcher.disconnect();
    this.controls.destroy();
    this.view.destroy();
    document.removeEventListener('visibilitychange', this.hidden);
    window.removeEventListener('pagehide', this.gone);
    window.removeEventListener('online', this.back);
    window.removeEventListener('pointerdown', this.touched, true);
    window.removeEventListener('keydown', this.touched, true);
    window.removeEventListener('click', this.tapped, true);
    this.gyro.sleep();
  }

  /** A page that the browser only puts aside comes back as it was. */
  private gone = (e: PageTransitionEvent) => { if (!e.persisted) this.room?.away(); };
  private back = () => this.room?.wake();
  private touched = () => this.sound.revive();
  /** On an iPhone, every visit needs a tap before the gyro works again. */
  private tapped = () => void this.gyro.wake();

  /** An online match cannot stop for one person, so it keeps running when you switch to another tab. */
  private hidden = () => {
    if (document.hidden) this.pause(true); else { this.sound.revive(); this.back(); }
    if (document.hidden && this.room && !this.ticker) {
      // A background tab draws nothing and slows its timers down, but a worker's timer keeps its pace.
      try {
        this.ticker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 16)'], { type: 'text/javascript' })));
        this.ticker.onmessage = () => { if (document.hidden) this.attempt(performance.now(), false); };
      } catch { /* the match goes on when they come back */ }
    } else if (!document.hidden) { this.ticker?.terminate(); this.ticker = null; }
  };

  private begin(seed: number, cast: Member[], phase: Phase, eyes: number, world = createWorld(seed, cast.length)) {
    this.world = world;
    this.before = capture(this.world);
    if (cast !== this.cast) { this.cast = cast; this.view.setCast(cast); }
    Object.assign(this, { phase, eyes, paused: false, owed: 0, overFor: 0, notes: [], taken: 0, inked: 0, cheer: { id: 0, count: 0 }, lostStreak: 0, inARow: 0, lastOut: null, speed: 1, quiet: 0 });
    this.view.clear();
    this.view.ghost = null;
    this.view.setGhost(this.trial ? cast[eyes] : null);
  }

  /** Four bots making a mess behind the menu. */
  menu() {
    const seed = freshSeed();
    this.controls.stop();
    this.host = this.guest = this.trial = null;
    this.bots = [0, 1, 2, 3].map((i) => new Bot(seed + i, i, 'normal'));
    this.begin(seed, castFor([], 4), 'menu', -1);
  }

  /** Call from a click, because the browser only gives up the mouse pointer then. */
  start(level: BotLevel, me: Me) { this.play(freshSeed(), castFor([me], 4), 0, level); }

  private play(seed: number, cast: Member[], mine: number, level: BotLevel | null, seconds = LENGTH.usual) {
    this.match = this.original = this.trial = null;
    this.level = level ?? this.room?.level ?? 'normal';
    this.mine = mine;
    this.redCross = level === 'easy' && this.room === null;
    this.sentUpTo = 0;
    this.unsent = { from: 0, inputs: [] };
    this.asked = 9; this.askedFor = -1e9;
    this.since = 0;
    this.host = level ? new HostMatch(seed, cast, level, seconds) : null;
    this.guest = level ? null : new GuestMatch(seed, cast.length, mine, seconds);
    this.begin(seed, cast, 'play', mine, this.host?.world ?? this.guest!.world);
    this.controls.face(this.world.players[mine].yaw);
    this.controls.start();
    this.sound.start();
  }

  // ---------------------------------------------------------------- Playing with friends

  /** Opens a class as its host, or goes into a friend's. */
  enter(me: Me, code: string | null, hosting = code === null) {
    this.room?.leave();
    this.sound.wake();
    this.me = me;
    this.open(code ?? '', hosting);
  }

  /** Once more into the class that this player just lost. */
  retry() { const { room } = this; if (room) this.enter(this.me, room.code, room.hosting); }

  /** Guest: becomes the host of the class they are in, because its host has gone. */
  carryOn(news = 'You are the host now.') {
    const room = this.room;
    if (!room || room.hosting) return;
    const { bots, level, seconds } = room.view();
    room.leave();
    if (this.phase === 'play' && !this.trial) this.menu();
    this.open(room.code, true, { bots, level, seconds, news });
  }

  private open(code: string, hosting: boolean, before: Before = {}) {
    this.remembered = 0;
    const room: Room = new Room(hosting, code, this.me, {
      change: () => {
        // Remember the class while it is there, for going back into it
        if (room.final) forgetClass(); else if (room.state === 'open' && Date.now() - this.remembered > 5000) { this.remembered = Date.now(); rememberClass(room.code, room.hosting); }
        if (this.room === room && room.state !== 'open' && this.guest && this.phase === 'play') this.menu();
      },
      inherit: (news) => { if (this.room === room) this.carryOn(news); },
      moved: () => {
        if (this.room !== room) return;
        room.leave(true);
        if (this.phase === 'play' && !this.trial) this.menu();
        this.open(room.code, false);
      },
      start: (_, seed, cast, mine, seconds) => this.play(seed, cast, mine, null, seconds),
      steps: (from, steps, margin) => { this.guest?.receive(from, steps, margin); this.quiet = 0; },
      check: (index, value) => this.guest?.check(index, value),
      presses: (place, from, inputs) => this.host?.take(place, from, inputs),
      need: (place, from) => this.resend(place, from),
      left: (place) => this.takeOver(place),
      seat: (person) => this.seat(person),
      renamed: (place, member) => this.recast(place, member),
      benched: () => { if (this.guest) this.menu(); },
    }, 'both', undefined, { id: ownId(), ...before });
    this.room = room;
  }

  leaveRoom() {
    const { room } = this;
    room?.leave();
    // Whoever leaves and comes back is a guest: by then someone else is the host.
    if (room && !room.final && room.view().people.length > 1) rememberClass(room.code, false); else forgetClass();
    this.room = null;
    this.menu();
  }

  setUpRoom(level: BotLevel, bots: number, seconds?: number) { this.room?.setUp(level, bots, seconds); }
  lockRoom(on: boolean) { this.room?.lock(on); }
  removeFromRoom(n: number, name: string) { this.room?.remove(n, name); }

  /** Host: starts the match for everyone in the class. */
  startRoom() {
    const room = this.room;
    if (!room?.hosting) return;
    if (room.total < 2) { this.menu(); return; } // nobody to play against yet
    const seed = freshSeed();
    const cast = castFor(room.players, room.total);
    room.begin(seed, cast);
    this.play(seed, cast, 0, room.level, room.seconds);
  }

  private takeOver(place: number) {
    if (!this.host || !this.cast[place]) return;
    this.host.handToBot(place);
    const member: Member = { ...this.cast[place], name: ghostOf(this.cast[place].name), bot: true };
    this.recast(place, member);
    this.room?.rename(place, member);
  }

  private recast(place: number, member: Member) {
    // Someone waiting for the next match sees the bots behind the menu, and those are nobody we know.
    if (!this.cast[place] || (!this.host && !this.guest)) return;
    this.cast[place] = member;
    this.view.rename(place, member);
  }

  /** Host: someone came into the class during a match. They take over from a bot: their own ghost if they were here before. */
  private seat(person: Me): number {
    if (!this.host || this.phase !== 'play' || this.host.world.over) return 0;
    const free = this.cast.map((c, i) => ({ c, i })).filter(({ c }) => c.bot);
    const seat = free.find(({ c }) => c.name === ghostOf(person.name)) ?? free.find(({ c }) => c.name.endsWith(GHOST)) ?? free[0];
    if (!seat) return 0;
    const others = this.cast.filter((_, i) => i !== seat.i).map((c) => c.name);
    let name = person.name;
    for (let n = 2; others.includes(name); n++) name = `${person.name} ${n}`;
    const member: Member = { name, look: person.look, bot: false };
    this.host.handToPerson(seat.i);
    this.recast(seat.i, member);
    this.room?.rename(seat.i, member);
    return seat.i;
  }

  /** Host: sends everyone the newest steps. */
  private tellSteps(force: boolean) {
    const { host, room } = this;
    if (!host || !room || !room.hosting) return;
    const count = host.world.tick - this.sentUpTo;
    // Small groups get news at every step, which looks smoothest. A big class would drown the host's connection in it.
    if (count < 1 || (count < 2 && !force && host.world.players.length > 6)) return;
    const steps = stepsFrom(host.recorder, this.sentUpTo, count);
    for (const place of room.places) room.sendSteps(place, packSteps(this.sentUpTo, steps, host.margin(place)));
    this.sentUpTo = host.world.tick;
  }

  private resend(place: number, from: number) {
    if (!this.host || from < 0) return;
    const upTo = Math.min(this.host.world.tick, from + LONGEST * 5);
    for (let at = from; at < upTo; at += LONGEST) this.room?.sendSteps(place, packSteps(at, stepsFrom(this.host.recorder, at, Math.min(LONGEST, upTo - at)), this.host.margin(place)));
  }

  // ---------------------------------------------------------------- Replay

  /** Plays the finished match again, from the start or from any other moment. */
  watch(from = 0) {
    if (!this.match) return;
    const { timeline, cast, mine } = this.match;
    this.controls.stop();
    this.begin(timeline.replay.seed, cast, 'replay', mine, timeline.at(from));
  }

  /** Jumps to a moment of the replay, 0 being the start and 1 the end, and waits there. */
  seek(part: number) {
    if (this.phase !== 'replay' || !this.match) return;
    this.world = this.match.timeline.at(part * this.match.timeline.length);
    this.before = capture(this.world);
    this.view.clear();
    Object.assign(this, { paused: true, owed: 0, overFor: 0, notes: [], lastOut: null, inARow: 0, taken: 0, inked: 0 });
  }

  /** What to mark on the line of the replay for someone. */
  marks(who: number): Mark[] { return this.match?.timeline.marks.filter((m) => m.who === who || m.by === who) ?? []; }
  get length() { return this.match?.timeline.length ?? 1; }

  look(eyes: number) { this.eyes = eyes; }
  setSpeed(speed: number) { this.speed = speed; }

  leaveReplay() { if (this.match) this.show(this.match); }

  // ---------------------------------------------------------------- A second try

  /** Plays on from the moment the replay is at, as whoever you are watching. */
  playFromHere() { if (this.phase === 'replay' && this.match) this.tryFrom(this.match, this.world.tick, this.eyes < 0 ? this.match.mine : this.eyes); }

  /** Moments of the finished match that are worth another try. */
  whatIfs(): WhatIf[] { return this.match ? whatIfs(this.match.timeline, this.match.cast, this.match.mine, this.match.since) : []; }
  tryWhatIf({ tick, who }: WhatIf) { if (this.match) this.tryFrom(this.match, tick, who); }

  /** The same moment once more. */
  tryAgain() {
    const began = this.trial ? this.trialBegan : this.match?.began;
    if (began) this.tryFrom(began.match, began.from, this.mine);
  }
  private trialBegan: Match['began'] = null;

  /** Back to the results of the match as it was really played. */
  showOriginal() { if (this.original) this.show(this.original); }

  private tryFrom(match: Match, tick: number, who: number) {
    const from = startFrom(match.timeline, tick, who);
    this.host = this.guest = null;
    this.trialBegan = { match, from };
    this.trial = new SecondTry(match.timeline, from, who, match.level);
    this.mine = who;
    this.redCross = false;
    // Whoever you play is a person now, even if a bot played them before
    const cast = match.cast.map((c, i) => (i === who ? { ...c, bot: false } : c));
    this.begin(match.timeline.replay.seed, cast, 'play', who, this.trial.world);
    const p = this.world.players[who];
    this.inARow = p.streak;
    this.controls.face(p.yaw);
    this.controls.pitch = p.pitch;
    this.controls.setRewarded(p.ammo[REWARD] > 0);
    this.controls.choose(p.slot);
    this.controls.start();
    this.sound.wake();
    this.count = 3;
    this.sound.tick(3);
  }

  /** The results page of a finished match. */
  private show(match: Match) {
    this.trial = null;
    this.match = match;
    this.mine = match.mine;
    this.controls.stop();
    this.begin(match.timeline.replay.seed, match.cast, 'over', match.mine, match.timeline.at(match.timeline.length));
    this.after = Infinity;
  }

  pause(paused: boolean) {
    if (this.phase !== 'play' && this.phase !== 'replay') return;
    if (this.phase === 'play' && this.paused !== paused) { if (paused) this.controls.stop(); else this.controls.start(); }
    this.paused = paused;
  }

  // ---------------------------------------------------------------- The loop

  private loop = (now: number) => {
    this.frame = requestAnimationFrame(this.loop);
    this.attempt(now, true);
  };

  /** One bad picture can pass unseen. If they keep failing, the game has stopped, and the player should hear about it. */
  private attempt(now: number, drawing: boolean) {
    try {
      this.run(now, drawing);
      this.failures = 0;
    } catch (e) {
      if (this.failures++ === 0) console.error(e);
      if (this.failures === 30) this.onBroken(e instanceof Error ? e : new Error(String(e)));
    }
  }

  private run(now: number, drawing: boolean) {
    // After a long gap, such as a hidden tab, carry on from here and don't race to catch up.
    const seconds = Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    const online = this.phase === 'play' && this.room !== null && !this.trial;
    const waiting = this.countDown(seconds);
    const moving = waiting || (this.paused && !online) ? 0 : seconds * (this.phase === 'replay' ? this.speed : 1);
    if (this.phase === 'play' && !this.paused) this.controls.turn(seconds);
    const agreed = this.phase === 'play' && this.guest ? this.hearNews(this.guest, seconds) : [];
    const { guest } = this;
    this.owed += moving * (this.phase === 'play' && guest ? guest.pace(seconds) : 1);
    while (this.owed >= STEP) { this.owed -= STEP; this.advance(); }
    if (agreed.length > 0 && guest) this.happened(agreed, guest.agreed);
    this.follow()?.grow(40);
    this.teach(seconds);
    if (!drawing) return;
    // Browsers can take the graphics away, and usually give them back within a second
    this.dark = this.view.lost ? this.dark + seconds : 0;
    if (this.dark > 5) { this.dark = 0; this.onBroken(new Error('The browser stopped drawing in 3D.')); return; }
    const live = this.phase === 'play' && !this.world.over;
    if (guest && this.phase === 'play') {
      guest.smooth(seconds);
      this.view.draw(guest.shown(), this.before, guest.world.over ? 1 : this.owed / STEP, this.eyes, live ? this.controls : null, moving, guest.slide, seconds);
    } else {
      const part = this.world.over ? 1 : this.owed / STEP;
      const replayed = this.phase === 'replay' && this.eyes >= 0 && this.match ? facing(this.match.timeline.replay, this.world.tick, this.eyes, part) : null;
      this.view.draw(this.world, this.before, part, this.eyes, live ? this.controls : replayed, moving, undefined, seconds);
    }
    this.report();
  }

  /** Before a second try, everything stands still for three seconds, so you can see where you are. True while it does. */
  private countDown(seconds: number): boolean {
    if (!this.trial || this.phase !== 'play' || this.count <= 0) return false;
    if (this.paused) return true;
    const before = Math.ceil(this.count);
    this.count -= seconds;
    if (Math.ceil(this.count) < before) this.sound.tick(Math.max(0, Math.ceil(this.count)));
    return this.count > 0;
  }

  /** Runs the teacher's scenes after a match. */
  private teach(seconds: number) {
    const over = this.phase === 'over';
    if (!over) { this.view.after = null; this.scene = -1; return; }
    const scores = this.world.players.map((p) => p.score);
    this.after += seconds;
    const scenes = scenesOf(scores);
    const now = scenes.findIndex((s) => this.after < s.to);
    if (now < 0) this.after = Infinity;
    else if (now !== this.scene) this.sound.scene(scenes[now].kind);
    this.scene = now;
    this.view.after = { scores, at: this.after };
  }
  skipScenes() { this.after = Infinity; }

  /** Guest: takes in what the host has sent since the last frame. */
  private hearNews(guest: GuestMatch, seconds: number): GameEvent[] {
    this.quiet += seconds;
    this.asked += seconds;
    const from = guest.agreed.tick;
    // Ask for steps that are missing even while newer ones keep coming in, and at once if the last answer has been used up.
    if ((guest.gap !== null && (this.asked > 0.6 || from >= this.askedFor + LONGEST * 5)) || (guest.stuck && this.quiet > 0.25 && this.asked > 0.25)) { this.room?.sendNeed(from); this.asked = 0; this.askedFor = from; }
    // The host's match is over, but its last steps never came. Go back to the class instead of waiting for ever.
    this.stranded = this.room && !this.room.hostPlaying && !guest.agreed.over ? this.stranded + seconds : 0;
    if (this.stranded > 8) { this.stranded = 0; this.menu(); return []; }
    const events = guest.catchUp();
    if (guest.agreed.tick - from > 3 * TICKS) {
      // Came in during the match, or was away for a while: skip the noise of what was missed, and look the way this player now looks.
      events.length = 0;
      // What was missed comes in several pieces, one right after the other
      if (from === this.since) this.since = guest.agreed.tick;
      this.view.clear();
      this.controls.face(guest.agreed.players[this.mine].yaw);
    }
    this.world = guest.world;
    this.before = capture(guest.previous);
    return events;
  }

  private advance() {
    const w = this.world;
    const ended = this.guest && this.phase === 'play' ? this.guest.agreed.over : w.over;
    if (ended || (this.phase === 'replay' && w.tick >= this.length)) {
      this.before = capture(w);
      this.overFor++;
      if (this.phase === 'menu' && this.overFor > 200) this.menu();
      if (this.phase === 'play' && this.overFor > 80) this.finish();
      return;
    }
    if (this.phase === 'play') { this.advancePlay(); return; }
    this.before = capture(w);
    const inputs = this.phase === 'replay' ? inputsAt(this.match!.timeline.replay, w.tick) : this.bots.map((b) => b.think(w));
    this.happened(step(w, inputs), w);
  }

  private advancePlay() {
    const w = this.world;
    if (!this.paused) this.aim.help(w, this.mine, this.controls);
    this.controls.setRewarded(w.players[this.mine].ammo[REWARD] > 0);
    let presses = this.paused ? { ...IDLE, yaw: Math.round(this.controls.yaw) & 65535, slot: this.controls.slot } : this.controls.read();
    this.sinceThrow = presses.buttons & (Button.throw | Button.ruler) ? 0 : this.sinceThrow + 1;
    if (this.autoReload && presses.slot === w.players[this.mine].slot && shouldTopUp(w, this.mine, this.sinceThrow)) presses.buttons |= Button.reload;
    // The view stays where your thumb left it. Only the throw is bent.
    if (this.controls.touch) presses = this.aim.bend(w, this.mine, presses);
    if (this.trial) {
      this.before = capture(w);
      const { real, who } = this.trial;
      const was = capture(real).players[who];
      const events = this.trial.advance(presses);
      this.view.ghost = real.over ? null : { now: real.players[who], before: was };
      this.happened(events, w);
      return;
    }
    if (this.guest) {
      const at = w.tick;
      const events = this.guest.advance(presses);
      if (this.guest.world.tick > at) {
        this.before = capture(this.guest.previous);
        // The game has jumped ahead to catch up, so what was waiting belongs to an earlier step
        if (this.unsent.inputs.length > 0 && this.unsent.from + this.unsent.inputs.length !== at) this.sendUnsent();
        if (this.unsent.inputs.length === 0) this.unsent.from = at;
        this.unsent.inputs.push(presses);
        if (this.unsent.inputs.length >= (this.cast.length > 6 ? 2 : 1)) this.sendUnsent();
      }
      this.happened(events, this.guest.world);
      return;
    }
    this.before = capture(w);
    const events = this.host!.advance(presses);
    if (this.room) {
      this.tellSteps(w.over);
      const { checks } = this.host!.recorder.replay;
      if (w.tick % TICKS === 0) this.room.sendCheck(checks.length - 1, fingerprint(w));
    }
    this.happened(events, w);
  }

  private sendUnsent() {
    this.room?.sendPresses(this.unsent.from, this.unsent.inputs);
    this.unsent = { from: 0, inputs: [] };
  }

  /** Sounds, effects and messages for things that happened in the match. */
  private happened(events: GameEvent[], w: World) {
    this.view.events(events, this.eyes, w);
    if (this.phase === 'menu') return;
    this.sound.play(events, this.eyes, w.players);
    this.notice(events, w);
    if (this.phase === 'play' && events.some((e) => e.type === 'back' && e.who === this.mine)) this.controls.face(w.players[this.mine].yaw);
  }

  private notice(events: GameEvent[], w: World) {
    let crumpled = false;
    const earned = events.some((e) => e.type === 'reward' && e.who === this.eyes);
    for (const e of events) {
      if (e.type === 'hit' && e.who === this.eyes) {
        this.taken++;
        if (e.how === PEN) this.inked++;
        this.hurtFrom = e.by === e.who ? 180 : Math.round(this.side(w, e.by));
      }
      if (e.type === 'reward') {
        this.notes = [...this.notes, { id: ++this.noteId, by: e.who, who: e.who, how: e.kind, at: w.tick, streak: e.streak }].slice(-4);
      }
      if (e.type !== 'out') continue;
      if (e.who === this.eyes) { this.lostStreak = this.inARow; this.inARow = 0; }
      else if (e.by === this.eyes) crumpled = true;
      this.notes = [...this.notes, { id: ++this.noteId, by: e.by, who: e.who, how: e.how, at: w.tick, streak: 0 }].slice(-4);
      if (e.who === this.eyes) this.lastOut = { by: e.by, how: e.how };
    }
    // The rules keep the count, so the cut-in always says the same as the dots on your card.
    const streak = w.players[this.eyes]?.streak ?? 0;
    if (crumpled && streak > this.inARow) {
      // One duster can crumple several at once and jump past the reward. The reward is what matters then.
      this.cheer = { id: this.cheer.id + 1, count: earned ? RULES.streak : ((streak - 1) % RULES.streak) + 1 };
      if (this.phase === 'play') this.sound.cheer(this.cheer.count);
    }
    this.inARow = streak;
    if (this.notes.length && w.tick - this.notes[0].at > 4 * TICKS) this.notes = this.notes.slice(1);
  }

  /** Which way someone is, in degrees from where you look. Right is positive. */
  private side(w: World, who: number) {
    const [me, o] = [w.players[this.eyes], w.players[who]];
    const yaw = this.phase === 'play' ? this.controls.yaw : me.yaw;
    const way = (Math.atan2(o.y - me.y, o.x - me.x) * 180) / Math.PI - (yaw / 65536) * 360;
    return ((((way + 180) % 360) + 360) % 360) - 180;
  }

  private nearby(w: World) {
    const near = { left: false, right: false };
    const me = w.players[this.eyes];
    if (!me || me.out > 0) return near;
    w.players.forEach((o, i) => {
      if (i === this.eyes || o.out > 0 || Math.hypot(o.x - me.x, o.y - me.y) > 5 * M) return;
      const way = this.side(w, i);
      if (Math.abs(way) > this.view.halfWidth && clear(ROOMS[w.room], me.x, me.y, eyeOf(me), o.x, o.y, heightOf(o) - metres(0.1))) near[way < 0 ? 'left' : 'right'] = true;
    });
    return near;
  }

  /** The replay of whatever is being played now. */
  private follow(): Timeline | null {
    const replay = (this.trial ?? this.host ?? this.guest)?.recorder.replay;
    if (!replay || this.phase !== 'play') return null;
    if (this.growing?.replay !== replay) this.growing = new Timeline(replay);
    return this.growing;
  }

  private finish() {
    const timeline = this.follow()!.grow();
    this.growing = null;
    const verdict: Verdict = this.guest?.drifted ? { exact: false, tick: 0, reason: 'Your match came out differently from the host’s.' } : timeline.verdict;
    this.match = { timeline, cast: this.cast, mine: this.mine, verdict, level: this.level, since: this.trial ? 0 : this.since, began: this.trial ? this.trialBegan : null };
    if (!this.trial) this.original = this.match;
    if (this.guest) { this.world = this.guest.agreed; this.before = capture(this.world); }
    this.phase = 'over';
    this.after = this.trial ? Infinity : 0;
    this.view.clear();
    this.controls.stop();
    // A second try is only for fun: it does not count for your profile, and your friends have nothing to do with it
    if (this.trial) { this.trial = null; return; }
    this.finished++;
    if (this.world.winner === this.mine) this.won++;
    this.crumpled += this.world.players[this.mine].score;
    if (this.room?.hosting) this.room.finish();
  }

  private report() {
    const guest = this.phase === 'play' ? this.guest : null;
    const w = guest ? guest.shown() : this.world;
    const p = w.players[this.eyes];
    const room = this.room?.view() ?? null;
    const status: Status = {
      phase: this.phase, paused: this.paused, mine: this.mine, eyes: this.eyes, cast: this.cast, room, finished: this.finished, won: this.won, crumpled: this.crumpled,
      trial: this.trial ? { count: Math.max(0, Math.ceil(this.count)), copying: this.trial.copying, from: this.trial.from, real: [] }
        : this.match?.began && this.phase !== 'play' ? { count: 0, copying: false, from: this.match.began.from, real: this.original!.timeline.end.players.map((q) => q.score) } : null,
      secondsLeft: Math.ceil((w.ends - w.tick) / TICKS),
      scores: w.players.map((q) => q.score),
      me: p ? {
        hp: p.hp, slot: p.slot, ammo: p.ammo, out: Math.ceil(p.out / TICKS), shielded: p.shield > 0, streak: p.streak, cough: p.cough === 0 || p.out > 0 ? 0 : cloudAround(w, this.eyes) ? 2 : 1,
        reload: p.reload.map((left, i) => (left ? Math.ceil((1 - left / Math.max(1, SUPPLIES[i].reload)) * 24) / 24 : 0)),
      } : null,
      reward: kindOf(w, REWARD), cheer: this.cheer, lostStreak: this.lostStreak, hurtFrom: this.hurtFrom, near: this.nearby(w), onTarget: this.redCross && this.phase === 'play' && p?.out === 0 && pointing(w, this.eyes, this.controls.yaw, this.controls.pitch), notes: this.notes, taken: this.taken, inked: this.inked, lastOut: this.lastOut,
      scene: this.scene, winner: w.winner, verdict: this.match?.verdict ?? null, ended: guest ? guest.agreed.over : w.over,
      loose: this.phase === 'play' && !this.paused && !this.controls.touch && !this.controls.locked,
      waiting: guest?.waiting ?? false, gyro: this.gyro.state,
      progress: this.phase === 'replay' ? Math.round((w.tick / this.length) * 1000) / 1000 : 0,
    };
    const text = JSON.stringify(status);
    if (text === this.sent) return;
    this.sent = text;
    this.onStatus(JSON.parse(text) as Status);
  }
}

const freshSeed = () => Math.floor(Math.random() * 2 ** 31);
