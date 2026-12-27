const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const cli = path.resolve(__dirname, '../bin/ais.js');

function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ais-cli-')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'project');
  const cwd = path.join(root, 'src', 'nested');
  const bin = path.join(home, 'bin');
  const projectFile = path.join(root, '.ais-project-config');
  const globalFile = path.join(home, '.ai-account-switch', 'config.json');
  const settings = path.join(root, '.claude', 'settings.local.json');
  const env = {
    ...process.env, HOME: home, USERPROFILE: home, AIS_PRESETS_REGISTRY_URL: 'off',
    CODEX_HOME: path.join(home, 'codex custom'), CLAUDE_CONFIG_DIR: path.join(home, 'cc custom'),
    PATH: [bin, path.dirname(process.execPath), process.env.PATH].join(path.delimiter),
    ANTHROPIC_API_KEY: 'stale', ANTHROPIC_AUTH_TOKEN: 'stale', ANTHROPIC_BASE_URL: 'stale',
    ANTHROPIC_MODEL: 'old', CLAUDE_CODE_USE_BEDROCK: '1', NO_COLOR: '1'
  };
  fs.mkdirSync(cwd, { recursive: true });
  fs.mkdirSync(path.join(root, '.git'));
  fs.mkdirSync(bin);
  const stub = `#!/usr/bin/env node
const e = process.env;
const args = process.argv.slice(2);
if (args.includes('--version')) {
  console.log('cli 0.180.0');
} else {
  console.log(JSON.stringify({
    cwd: process.cwd(), args, key: e.AIS_USER_API_KEY, token: e.ANTHROPIC_AUTH_TOKEN,
    apiKey: e.ANTHROPIC_API_KEY, model: e.ANTHROPIC_MODEL,
    url: e.ANTHROPIC_BASE_URL, bedrock: e.CLAUDE_CODE_USE_BEDROCK,
    stdin: require('fs').readFileSync(0, 'utf8')
  }));
  process.exitCode = 23;
}`;
  for (const cmd of ['codex', 'claude']) {
    const file = path.join(bin, cmd);
    if (process.platform === 'win32') {
      fs.writeFileSync(file + '.js', stub);
      fs.writeFileSync(file + '.cmd', `@node "%~dp0${cmd}.js" %*`);
    } else fs.writeFileSync(file, stub, { mode: 0o700 });
  }
  const run = (args, input = '', expected = 0) => {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd, env, input, encoding: 'utf8', timeout: 10000
    });
    assert.equal(result.status, expected, `${args.join(' ')}: ${result.error || result.stderr || result.stdout}`);
    return (result.stdout + result.stderr).trim();
  };
  return { root, cwd, env, projectFile, globalFile, settings, run };
}

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));

