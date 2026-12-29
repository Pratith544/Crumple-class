/** Remembers who you are and which class you were in, so that you can go back in after a reload, a crash or a wrong tap. */

const random = (length: number) => Array.from(crypto.getRandomValues(new Uint32Array(length)), (n) => 'abcdefghijklmnopqrstuvwxyz0123456789'[n % 36]).join('');
const HALF_AN_HOUR = 30 * 60_000;
export interface Last { code: string; hosting: boolean; at: number }

let mine = '';
/** Each tab is somebody else, but a tab that reloads is still the same person: that keeps their place and their points. */
export function ownId(): string {
  if (mine) return mine;
  try { mine = sessionStorage.getItem('crumple-class-id') ?? ''; } catch { /* private window */ }
  if (!/^[a-z0-9]{8}$/.test(mine)) mine = random(8);
  try { sessionStorage.setItem('crumple-class-id', mine); } catch { /* it works until the reload */ }
  return mine;
}

const KEY = 'crumple-class-last';
export function readLast(text: string | null, now: number): Last | null {
  try {
    const l = JSON.parse(text ?? 'null') as Partial<Last> | null;
    if (!l || typeof l.code !== 'string' || !/^[A-Z]{5}$/.test(l.code) || typeof l.at !== 'number' || now - l.at > HALF_AN_HOUR || l.at > now + HALF_AN_HOUR) return null;
    return { code: l.code, hosting: l.hosting === true, at: l.at };
  } catch { return null; }
}
export function lastClass(): Last | null { try { return readLast(localStorage.getItem(KEY), Date.now()); } catch { return null; } }
export function rememberClass(code: string, hosting: boolean) { try { localStorage.setItem(KEY, JSON.stringify({ code, hosting, at: Date.now() })); } catch { /* private window */ } }
export function forgetClass() { try { localStorage.removeItem(KEY); } catch { /* private window */ } }
