/* The name shown everywhere in the game. Change it here (and in index.html's <title>). */
const GAME_NAME = 'Saltlight';
/* Public message relays used for online play. Everything sent through them is encrypted
   with a key made from the game code. All are used at once, so one can fail. */
const RELAYS = ['wss://broker.hivemq.com:8884/mqtt', 'wss://broker.emqx.io:8084/mqtt', 'wss://test.mosquitto.org:8081/mqtt'];
