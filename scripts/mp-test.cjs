// Three browser players (separate contexts, like three people) play a full game over the local MQTT relay.
// Needs the dev server (npm run dev) and the relay (npm run relay:local). Then: npm run test:mp [shotsDir]
const { execFileSync } = require('child_process');
const base = (process.env.ELYSIUM_URL || 'http://localhost:5173/') + '?broker=ws://localhost:8899';
execFileSync('node', [`${__dirname}/play-test.cjs`, base, process.env.PLAYERS || '3', process.argv[2] || ''], { stdio: 'inherit' });
