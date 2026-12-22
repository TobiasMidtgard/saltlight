# Saltlight (working name)

A deck-building card game for 2 to 6 players set across a vast empire. Play by passing one device around, against computer players, or online with a link or an 8-character code. There is a base set and three expansions to mix in: Desert Caravans (pack cards for next turn), Fire Mountain (one shared volcano) and Court of Masks (favours to collect and spend). A card editor changes any card and makes new ones. It runs in any current browser, from small phones to TVs, with touch, mouse or keyboard.

It is a static page with no build step and no server of its own: open `index.html` through any web host.

| File | What it does |
| --- | --- |
| `config.js` | The game's displayed name and the online relays |
| `engine.js` | Cards, rules and computer players, with no page code |
| `art.js` | Every picture and icon, drawn as SVG |
| `net.js` | Online play |
| `editor.js` | The card editor |
| `ui.js`, `style.css` | Screens, layout and input |

To rename the game, change `GAME_NAME` in `config.js` and the `<title>` in `index.html`.

## Cards

A card is plain data: a type, a cost and a list of effects. `FX` in `engine.js` lists every effect with its settings and the sentence it writes on the card, so rules text always follows from the data. Effects can hold other effects: conditions, choices, repeats, and steps that happen to other houses. Built-in cards are in `BUILTIN`, and their pictures in `art.js` have the same ids.

Cards changed in the editor are kept in the browser's storage. They travel inside each game, so a saved game keeps its cards and everyone at an online table plays with the host's. Card data from anywhere else goes through `cleanCard`, which drops unknown effects, limits numbers and strips markup.

When you publish a change, raise the `?v=` numbers in `index.html` so nobody keeps an old copy.

## Online play

The whole game is one JSON document. Only one player at a time has something to decide, and only that player changes it (usually the one whose turn it is, or a player answering a question from someone else's card), so there is no host: anyone can close their page and come back. The document is encrypted with a key made from the game code and passed on by public MQTT relays, which keep the latest copy. Those relays are free shared services with no uptime promise.

Every player's device holds the full game state, so someone who inspects their browser's memory could see other hands. That is fine among friends, not for prizes.

## Tests

`node tests/engine.js` plays 150 complete games with computer and random players and checks that no move is illegal and no card is lost. It then does the same with random home-made cards. `node tests/cards.js` checks the exact result of the effects that involve other houses, extra turns and unusual piles.
