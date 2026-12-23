import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import axios from 'axios';
import { ingressOnly, isStackId, isContainerId } from './security.js';
import {
  initMqtt,
  publishContainerState,
  enableContainerMqtt,
  disableContainerMqtt,
  enableStackMqtt,
  disableStackMqtt
} from './mqtt.js';
import {
  defaultDisplayName,
  defaultStackDisplayName,
  getAllSelections,
  getSelection,
  getSelectionsForStack,
  objectIdForEntry,
  planRebinds,
  rebindSelection,
  removeSelection,
  upsertSelection,
  updateDisplayName,
  getStackSelection,
  upsertStackSelection,
  updateStackDisplayName
} from './mqtt-selections.js';

const app = express();
app.disable('x-powered-by');
app.use(ingressOnly);
app.use(express.json({ limit: '32kb' }));

const OPTIONS_PATH = '/data/options.json';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_CONFIG_PATH = path.join(__dirname, 'config.json');
const UPDATE_CHECK_URL = 'https://raw.githubusercontent.com/astritzeqiri/portainer-control-ha/main/config.json';

function getOpts() {
  return JSON.parse(fs.readFileSync(OPTIONS_PATH, 'utf-8'));
}

function apiBase() {
  const url = new URL(getOpts().portainer_base_url);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) {
    throw new Error('Invalid Portainer base URL');
  }
  return url.href.replace(/\/$/, '');
}

function verifySSL() {
  return !!getOpts().verify_ssl;
}

function configuredEndpointId() {
  const id = Number(getOpts().endpoint_id || 0);
  return isStackId(id) ? id : null;
}

let cachedAuth = { token: null, exp: 0 };
let cachedEndpointId = null;

function decodeJwtExp(token) {
  try {
    const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64').toString('utf-8'));
    return Number(payload.exp || 0);
  } catch {
    return 0;
  }
}

async function fetchJwtWithPassword() {
  const { auth } = getOpts();
  if (!auth.username || !auth.password) {
    throw new Error('Portainer username/password not configured');
  }
  const https = await import('https');
  const res = await axios.post(
    `${apiBase()}/api/auth`,
    { Username: auth.username, Password: auth.password },
    {
      timeout: 15000,
      maxRedirects: 0,
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    }
  ).catch(error => { throw new Error(`Portainer authentication failed (${error.response?.status || 'ERR'})`); });
  const token = res.data?.jwt;
  if (!token) throw new Error('Portainer did not return a jwt');
  return token;
}

async function getAuthHeaders(forceRefresh = false) {
  const { auth } = getOpts();

  if (auth.mode === 'api_key' && auth.api_key) {
    return { 'X-API-Key': auth.api_key };
  }

  if (!forceRefresh && cachedAuth.token) {
    const now = Math.floor(Date.now() / 1000);
    if (cachedAuth.exp === 0 || cachedAuth.exp > now + 60) {
      return { Authorization: `Bearer ${cachedAuth.token}` };
    }
  }

  let token;
  if (auth.mode === 'token' && auth.token) {
    token = auth.token;
  } else if (auth.mode === 'password') {
    token = await fetchJwtWithPassword();
  } else {
    throw new Error('Invalid auth configuration');
  }

  cachedAuth = { token, exp: decodeJwtExp(token) };
  return { Authorization: `Bearer ${token}` };
}

async function portainerCall(method, urlPath, body, params) {
  const https = await import('https');
  const doReq = async (headers) =>
    axios.request({
      method,
      url: `${apiBase()}${urlPath}`,
      data: body,
      params,
      headers,
      timeout: 20000,
      maxRedirects: 0,
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    });

  try {
    const headers = await getAuthHeaders(false);
    const res = await doReq(headers);
    return res.data;
  } catch (e) {
    if (e.response?.status === 401 && getOpts().auth?.mode !== 'api_key') {
      const headers = await getAuthHeaders(true);
      try {
        const res = await doReq(headers);
        return res.data;
      } catch (retryError) {
        throw new Error(`Portainer request failed (${retryError.response?.status || 'ERR'})`);
      }
    }
    const status = e.response?.status;
    const msg = `Portainer ${method} request failed (${status || 'ERR'})`;
    console.error(msg);
    throw new Error(msg);
  }
}

