const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const { agents, agentFor, publicAgents, prepareLaunch } = require('../src/agents');
const { parseTool, launchCommand } = require('../src/config/tools');
const { validateAccount } = require('../src/config/validate');

const cli = path.resolve(__dirname, '../bin/ais.js');
function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ais agent test ')));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const root = path.join(home, 'demo');
  const bin = path.join(home, 'bin');
  const project = path.join(root, '.ais-project-config');
  const globalFile = path.join(home, '.ai-account-switch', 'config.json');
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.mkdirSync(path.join(root, 'nested'));
  fs.mkdirSync(bin);
  const env = {
    HOME: home, USERPROFILE: home, PATH: [bin, path.dirname(process.execPath)].join(path.delimiter),
    CODEX_HOME: path.join(home, 'codex'), CLAUDE_CONFIG_DIR: path.join(home, 'claude'), NO_COLOR: '1',
    AIS_PRESETS_REGISTRY_URL: 'off', OPENAI_API_KEY: 'wrong', GOOGLE_API_KEY: 'wrong',
    GEMINI_CLI_AUTH_OVERRIDE: 'oauth-personal', COPILOT_PROVIDER_API_KEY: 'wrong', AMP_URL: 'https://other.example'
  };
  if (process.platform === 'win32') {
    Object.assign(env, { SystemRoot: process.env.SystemRoot, PATHEXT: process.env.PATHEXT, ComSpec: process.env.ComSpec });
  }
  const stub = `#!/usr/bin/env node
    const args = process.argv.slice(2);
    if (args.includes('--version')) {
      console.log('client 1.0.0');
    } else if (args.includes('--help')) {
      console.log('native help');
    } else {
      console.log(JSON.stringify({ args, env: process.env, input: require('fs').readFileSync(0,'utf8') }));
      process.exitCode = 17;
    }`;
  for (const exe of ['codex', 'claude', ...agents.map(a => a.binary || a.command)]) {
    const file = path.join(bin, exe);
    if (process.platform === 'win32') {
      fs.writeFileSync(file + '.js', stub);
      fs.writeFileSync(file + '.cmd', `@node "%~dp0${exe}.js" %*`);
    } else fs.writeFileSync(file, stub, { mode: 0o700 });
  }
  function run(args, input = '', expected = 0) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: path.join(root, 'nested'), env, input, encoding: 'utf8', timeout: 10000
    });
    assert.equal(result.status, expected, `${args.join(' ')}: ${result.error || result.stderr}`);
    return (result.stdout + result.stderr).trim();
  }
  return { home, globalFile, root, project, run };
}

test('agent discovery and native help do not create configurations or launch unrelated tools', t => {
  const { run, globalFile, project } = fixture(t);
  const found = JSON.parse(run(['agents', '--installed', '--json']));
  for (const agent of agents) {
    assert.ok(found.some(entry => entry.command === agent.command && entry.binary === (agent.binary || agent.command)));
    assert.equal(parseTool(agent.command), agent.type);
    assert.equal(launchCommand(agent.type), 'ais ' + agent.command);
    for (const alias of agent.aliases) assert.equal(parseTool(alias), agent.type);
  }
  assert.equal(run(['oc', '--help']), 'native help');
  assert.equal(run(['cursor', '--version']), 'client 1.0.0');
  assert.equal(fs.existsSync(globalFile), false);
  assert.equal(fs.existsSync(project), false);
  assert.equal(publicAgents().length, agents.length);
  assert.ok(publicAgents().every(entry => !entry.prepare && !entry.apiKey));
});

