/**
 * Transports move JSON messages between players in a room. The game never
 * knows which one it's using.
 *
 *  - MqttTransport: real internet play through public MQTT brokers over
 *    secure WebSockets. No server of our own, no accounts. Swap the broker
 *    list (or this whole class) for a dedicated service when the game grows.
 *  - LocalTransport: BroadcastChannel between tabs of the same browser.
 *    Great for testing multiplayer alone (?net=local).
 *  - OfflineTransport: single-player; messages loop back to yourself.
 */

/** lobby | state | up | chatlog | pos | priv/<playerId> */
export type Channel = string;
export type Handler = (channel: Channel, msg: unknown) => void;

export interface Transport {
  readonly label: string;
  connect(room: string, onMessage: Handler): Promise<void>;
  /** retain: keep the latest message so late joiners receive it immediately. */
  publish(channel: Channel, msg: unknown, retain?: boolean): void;
  close(): void;
}

// ---------------------------------------------------------------------------

/** Public brokers, tried in order. All speak MQTT over wss:// on port 443-compatible paths. */
export const DEFAULT_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
];

export class MqttTransport implements Transport {
  label = 'internet';
  /** Hostname of the relay actually in use (shared in invite links). */
  relay = '';
  /** Full URL of the relay in use (saved for rejoining). */
  url = '';
  private client: import('mqtt').MqttClient | null = null;
  private base = '';
  constructor(private brokers: string[] = DEFAULT_BROKERS) {}

  async connect(room: string, onMessage: Handler) {
    const mqtt = (await import('mqtt')).default;
    this.base = `elysium/v4/${room}`;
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
        this.url = url;
        client.on('message', (topic, payload) => {
          const ch = topic.slice(this.base.length + 1) as Channel;
          try { onMessage(ch, JSON.parse(payload.toString())); } catch { /* ignore malformed */ }
        });
        await new Promise<void>((res, rej) => client.subscribe(`${this.base}/#`, { qos: 1 }, (e) => (e ? rej(e) : res())));
        return;
      } catch (e) {
        lastErr = e;
      }
    }
    throw new Error('Could not reach any relay. ' + String(lastErr ?? ''));
  }

  publish(channel: Channel, msg: unknown, retain = false) {
    this.client?.publish(`${this.base}/${channel}`, JSON.stringify(msg), { qos: channel === 'pos' ? 0 : 1, retain });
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
  private onMessage: Handler = () => {};

  async connect(room: string, onMessage: Handler) {
    this.room = room;
    this.onMessage = onMessage;
    this.bc = new BroadcastChannel('elysium-' + room);
    this.bc.onmessage = (e) => onMessage(e.data.ch, e.data.msg);
    // Deliver retained messages, like an MQTT broker would.
    const prefix = `elysium.retain.${room}.`;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (!k?.startsWith(prefix)) continue;
        const ch = k.slice(prefix.length), raw = localStorage.getItem(k);
        if (raw) setTimeout(() => onMessage(ch, JSON.parse(raw)), 0);
      }
    } catch { /* ignore */ }
  }

  publish(ch: Channel, msg: unknown, retain = false) {
    if (retain) try { localStorage.setItem(`elysium.retain.${this.room}.${ch}`, JSON.stringify(msg)); } catch { /* ignore */ }
    this.bc?.postMessage({ ch, msg });
    // BroadcastChannel doesn't echo to the sender; MQTT does. Match MQTT.
    setTimeout(() => this.onMessage(ch, msg), 0);
  }

  close() { this.bc?.close(); this.bc = null; }
}

// ---------------------------------------------------------------------------

export class OfflineTransport implements Transport {
  label = 'offline';
  private onMessage: Handler = () => {};
  async connect(_room: string, onMessage: Handler) { this.onMessage = onMessage; }
  publish(ch: Channel, msg: unknown) { setTimeout(() => this.onMessage(ch, msg), 0); }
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
