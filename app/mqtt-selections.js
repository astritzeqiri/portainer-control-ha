import fs from 'fs';

const SELECTIONS_PATH = '/data/mqtt_selections.json';

function readStore() {
  try {
    const raw = fs.readFileSync(SELECTIONS_PATH, 'utf-8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : { entries: {} };
  } catch {
    return { entries: {} };
  }
}

function writeStore(data) {
  fs.writeFileSync(SELECTIONS_PATH, JSON.stringify(data, null, 2));
}

export function titleCase(value) {
  return String(value || '')
    .split(/[\s_.-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(' ');
}

export function defaultDisplayName(stackName, containerName) {
  return `${titleCase(stackName)} ${titleCase(containerName)}`.trim();
}

export function objectIdForEntry(entry) {
  const stack = String(entry.stackName || 'stack').toLowerCase();
  const container = String(entry.containerName || 'container').toLowerCase();
  return `${stack}_${container}`.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function getAllSelections() {
  const store = readStore();
  return Object.values(store.entries || {});
}

export function getSelection(containerId) {
  const store = readStore();
  return store.entries?.[containerId] || null;
}

export function getSelectionsForStack(stackId) {
  return getAllSelections().filter((entry) => Number(entry.stackId) === Number(stackId));
}

export function upsertSelection(payload) {
  const containerId = String(payload.containerId || '').trim();
  if (!containerId) throw new Error('containerId is required');

  const store = readStore();
  if (!store.entries) store.entries = {};

  const stackName = String(payload.stackName || '').trim();
  const containerName = String(payload.containerName || '').trim();
  const displayName = String(payload.displayName || '').trim()
    || defaultDisplayName(stackName, containerName);

  if (payload.enabled) {
    store.entries[containerId] = {
      containerId,
      stackId: Number(payload.stackId),
      stackName,
      containerName,
      displayName,
      enabled: true
    };
  } else {
    delete store.entries[containerId];
  }

  writeStore(store);
  return store.entries[containerId] || null;
}

export function updateDisplayName(containerId, displayName) {
  const store = readStore();
  const entry = store.entries?.[containerId];
  if (!entry) throw new Error('Selection not found');
  entry.displayName = String(displayName || '').trim() || defaultDisplayName(entry.stackName, entry.containerName);
  writeStore(store);
  return entry;
}
