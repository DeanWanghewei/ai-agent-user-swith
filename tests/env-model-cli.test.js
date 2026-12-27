const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const cli = path.resolve(__dirname, '../bin/ais.js');
const write = (file, data) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data));
};
const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

function fixture(t, bound = true) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-env-model-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'project');
  const cwd = path.join(root, 'src');
  fs.mkdirSync(cwd, { recursive: true });
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, AIS_TEST_HOME: home, CLAUDE_CONFIG_DIR: path.join(home, 'cc'),
    CODEX_HOME: path.join(home, 'codex'), AIS_PRESETS_REGISTRY_URL: 'off', NO_COLOR: '1'
  };
  const user = path.join(env.CLAUDE_CONFIG_DIR, 'settings.json');
  const project = path.join(root, '.claude', 'settings.local.json');
  const global = path.join(home, '.ai-account-switch', 'config.json');
  const bindings = path.join(root, '.ais-project-config');
  write(global, {
    nextAccountId: 3,
    accounts: {
      one: {
        id: 1, type: 'Claude', apiKey: 'private-key', authMode: 'apiKey', activeModelGroup: 'fast',
        modelGroups: { fast: { DEFAULT_MODEL: 'model-a' }, slow: { DEFAULT_MODEL: 'model-b', CUSTOM_TOKEN: 'private-secret' } }
      },
      two: { id: 2, type: 'Codex', apiKey: 'private-codex' }
    }
  });
  if (bound) {
    write(bindings, { activeAccount: 'two', activeAccounts: { Claude: 'one', Codex: 'two' } });
    write(project, {
      permissions: { allow: ['Read'] },
      env: { ANTHROPIC_AUTH_TOKEN: '', ANTHROPIC_API_KEY: 'private-key', LOCAL_ONLY: 'here' }
    });
  }
  // Avoid any access to real model providers, including in the discovery test.
  const offline = path.join(home, 'offline.js');
  fs.writeFileSync(offline, `
    global.fetch = async (url, { headers, redirect }) => {
      if (headers['x-api-key'] !== 'private-key' || headers.Authorization || redirect !== 'error') throw Error('Wrong auth');
      if (url !== 'https://open.bigmodel.cn/api/anthropic/v1/models') throw Error('Offline test');
      return { ok: true, text: async () => '{"data":[{"id":"glm-90.0"},{"id":"glm-89.0"}]}' };
    };
  `);
  function run(args, status = 0, prompts = null) {
    const preload = path.join(home, 'terminal.js');
    if (prompts) {
      fs.writeFileSync(preload, `
        const assert = require('node:assert/strict');
        for (const stream of [process.stdin, process.stdout]) Object.defineProperty(stream, 'isTTY', {value: true});
        const answers = ${JSON.stringify(prompts)};
        require(${JSON.stringify(require.resolve('inquirer'))}).prompt = async questions => {
          assert.doesNotMatch(JSON.stringify(questions), /private-/);
          for (const q of questions) {
            if (q.name === 'value') assert.equal(q.type, 'password');
          }
          const next = answers.shift();
          assert.ok(next && Object.hasOwn(next, questions[0].name));
          return next;
        };
        process.on('exit', () => assert.equal(answers.length, 0));
      `);
    }
    const result = spawnSync(process.execPath, ['-r', offline, ...(prompts ? ['-r', preload] : []), cli, ...args], {
      env, cwd, encoding: 'utf8', input: 'y\n', timeout: 10000
    });
    const text = result.stdout + result.stderr;
    assert.equal(result.status, status, `${args.join(' ')}: ${result.error || text}`);
    assert.doesNotMatch(text, /private-|TypeError|at Module|Unhandled/);
    return text;
  }
  return { run, user, project, global, bindings };
}

test('env show respects empty project overrides, list masks credentials, and unset reveals user value', t => {
  const { run, project, user } = fixture(t);
  write(user, { env: {
    ANTHROPIC_AUTH_TOKEN: 'private-user', ANTHROPIC_CUSTOM_HEADERS: 'private-header',
    HTTP_PROXY: 'https://name:private-proxy@example.test', VISIBLE: 'plain'
  } });
  assert.match(run(['env', 'show', 'ANTHROPIC_AUTH_TOKEN']), /Project[^]*empty/);
  assert.match(run(['env', 'list']), /overridden by project/);
  assert.match(run(['env', 'show', 'VISIBLE']), /plain/);
  run(['env', 'unset', 'ANTHROPIC_AUTH_TOKEN', '--level', 'project']);
  assert.equal(Object.hasOwn(read(project).env, 'ANTHROPIC_AUTH_TOKEN'), false);
  assert.match(run(['env', 'show', 'ANTHROPIC_AUTH_TOKEN']), /User/);
  run(['env', 'set', 'LOCAL_ONLY', 'new', '-l', 'project']);
  assert.deepEqual(read(project).permissions, { allow: ['Read'] });
  assert.equal(read(project).env.LOCAL_ONLY, 'new');
  assert.equal(read(user).env.LOCAL_ONLY, undefined);
});

