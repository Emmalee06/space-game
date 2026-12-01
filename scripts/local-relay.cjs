// A local MQTT-over-WebSocket relay for testing Elysium multiplayer.
// Run: npm run relay:local, then open http://localhost:5173/?broker=ws://localhost:8899 in several windows.
const path = require('path');
const req = (m) => require(path.join(__dirname, '..', 'node_modules', m));
const aedesMod = req('aedes');
const http = require('http');
const { WebSocketServer, createWebSocketStream } = req('ws');
(async () => {
  const aedes = await aedesMod.createBroker();
  const server = http.createServer();
  const wss = new WebSocketServer({ server });
  wss.on('connection', (socket) => aedes.handle(createWebSocketStream(socket)));
  let msgs = 0;
  aedes.on('publish', (p) => { if (!p.topic.startsWith('$SYS')) msgs++; });
  setInterval(() => console.log('broker: clients', aedes.connectedClients, 'messages', msgs), 10000);
  server.listen(8899, () => console.log('broker listening on ws://localhost:8899'));
})();