test('every registered launcher binds independently and sends keys only through its child environment', t => {
  const { run, project, root, home } = fixture(t);
  const selected = {};
  for (const agent of agents) {
    const name = 'team-' + agent.command;
    const key = 'test-secret-' + agent.command;
    const options = ['add', name, '-t', agent.command, '--use', '--key-stdin'];
    if (agent.model) options.push('--model', 'sample-model');
    if (agent.baseUrl) options.push('--base-url', 'https://gw.example/v1');
    const added = run(options, key + '\n');
    assert.match(added, new RegExp('ais ' + agent.command));
    assert.ok(!added.includes(key));
    selected[agent.type] = name;
  }
  const status = JSON.parse(run(['status', '--json']));
  assert.deepEqual(status.activeAccounts, selected);
  assert.equal(status.staleAccounts, undefined);
  assert.deepEqual(fs.readdirSync(root).sort(), ['.ais-project-config', '.git', '.gitignore', 'nested']);
  assert.equal(fs.existsSync(path.join(home, 'codex')), false);
  assert.doesNotMatch(fs.readFileSync(project, 'utf8'), /test-secret-|gw\.example|sample-model/);
  assert.doesNotMatch(run(['doctor']), /test-secret-/);
  const humanStatus = run(['status']);
  for (const agent of agents) {
    const key = 'test-secret-' + agent.command;
    const prompt = 'one prompt with spaces';
    const result = JSON.parse(run([agent.aliases[0] || agent.command, 'run', prompt], '中文 pipe', 17));
    assert.equal(result.input, '中文 pipe');
    assert.equal(result.args.at(-1), prompt);
    assert.ok(!JSON.stringify(result.args).includes(key));
    assert.ok(Object.values(result.env).includes(key), agent.command);
    assert.ok(Object.values(result.env).every(value => !value.includes('test-secret-') || value === key));
    assert.ok(humanStatus.includes('ais ' + agent.command));
  }
  const first = agents[0];
  const other = ['add', 'alternate', '-t', first.command, '--key-stdin', '--use'];
  run(other, 'new-secret');
  assert.equal(run(['current', first.command]), 'alternate');
  run(['use', '1', '-t', first.command]);
  assert.deepEqual(JSON.parse(run(['status', '--json'])).activeAccounts, selected);
  assert.equal(run(['current']), selected[first.type]);
  assert.match(run(['info', 'gemini']), /GEMINI_API_KEY/);
  assert.doesNotMatch(run(['ls', '-t', 'gemini']), /team-qwen|test-secret-/);
});

test('rejects unsupported options, unbound launches, incompatible switches and invalid endpoints', t => {
  const { run, project } = fixture(t);
  assert.match(run(['opencode', 'run', 'test'], '', 1), /ais use -t opencode/);
  for (const options of [
    ['opencode'], ['kilo'], ['aider'], ['goose'], ['copilot', '--base-url', 'https://other.example'],
    ['amp', '--model', 'abc'], ['gemini', '--base-url', 'https://user:password@host.example'],
    ['aider', '--model', 'm', '--base-url', 'https://host.example/v1/chat/completions'],
    ['cursor', '--auth-mode', 'token'], ['vibe', '--model', 'bad\nname'], ['not-a-client']
  ]) {
    const error = run(['add', 'bad', '--key-stdin', '--use', '-t', ...options], 'test.secret', 1);
    assert.doesNotMatch(error, /test\.secret|password|TypeError/);
  }
  assert.equal(fs.existsSync(project), false);
  run(['add', 'work', '--key-stdin', '--use', '-t', 'copilot'], 'fake-pat');
  const before = fs.readFileSync(project, 'utf8');
  run(['use', 'work', '-t', 'gemini'], '', 1);
  assert.equal(fs.readFileSync(project, 'utf8'), before);
});

