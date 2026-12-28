import { RULES, SLOTS, type Input } from '../sim/world';

/** Raise this when the messages change, so that old and new versions of the game do not try to talk. */
export const WIRE = 4;

/** The first byte of a message says what it is. */
export const Kind = { talk: 0, presses: 1, steps: 2 } as const;

const SIZE = 7; // bytes for one player's presses in one step
export const LONGEST = 200; // steps in one message

function put(view: DataView, at: number, i: Input) {
  view.setUint8(at, i.buttons); view.setUint16(at + 1, i.yaw); view.setInt16(at + 3, i.pitch); view.setUint8(at + 5, i.slot); view.setUint8(at + 6, i.stick ?? 0);
}
/** Anything can arrive from another computer, so keep every number within the rules. */
function get(view: DataView, at: number): Input {
  return {
    buttons: view.getUint8(at), yaw: view.getUint16(at + 1),
    pitch: Math.max(-RULES.maxPitch, Math.min(RULES.maxPitch, view.getInt16(at + 3))), slot: view.getUint8(at + 5) % SLOTS, stick: view.getUint8(at + 6),
  };
}

export function packTalk(message: object): Uint8Array<ArrayBuffer> {
  const text = new TextEncoder().encode(JSON.stringify(message));
  const out = new Uint8Array(text.length + 1);
  out.set(text, 1);
  return out;
}
export function readTalk(bytes: Uint8Array): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes.subarray(1)));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch { return null; }
}

const viewOf = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

/** Guest to host: what I pressed from step `from` on. */
export function packPresses(from: number, inputs: Input[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(5 + inputs.length * SIZE);
  const view = viewOf(out);
  out[0] = Kind.presses;
  view.setUint32(1, from);
  inputs.forEach((input, i) => put(view, 5 + i * SIZE, input));
  return out;
}
export function readPresses(bytes: Uint8Array): { from: number; inputs: Input[] } {
  const view = viewOf(bytes);
  const count = Math.min(LONGEST, Math.floor((bytes.length - 5) / SIZE));
  return { from: view.getUint32(1), inputs: Array.from({ length: count }, (_, i) => get(view, 5 + i * SIZE)) };
}

/** Host to guest: what everyone pressed, and how early the guest's own presses are arriving. */
export function packSteps(from: number, steps: Input[][], margin: number): Uint8Array<ArrayBuffer> {
  const players = steps[0]?.length ?? 0;
  const out = new Uint8Array(7 + steps.length * players * SIZE);
  const view = viewOf(out);
  out[0] = Kind.steps;
  view.setUint32(1, from);
  view.setInt8(5, Math.max(-127, Math.min(127, margin)));
  out[6] = players;
  steps.forEach((inputs, s) => inputs.forEach((input, p) => put(view, 7 + (s * players + p) * SIZE, input)));
  return out;
}
export function readSteps(bytes: Uint8Array): { from: number; margin: number; steps: Input[][] } {
  const view = viewOf(bytes);
  const players = Math.max(1, bytes[6]);
  const count = Math.floor((bytes.length - 7) / (players * SIZE));
  return { from: view.getUint32(1), margin: view.getInt8(5), steps: Array.from({ length: count }, (_, s) => Array.from({ length: players }, (_, p) => get(view, 7 + (s * players + p) * SIZE))) };
}
