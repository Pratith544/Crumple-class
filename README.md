# Crumple Class

A silly first-person paper fight in a classroom, against bots or with up to nine friends. TypeScript, React and Three.js.

Play it at https://crumple-class.vercel.app

## Run it

You need Node.js 22 or newer.

    npm install
    npm run dev      # play while you change things
    npm test         # check the rules and the replays
    npm run build    # makes one file, dist/index.html, that you can open directly

## Where things are

| Folder | What it does |
| --- | --- |
| `src/sim` | The rules. `world.ts` holds every number (damage, reload times, score to win), `room.ts` holds the maps, `step.ts` moves the match on by 1/60 second, `replay.ts` records and checks. |
| `src/game` | Bots, mouse and keyboard, sound, and `session.ts`, which runs a match. |
| `src/view` | Everything 3D: classroom, characters, hands, paper mess. It reads the match and never changes it. |
| `src/ui` | The React screens. |
| `src/net` | Playing with friends: classes and codes (`room.ts`), keeping everyone in step (`match.ts`), and the message format (`wire.ts`). |
| `api/ws.js` | The relay. It runs on Vercel. |

## How the replay works

A replay stores only the starting seed and what each player pressed at each step. Playing the same inputs through the same rules gives the same match again.
That only works while `src/sim` stays predictable, so in that folder:

- use whole numbers only, and the `sin` and `cos` from `maths.ts`
- never use `Math.random`, the clock, or anything from the screen
- raise `RULES_VERSION` in `replay.ts` when you change a rule, because old replays will no longer match

After each match the game replays it in the background and compares the two once per second of play.

## Easy things to change

- Bot names: `src/game/cast.ts`
- Name tag colours for people and bots, and shirt colours: top of `src/view/papers.ts`
- What you shout during a streak: `SHOUTS` in `src/ui/Cheer.tsx`
- Streaks and their rewards: `streak` and `burst` in `src/sim/world.ts`, and `reward` for each map in `src/sim/room.ts`
- Smoke from the duster and the flask: how long it lasts and how long you cough are `smoke` in `src/sim/world.ts`, and how far it reaches is `smoke` for each map in `src/sim/room.ts`
- The ink pen: its damage and pumping are in `SUPPLIES`, and how the ink spreads is `blast`, both in `src/sim/world.ts`
- What the teacher does to whom after a match: `src/game/fates.ts`. What the teacher says: `src/ui/Ending.tsx`
- Aim help on phones: `HELP` in `src/game/aim.ts` has the numbers for Normal and Strong
- Where the buttons are on a phone, before a player moves them: `USUAL` in `src/ui/layout.ts`. The editor is `src/ui/Editor.tsx`
- Aiming by turning the phone: `src/game/gyro.ts`. It is off until a player chooses it
- How fast a swipe turns you: `FINE` and `QUICK` in `src/game/input.ts`
- When auto reload starts: `src/game/topup.ts`
- Damage and reloads: `SUPPLIES` and `RULES` in `src/sim/world.ts`
- How long a match can be: `LENGTH` in `src/sim/world.ts`. Only the bell ends a match. The relay is cut off after five minutes, so `TOO_OLD` in `src/net/room.ts` has to change too if matches get longer
- Maps and furniture: `src/sim/room.ts`. Up to 6 players get the classroom, and 7 to 10 get the science lab.
- How good the bots are: `src/game/bot.ts`

## How playing with friends works

One player opens a class and is its host. The host's browser decides what everyone pressed at each step and sends out only that, and every browser works out the same match from it.
Guests also run a few steps ahead with their own presses, so their own moves feel instant. The picture is corrected when the host's answer arrives.

There are two routes, tried at the same time:

1. **Direct.** The free public PeerJS server introduces the browsers, and then they talk to each other. This is the quicker one. Players in a class can technically see each other's IP address this way.
2. **Relay.** `api/ws.js` on Vercel passes messages along, for networks that do not allow a direct connection. `vercel.json` places it in Mumbai (`bom1`). Move it closer to you if you all live elsewhere.

If a friend cannot get in, both of you can open the game's address with `?check` at the end.
If the host leaves, the class closes. If a guest leaves in the middle of a match, a bot takes over their place.

To try it on your own computer, run `npm run relay` in one terminal and `npm run dev` in another, then open two browser windows.
Raise `WIRE` in `src/net/wire.ts` when the messages change.

## On a phone

The game works in a phone's browser, upright or on its side. The left thumb walks, the right thumb looks, and Throw can be held and dragged to aim.
`src/ui/Touch.tsx` holds the buttons and `src/game/aim.ts` the gentle aim help that only touch screens get.
To try a copy you are changing, run `npm run dev -- --host` and open the address it shows on a phone on the same Wi-Fi.

## Playing a different future

A replay holds only what everyone pressed, so any moment can be rebuilt exactly, and played on from.

- `src/game/timeline.ts` makes every moment quick to reach: it plays along during the match and keeps a copy every five seconds.
- `src/game/secondtry.ts` plays on from a moment with one person doing something else. The others repeat their real moves for up to four seconds (`REPEAT`), or until you hit someone, and then bots take over. The real match runs along next to it, for the see-through copy of you.
- `src/game/whatif.ts` picks the moments that the results page suggests.
- A second try is recorded from the first second of the match, so it is an ordinary replay: it is checked, can be watched, and can be taken over again.

## Staying together

Connections break all the time: phones sleep, people reload, and Vercel cuts every connection to the relay after five minutes. So a class only ends when everybody has left.

- A guest keeps trying for five minutes (`GIVE_UP_AFTER` in `src/net/room.ts`). A bot has their place until they are back, and then they get it back.
- If the host leaves, the next person becomes the host of the same class, with the same code. If the host just goes quiet, a guest can choose to carry on without them after 20 seconds.
- `src/net/last.ts` remembers who you are and which class you were in, for "Go back to class" after a reload.
- A host can be connected to several copies of the relay at once, because Vercel may send each guest to a different one.

## Safety

- The relay (`api/ws.js`) is open to the internet, so nothing that arrives may stop it. It limits how much one connection may send and how many connections and classes one internet address may have. The numbers are at the top of the file.
- Everything another player's computer sends is checked before use, in `src/net/room.ts` and `src/net/wire.ts`. Guests only send which buttons they press, so they cannot change their score, health or position.
- The host can remove people and lock the class.
- On the website, browsers run only the game's own script (`onlyOurScript` in `vite.config.ts`), and other sites cannot show the game inside their page (`headers` in `vercel.json`). If you add another service, such as a new server to talk to, add it to `connect-src` there.
- Not covered: a host decides what happens in their match, so a cheating host can cheat. Direct connections let players' computers see each other's internet address, as in any game without its own servers.
