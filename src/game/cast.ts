/** Someone in a match. `look` picks the face, hair and shirt. */
export interface Member { name: string; look: number; bot: boolean }

export const LOOKS = 10;
export const MOST = 10; // people and bots together

/** Bots get names that also read well in "___ crumpled ___ with a ruler". */
export const BOT_NAMES = [
  'Raised by Geese', 'Owes You 2 Pencils', 'My Dog Ate It', 'Smells of Cheese', 'Three Kids 1 Coat', 'Definitely Not a Cat',
  'Forgot His Trousers', 'Still on Page One', 'Stole Your Tiffin', 'Mum Said No', 'Banned from Glue', 'Blames the Hamster',
  'Sneezes Glitter', 'Lost Left Shoe', 'Has a Doctor Note', 'Warm Milk Enjoyer', 'Copied Your Name', 'Professor Burp',
  'Lord of Lost Socks', 'Soggy Sandwich', 'Absent Since June', 'Eats the Eraser', 'Tall for No Reason', 'Loud Chewer',
  'Needs the Toilet', 'Last Bench Legend', 'Crumbs in the Bag', 'Two Left Elbows', 'Asked for Homework', 'Wet Paper Straw',
  'Licked the Window', 'Has 9 Grandmas', 'Cried at Assembly', 'Suspicious Potato', 'Duke of Detention', 'Gum Under Desk',
  'Knees of Thunder', 'Runs with Scissors', 'Banana Emergency', 'Ate a Whole Crayon', 'Snores in Maths', 'Unpaid Yak',
];
const GUESTS = ['Noodle', 'Pickle', 'Waffle', 'Turnip', 'Wombat', 'Muffin', 'Dumpling', 'Gherkin', 'Pancake', 'Yeti', 'Crumpet', 'Walrus'];

const pick = <T,>(list: readonly T[]) => list[Math.floor(Math.random() * list.length)];
export const guestName = () => `Guest ${pick(GUESTS)}`;

/** Names come from other people's computers, so keep them short and on one line. */
export function cleanName(name: unknown, most = 16): string {
  const text = String(name ?? '').normalize('NFC').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/g, '').replace(/\s+/g, ' ').trim();
  return [...text].slice(0, most).join('').trim();
}
export const cleanLook = (look: unknown) => (Number.isInteger(look) ? Math.abs(look as number) % LOOKS : 0);

/** The people first, then enough bots to make up `total`. No two get the same name, and bots take unused looks first. */
export function castFor(people: { name: string; look: number }[], total: number): Member[] {
  const cast: Member[] = [];
  for (const p of people) {
    let name = p.name;
    for (let n = 2; cast.some((c) => c.name === name); n++) name = `${p.name} ${n}`;
    cast.push({ name, look: p.look, bot: false });
  }
  while (cast.length < Math.min(MOST, total)) {
    const looks = Array.from({ length: LOOKS }, (_, i) => i).filter((l) => !cast.some((c) => c.look === l));
    cast.push({ name: pick(BOT_NAMES.filter((n) => !cast.some((c) => c.name === n))), look: looks.length ? pick(looks) : Math.floor(Math.random() * LOOKS), bot: true });
  }
  return cast;
}
