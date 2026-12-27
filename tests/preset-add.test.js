const assert = require('node:assert/strict');
const { test, before, after } = require('node:test');
const fs = require('fs');
const os = require('os');
const path = require('path');
const inquirer = require('inquirer');

let home, addAccountFromPreset, config;
const previousDir = process.cwd();
const previousEnv = { ...process.env };

before(() => {
  home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-preset-'));
  process.chdir(home);
  Object.assign(process.env, {
    HOME: home, USERPROFILE: home, AIS_TEST_HOME: home, AIS_PRESETS_REGISTRY_URL: 'off'
  });
  ({ addAccountFromPreset } = require('../src/commands/add'));
  const ConfigManager = require('../src/config');
  config = new ConfigManager();
});

after(() => {
  process.chdir(previousDir);
  for (const name of ['HOME', 'USERPROFILE', 'AIS_TEST_HOME', 'AIS_PRESETS_REGISTRY_URL']) {
    if (previousEnv[name] === undefined) delete process.env[name];
    else process.env[name] = previousEnv[name];
  }
  fs.rmSync(home, { recursive: true, force: true });
});

function mockWizard(t, answers = {}) {
  const prompts = [], requests = [];
  const prompt = inquirer.prompt, fetch = global.fetch;
  inquirer.prompt = async questions => Object.fromEntries(questions.map(question => {
    prompts.push(question.name);
    return [question.name, answers[question.name] ?? question.default];
  }));
  global.fetch = async (url, options) => {
    requests.push({ url, options });
    prompts.push('fetch');
    return { ok: true, text: async () => JSON.stringify(['glm-80.2', 'glm-78.1']) };
  };
  t.after(() => {
    inquirer.prompt = prompt;
    global.fetch = fetch;
  });
  return { prompts, requests };
}

test('the wizard confirms the provider before asking for the key or querying models', async t => {
  const { prompts, requests } = mockWizard(t, { apiKey: 'dummy', active: 'latest' });
  await addAccountFromPreset('glm', 'provider', { authMode: 'apiKey' });
  assert.deepEqual(prompts, ['apiUrl', 'apiKey', 'fetch', 'active', 'apply']);
  assert.equal(requests.length, 1);
  const account = config.getAccount('provider');
  assert.equal(new URL(requests[0].url).origin, new URL(account.apiUrl).origin);
  assert.equal(requests[0].options.headers['x-api-key'], 'dummy');
  assert.equal(requests[0].options.redirect, 'error');
  assert.equal(account.authMode, 'apiKey');
  assert.equal(account.modelGroups.latest.DEFAULT_MODEL, 'glm-80.2');
});

test('an edited URL uses preset recommendations without sending the gateway credential', async t => {
  const apiUrl = 'https://gateway.example.org/custom';
  const { requests } = mockWizard(t, { apiKey: 'dummy', apiUrl, active: 'balanced' });
  await addAccountFromPreset('glm', 'gateway');
  assert.equal(requests.length, 0);
  const account = config.getAccount('gateway');
  assert.equal(account.apiUrl, apiUrl);
  assert.equal(account.activeModelGroup, 'balanced');
  assert.match(account.modelGroups.balanced.DEFAULT_MODEL, /^glm-/);
});

test('explicit model and endpoint flags skip discovery and preserve recommended groups', async t => {
  const { prompts, requests } = mockWizard(t, { apiKey: 'dummy' });
  const baseUrl = 'https://open.bigmodel.cn/api/anthropic';
  await addAccountFromPreset('glm', 'custom', { baseUrl, model: 'custom-model', authMode: 'token' });
  assert.deepEqual(prompts, ['apiKey', 'apply']);
  assert.equal(requests.length, 0);
  const account = config.getAccount('custom');
  assert.equal(account.apiUrl, baseUrl);
  assert.equal(account.authMode, 'token');
  assert.equal(account.modelGroups[account.activeModelGroup].DEFAULT_MODEL, 'custom-model');
  assert.ok(account.modelGroups.latest && account.modelGroups.balanced);
});

test('invalid URL or auth mode fails before asking for a credential', async t => {
  const { prompts, requests } = mockWizard(t, { apiUrl: 'file:///private' });
  await assert.rejects(addAccountFromPreset('glm', 'bad-url'), /Base URL/);
  await assert.rejects(addAccountFromPreset('glm', 'bad-flag', { baseUrl: 'https://user:secret@example.org' }),
    err => err.message.includes('Base URL') && !err.message.includes('secret'));
  await assert.rejects(addAccountFromPreset('glm', 'bad-auth', { authMode: 'unsupported' }), /auth-mode/);
  assert.deepEqual(prompts, ['apiUrl']);
  assert.deepEqual(requests, []);
});