test('two independent accounts from a Git subdirectory, including native argument and stream forwarding', t => {
  const { run, env, cwd, root, projectFile, globalFile, settings } = fixture(t);
  const custom = ['--base-url', 'https://proxy.example', '--model', 'my-model'];
  const add = run(['add', 'work', '-t', 'codex', '--use', '--key-stdin', ...custom], 'secret-codex');
  assert.doesNotMatch(add, /secret-codex/);
  const profile = fs.readFileSync(path.join(root, '.codex-profile'), 'utf8');
  const toml = fs.readFileSync(path.join(env.CODEX_HOME, profile + '.config.toml'), 'utf8');
  assert.match(toml, /proxy\.example\/v1/);
  assert.doesNotMatch(toml, /secret-codex/);
  assert.equal(fs.existsSync(path.join(cwd, '.ais-project-config')), false);
  assert.match(fs.readFileSync(path.join(root, '.gitignore'), 'utf8'), /\.claude\/settings\.local\.json/);

  run(['add', '1-team', '-t', 'cc', '--key-stdin', '--use', ...custom], 'secret-cc\n');
  assert.equal(read(settings).env.ANTHROPIC_AUTH_TOKEN, 'secret-cc');
  assert.equal(read(settings).env.ANTHROPIC_API_KEY, '');
  assert.equal(run(['current', 'codex']), 'work');
  assert.equal(run(['current', 'cc']), '1-team');
  run(['use', '1']);
  assert.deepEqual(JSON.parse(run(['status', '--json'])), {
    projectRoot: root, activeAccount: 'work', activeAccounts: { Codex: 'work', Claude: '1-team' }
  });
  assert.match(run(['model', 'list']), /my-model/);
  assert.doesNotMatch(run(['ls', '-t', 'cc']), /work|secret-cc/);
  assert.doesNotMatch(run(['doctor']), /secret-codex|secret-cc/);
  assert.doesNotMatch(fs.readFileSync(projectFile, 'utf8'), /secret/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(globalFile).mode & 0o777, 0o600);

  const args = ['exec', '--json', 'a prompt with spaces', '中文'];
  const codex = JSON.parse(run(['codex', ...args], 'pipe data', 23));
  assert.equal(codex.cwd, cwd);
  assert.equal(codex.key, 'secret-codex');
  assert.deepEqual(codex.args, ['--profile', profile, ...args]);
  assert.equal(codex.stdin, 'pipe data');
  const cc = JSON.parse(run(['cc', '-p', 'test'], '', 23));
  assert.equal(cc.token, 'secret-cc');
  assert.equal(cc.url, 'https://proxy.example');
  assert.equal(cc.apiKey, '');
  assert.equal(cc.bedrock, undefined);
  assert.equal(cc.model, 'my-model');
  assert.deepEqual(cc.args.slice(-2), ['-p', 'test']);
  assert.ok(!cc.args.join(' ').includes('secret-cc'));
  assert.equal(cc.args[0], '--settings');
  assert.ok(!fs.existsSync(cc.args[1]), 'temporary Claude settings removed after child exit');
  run(['cc', '--settings', '{}'], '', 1);

  run(['add', 'direct', '--type', 'claude', '--key-stdin', '--use'], 'direct-secret');
  const direct = JSON.parse(run(['claude', '-p', 'test'], '', 23));
  assert.equal(direct.url, 'https://api.anthropic.com');
  assert.equal(direct.apiKey, 'direct-secret');
  assert.equal(direct.token, '');
  assert.equal(direct.model, undefined);
  assert.equal(run(['current']), 'direct');
  assert.equal(run(['current', 'codex']), 'work');
  assert.equal(JSON.parse(run(['export', 'work'])).accounts.work.apiKey, 'secret-codex');
});

test('legacy binding survives upgrades, project metadata and external MCP files are untouched', t => {
  const { root, run, projectFile } = fixture(t);
  run(['add', 'old', '-t', 'cc', '--key-stdin'], 'legacy');
  const legacy = {
    activeAccount: 'old', setAt: '2025-01-01', enabledMcpServers: ['mine'],
    projectMcpServers: { mine: { command: 'local' } }, otherSetting: true
  };
  fs.writeFileSync(projectFile, JSON.stringify(legacy));
  const mcp = path.join(root, '.mcp.json');
  fs.writeFileSync(mcp, '{"mcpServers":{"external":{}}}');
  assert.equal(run(['current', 'cc']), 'old');
  assert.deepEqual(read(projectFile), legacy);
  run(['add', 'new', '-t', 'codex', '--key-stdin', '--use'], 'new');
  const next = read(projectFile);
  assert.deepEqual(next.activeAccounts, { Codex: 'new', Claude: 'old' });
  assert.equal(next.setAtByTool.Claude, legacy.setAt);
  assert.equal(next.otherSetting, true);
  assert.deepEqual(next.projectMcpServers, legacy.projectMcpServers);
  assert.deepEqual(next.enabledMcpServers, legacy.enabledMcpServers);
  run(['use', 'old']);
  assert.equal(fs.readFileSync(mcp, 'utf8'), '{"mcpServers":{"external":{}}}');
});

