# Crumple Class

A silly first-person paper fight in a classroom, for one player against three bots. TypeScript, React and Three.js.

## Run it

You need Node.js 22 or newer.

    npm install
    npm run dev      # play while you change things
    npm test         # check the rules and the replays
    npm run build    # makes one file, dist/index.html, that you can open directly

## Where things are

| Folder | What it does |
| --- | --- |
| `src/sim` | The rules. `world.ts` holds every number (damage, reload times, score to win), `room.ts` holds the furniture, `step.ts` moves the match on by 1/60 second, `replay.ts` records and checks. |
| `src/game` | Bots, mouse and keyboard, sound, and `session.ts`, which runs a match. |
| `src/view` | Everything 3D: classroom, characters, hands, paper mess. It reads the match and never changes it. |
| `src/ui` | The React screens. |

## How the replay works

A replay stores only the starting seed and what each player pressed at each step. Playing the same inputs through the same rules gives the same match again.
That only works while `src/sim` stays predictable, so in that folder:

- use whole numbers only, and the `sin` and `cos` from `maths.ts`
- never use `Math.random`, the clock, or anything from the screen
- raise `RULES_VERSION` in `replay.ts` when you change a rule, because old replays will no longer match

After each match the game replays it in the background and compares the two once per second of play.

## Easy things to change

- Names and shirt colours: top of `src/view/papers.ts`
- Damage, reloads, match length, score to win: `SUPPLIES` and `RULES` in `src/sim/world.ts`
- Desks and shelves: `THINGS` in `src/sim/room.ts`
- How good the bots are: `src/game/bot.ts`

## On a phone

The game works in a phone's browser, upright or on its side. The left thumb walks, the right thumb looks, and Throw can be held and dragged to aim.
`src/ui/Touch.tsx` holds the buttons and `src/game/aim.ts` the gentle aim help that only touch screens get.
To try a copy you are changing, run `npm run dev -- --host` and open the address it shows on a phone on the same Wi-Fi.