test('native variable names, routing and model options are per-client, with no parent environment mutation', () => {
  const credentials = {
    Copilot: 'COPILOT_GITHUB_TOKEN', Cursor: 'CURSOR_API_KEY', Amp: 'AMP_API_KEY',
    Factory: 'FACTORY_API_KEY', Continue: 'CONTINUE_API_KEY', Vibe: 'MISTRAL_API_KEY',
    Aider: 'OPENAI_API_KEY', Goose: 'OPENAI_API_KEY', Kimi: 'KIMI_MODEL_API_KEY'
  };
  const parent = Object.freeze({ AMP_URL: 'old', OPENAI_API_BASE: 'old', COPILOT_PROVIDER_API_KEY: 'old' });
  const launch = (type, args = []) => {
    const agent = agentFor(type);
    const account = { type, apiKey: 'dummy-key', binary: 'untrusted-import',
      model: agent.model ? 'some-model' : '', apiUrl: agent.baseUrl ? 'https://relay.example/path/v1/' : '' };
    validateAccount(account);
    const result = prepareLaunch(agent, account, args, parent);
    assert.equal(result.env[credentials[type]], 'dummy-key');
    assert.notEqual(result.command, account.binary);
    return result;
  };
  for (const type of Object.keys(credentials)) launch(type);
  assert.equal(launch('Amp').env.AMP_URL, undefined);
  assert.equal(launch('Copilot').env.COPILOT_MODEL, 'some-model');
  assert.equal(launch('Copilot').env.COPILOT_PROVIDER_API_KEY, undefined);
  assert.equal(launch('Factory').command, 'droid');
  assert.equal(launch('Continue').command, 'cn');
  assert.equal(launch('Vibe').env.VIBE_AUTH_MECHANISM, 'api_key');
  assert.equal(launch('Kimi').env.KIMI_MODEL_NAME, 'some-model');
  assert.equal(launch('Kimi').env.KIMI_MODEL_BASE_URL, 'https://relay.example/path/v1');
  assert.throws(() => launch('Kimi', ['--model', 'other']));
  assert.deepEqual(launch('Cursor', ['-p', 'hello']).args, ['--model', 'some-model', '-p', 'hello']);
  assert.deepEqual(launch('Cursor', ['--model=other']).args, ['--model=other']);
  assert.equal(launch('Aider').env.AIDER_MODEL, 'openai/some-model');
  assert.equal(launch('Aider').env.OPENAI_API_BASE, 'https://relay.example/path/v1');
  assert.equal(launch('Goose').env.OPENAI_HOST, 'https://relay.example');
  assert.equal(launch('Goose').env.OPENAI_BASE_PATH, 'path/v1/chat/completions');
  assert.equal(parent.AMP_URL, 'old');
});

test('copy between OpenAI-compatible agents keeps the original endpoint and protects both accounts', t => {
  const { run, globalFile, project } = fixture(t);
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  run(['add', 'work', '-t', 'codex', '--base-url', 'https://relay.example', '--model', 'model-a',
    '--use', '--key-stdin'], 'private-key');
  const copied = run(['add', 'work-oc', '-t', 'oc', '--from', '1', '--use']);
  assert.doesNotMatch(copied, /private-key/);
  assert.match(copied, /Chat Completions/);
  const snapshot = read(globalFile);
  const other = snapshot.accounts['work-oc'];
  assert.equal(other.apiUrl, 'https://relay.example/v1');
  assert.equal(other.apiKey, 'private-key');
  assert.equal(other.model, 'model-a');
  assert.equal(other.id, 2);
  assert.equal(other.wireApi, undefined);
  assert.deepEqual(read(project).activeAccounts, { Codex: 'work', OpenCode: 'work-oc' });
  for (const args of [
    ['wrong', '-t', 'qwen', '--base-url', 'https://other.example'],
    ['wrong', '-t', 'gemini'], ['wrong', '-t', 'copilot'], ['work', '-t', 'aider'],
    ['wrong', '-t', 'kilo', '--key-stdin']
  ]) run(['add', ...args, '--from', 'work'], '', 1);
  assert.deepEqual(read(globalFile), snapshot);
  run(['add', 'work-aider', '--from', 'work-oc', '-t', 'aider', '--model', 'model-b']);
  assert.equal(read(globalFile).accounts['work-aider'].model, 'model-b');
  assert.equal(read(globalFile).accounts.work.model, 'model-a');
  assert.equal(run(['current']), 'work-oc');
});

test('a missing native binary is reported without losing the saved account or using Claude as a fallback', t => {
  const { home, run, root } = fixture(t);
  const bin = path.join(home, 'bin', process.platform === 'win32' ? 'amp.cmd' : 'amp');
  fs.unlinkSync(bin);
  const saved = run(['add', 'example', '-t', 'amp', '--use', '--key-stdin'], 'test-only');
  assert.match(saved, /Missing amp/);
  assert.match(run(['status']), /Missing amp/);
  assert.equal(run(['current', 'amp']), 'example');
  assert.match(run(['amp', '-x', 'test'], '', 1), /Install amp/);
  assert.throws(() => require('../src/generators').createGenerator('Amp', root), /at launch/);
  assert.throws(() => require('../src/accounts').createAccountStrategy('Amp'), /launcher/);
  assert.equal(fs.existsSync(path.join(root, '.claude')), false);
});
