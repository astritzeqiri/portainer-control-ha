import test from 'node:test';
import assert from 'node:assert/strict';
import { isIngressPeer, ingressOnly, isStackId, isContainerId, uniqueSelection, isButtonPress } from './security.js';
import { objectIdForEntry, stackObjectIdForEntry } from './mqtt-selections.js';

test('only actual Supervisor ingress socket is accepted', () => {
  assert.ok(isIngressPeer('172.30.32.2'));
  assert.ok(isIngressPeer('::ffff:172.30.32.2'));
  for (const address of ['127.0.0.1', '172.30.32.3', '::1', undefined]) assert.equal(isIngressPeer(address), false);
  let status;
  ingressOnly({socket: {remoteAddress:'127.0.0.1'}, headers: {'x-forwarded-for':'172.30.32.2'}}, {status(code){status=code;return this;},json(){}}, () => assert.fail('forwarded header must not authenticate'));
  assert.equal(status,403);
});

test('rejects malformed, zero, negative and unsafe resource IDs', () => {
  for (const id of [1, '12']) assert.ok(isStackId(id));
  for (const id of [0, -1, 1.5, '2/../1', '1e3', null, true, '9007199254740992']) assert.equal(isStackId(id), false);
  assert.ok(isContainerId('a'.repeat(64)));
  for (const id of ['../../foo','__proto__','abc',null]) assert.equal(isContainerId(id), false);
});

test('only fresh PRESS messages invoke MQTT commands', () => {
  assert.ok(isButtonPress(Buffer.from('PRESS'), {retain:false}));
  assert.equal(isButtonPress(Buffer.from('PRESS'), {retain:true}), false);
  assert.equal(isButtonPress(Buffer.from('STOP'), {retain:false}), false);
});

test('ambiguous legacy selections are blocked; resource IDs distinguish new entries', () => {
  const a = { stackId: 1, stackName:'foo-bar',enabled:true };
  const b = { stackId: 2, stackName:'foo_bar',enabled:true };
  const getId = stackObjectIdForEntry;
  assert.equal(getId(a), getId(b));
  assert.equal(uniqueSelection([a,b],getId(a),getId,x=>isStackId(x.stackId)),null);
  assert.equal(uniqueSelection([a],getId(a),getId,x=>isStackId(x.stackId)),a);
  assert.notEqual(getId({...a,objectId:'stack_id_1'}),getId({...b,objectId:'stack_id_2'}));
  assert.equal(objectIdForEntry({stackName:'my stack',containerName:'my container'}),'my_stack_my_container');
});