const portainerGet = (p, params) => portainerCall('GET', p, undefined, params);
const portainerPost = (p, b = {}, params) => portainerCall('POST', p, b, params);
const portainerPut = (p, b = {}, params) => portainerCall('PUT', p, b, params);

function stackStatusLabel(stack) {
  if (stack?.Status === 1) return 'active';
  if (stack?.Status === 2) return 'inactive';
  return 'unknown';
}

function stackTypeLabel(stack) {
  if (stack?.Type === 2) return 'compose';
  if (stack?.Type === 3) return 'swarm';
  return String(stack?.Type ?? 'unknown');
}

function normalizeStack(stack, containerCount = null) {
  const out = {
    id: stack.Id,
    name: stack.Name,
    type: stackTypeLabel(stack),
    status: stackStatusLabel(stack)
  };
  if (containerCount != null) out.containerCount = containerCount;
  return out;
}

function normalizeContainer(container) {
  const names = container?.Names || [];
  const name = names.length
    ? names[0].replace(/^\//, '')
    : container?.Id?.slice(0, 12) || 'unknown';
  return {
    id: container.Id,
    name,
    image: container.Image || '',
    state: container.State || 'unknown',
    status: container.Status || '',
    service: container.Labels?.['com.docker.compose.service'] || ''
  };
}

function countContainersByProject(containers) {
  const counts = Object.create(null);
  for (const container of containers) {
    const project = container.Labels?.['com.docker.compose.project'];
    if (!project) continue;
    counts[project] = (counts[project] || 0) + 1;
  }
  return counts;
}

function containerCountForStack(counts, stackName) {
  if (!stackName) return 0;
  return counts[stackName] ?? counts[String(stackName).toLowerCase()] ?? 0;
}

async function fetchAllContainers(endpointId) {
  const containers = await portainerGet(`/api/endpoints/${endpointId}/docker/containers/json`, { all: 1 });
  return Array.isArray(containers) ? containers : [];
}

async function fetchStackById(stackId) {
  const endpointId = await resolveEndpointId();
  return portainerGet(`/api/stacks/${stackId}`, { endpointId });
}

async function fetchContainersForProject(endpointId, projectName) {
  const tryFilter = async (name) => {
    const filters = JSON.stringify({ label: [`com.docker.compose.project=${name}`] });
    const containers = await portainerGet(`/api/endpoints/${endpointId}/docker/containers/json`, { all: 1, filters });
    return Array.isArray(containers) ? containers : [];
  };

  let containers = await tryFilter(projectName);
  if (containers.length === 0 && projectName !== String(projectName).toLowerCase()) {
    containers = await tryFilter(String(projectName).toLowerCase());
  }
  return containers;
}

async function resolveEndpointId() {
  const configured = configuredEndpointId();
  if (configured) return configured;
  if (cachedEndpointId) return cachedEndpointId;
  const endpoints = await portainerGet('/api/endpoints');
  const list = Array.isArray(endpoints) ? endpoints : [];
  const first = list.find((e) => e?.Id != null) || list[0];
  if (!isStackId(first?.Id)) throw new Error('No Portainer endpoints found');
  cachedEndpointId = Number(first.Id);
  return cachedEndpointId;
}

function withMqttMeta(container, stack) {
  const selection = getSelection(container.id);
  const stackName = stack?.name || '';
  return {
    ...container,
    mqtt: {
      enabled: !!selection?.enabled,
      displayName: selection?.displayName || defaultDisplayName(stackName, container.name)
    }
  };
}

async function fetchContainerState(containerId) {
  const endpointId = await resolveEndpointId();
  const containers = await portainerGet(`/api/endpoints/${endpointId}/docker/containers/json`, { all: 1 });
  const list = Array.isArray(containers) ? containers : [];
  const match = list.find((item) => item.Id === containerId);
  return match?.State || 'unknown';
}

async function publishMqttStatesForStack(stackId, containers) {
  const selections = getSelectionsForStack(stackId);
  for (const entry of selections) {
    const container = containers.find((item) => item.id === entry.containerId);
    if (container) {
      publishContainerState(entry, container.state);
    }
  }
}

// Keep MQTT selections attached to containers that were recreated with a new ID.
// Never throws: a failed check leaves the selections as they are.
async function reconcileSelections() {
  try {
    const entries = getAllSelections();
    if (!entries.length) return;
    const endpointId = await resolveEndpointId();
    const containers = (await fetchAllContainers(endpointId)).map((raw) => ({
      ...normalizeContainer(raw),
      project: raw.Labels?.['com.docker.compose.project'] || ''
    }));
    const { rebinds, duplicates } = planRebinds(entries, containers);
    if (!rebinds.length && !duplicates.length) return;

    // Stack names can repeat across environments, so confirm where each stack lives.
    const onEndpoint = new Set();
    for (const stackId of new Set([...rebinds, ...duplicates].map(({ entry }) => entry.stackId))) {
      if (!isStackId(stackId)) continue;
      try {
        const stack = await fetchStackById(stackId);
        if (Number(stack?.EndpointId) === endpointId) onEndpoint.add(stackId);
      } catch {}
    }

    const changed = new Set();
    for (const { entry, to } of rebinds) {
      if (onEndpoint.has(entry.stackId) && rebindSelection(entry.containerId, to)) changed.add(to);
    }
    for (const { entry, to } of duplicates) {
      const kept = getSelection(to);
      if (!onEndpoint.has(entry.stackId) || !kept) continue;
      removeSelection(entry.containerId);
      if (objectIdForEntry(kept) !== objectIdForEntry(entry)) disableContainerMqtt(entry);
      changed.add(to);
    }
    for (const id of changed) {
      const entry = getSelection(id);
      if (entry) enableContainerMqtt(entry, containers.find((item) => item.id === id)?.state);
    }
    if (changed.size) console.log(`[MQTT] Reattached ${changed.size} recreated container(s)`);
  } catch (e) {
    console.error('[MQTT] Unable to check for recreated containers:', e?.message || e);
  }
}

const sseClients = new Set();

function sseBroadcast(eventName, data) {
  if (!sseClients.size) return;
  const payload = `event: ${eventName}\n` + `data: ${JSON.stringify(data)}\n\n`;
  for (const res of sseClients) {
    try { res.write(payload); } catch {}
  }
}

let stateVersion = Date.now();
function bumpStateVersion() { stateVersion = Date.now(); }

app.get('/version', (req, res) => { res.json({ v: stateVersion }); });

app.get('/events', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();
  try { res.write('retry: 5000\n'); res.write(':ok\n\n'); } catch {}
  sseClients.add(res);
  const ping = setInterval(() => {
    try { res.write(':keepalive\n\n'); } catch {}
  }, 25000);
  req.on('close', () => {
    sseClients.delete(res);
    clearInterval(ping);
    try { res.end(); } catch {}
  });
});

