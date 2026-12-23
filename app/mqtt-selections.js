import fs from 'fs';
import { isContainerId, isStackId } from './security.js';

const SELECTIONS_PATH = '/data/mqtt_selections.json';
const STACK_SELECTIONS_PATH = '/data/mqtt_stack_selections.json';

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
  if (entry.objectId) return entry.objectId;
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
  return isContainerId(containerId) ? store.entries?.[containerId] || null : null;
}

export function getSelectionsForStack(stackId) {
  return getAllSelections().filter((entry) => Number(entry.stackId) === Number(stackId));
}

export function upsertSelection(payload) {
  const containerId = String(payload.containerId || '').trim();
  if (!isContainerId(containerId)) throw new Error('Invalid container id');
  if (typeof payload.enabled !== 'boolean' || (payload.enabled && !isStackId(payload.stackId))) throw new Error('Invalid selection');

  const store = readStore();
  if (!store.entries) store.entries = {};

  const stackName = String(payload.stackName || '').trim();
  const containerName = String(payload.containerName || '').trim();
  const displayName = String(payload.displayName || '').trim()
    || defaultDisplayName(stackName, containerName);

  if (payload.enabled) {
    store.entries[containerId] = {
      containerId,
      objectId: store.entries[containerId] ? objectIdForEntry(store.entries[containerId]) : `container_${containerId}`,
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

function readStackStore() {
  try {
    const raw = fs.readFileSync(STACK_SELECTIONS_PATH, 'utf-8');
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : { entries: {} };
  } catch {
    return { entries: {} };
  }
}

function writeStackStore(data) {
  fs.writeFileSync(STACK_SELECTIONS_PATH, JSON.stringify(data, null, 2));
}

export function defaultStackDisplayName(stackName) {
  return titleCase(stackName);
}

export function stackObjectIdForEntry(entry) {
  if (entry.objectId) return entry.objectId;
  const stack = String(entry.stackName || 'stack').toLowerCase();
  return `stack_${stack}`.replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
}

export function getAllStackSelections() {
  const store = readStackStore();
  return Object.values(store.entries || {});
}

export function getStackSelection(stackId) {
  const store = readStackStore();
  return store.entries?.[String(stackId)] || null;
}

export function upsertStackSelection(payload) {
  const stackId = Number(payload.stackId);
  if (!isStackId(payload.stackId) || typeof payload.enabled !== 'boolean') throw new Error('Invalid stack selection');

  const store = readStackStore();
  if (!store.entries) store.entries = {};

  const stackName = String(payload.stackName || '').trim();
  const displayName = String(payload.displayName || '').trim()
    || defaultStackDisplayName(stackName);
  const key = String(stackId);

  if (payload.enabled) {
    store.entries[key] = {
      stackId,
      objectId: store.entries[key] ? stackObjectIdForEntry(store.entries[key]) : `stack_id_${stackId}`,
      stackName,
      displayName,
      enabled: true
    };
  } else {
    delete store.entries[key];
  }

  writeStackStore(store);
  return store.entries[key] || null;
}

export function updateStackDisplayName(stackId, displayName) {
  const store = readStackStore();
  const entry = store.entries?.[String(stackId)];
  if (!entry) throw new Error('Stack selection not found');
  entry.displayName = String(displayName || '').trim() || defaultStackDisplayName(entry.stackName);
  writeStackStore(store);
  return entry;
}