test('rejects invalid input and stale or damaged settings before launch, preserving bindings', t => {
  const { root, projectFile, run, globalFile, settings } = fixture(t);
  assert.match(run(['cc'], '', 1), /ais use -t cc/);
  run(['add', 'work', '-t', 'codex', '--key-stdin', '--use'], 'unchanged');
  const snapshot = read(projectFile);
  run(['add', 'work', '-t', 'codex', '--key-stdin'], 'duplicate', 1);
  run(['add', 'bad', '-t', 'cc', '--key-stdin'], 'line\nline', 1);
  run(['add', 'bad', '-t', 'cc', '--base-url', 'bad', '--key-stdin'], 'bad', 1);
  run(['use', 'work', '-t', 'cc'], '', 1);
  run(['use', '1missing'], '', 1);
  assert.equal(read(globalFile).accounts.work.apiKey, 'unchanged');
  run(['codex', '--profile', 'foreign'], '', 1);
  fs.writeFileSync(path.join(root, '.codex-profile'), 'foreign');
  assert.match(run(['codex'], '', 1), /ais use 1/);
  assert.match(run(['doctor'], '', 1), /ais use 1/);

  fs.mkdirSync(path.dirname(settings));
  fs.writeFileSync(settings, '{"env":"private-error');
  const output = run(['add', 'other', '-t', 'cc', '--use', '--key-stdin'], 'other', 1);
  assert.doesNotMatch(output, /private-error/);
  assert.equal(fs.readFileSync(settings, 'utf8'), '{"env":"private-error');
  assert.deepEqual(read(projectFile), snapshot);
  fs.writeFileSync(projectFile, '{broken');
  run(['use', 'work'], '', 1);
  assert.equal(fs.readFileSync(projectFile, 'utf8'), '{broken');
});

test('user env honors CLAUDE_CONFIG_DIR and preserves unrelated settings', t => {
  const { env, run } = fixture(t);
  fs.mkdirSync(env.CLAUDE_CONFIG_DIR);
  const file = path.join(env.CLAUDE_CONFIG_DIR, 'settings.json');
  fs.writeFileSync(file, '{"permissions":{"allow":["Read"]}}');
  run(['env', 'set', 'MY_SETTING', 'test']);
  assert.deepEqual(read(file), { permissions: { allow: ['Read'] }, env: { MY_SETTING: 'test' } });
});

test('doctor only repairs old AIS providers when explicitly requested', t => {
  const { env, run } = fixture(t);
  fs.mkdirSync(env.CODEX_HOME);
  const file = path.join(env.CODEX_HOME, 'config.toml');
  const legacy = `# AIS Profile for project: /old
[profiles.ais_old]
model_provider = "ais_proxy"
[model_providers.ais_proxy]
wire_api = "chat"
http_headers = { "Authorization" = "Bearer secret" }
`;
  fs.writeFileSync(file, legacy);
  const warning = run(['doctor'], '', 1);
  assert.match(warning, /ais doctor --fix/);
  assert.doesNotMatch(warning, /Bearer secret/);
  assert.equal(fs.readFileSync(file, 'utf8'), legacy);
  assert.match(run(['doctor', '--fix']), /Backup/);
  assert.equal(fs.readFileSync(file, 'utf8'), legacy.replace('"chat"', '"responses"'));
  assert.equal(fs.readdirSync(env.CODEX_HOME).filter(f => f.endsWith('.bak')).length, 1);
});

test('numeric IDs take priority, names beginning with digits are matched exactly', t => {
  const { run } = fixture(t);
  run(['add', '1-team', '--key-stdin', '-t', 'cc'], 'first');
  run(['add', '1', '--key-stdin', '-t', 'codex', '--use'], 'second');
  assert.equal(run(['current', 'codex']), '1');
  run(['use', '1']);
  assert.equal(run(['current']), '1-team');
  run(['use', '1-unrelated'], '', 1);
  assert.equal(run(['current']), '1-team');
});

test('a damaged global account store is never reset or printed in errors', t => {
  const { run, globalFile } = fixture(t);
  run(['add', 'existing', '--key-stdin', '-t', 'cc'], 'one');
  const malformed = '{"accounts":{"name":{"apiKey":"fake-sensitive-value"';
  fs.writeFileSync(globalFile, malformed);
  const failure = run(['add', 'second', '--key-stdin', '-t', 'cc'], 'two', 1);
  assert.doesNotMatch(failure, /fake-sensitive-value|at Module/);
  assert.match(failure, /config\.json/);
  assert.equal(fs.readFileSync(globalFile, 'utf8'), malformed);
});

test('help and version skip account initialization, including damaged installations', t => {
  const { globalFile, run } = fixture(t);
  assert.match(run(['-h']), /Quick start/);
  assert.match(run(['add', '--help']), /--key-stdin/);
  assert.match(run(['--version']), /^\d+\.\d+\.\d+/);
  assert.equal(fs.existsSync(path.dirname(globalFile)), false);
  fs.mkdirSync(path.dirname(globalFile));
  fs.writeFileSync(globalFile, '{"broken":"private');
  assert.match(run(['use', '-h']), /Switch a project account/);
  assert.match(run(['codex', '--version']), /cli 0.180/);
  assert.equal(fs.readFileSync(globalFile, 'utf8'), '{"broken":"private');
});

