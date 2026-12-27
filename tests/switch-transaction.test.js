const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const ConfigManager = require('../src/config');

function fixture(t) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-switch-'));
  const root = path.join(home, 'repo');
  const inRepo = name => path.join(root, name);
  const codex = path.join(home, '.codex');
  const overrides = { HOME: home, USERPROFILE: home, CODEX_HOME: codex };
  for (const [key, value] of Object.entries(overrides)) {
    const saved = process.env[key];
    process.env[key] = value;
    t.after(() => {
      if (saved === undefined) delete process.env[key];
      else process.env[key] = saved;
    });
  }
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  fs.mkdirSync(inRepo('.git'), { recursive: true });
  const config = new ConfigManager();
  config.globalConfig.projectRoot = () => root;
  config.addAccount('cc', { type: 'Claude', apiKey: 'test-cc' });
  config.addAccount('codex', { type: 'Codex', apiKey: 'test-codex' });
  return { home, codex, root, inRepo, config };
}

function failRename(t, target) {
  const original = fs.renameSync;
  fs.renameSync = (from, to) => {
    if (to === target) throw new Error('injected write failure');
    return original(from, to);
  };
  t.after(() => { fs.renameSync = original; });
}

test('a failed Codex reference write removes only the newly generated files', t => {
  const { root, codex, inRepo, config } = fixture(t);
  fs.writeFileSync(inRepo('notes.md'), 'preserve me');
  failRename(t, inRepo('.codex-profile'));
  assert.throws(() => config.setProjectAccount('codex'), /injected write failure/);
  assert.deepEqual(fs.readdirSync(root).sort(), ['.git', 'notes.md']);
  assert.equal(fs.existsSync(codex), false);
});

test('failure after saving a binding restores the original profile, binding, ignore rules and modes', t => {
  const { codex, inRepo, config } = fixture(t);
  config.setProjectAccount('codex');
  config.addAccount('second', { type: 'Codex', apiKey: 'test-2', model: 'second-model' });
  const reference = inRepo('.codex-profile');
  const profile = path.join(codex, fs.readFileSync(reference, 'utf8') + '.config.toml');
  fs.writeFileSync(reference, 'ais_repo');
  fs.writeFileSync(inRepo('.gitignore'), 'personal\r\n');
  fs.chmodSync(inRepo('.gitignore'), 0o640);
  const files = [inRepo('.gitignore'), inRepo('.ais-project-config'), profile, reference];
  const snapshot = () => files.map(file => [fs.readFileSync(file, 'utf8'), fs.statSync(file).mode]);
  const before = snapshot();
  const save = config.projectConfig.setAccount.bind(config.projectConfig);
  config.projectConfig.setAccount = (...args) => {
    save(...args);
    assert.match(fs.readFileSync(profile, 'utf8'), /second-model/);
    throw new Error('binding failed');
  };
  assert.throws(() => config.setProjectAccount('second'), /binding failed/);
  assert.deepEqual(snapshot(), before);
  assert.equal(config.getProjectAccount('Codex').name, 'codex');
});

test('a false commit removes newly generated Claude and MCP files but never an existing MCP file', t => {
  const { root, inRepo, config } = fixture(t);
  const mcp = inRepo('.mcp.json');
  config.addMcpServer('project-tool', { scope: 'project', command: 'example' });
  config.projectConfig.save({ enabledMcpServers: ['project-tool'] });
  config.projectConfig.setAccount = () => {
    assert.ok(fs.existsSync(mcp));
    return false;
  };
  assert.equal(config.setProjectAccount('cc'), false);
  assert.deepEqual(fs.readdirSync(root).sort(), ['.ais-project-config', '.git']);
  fs.writeFileSync(mcp, 'user-managed content');
  assert.equal(config.setProjectAccount('cc'), false);
  assert.equal(fs.readFileSync(mcp, 'utf8'), 'user-managed content');
});

test('a rejected Claude binding restores the prior local settings byte for byte', t => {
  const { inRepo, config } = fixture(t);
  config.setProjectAccount('cc');
  const settings = inRepo('.claude/settings.local.json');
  fs.appendFileSync(settings, '\r\n\r\n');
  const before = fs.readFileSync(settings);
  config.addAccount('work', { type: 'Claude', authMode: 'apiKey', apiKey: 'test-work' });
  config.projectConfig.setAccount = () => {
    assert.equal(JSON.parse(fs.readFileSync(settings, 'utf8')).env.ANTHROPIC_API_KEY, 'test-work');
    throw new Error('binding rejected');
  };
  assert.throws(() => config.setProjectAccount('work'), /binding rejected/);
  assert.deepEqual(fs.readFileSync(settings), before);
  assert.equal(config.getProjectAccount('Claude').name, 'cc');
});

