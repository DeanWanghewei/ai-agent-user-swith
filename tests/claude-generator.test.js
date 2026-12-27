const assert = require('assert');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { test, after } = require('node:test');
const ClaudeGenerator = require('../src/generators/claude-generator');
const CCRGenerator = require('../src/generators/ccr-generator');

const sandbox = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-gen-'));
after(() => fs.rmSync(sandbox, { recursive: true, force: true }));
function tmpDir() {
  return fs.mkdtempSync(path.join(sandbox, 'project-'));
}
function readEnv(dir) {
  const f = path.join(dir, '.claude', 'settings.local.json');
  return JSON.parse(fs.readFileSync(f, 'utf8')).env;
}

// GLM latest: all tiers fall back to DEFAULT_MODEL; group env applied
{
  const dir = tmpDir();
  const g = new ClaudeGenerator(dir);
  g.generate({
    apiKey: 'sk-glm',
    apiUrl: 'https://open.bigmodel.cn/api/anthropic',
    customEnv: { CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS: '1' },
    modelGroups: {
      latest:   { DEFAULT_MODEL: 'glm-5.2[1m]', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1000000', ENABLE_TOOL_SEARCH: '0' },
      balanced: { DEFAULT_MODEL: 'glm-5.2[1m]', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'glm-5', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1000000', ENABLE_TOOL_SEARCH: '0' }
    },
    activeModelGroup: 'latest'
  });
  const env = readEnv(dir);
  assert.strictEqual(env.ANTHROPIC_AUTH_TOKEN, 'sk-glm');
  assert.strictEqual(env.ANTHROPIC_BASE_URL, 'https://open.bigmodel.cn/api/anthropic');
  assert.strictEqual(env.CLAUDE_CODE_DISABLE_EXPERIMENTAL_BETAS, '1');
  assert.strictEqual(env.DEFAULT_MODEL, 'glm-5.2[1m]');
  assert.strictEqual(env.ANTHROPIC_DEFAULT_OPUS_MODEL, 'glm-5.2[1m]', 'opus falls back to DEFAULT_MODEL');
  assert.strictEqual(env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'glm-5.2[1m]', 'latest haiku falls back');
  assert.strictEqual(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '1000000');
  assert.strictEqual(env.ENABLE_TOOL_SEARCH, '0');
}

// GLM balanced: haiku override honored
{
  const dir = tmpDir();
  const g = new ClaudeGenerator(dir);
  g.generate({
    apiKey: 'sk-glm',
    apiUrl: 'https://open.bigmodel.cn/api/anthropic',
    customEnv: {},
    modelGroups: {
      latest:   { DEFAULT_MODEL: 'glm-5.2[1m]' },
      balanced: { DEFAULT_MODEL: 'glm-5.2[1m]', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'glm-5', CLAUDE_CODE_AUTO_COMPACT_WINDOW: '1000000' }
    },
    activeModelGroup: 'balanced'
  });
  const env = readEnv(dir);
  assert.strictEqual(env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'glm-5', 'balanced haiku override');
  assert.strictEqual(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '1000000');
}

// Preserve-only: existing AUTO_COMPACT_WINDOW survives when active group does NOT define it
{
  const dir = tmpDir();
  const g = new ClaudeGenerator(dir);
  fs.mkdirSync(path.join(dir, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(dir, '.claude', 'settings.local.json'),
    JSON.stringify({ env: { CLAUDE_CODE_AUTO_COMPACT_WINDOW: '500000', FOO: 'bar' } }));
  g.generate({
    apiKey: 'sk-x',
    apiUrl: '',
    customEnv: {},
    modelGroups: { latest: { DEFAULT_MODEL: 'qwen3-coder-plus' } },
    activeModelGroup: 'latest'
  });
  const env = readEnv(dir);
  assert.strictEqual(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW, '500000', 'preserve pre-existing group env');
  assert.strictEqual(env.FOO, 'bar', 'preserve unrelated env');
  assert.strictEqual(env.DEFAULT_MODEL, 'qwen3-coder-plus');
}

test('switches Bearer to API key and back without stale routes or credentials', () => {
  const dir = tmpDir();
  const g = new ClaudeGenerator(dir);
  const relay = {
    apiKey: 'test-relay',
    apiUrl: 'https://relay.example',
    modelConfig: { DEFAULT_MODEL: 'legacy', ANTHROPIC_DEFAULT_HAIKU_MODEL: 'fast' },
    customEnv: {
      FOR_RELAY: '1', MODIFIED: 'original', ENABLE_TOOL_SEARCH: '0',
      ANTHROPIC_API_KEY: 'conflict', ANTHROPIC_BASE_URL: 'https://wrong.example'
    }
  };
  const direct = {
    apiKey: 'test-direct',
    authMode: 'apiKey',
    customEnv: { ANTHROPIC_AUTH_TOKEN: 'conflict', ANTHROPIC_API_KEY: 'stale' }
  };
  const launch = g.getLaunchEnv(relay);
  assert.strictEqual(launch.ANTHROPIC_AUTH_TOKEN, relay.apiKey);
  assert.strictEqual(launch.ANTHROPIC_BASE_URL, relay.apiUrl);
  assert.strictEqual(launch.ANTHROPIC_API_KEY, '');
  assert.strictEqual(launch.ANTHROPIC_MODEL, 'legacy');
  assert.strictEqual(launch.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'fast');
  assert.ok(!fs.existsSync(g.claudeConfigFile), 'computing launch env is side-effect free');
  g.generate(relay);
  assert.deepStrictEqual(readEnv(dir), launch);

  const before = JSON.parse(fs.readFileSync(g.claudeConfigFile, 'utf8'));
  before.env.MODIFIED = 'by-user';
  before.env.OTHER = 'keep';
  before.permissions.allow.push('Read');
  before.mcpServers = { local: { command: 'example' } };
  before.theme = 'dark';
  fs.writeFileSync(g.claudeConfigFile, JSON.stringify(before));
  if (process.platform !== 'win32') fs.chmodSync(g.claudeConfigFile, 0o644);

  g.generate(direct, { previousAccount: relay });
  const official = {
    ANTHROPIC_API_KEY: 'test-direct', ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_BASE_URL: 'https://api.anthropic.com'
  };
  assert.deepStrictEqual(g.getLaunchEnv(direct), official);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(g.claudeConfigFile, 'utf8')), {
    ...before,
    env: { MODIFIED: 'by-user', OTHER: 'keep', ENABLE_TOOL_SEARCH: '0', ...official }
  });
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(g.claudeConfigFile).mode & 0o777, 0o600);
  g.generate(relay, { previousAccount: direct });
  assert.deepStrictEqual(readEnv(dir), { ...launch, OTHER: 'keep' });
});