app.get('/auth/status', async (req, res) => {
  try {
    const { auth } = getOpts();
    const mode = auth?.mode || 'password';
    if (mode === 'api_key') {
      await portainerGet('/api/status');
      return res.json({ ok: true, mode, tokenExp: null });
    }
    const headers = await getAuthHeaders(false);
    const exp = cachedAuth.exp ? new Date(cachedAuth.exp * 1000).toISOString() : null;
    res.json({ ok: true, mode, tokenExp: exp, hasToken: !!headers.Authorization });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/auth/refresh', async (req, res) => {
  try {
    cachedAuth = { token: null, exp: 0 };
    await getAuthHeaders(true);
    const exp = cachedAuth.exp ? new Date(cachedAuth.exp * 1000).toISOString() : null;
    res.json({ ok: true, tokenExp: exp });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.get('/endpoints', async (req, res) => {
  try {
    const endpoints = await portainerGet('/api/endpoints');
    const endpointId = await resolveEndpointId();
    res.json({ endpointId, endpoints: Array.isArray(endpoints) ? endpoints.map(({ Id, Name }) => ({ Id, Name })) : [] });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.get('/stacks', async (req, res) => {
  try {
    const endpointId = await resolveEndpointId();
    const rawStacks = await portainerGet('/api/stacks', { filters: JSON.stringify({ EndpointID: endpointId }) });
    const stacks = Array.isArray(rawStacks) ? rawStacks : [];
    const allContainers = await fetchAllContainers(endpointId);
    const counts = countContainersByProject(allContainers);
    res.json({
      endpointId,
      stacks: stacks.map((stack) => normalizeStack(stack, containerCountForStack(counts, stack.Name)))
    });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.get('/stacks/:id/containers', async (req, res) => {
  try {
    const stackId = Number(req.params.id);
    if (!isStackId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid stack id' });
    }
    const endpointId = await resolveEndpointId();
    const rawStack = await fetchStackById(stackId);
    if (!rawStack?.Name || Number(rawStack.EndpointId) !== endpointId) {
      return res.status(404).json({ error: 'Stack not found' });
    }
    const rawContainers = await fetchContainersForProject(endpointId, rawStack.Name);
    const liveIds = new Set(rawContainers.map((item) => item.Id));
    if (getSelectionsForStack(stackId).some((entry) => !liveIds.has(entry.containerId))) await reconcileSelections();
    const stack = normalizeStack(rawStack);
    const stackSelection = getStackSelection(stack.id);
    stack.mqtt = {
      enabled: !!stackSelection?.enabled,
      displayName: stackSelection?.displayName || defaultStackDisplayName(stack.name)
    };
    const containers = rawContainers.map(normalizeContainer);
    const enriched = containers.map((container) => withMqttMeta(container, stack));
    publishMqttStatesForStack(stackId, enriched);
    res.json({
      endpointId,
      stack,
      containers: enriched
    });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.get('/mqtt/status', (req, res) => {
  res.json({ enabled: !!getOpts().mqtt?.enabled });
});

app.get('/mqtt/selections', (req, res) => {
  try {
    const stackId = req.query.stackId != null ? Number(req.query.stackId) : null;
    const selections = stackId != null && Number.isFinite(stackId)
      ? getSelectionsForStack(stackId)
      : getAllSelections();
    res.json({ selections });
  } catch (e) {
    res.status(500).json({ error: String(e?.message || e) });
  }
});

app.put('/mqtt/selections', async (req, res) => {
  try {
    const body = req.body || {};
    if (!isContainerId(body.containerId) || typeof body.enabled !== 'boolean') throw new Error('Invalid selection');
    const previous = getSelection(body.containerId);
    let payload = body;
    if (body.enabled) {
      if (!isStackId(body.stackId)) throw new Error('Invalid stack id');
      const endpointId = await resolveEndpointId();
      const stack = await fetchStackById(body.stackId);
      if (Number(stack?.EndpointId) !== endpointId) throw new Error('Stack not found');
      const container = (await fetchContainersForProject(endpointId, stack.Name)).find(item => item.Id === body.containerId);
      if (!container) throw new Error('Container not found in stack');
      payload = { ...body, stackName: stack.Name, containerName: normalizeContainer(container).name };
    }
    const entry = upsertSelection(payload);
    if (entry?.enabled) {
      enableContainerMqtt(entry, req.body?.state || 'unknown');
    } else if (previous) {
      disableContainerMqtt(previous);
    }
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.patch('/mqtt/selections/:containerId/display-name', (req, res) => {
  try {
    if (!isContainerId(req.params.containerId)) throw new Error('Invalid container id');
    const entry = updateDisplayName(req.params.containerId, req.body?.displayName);
    enableContainerMqtt(entry, req.body?.state || 'unknown');
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.put('/mqtt/stack-selections', async (req, res) => {
  try {
    const body = req.body || {};
    if (!isStackId(body.stackId) || typeof body.enabled !== 'boolean') throw new Error('Invalid selection');
    const previous = getStackSelection(body.stackId);
    let payload = body;
    if (body.enabled) {
      const endpointId = await resolveEndpointId();
      const stack = await fetchStackById(body.stackId);
      if (Number(stack?.EndpointId) !== endpointId) throw new Error('Stack not found');
      payload = { ...body, stackName: stack.Name };
    }
    const entry = upsertStackSelection(payload);
    if (entry?.enabled) {
      enableStackMqtt(entry);
    } else if (previous) {
      disableStackMqtt(previous);
    }
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.patch('/mqtt/stack-selections/:stackId/display-name', (req, res) => {
  try {
    if (!isStackId(req.params.stackId)) throw new Error('Invalid stack id');
    const entry = updateStackDisplayName(req.params.stackId, req.body?.displayName);
    enableStackMqtt(entry);
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/stacks/:id/start', async (req, res) => {
  if (!isStackId(req.params.id)) return res.status(400).json({ error: 'Invalid stack id' });
  try {
    const endpointId = await resolveEndpointId();
    const stack = await fetchStackById(Number(req.params.id));
    if (Number(stack?.EndpointId) !== endpointId) return res.status(404).json({ error: 'Stack not found' });
    await portainerPost(`/api/stacks/${req.params.id}/start`, {}, { endpointId });
    bumpStateVersion();
    sseBroadcast('state', { type: 'stack', id: Number(req.params.id), status: 'running' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/stacks/:id/stop', async (req, res) => {
  if (!isStackId(req.params.id)) return res.status(400).json({ error: 'Invalid stack id' });
  try {
    const endpointId = await resolveEndpointId();
    const stack = await fetchStackById(Number(req.params.id));
    if (Number(stack?.EndpointId) !== endpointId) return res.status(404).json({ error: 'Stack not found' });
    await portainerPost(`/api/stacks/${req.params.id}/stop`, {}, { endpointId });
    bumpStateVersion();
    sseBroadcast('state', { type: 'stack', id: Number(req.params.id), status: 'stopped' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

async function updateStack(stackId, pullImage) {
  const id = Number(stackId);
  if (!isStackId(stackId)) throw new Error('Invalid stack id');
  const endpointId = await resolveEndpointId();

  const stack = await portainerGet(`/api/stacks/${id}`, { endpointId });
  if (!stack?.Id || Number(stack.EndpointId) !== endpointId) throw new Error('Stack not found');

  const fileRes = await portainerGet(`/api/stacks/${id}/file`);
  const stackFileContent = fileRes?.StackFileContent;
  if (!stackFileContent) throw new Error('Unable to read stack file content');

  await portainerPut(
    `/api/stacks/${id}`,
    {
      StackFileContent: stackFileContent,
      Env: Array.isArray(stack.Env) ? stack.Env : [],
      Prune: false,
      PullImage: !!pullImage
    },
    { endpointId }
  );

  await reconcileSelections();
  bumpStateVersion();
  sseBroadcast('state', { type: 'stack', id, status: 'running' });
}

app.post('/stacks/:id/update', async (req, res) => {
  try {
    const stackId = Number(req.params.id);
    if (!isStackId(req.params.id)) {
      return res.status(400).json({ ok: false, error: 'Invalid stack id' });
    }
    if (req.body?.pullImage !== undefined && typeof req.body.pullImage !== 'boolean') return res.status(400).json({ error: 'Invalid pullImage' });
    await updateStack(stackId, req.body?.pullImage === true);
    res.json({ ok: true });
  } catch (e) {
    const notFound = String(e?.message || '') === 'Stack not found';
    res.status(notFound ? 404 : 500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/containers/:id/start', async (req, res) => {
  if (!isContainerId(req.params.id)) return res.status(400).json({ error: 'Invalid container id' });
  try {
    const endpointId = await resolveEndpointId();
    await portainerPost(`/api/endpoints/${endpointId}/docker/containers/${req.params.id}/start`);
    bumpStateVersion();
    sseBroadcast('state', { type: 'container', id: req.params.id, status: 'running' });
    const entry = getSelection(req.params.id);
    if (entry) publishContainerState(entry, 'running');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/containers/:id/stop', async (req, res) => {
  if (!isContainerId(req.params.id)) return res.status(400).json({ error: 'Invalid container id' });
  try {
    const endpointId = await resolveEndpointId();
    await portainerPost(`/api/endpoints/${endpointId}/docker/containers/${req.params.id}/stop`);
    bumpStateVersion();
    sseBroadcast('state', { type: 'container', id: req.params.id, status: 'stopped' });
    const entry = getSelection(req.params.id);
    if (entry) publishContainerState(entry, 'exited');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/containers/:id/restart', async (req, res) => {
  if (!isContainerId(req.params.id)) return res.status(400).json({ error: 'Invalid container id' });
  try {
    const endpointId = await resolveEndpointId();
    await portainerPost(`/api/endpoints/${endpointId}/docker/containers/${req.params.id}/restart`);
    bumpStateVersion();
    sseBroadcast('state', { type: 'container', id: req.params.id, status: 'running' });
    const entry = getSelection(req.params.id);
    if (entry) publishContainerState(entry, 'running');
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

function normalizeVersion(v) {
  return String(v || '').trim().replace(/^v/i, '');
}

function parseVersion(v) {
  return normalizeVersion(v)
    .split(/[.-]/)
    .map((part) => {
      const n = Number(part);
      return Number.isFinite(n) ? n : part;
    });
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

function getLocalVersion() {
  try {
    const cfg = JSON.parse(fs.readFileSync(LOCAL_CONFIG_PATH, 'utf-8'));
    if (cfg?.version) return String(cfg.version).trim();
  } catch {}
  return '';
}

function getRemoteVersion(data) {
  if (!data) return '';
  if (typeof data.version === 'string' || typeof data.version === 'number') {
    return String(data.version).trim();
  }
  return '';
}

app.get('/update/check', async (req, res) => {
  try {
    const url = UPDATE_CHECK_URL;
    if (!url) {
      return res.json({ available: false, error: 'update_check_url not configured' });
    }
    const headers = { 'Cache-Control': 'no-cache', Pragma: 'no-cache' };
    const cacheBust = url.includes('?') ? '&t=' : '?t=';
    const fetchUrl = `${url}${cacheBust}${Date.now()}`;
    const remoteRes = await axios.get(fetchUrl, { timeout: 15000, headers });
    const remoteVersion = getRemoteVersion(remoteRes.data);
    if (!remoteVersion) {
      return res.json({ available: false, error: 'Unable to read remote version' });
    }
    const localVersion = getLocalVersion();
    if (!localVersion) {
      return res.json({ available: false, remoteVersion, error: 'Local version unavailable' });
    }
    const available = compareVersions(remoteVersion, localVersion) > 0;
    res.json({ available, localVersion, remoteVersion });
  } catch (e) {
    res.status(500).json({ available: false, error: String(e?.message || e) });
  }
});

const PUBLIC_DIR = path.join(__dirname, 'public');
const INDEX_PATH = path.join(PUBLIC_DIR, 'index.html');
app.use(express.static(PUBLIC_DIR, { index: false }));

app.get('/', async (req, res) => {
  try {
    const html = fs.readFileSync(INDEX_PATH, 'utf-8');
    res.type('html').send(html);
  } catch (e) {
    res.status(500).send('Unable to load application');
  }
});

const PORT = 8080;
app.listen(PORT, '0.0.0.0', () => console.log(`Portainer Control JS listening on ${PORT}`));

initMqtt({
  getOpts,
  resolveEndpointId,
  portainerPost,
  sseBroadcast,
  bumpStateVersion,
  updateStack,
  reconcileSelections,
  getStateForContainer: fetchContainerState
});

export { sseBroadcast, bumpStateVersion, portainerGet, resolveEndpointId };