test('env invalid scopes, missing keys and non-interactive prompts do not mutate settings', t => {
  const { run, project, user } = fixture(t);
  write(user, { env: { KEEP: 'retained' } });
  const before = read(project);
  for (const args of [
    ['set', 'FOO', 'x', '-l', 'projects'], ['set', 'bad-key', 'x'], ['set', 'FOO', '   '],
    ['unset', 'constructor'], ['unset', 'MISSING'], ['show', 'MISSING'], ['show', 'KEEP', '-l', 'wrong'],
    ['add'], ['remove'], ['edit', '-l', 'project'], ['clear'], ['clear', '-l', 'project']
  ]) run(['env', ...args], 1);
  assert.deepEqual(read(project), before);
  assert.deepEqual(read(user), { env: { KEEP: 'retained' } });
  fs.writeFileSync(user, '{"env":"private-damaged');
  run(['env', 'set', 'NEW', 'x'], 1);
  assert.equal(fs.readFileSync(user, 'utf8'), '{"env":"private-damaged');
});

test('unbound project operations explain how to select a Claude account', t => {
  const { run, user, project } = fixture(t, false);
  assert.match(run(['env', 'set', 'FOO', 'x', '-l', 'project'], 1), /ais use/);
  assert.match(run(['model', 'use', 'slow'], 1), /ais use -t cc/);
  assert.match(run(['model', 'list'], 1), /ais use -t cc/);
  assert.equal(fs.existsSync(project), false);
  assert.equal(fs.existsSync(user), false);
});

test('model use updates only Claude settings, preserving the most recent Codex selection', t => {
  const { run, project, bindings, global } = fixture(t);
  const previous = read(bindings);
  const start = read(global);
  for (const args of [
    ['use', 'missing'], ['use', 'constructor'], ['use', '__proto__'], ['show', 'unknown'],
    ['add', 'new'], ['rm', 'fast'], ['refresh', 'two', '--yes']
  ]) run(['model', ...args], 1);
  assert.deepEqual(read(global), start);
  assert.match(run(['model', 'show']), /model-a/);
  run(['model', 'use', 'slow']);
  assert.match(run(['model', 'show']), /model-b/);
  assert.match(run(['model', 'list']), /model-b/);
  assert.deepEqual(read(bindings), previous);
  assert.equal(read(project).env.ANTHROPIC_MODEL, 'model-b');
  assert.equal(read(project).env.LOCAL_ONLY, 'here');
  assert.equal(read(global).accounts.one.activeModelGroup, 'slow');
  fs.writeFileSync(project, '{"private-invalid');
  run(['model', 'use', 'fast'], 1);
  assert.equal(read(global).accounts.one.activeModelGroup, 'slow');
  assert.equal(fs.readFileSync(project, 'utf8'), '{"private-invalid');
});

test('model refresh previews updates without writing until confirmed', t => {
  const { run, global, bindings, project } = fixture(t);
  const stored = read(global);
  // Qwen has no live discovery. With the registry disabled this stays offline.
  stored.accounts.one.apiUrl = 'https://dashscope.aliyuncs.com/apps/anthropic';
  write(global, stored);
  const original = read(bindings);
  const settings = read(project);
  assert.match(run(['model', 'refresh'], 1), /--yes/);
  assert.deepEqual(read(global), stored);
  run(['model', 'refresh', '--yes']);
  assert.ok(read(global).accounts.one.modelGroups.latest.DEFAULT_MODEL);
  assert.deepEqual(read(bindings), original);
  assert.deepEqual(read(project), settings, 'an update to an inactive group must not touch project settings');
});

