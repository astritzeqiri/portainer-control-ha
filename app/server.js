import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import axios from 'axios';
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
  upsertSelection,
  updateDisplayName,
  getStackSelection,
  upsertStackSelection,
  updateStackDisplayName
} from './mqtt-selections.js';

const app = express();
app.use(express.json());

const OPTIONS_PATH = '/data/options.json';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const LOCAL_CONFIG_PATH = path.join(__dirname, 'config.json');
const UPDATE_CHECK_URL = '';

function getOpts() {
  return JSON.parse(fs.readFileSync(OPTIONS_PATH, 'utf-8'));
}

function apiBase() {
  return getOpts().portainer_base_url.replace(/\/$/, '');
}

function verifySSL() {
  return !!getOpts().verify_ssl;
}

function configuredEndpointId() {
  const id = Number(getOpts().endpoint_id || 0);
  return Number.isFinite(id) && id > 0 ? id : null;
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
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    }
  );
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
      httpsAgent: new https.Agent({ rejectUnauthorized: verifySSL() })
    });

  try {
    const headers = await getAuthHeaders(false);
    const res = await doReq(headers);
    return res.data;
  } catch (e) {
    if (e.response?.status === 401 && getOpts().auth?.mode !== 'api_key') {
      const headers = await getAuthHeaders(true);
      const res = await doReq(headers);
      return res.data;
    }
    const status = e.response?.status;
    const statusText = e.response?.statusText;
    const msg = `Portainer ${method} ${urlPath} failed (${status || 'ERR'}${statusText ? ` ${statusText}` : ''})`;
    try { console.error(msg, e.response?.data || e.message); } catch {}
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
  const counts = {};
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
  if (!first?.Id) throw new Error('No Portainer endpoints found');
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
    res.json({ endpointId, endpoints: Array.isArray(endpoints) ? endpoints : [] });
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
    if (!Number.isFinite(stackId)) {
      return res.status(400).json({ error: 'Invalid stack id' });
    }
    const endpointId = await resolveEndpointId();
    const rawStack = await fetchStackById(stackId);
    if (!rawStack?.Name) {
      return res.status(404).json({ error: 'Stack not found' });
    }
    const rawContainers = await fetchContainersForProject(endpointId, rawStack.Name);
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

app.put('/mqtt/selections', (req, res) => {
  try {
    const previous = getSelection(req.body?.containerId);
    const entry = upsertSelection(req.body || {});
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
    const entry = updateDisplayName(req.params.containerId, req.body?.displayName);
    enableContainerMqtt(entry, req.body?.state || 'unknown');
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.put('/mqtt/stack-selections', (req, res) => {
  try {
    const previous = getStackSelection(req.body?.stackId);
    const entry = upsertStackSelection(req.body || {});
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
    const entry = updateStackDisplayName(req.params.stackId, req.body?.displayName);
    enableStackMqtt(entry);
    res.json({ ok: true, entry });
  } catch (e) {
    res.status(400).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/stacks/:id/start', async (req, res) => {
  try {
    const endpointId = await resolveEndpointId();
    await portainerPost(`/api/stacks/${req.params.id}/start`, {}, { endpointId });
    bumpStateVersion();
    sseBroadcast('state', { type: 'stack', id: Number(req.params.id), status: 'running' });
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/stacks/:id/stop', async (req, res) => {
  try {
    const endpointId = await resolveEndpointId();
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
  if (!Number.isFinite(id)) throw new Error('Invalid stack id');
  const endpointId = await resolveEndpointId();

  const stack = await portainerGet(`/api/stacks/${id}`, { endpointId });
  if (!stack?.Id) throw new Error('Stack not found');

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

  bumpStateVersion();
  sseBroadcast('state', { type: 'stack', id, status: 'running' });
}

app.post('/stacks/:id/update', async (req, res) => {
  try {
    const stackId = Number(req.params.id);
    if (!Number.isFinite(stackId)) {
      return res.status(400).json({ ok: false, error: 'Invalid stack id' });
    }
    await updateStack(stackId, !!req.body?.pullImage);
    res.json({ ok: true });
  } catch (e) {
    const notFound = String(e?.message || '') === 'Stack not found';
    res.status(notFound ? 404 : 500).json({ ok: false, error: String(e?.message || e) });
  }
});

app.post('/containers/:id/start', async (req, res) => {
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
    res.status(500).send(String(e));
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
  getStateForContainer: fetchContainerState
});

export { sseBroadcast, bumpStateVersion, portainerGet, resolveEndpointId };
