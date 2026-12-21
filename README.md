# Saltlight (working name)

A deck-building card game for 2 to 6 players on a stormy coast. Play by passing one device around, against computer crews, or online with a link or an 8-character code. There is a base set and three expansions to mix in: Below Deck, Storm Season and Harbour Favours. It runs in any current browser, from small phones to TVs, with touch, mouse or keyboard.

It is a static page with no build step and no server of its own: open `index.html` through any web host.

| File | What it does |
| --- | --- |
| `config.js` | The game's displayed name and the online relays |
| `engine.js` | Cards, rules and computer players, with no page code |
| `art.js` | Every picture and icon, drawn as SVG |
| `net.js` | Online play |
| `ui.js`, `style.css` | Screens, layout and input |

To rename the game, change `GAME_NAME` in `config.js` and the `<title>` in `index.html`.

To add a card, give it an entry in `engine.js` (`x` names its expansion) and a picture in `art.js`. When you publish a change, raise the `?v=` numbers in `index.html` so nobody keeps an old copy.

## Online play

The whole game is one JSON document. Only the player whose turn it is changes it, so there is no host: anyone can close their page and come back. The document is encrypted with a key made from the game code and passed on by public MQTT relays, which keep the latest copy. Those relays are free shared services with no uptime promise.

Every player's device holds the full game state, so someone who inspects their browser's memory could see other hands. That is fine among friends, not for prizes.

## Tests

`node tests/engine.js` plays 150 complete games with computer and random players and checks that no move is illegal and no card is lost.
