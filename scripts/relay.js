// Runs the relay on your own computer, so that playing with friends also works with `npm run dev`.
import relay from '../api/ws.js';

relay.listen(3001, () => console.log('Relay running. Leave this open and start the game with: npm run dev'));
