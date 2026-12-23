import test from 'node:test';
import assert from 'node:assert/strict';
import { planRebinds } from './mqtt-selections.js';

const id = (char) => char.repeat(64);
const entry = (containerId, extra = {}) => ({ containerId, stackId: 1, stackName: 'Media', containerName: 'jellyfin', enabled: true, ...extra });
const container = (containerId, extra = {}) => ({ id: containerId, name: 'jellyfin', project: 'media', ...extra });

test('selection follows a recreated container', () => {
  const old = entry(id('a'));
  assert.deepEqual(planRebinds([old], [container(id('b'))]), { rebinds: [{ entry: old, to: id('b') }], duplicates: [] });
});

test('live, missing and unrelated containers are left alone', () => {
  const none = { rebinds: [], duplicates: [] };
  assert.deepEqual(planRebinds([entry(id('a'))], [container(id('a'))]), none);
  assert.deepEqual(planRebinds([entry(id('a'))], []), none);
  assert.deepEqual(planRebinds([entry(id('a'))], [container(id('b'), { project: 'other' })]), none);
  assert.deepEqual(planRebinds([entry(id('a'))], [container(id('b'), { name: 'sonarr' })]), none);
  assert.deepEqual(planRebinds([entry(id('a'), { containerName: '' })], [container(id('b'), { name: '' })]), none);
});

test('a container selected again keeps the current selection', () => {
  const old = entry(id('a'));
  assert.deepEqual(planRebinds([old, entry(id('b'))], [container(id('b'))]), { rebinds: [], duplicates: [{ entry: old, to: id('b') }] });
});

test('the newest of several stale selections wins', () => {
  const older = entry(id('a'));
  const newer = entry(id('b'));
  assert.deepEqual(planRebinds([older, newer], [container(id('c'))]), {
    rebinds: [{ entry: newer, to: id('c') }],
    duplicates: [{ entry: older, to: id('c') }]
  });
});