test('CCR router changes are undone if saving the local Claude settings fails', t => {
  const { home, inRepo, config } = fixture(t);
  config.setProjectAccount('cc');
  const settings = inRepo('.claude/settings.local.json');
  const original = fs.readFileSync(settings);
  const router = path.join(home, '.claude-code-router', 'config.json');
  fs.mkdirSync(path.dirname(router));
  fs.writeFileSync(router, '{"PORT":4100,"userSetting":true}');
  config.addAccount('router', {
    type: 'CCR', apiKey: 'test-router', apiUrl: 'https://example.com',
    ccrConfig: { providerName: 'test', models: ['sample'], defaultModel: 'sample' }
  });
  failRename(t, settings);
  assert.throws(() => config.setProjectAccount('router'), /injected write failure/);
  assert.equal(fs.readFileSync(router, 'utf8'), '{"PORT":4100,"userSetting":true}');
  assert.deepEqual(fs.readFileSync(settings), original);
  assert.equal(config.getProjectAccount('Claude').name, 'cc');
});

test('a later user edit is reported and never overwritten by rollback', t => {
  const { inRepo, config } = fixture(t);
  config.projectConfig.setAccount = () => {
    fs.writeFileSync(inRepo('.gitignore'), 'updated by user');
    fs.writeFileSync(inRepo('.claude/notes.txt'), 'added by user');
    throw new Error('commit failed');
  };
  assert.throws(() => config.setProjectAccount('cc'), /commit failed.*\.gitignore/);
  assert.equal(fs.readFileSync(inRepo('.gitignore'), 'utf8'), 'updated by user');
  assert.deepEqual(fs.readdirSync(inRepo('.claude')), ['notes.txt']);
});

test('symlinks cannot redirect credential or ignore-file writes', { skip: process.platform === 'win32' }, t => {
  const { home, inRepo, config } = fixture(t);
  const outside = path.join(home, 'elsewhere');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, inRepo('.claude'));
  assert.throws(() => config.setProjectAccount('cc'), /Unsafe/);
  assert.deepEqual(fs.readdirSync(outside), []);
  assert.equal(fs.existsSync(inRepo('.gitignore')), false);
  const externalFile = path.join(outside, 'config');
  fs.writeFileSync(externalFile, 'unchanged');
  fs.symlinkSync(externalFile, inRepo('.gitignore'));
  assert.throws(() => config.setProjectAccount('codex'), /Unsafe/);
  assert.equal(fs.readFileSync(externalFile, 'utf8'), 'unchanged');
  assert.ok(fs.lstatSync(inRepo('.gitignore')).isSymbolicLink());
});

test('successful switches preserve existing .gitignore line endings and file permissions', t => {
  const { inRepo, config } = fixture(t);
  const file = inRepo('.gitignore');
  fs.writeFileSync(file, 'personal\r\nlocal', { mode: 0o640 });
  const mode = fs.statSync(file).mode;
  config.addAccount('droids', { type: 'Droids', apiKey: 'test-droids' });
  assert.equal(config.setProjectAccount('droids'), true);
  const first = fs.readFileSync(file, 'utf8');
  assert.match(first, /^personal\r\nlocal\r\n\r\n# AIS/);
  assert.equal(first.includes('.droids/config.json\r\n'), true);
  assert.equal(fs.statSync(file).mode, mode);
  assert.equal(config.setProjectAccount('codex'), true);
  assert.equal(fs.readFileSync(file, 'utf8'), first);
});

test('independent shared-router and Droids changes surface only for the affected tool', t => {
  const { config, home, inRepo } = fixture(t);
  const ccrConfig = {
    providerName: 'upstream', models: ['one', 'two'],
    defaultModel: 'one', backgroundModel: 'two', thinkModel: 'one'
  };
  config.addAccount('router', { type: 'CCR', apiKey: 'dummy-router', apiUrl: 'https://router.example', ccrConfig });
  config.addAccount('robot', { type: 'Droids', apiKey: 'dummy-robot', model: 'one', customEnv: { A: '1' } });
  for (const name of ['router', 'codex', 'robot']) config.setProjectAccount(name);
  assert.equal(config.getProjectStatus().staleAccounts, undefined);
  const file = path.join(home, '.claude-code-router', 'config.json');
  const router = JSON.parse(fs.readFileSync(file));
  router.Router.default = 'upstream,two';
  fs.writeFileSync(file, JSON.stringify(router));
  assert.deepEqual(config.getProjectStatus().staleAccounts, { Claude: 'router' });
  fs.writeFileSync(inRepo('.droids/config.json'), '{}');
  assert.deepEqual(config.getProjectStatus().staleAccounts, { Claude: 'router', Droids: 'robot' });
  config.setProjectAccount('cc');
  assert.deepEqual(config.getProjectStatus().staleAccounts, { Droids: 'robot' });
  config.setProjectAccount('robot');
  assert.equal(config.getProjectStatus().staleAccounts, undefined);
});
