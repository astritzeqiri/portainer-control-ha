import mqtt from 'mqtt';
import { isButtonPress, isContainerId, isStackId, uniqueSelection } from './security.js';
import {
  getAllSelections,
  objectIdForEntry,
  getAllStackSelections,
  stackObjectIdForEntry
} from './mqtt-selections.js';

let mqttClient = null;
let getOptsRef = () => ({});
let resolveEndpointIdRef = null;
let portainerPostRef = null;
let sseBroadcastRef = () => {};
let bumpStateVersionRef = () => {};
let updateStackRef = null;
let reconcileSelectionsRef = async () => {};

export function getClient() {
  return mqttClient;
}

export function getMqttConf() {
  const o = getOptsRef();
  return o.mqtt || { enabled: false };
}

function discoveryPrefix() {
  return (getMqttConf().discovery_prefix || 'homeassistant').replace(/\/$/, '');
}

function baseTopic() {
  return (getMqttConf().base_topic || 'portainer_control').replace(/\/$/, '');
}

function availabilityTopic() {
  return `${baseTopic()}/status`;
}

export function publish(topic, payload, retain = true, qos = 1) {
  if (!mqttClient) return;
  const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
  mqttClient.publish(topic, data, { retain, qos });
}

function entityTopics(objectId) {
  const base = baseTopic();
  return {
    statusState: `${base}/sensor/${objectId}_status/state`,
    startCommand: `${base}/button/${objectId}_start/set`,
    stopCommand: `${base}/button/${objectId}_stop/set`,
    restartCommand: `${base}/button/${objectId}_restart/set`,
    statusDiscovery: `${discoveryPrefix()}/sensor/portainer_control/${objectId}_status/config`,
    startDiscovery: `${discoveryPrefix()}/button/portainer_control/${objectId}_start/config`,
    stopDiscovery: `${discoveryPrefix()}/button/portainer_control/${objectId}_stop/config`,
    restartDiscovery: `${discoveryPrefix()}/button/portainer_control/${objectId}_restart/config`
  };
}

function deviceForEntry(entry, objectId) {
  return {
    identifiers: [`portainer_control_${objectId}`],
    name: entry.displayName,
    manufacturer: 'Portainer Control',
    model: entry.stackName
  };
}

function publishDiscovery(entry) {
  const objectId = objectIdForEntry(entry);
  const topics = entityTopics(objectId);
  const device = deviceForEntry(entry, objectId);
  const availability = [{ topic: availabilityTopic() }];

  publish(topics.statusDiscovery, {
    name: 'Status',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_status`,
    state_topic: topics.statusState,
    availability,
    device,
    icon: 'mdi:docker'
  }, true, 1);

  publish(topics.startDiscovery, {
    payload_press: 'PRESS',
    name: 'Start',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_start`,
    command_topic: topics.startCommand,
    availability,
    device,
    icon: 'mdi:play'
  }, true, 1);

  publish(topics.stopDiscovery, {
    payload_press: 'PRESS',
    name: 'Stop',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_stop`,
    command_topic: topics.stopCommand,
    availability,
    device,
    icon: 'mdi:stop'
  }, true, 1);

  publish(topics.restartDiscovery, {
    payload_press: 'PRESS',
    name: 'Restart',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_restart`,
    command_topic: topics.restartCommand,
    availability,
    device,
    icon: 'mdi:restart'
  }, true, 1);
}

function removeDiscovery(entry) {
  const objectId = objectIdForEntry(entry);
  const topics = entityTopics(objectId);
  publish(topics.statusDiscovery, '', true, 1);
  publish(topics.startDiscovery, '', true, 1);
  publish(topics.stopDiscovery, '', true, 1);
  publish(topics.restartDiscovery, '', true, 1);
  publish(topics.statusState, '', true, 1);
}