test('invalid settings and missing credentials do not destroy the original file', () => {
  const g = new ClaudeGenerator(tmpDir());
  fs.mkdirSync(g.claudeDir);
  for (const contents of ['{private-value', 'null', '[]', '{"env": "private-value"}', '{"env":[]}']) {
    fs.writeFileSync(g.claudeConfigFile, contents);
    assert.throws(() => g.generate({ apiKey: 'test' }), err =>
      err.message.includes(g.claudeConfigFile) && !err.message.includes('private-value'));
    assert.strictEqual(fs.readFileSync(g.claudeConfigFile, 'utf8'), contents);
  }
  fs.writeFileSync(g.claudeConfigFile, '{}');
  assert.throws(() => g.generate({ apiKey: ' ' }), /credential/);
  assert.strictEqual(fs.readFileSync(g.claudeConfigFile, 'utf8'), '{}');
});

test('Claude and CCR share switch behavior without losing router or local settings', t => {
  const home = tmpDir();
  for (const name of ['HOME', 'USERPROFILE']) {
    const previous = process.env[name];
    process.env[name] = home;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  const dir = tmpDir();
  const g = new ClaudeGenerator(dir);
  const ccr = new CCRGenerator(dir);
  assert.strictEqual(ccr.ccrConfigDir, path.join(home, '.claude-code-router'));
  const direct = {
    authMode: 'apiKey', apiKey: 'direct', customEnv: { DIRECT_ONLY: 'yes' },
    modelConfig: { DEFAULT_MODEL: 'previous' }
  };
  const router = {
    apiKey: 'test-ccr', apiUrl: 'https://upstream.example', customEnv: { CCR_ONLY: 'yes' },
    ccrConfig: {
      providerName: 'upstream', models: ['abc'], defaultModel: 'abc', backgroundModel: 'abc', thinkModel: 'abc'
    }
  };
  g.generate(direct);
  ccr.generate(router, { previousAccount: direct });
  assert.deepStrictEqual(readEnv(dir), {
    ANTHROPIC_AUTH_TOKEN: 'test-ccr', ANTHROPIC_API_KEY: '', ANTHROPIC_BASE_URL: 'http://127.0.0.1:3456', CCR_ONLY: 'yes'
  });
  const conf = JSON.parse(fs.readFileSync(ccr.ccrConfigFile, 'utf8'));
  assert.strictEqual(conf.Router.default, 'upstream,abc');
  conf.PORT = '4567';
  conf.Providers[0].transformer = { use: ['example'] };
  fs.writeFileSync(ccr.ccrConfigFile, JSON.stringify(conf));
  ccr.generate(router);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(ccr.ccrConfigFile, 'utf8')), conf);
  assert.strictEqual(readEnv(dir).ANTHROPIC_BASE_URL, 'http://127.0.0.1:4567');
  assert.deepStrictEqual(ccr.getLaunchEnv(router), readEnv(dir));
  if (process.platform !== 'win32') assert.strictEqual(fs.statSync(ccr.ccrConfigFile).mode & 0o777, 0o600);

  g.generate(direct, { previousAccount: router });
  assert.deepStrictEqual(readEnv(dir), g.getLaunchEnv(direct));
  fs.writeFileSync(g.claudeConfigFile, 'broken');
  assert.throws(() => ccr.generate({ ...router, apiKey: 'new-key' }), /settings.local.json/);
  assert.deepStrictEqual(JSON.parse(fs.readFileSync(ccr.ccrConfigFile, 'utf8')), conf);
  fs.writeFileSync(g.claudeConfigFile, '{}');
  fs.writeFileSync(ccr.ccrConfigFile, 'broken');
  assert.throws(() => ccr.generate(router), /config.json/);
  assert.strictEqual(fs.readFileSync(ccr.ccrConfigFile, 'utf8'), 'broken');
  assert.strictEqual(fs.readFileSync(g.claudeConfigFile, 'utf8'), '{}');
});