test('status, list, info and launcher agree about stale settings and keep current scriptable', t => {
  const { globalFile, settings, run } = fixture(t);
  run(['add', 'team', '-t', 'cc', '--use', '--key-stdin'], 'original-secret');
  const global = read(globalFile);
  global.accounts.team.apiUrl = 'https://edited.example';
  fs.writeFileSync(globalFile, JSON.stringify(global));
  const stale = JSON.parse(run(['status', '--json']));
  assert.deepEqual(stale.staleAccounts, { Claude: 'team' });
  assert.equal(run(['current', 'cc']), 'team');
  for (const args of [['status'], ['ls', '-t', 'cc'], ['info', 'cc']]) {
    const output = run(args);
    assert.match(output, /待重新应用.*ais use 1/);
    assert.doesNotMatch(output, /ais cc|original-secret/);
  }
  assert.match(run(['cc', '-p', 'test'], '', 1), /ais use 1/);
  assert.equal(read(settings).env.ANTHROPIC_BASE_URL, 'https://api.anthropic.com');
  run(['use', '1']);
  assert.equal(JSON.parse(run(['status', '--json'])).staleAccounts, undefined);
  assert.match(run(['status']), /ais cc/);
});

test('legacy string, duplicate and missing IDs become distinct without reusing retired IDs', t => {
  const { globalFile, run } = fixture(t);
  fs.mkdirSync(path.dirname(globalFile));
  const account = { type: 'Claude', apiKey: 'dummy' };
  fs.writeFileSync(globalFile, JSON.stringify({
    nextAccountId: '12',
    accounts: { one: { ...account, id: '8' }, two: { ...account, id: 8 }, three: account }
  }));
  run(['ls']);
  const migrated = read(globalFile);
  assert.deepEqual(Object.values(migrated.accounts).map(a => a.id), [8, 12, 13]);
  assert.equal(migrated.nextAccountId, 14);
  run(['use', '12']);
  assert.equal(run(['current']), 'two');
});

test('explicit official Claude URL defaults to API Key and common request paths fail before saving', t => {
  const { run, settings, globalFile } = fixture(t);
  const args = ['--key-stdin', '--use', '--base-url'];
  run(['add', 'one', '-t', 'cc', ...args, 'https://api.anthropic.com/'], 'official');
  assert.equal(read(settings).env.ANTHROPIC_API_KEY, 'official');
  run(['add', 'two', '-t', 'cc', '--auth-mode', 'token', ...args, 'https://api.anthropic.com'], 'explicit');
  assert.equal(read(settings).env.ANTHROPIC_AUTH_TOKEN, 'explicit');
  for (const [type, endpoint, suffix] of [
    ['cc', '/v1/messages', '/v1/messages'],
    ['codex', '/v1/responses/', '/responses'],
    ['codex', '/v1/chat/completions', '/chat/completions']
  ]) {
    const err = run(['add', 'wrong', '-t', type, ...args, 'https://gateway.example/tenant' + endpoint], 'secret', 1);
    assert.ok(err.includes('Remove ' + suffix), err);
    assert.doesNotMatch(err, /secret/);
  }
  assert.deepEqual(Object.keys(read(globalFile).accounts), ['one', 'two']);
  assert.equal(run(['current']), 'two');
});

test('legacy invalid Base URLs never reveal embedded credentials in list, info, status or doctor', t => {
  const { run, globalFile } = fixture(t);
  run(['add', 'legacy', '-t', 'cc', '--key-stdin', '--use'], 'test');
  const global = read(globalFile);
  global.accounts.legacy.apiUrl = 'https://user:private-credential@example.org/api?key=private-query';
  fs.writeFileSync(globalFile, JSON.stringify(global));
  for (const args of [['ls'], ['info'], ['status', '--json'], ['doctor']]) {
    const output = run(args, '', args[0] === 'doctor' ? 1 : 0);
    assert.doesNotMatch(output, /private-|user:/);
  }
});
