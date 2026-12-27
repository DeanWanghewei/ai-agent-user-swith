const { createHash } = require('crypto');
const { MODEL_KEYS, GROUP_ENV_KEYS } = require('../constants');

// Remember what AIS last applied even after an account is edited. Never copy
// custom values into project metadata or infer ownership of unrelated settings.
const reserved = new Set([...MODEL_KEYS, ...GROUP_ENV_KEYS,
  'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL']);

function fingerprint(key, value) {
  return createHash('sha256').update(JSON.stringify([key, value])).digest('hex');
}

function managedEnv(customEnv) {
  return Object.fromEntries(Object.entries(customEnv || {})
    .filter(([key]) => !reserved.has(key))
    .map(([key, value]) => [key, fingerprint(key, value)]));
}

function unchangedKeys(env, snapshot) {
  return Object.keys(snapshot || {}).filter(key =>
    !reserved.has(key) && Object.hasOwn(env, key) && fingerprint(key, env[key]) === snapshot[key]);
}

module.exports = { managedEnv, unchangedKeys };