test('unsafe global store rolls back a model change and linked settings are not overwritten', {
  skip: process.platform === 'win32'
}, t => {
  const { run, global, project, user } = fixture(t);
  const before = fs.readFileSync(project);
  fs.renameSync(global, global + '.original');
  fs.symlinkSync(global + '.original', global);
  run(['model', 'use', 'slow'], 1);
  assert.deepEqual(fs.readFileSync(project), before);
  assert.equal(read(global).accounts.one.activeModelGroup, 'fast');
  fs.mkdirSync(path.dirname(user));
  fs.symlinkSync(project, user);
  run(['env', 'set', 'OTHER', 'new'], 1);
  assert.deepEqual(fs.readFileSync(project), before);
  assert.ok(fs.lstatSync(user).isSymbolicLink());
});

test('model refresh applies discovered IDs instead of already materialized fallback models', t => {
  const { run, global, project } = fixture(t);
  const stored = read(global);
  const account = stored.accounts.one;
  account.apiUrl = 'https://open.bigmodel.cn/api/anthropic/';
  account.modelGroups.balanced = { CUSTOM: 'keep' };
  account.activeModelGroup = 'balanced';
  write(global, stored);
  assert.match(run(['model', 'refresh', '--yes']), /glm-90\.0/);
  const groups = read(global).accounts.one.modelGroups;
  assert.equal(groups.latest.DEFAULT_MODEL, 'glm-90.0');
  assert.equal(groups.balanced.CUSTOM, 'keep');
  assert.equal(groups.balanced.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'glm-89.0');
  assert.equal(read(project).env.ANTHROPIC_MODEL, 'glm-90.0');
  assert.equal(read(project).env.ANTHROPIC_DEFAULT_HAIKU_MODEL, 'glm-89.0');
  assert.match(run(['model', 'refresh']), /Already up to date/);
});

test('interactive environment edits hide credentials, allow cancel, and save only after confirmation', t => {
  const { run, user } = fixture(t);
  write(user, { env: { MY_TOKEN: 'private-original' }, permissions: { allow: ['Read'] } });
  const select = { level: 'user' }, key = { key: 'MY_TOKEN' }, edit = { action: 'edit' };
  run(['env', 'add'], 0, [select, key, { confirm: false }]);
  run(['env', 'edit'], 0, [edit, key, { value: 'private-ignored' }, { action: 'cancel' }]);
  assert.equal(read(user).env.MY_TOKEN, 'private-original');
  run(['env', 'edit'], 0, [edit, key, { value: 'private-new' }, { action: 'save' }]);
  assert.equal(read(user).env.MY_TOKEN, 'private-new');
  run(['env', 'clear'], 0, [{ confirm: false }]);
  assert.equal(read(user).env.MY_TOKEN, 'private-new');
  run(['env', 'remove'], 0, [select, key, { confirm: true }]);
  assert.deepEqual(read(user), { env: {}, permissions: { allow: ['Read'] } });
});

test('interactive model changes wait for decisions and keep the project account selection', t => {
  const { run, global, bindings, project } = fixture(t);
  const previous = read(bindings);
  run(['model', 'add', 'third'], 0, [{ DEFAULT_MODEL: 'model-c' }, { ok: true }]);
  assert.equal(read(project).env.ANTHROPIC_MODEL, 'model-c');
  run(['model', 'remove', 'third'], 0, [{ ok: false }]);
  assert.equal(read(global).accounts.one.activeModelGroup, 'third');
  run(['model', 'remove', 'third'], 0, [{ ok: true }]);
  assert.equal(read(project).env.ANTHROPIC_MODEL, 'model-a');
  assert.deepEqual(read(bindings), previous);
});

test('changing models leaves pending endpoint and credential edits for explicit reapply', t => {
  const { run, global, project } = fixture(t);
  const before = read(project);
  const stored = read(global);
  stored.accounts.one.apiKey = 'private-rotated';
  stored.accounts.one.apiUrl = 'https://other.example';
  stored.accounts.one.customEnv = { NEW_CUSTOM: 'later' };
  write(global, stored);
  assert.match(run(['model', 'use', 'slow']), /ais use 1/);
  const changed = read(project).env;
  assert.equal(changed.ANTHROPIC_API_KEY, before.env.ANTHROPIC_API_KEY);
  assert.equal(changed.ANTHROPIC_BASE_URL, before.env.ANTHROPIC_BASE_URL);
  assert.equal(changed.NEW_CUSTOM, undefined);
  assert.equal(changed.ANTHROPIC_MODEL, 'model-b');
  run(['use', '1']);
  assert.equal(read(project).env.ANTHROPIC_API_KEY, 'private-rotated');
  assert.equal(read(project).env.NEW_CUSTOM, 'later');
});
