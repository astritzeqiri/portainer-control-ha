// Ingress authentication happens at the Supervisor. Never trust forwarded IP headers.
export function isIngressPeer(address) {
  return address === '172.30.32.2' || address === '::ffff:172.30.32.2';
}

export function ingressOnly(req, res, next) {
  if (!isIngressPeer(req.socket.remoteAddress)) {
    return res.status(403).json({ error: 'Access through Home Assistant Ingress only' });
  }
  next();
}

export function isStackId(value) {
  return (typeof value === 'number' || (typeof value === 'string' && /^[1-9]\d*$/.test(value)))
    && Number.isSafeInteger(Number(value)) && Number(value) > 0;
}

export function isContainerId(value) {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}

export function uniqueSelection(entries, objectId, getId, isValid) {
  const matches = entries.filter(entry => entry.enabled && getId(entry) === objectId);
  return matches.length === 1 && isValid(matches[0]) ? matches[0] : null;
}

export function isButtonPress(payload, packet) {
  return !packet?.retain && payload?.toString() === 'PRESS';
}
