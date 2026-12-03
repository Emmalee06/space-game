/**
 * Transports move JSON messages between players in a room. The game never
 * knows which one it's using.
 *
 *  - MqttTransport: real internet play through an MQTT relay over secure
 *    WebSockets. No server of our own, no accounts. Point it at our own relay
 *    (or swap this class for PartyKit/Colyseus) when the game grows.
 *  - LocalTransport: BroadcastChannel between tabs of the same browser.
 *    Handy for testing multiplayer alone (?net=local).
 *  - OfflineTransport: single-player; messages loop back to yourself.
 *
 * Topics within a room: lobby, state, up, pos, chat, priv/<playerId>.
 * Each client subscribes only to the topics it needs.
 */

export type Handler = (topic: string, msg: unknown) => void;
export interface PubOpts { retain?: boolean; /** fire-and-forget (positions) */ fast?: boolean }

export interface Transport {
  readonly label: string;
  connect(room: string, topics: string[], onMessage: Handler): Promise<void>;
  publish(topic: string, msg: unknown, opts?: PubOpts): void;
  close(): void;
}

const NS = 'elysium/v4';

// ---------------------------------------------------------------------------

/** Public relays, tried in order. */
export const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

export class MqttTransport implements Transport {
  label = 'internet';
  relay = '';
  private client: import('mqtt').MqttClient | null = null;
  private base = '';
  constructor(private brokers: string[] = DEFAULT_BROKERS) {}

  async connect(room: string, topics: string[], onMessage: Handler) {
    const mqtt = (await import('mqtt')).default;
    this.base = `${NS}/${room}`;
    let lastErr: unknown = null;
    for (const url of this.brokers) {
      try {
        const client = await new Promise<import('mqtt').MqttClient>((resolve, reject) => {
          const c = mqtt.connect(url, { connectTimeout: 6000, reconnectPeriod: 2000, clean: true, clientId: 'ely_' + Math.random().toString(36).slice(2, 10) });
          const t = setTimeout(() => { c.end(true); reject(new Error('timeout ' + url)); }, 7000);
          c.once('connect', () => { clearTimeout(t); resolve(c); });
          c.once('error', (e) => { clearTimeout(t); c.end(true); reject(e); });
        });
        this.client = client;
        this.label = 'internet · ' + new URL(url).hostname;
        this.relay = new URL(url).hostname;
        client.on('message', (topic, payload) => {
          try { onMessage(topic.slice(this.base.length + 1), JSON.parse(payload.toString())); } catch { /* ignore malformed */ }
        });
        await new Promise<void>((res, rej) => client.subscribe(topics.map((t) => `${this.base}/${t}`), { qos: 0 }, (e) => (e ? rej(e) : res())));
        return;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error('Could not reach any relay. ' + String(lastErr ?? ''));
  }

  publish(topic: string, msg: unknown, opts: PubOpts = {}) {
    this.client?.publish(`${this.base}/${topic}`, JSON.stringify(msg), { qos: opts.fast ? 0 : 1, retain: !!opts.retain });
  }

  close() {
    this.client?.end(true);
    this.client = null;
  }
}

// ---------------------------------------------------------------------------

export class LocalTransport implements Transport {
  label = 'this browser (tabs)';
  private bc: BroadcastChannel | null = null;
  private room = '';
  private topics = new Set<string>();
  private onMessage: Handler = () => {};

  async connect(room: string, topics: string[], onMessage: Handler) {
    this.room = room;
    this.topics = new Set(topics);
    this.onMessage = onMessage;
    this.bc = new BroadcastChannel(`${NS}/${room}`);
    this.bc.onmessage = (e) => { if (this.topics.has(e.data.topic)) onMessage(e.data.topic, e.data.msg); };
    // Deliver retained messages, like an MQTT broker would.
    for (const t of ['lobby', 'state']) {
      if (!this.topics.has(t)) continue;
      try {
        const raw = localStorage.getItem(`${NS}.retain.${room}.${t}`);
        if (raw) setTimeout(() => onMessage(t, JSON.parse(raw)), 0);
      } catch { /* ignore */ }
    }
  }

  publish(topic: string, msg: unknown, opts: PubOpts = {}) {
    if (opts.retain) try { localStorage.setItem(`${NS}.retain.${this.room}.${topic}`, JSON.stringify(msg)); } catch { /* ignore */ }
    this.bc?.postMessage({ topic, msg });
    // BroadcastChannel doesn't echo to the sender; MQTT does. Match MQTT.
    if (this.topics.has(topic)) setTimeout(() => this.onMessage(topic, msg), 0);
  }

  close() { this.bc?.close(); this.bc = null; }
}

// ---------------------------------------------------------------------------

export class OfflineTransport implements Transport {
  label = 'offline';
  private onMessage: Handler = () => {};
  private topics = new Set<string>();
  async connect(_room: string, topics: string[], onMessage: Handler) { this.onMessage = onMessage; this.topics = new Set(topics); }
  publish(topic: string, msg: unknown) { if (this.topics.has(topic)) setTimeout(() => this.onMessage(topic, msg), 0); }
  close() {}
}

/** Pick a transport from the URL: ?net=local | ?broker=ws://... | default internet. */
export function transportFromUrl(): Transport {
  const q = new URLSearchParams(location.search);
  if (q.get('net') === 'local') return new LocalTransport();
  const broker = q.get('broker');
  if (broker) return new MqttTransport([broker]);
  // Invite links carry the host's relay so everyone meets on the same broker.
  const relay = q.get('relay');
  const preferred = DEFAULT_BROKERS.find((b) => relay && new URL(b).hostname === relay);
  return new MqttTransport(preferred ? [preferred, ...DEFAULT_BROKERS.filter((b) => b !== preferred)] : DEFAULT_BROKERS);
}
