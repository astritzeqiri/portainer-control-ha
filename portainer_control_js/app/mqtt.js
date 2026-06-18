import mqtt from 'mqtt';

let mqttClient = null;
let getOptsRef = () => ({});

export function getClient() {
  return mqttClient;
}

export function getMqttConf() {
  const o = getOptsRef();
  return o.mqtt || { enabled: false };
}

export function publish(topic, payload, retain = true, qos = 1) {
  if (!mqttClient) return;
  const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
  mqttClient.publish(topic, data, { retain, qos });
}

export function initMqtt({ getOpts }) {
  getOptsRef = getOpts;
  const cfg = getMqttConf();
  if (!cfg.enabled) {
    console.log('[MQTT] Disabled');
    return;
  }
  if (!cfg.url) {
    console.log('[MQTT] No broker URL configured');
    return;
  }
  const opts = {};
  if (cfg.username) opts.username = cfg.username;
  if (cfg.password) opts.password = cfg.password;
  mqttClient = mqtt.connect(cfg.url, opts);
  mqttClient.on('connect', () => {
    console.log('[MQTT] Connected');
    publish(`${(cfg.base_topic || 'portainer_control').replace(/\/$/, '')}/status`, 'online');
  });
  mqttClient.on('error', (err) => {
    console.error('[MQTT] Error', err?.message || err);
  });
}