function stackEntityTopics(objectId) {
  const base = baseTopic();
  return {
    updateCommand: `${base}/button/${objectId}_update/set`,
    updateRepullCommand: `${base}/button/${objectId}_update_repull/set`,
    updateDiscovery: `${discoveryPrefix()}/button/portainer_control/${objectId}_update/config`,
    updateRepullDiscovery: `${discoveryPrefix()}/button/portainer_control/${objectId}_update_repull/config`
  };
}

function stackDeviceForEntry(entry, objectId) {
  return {
    identifiers: [`portainer_control_${objectId}`],
    name: entry.displayName,
    manufacturer: 'Portainer Control',
    model: entry.stackName
  };
}

function publishStackDiscovery(entry) {
  const objectId = stackObjectIdForEntry(entry);
  const topics = stackEntityTopics(objectId);
  const device = stackDeviceForEntry(entry, objectId);
  const availability = [{ topic: availabilityTopic() }];

  publish(topics.updateDiscovery, {
    payload_press: 'PRESS',
    name: 'Update',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_update`,
    command_topic: topics.updateCommand,
    availability,
    device,
    icon: 'mdi:update'
  }, true, 1);

  publish(topics.updateRepullDiscovery, {
    payload_press: 'PRESS',
    name: 'Update (re-pull image)',
    has_entity_name: true,
    unique_id: `portainer_control_${objectId}_update_repull`,
    command_topic: topics.updateRepullCommand,
    availability,
    device,
    icon: 'mdi:cloud-download'
  }, true, 1);
}

function removeStackDiscovery(entry) {
  const objectId = stackObjectIdForEntry(entry);
  const topics = stackEntityTopics(objectId);
  publish(topics.updateDiscovery, '', true, 1);
  publish(topics.updateRepullDiscovery, '', true, 1);
}

export function enableStackMqtt(entry) {
  if (!getMqttConf().enabled || !mqttClient) return;
  publishStackDiscovery(entry);
}

export function disableStackMqtt(entry) {
  if (!getMqttConf().enabled || !mqttClient) return;
  removeStackDiscovery(entry);
}

export function publishContainerState(entry, state) {
  const cfg = getMqttConf();
  if (!cfg.enabled || !mqttClient || !entry?.enabled) return;
  const objectId = objectIdForEntry(entry);
  const topics = entityTopics(objectId);
  publish(topics.statusState, String(state || 'unknown').toLowerCase(), true, 1);
}

export async function syncAllDiscoveryAndStates(getStateForContainer) {
  const cfg = getMqttConf();
  if (!cfg.enabled || !mqttClient) return;

  publish(availabilityTopic(), 'online', true, 1);
  await reconcileSelectionsRef();
  const selections = getAllSelections();
  for (const entry of selections) {
    if (!uniqueSelection(selections, objectIdForEntry(entry), objectIdForEntry, item => isContainerId(item.containerId))) {
      removeDiscovery(entry);
      continue;
    }
    publishDiscovery(entry);
    if (getStateForContainer) {
      try {
        const state = await getStateForContainer(entry.containerId);
        publishContainerState(entry, state);
      } catch {}
    }
  }

  const stackSelections = getAllStackSelections();
  for (const entry of stackSelections) {
    if (!uniqueSelection(stackSelections, stackObjectIdForEntry(entry), stackObjectIdForEntry, item => isStackId(item.stackId))) {
      removeStackDiscovery(entry);
      continue;
    }
    publishStackDiscovery(entry);
  }
}

async function runContainerAction(containerId, action) {
  const endpointId = await resolveEndpointIdRef();
  await portainerPostRef(`/api/endpoints/${endpointId}/docker/containers/${containerId}/${action}`);
  bumpStateVersionRef();
  sseBroadcastRef('state', { type: 'container', id: containerId, status: action === 'stop' ? 'stopped' : 'running' });

  const selections = getAllSelections();
  const entry = selections.find((item) => item.containerId === containerId);
  if (entry) {
    publishContainerState(entry, action === 'stop' ? 'exited' : 'running');
  }
}

async function runStackUpdate(stackId, pullImage) {
  if (!updateStackRef) throw new Error('Stack update handler not configured');
  await updateStackRef(stackId, pullImage);
}

async function handleButtonCommand(topic, payload, packet) {
  if (!isButtonPress(payload, packet)) return;
  const base = baseTopic();
  const prefix = `${base}/button/`;
  if (!topic.startsWith(prefix) || !topic.endsWith('/set')) return;

  const middle = topic.slice(prefix.length, -('/set'.length));

  const stackMatch = middle.match(/^(.+)_update(_repull)?$/);
  if (stackMatch) {
    const objectId = stackMatch[1];
    const pullImage = !!stackMatch[2];
    const entry = uniqueSelection(getAllStackSelections(), objectId, stackObjectIdForEntry, item => isStackId(item.stackId));
    if (!entry) return;
    try {
      await runStackUpdate(entry.stackId, pullImage);
    } catch (err) {
      console.error('[MQTT] Stack update failed:', err?.message || err);
    }
    return;
  }

  const match = middle.match(/^(.+)_(start|stop|restart)$/);
  if (!match) return;

  const objectId = match[1];
  const action = match[2];
  // The container may have been recreated outside this app since the last check.
  await reconcileSelectionsRef();
  const entry = uniqueSelection(getAllSelections(), objectId, objectIdForEntry, item => isContainerId(item.containerId));
  if (!entry) return;

  try {
    await runContainerAction(entry.containerId, action);
  } catch (err) {
    console.error('[MQTT] Container action failed:', err?.message || err);
  }
}

function subscribeCommandTopics() {
  const topicPattern = `${baseTopic()}/button/+/set`;
  mqttClient.subscribe(topicPattern, { qos: 1 }, (err) => {
    if (err) console.error('[MQTT] Subscribe error:', err.message || String(err));
    else console.log(`[MQTT] Subscribed to ${topicPattern}`);
  });
}

export function enableContainerMqtt(entry, state) {
  if (!getMqttConf().enabled || !mqttClient) return;
  publishDiscovery(entry);
  publishContainerState(entry, state);
}

export function disableContainerMqtt(entry) {
  if (!getMqttConf().enabled || !mqttClient) return;
  removeDiscovery(entry);
}

export function refreshContainerMqtt(entry, state) {
  if (!entry?.enabled) {
    disableContainerMqtt(entry);
    return;
  }
  enableContainerMqtt(entry, state);
}

export async function initMqtt(deps) {
  getOptsRef = deps.getOpts;
  resolveEndpointIdRef = deps.resolveEndpointId;
  portainerPostRef = deps.portainerPost;
  sseBroadcastRef = deps.sseBroadcast;
  bumpStateVersionRef = deps.bumpStateVersion;
  updateStackRef = deps.updateStack;
  if (deps.reconcileSelections) reconcileSelectionsRef = deps.reconcileSelections;

  const cfg = getMqttConf();
  if (!cfg.enabled) {
    console.log('[MQTT] Disabled');
    return;
  }
  if (!cfg.url) {
    console.log('[MQTT] No broker URL configured');
    return;
  }

  mqttClient = mqtt.connect(cfg.url, {
    username: cfg.username || undefined,
    password: cfg.password || undefined,
    clean: true,
    reconnectPeriod: 5000,
    will: { topic: availabilityTopic(), payload: 'offline', qos: 1, retain: true }
  });

  mqttClient.on('connect', async () => {
    console.log('[MQTT] Connected');
    subscribeCommandTopics();
    if (deps.getStateForContainer) {
      await syncAllDiscoveryAndStates(deps.getStateForContainer);
    } else {
      await syncAllDiscoveryAndStates();
    }
  });

  mqttClient.on('error', (err) => {
    console.error('[MQTT] Error', err?.message || err);
  });

  mqttClient.on('message', (topic, payload, packet) => {
    handleButtonCommand(topic, payload, packet);
  });
}
