// Opt-in integration tests. Each installed client gets an empty, isolated
// project and a fake key. No account, token or proxy is inherited from HOME.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const which = require('which');
const execute = promisify(execFile);
const cli = path.resolve(__dirname, '../bin/ais.js');
const reply = 'AIS_LOCAL_OK';
const prompt = 'local test';

function clientEnv(home, url) {
  const env = {
    PATH: process.env.PATH, HOME: home, USERPROFILE: home, USER: 'test',
    TMPDIR: home, TMP: home, TEMP: home, CI: 'true', NO_COLOR: '1', TERM: 'dumb',
    XDG_CONFIG_HOME: path.join(home, 'config'), XDG_DATA_HOME: path.join(home, 'data'),
    XDG_CACHE_HOME: path.join(home, 'cache'), XDG_STATE_HOME: path.join(home, 'state'),
    HTTP_PROXY: 'http://127.0.0.1:1', HTTPS_PROXY: 'http://127.0.0.1:1', NO_PROXY: 'localhost,127.0.0.1',
    OPENCODE_DISABLE_MODELS_FETCH: '1', KILO_DISABLE_MODELS_FETCH: '1',
    OPENCODE_DISABLE_AUTOUPDATE: '1', KILO_DISABLE_AUTOUPDATE: '1',
    DO_NOT_TRACK: '1', AIS_PRESETS_REGISTRY_URL: 'off',
    GEMINI_CLI_HOME: path.join(home, '.gemini'), GEMINI_CLI_TRUST_WORKSPACE: 'true',
    GEMINI_API_KEY: 'stale', GEMINI_MODEL: 'old', GOOGLE_GEMINI_BASE_URL: url + '/old',
    OPENAI_API_KEY: 'stale', OPENAI_MODEL: 'old', OPENAI_BASE_URL: url + '/old'
  };
  if (process.platform === 'win32') {
    Object.assign(env, { SystemRoot: process.env.SystemRoot, APPDATA: home, LOCALAPPDATA: home });
  }
  return env;
}

function seedLogin(home, command, model, url) {
  if (command !== 'gemini' && command !== 'qwen') return;
  const file = path.join(home, '.' + command, 'settings.json');
  const settings = {
    security: { auth: { selectedType: command === 'gemini' ? 'oauth-personal' : 'qwen-oauth' } },
    general: { enableAutoUpdate: false, enableAutoUpdateNotification: false },
    privacy: { usageStatisticsEnabled: false }
  };
  if (command === 'qwen') {
    settings.$version = 4;
    settings.modelProviders = { openai: [{ id: model, baseUrl: url + '/old', envKey: 'OLD_API_KEY' }] };
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(settings, null, 2));
  return () => {
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.deepEqual(saved.security.auth, settings.security.auth);
    assert.deepEqual(saved.modelProviders, settings.modelProviders);
  };
}

function chatCompletion(model, stream) {
  const message = { role: 'assistant', content: reply };
  return {
    id: 'chatcmpl-test', object: stream ? 'chat.completion.chunk' : 'chat.completion',
    model, created: Math.floor(Date.now() / 1000),
    choices: [{ index: 0, [stream ? 'delta' : 'message']: message, finish_reason: 'stop' }],
    usage: { prompt_tokens: 3, completion_tokens: 3, total_tokens: 6 }
  };
}

function mockProvider(hits) {
  return http.createServer(async (req, res) => {
    const route = req.url.split('?')[0];
    if (req.method !== 'POST') return res.writeHead(404).end();
    const gemini = route.match(/\/models\/([^/]+):(?:streamGenerateContent|generateContent)$/);
    if (route.endsWith(':countTokens')) return res.end('{"totalTokens":1}');
    if (!gemini && !route.endsWith('/chat/completions')) return res.writeHead(404).end();
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    const model = gemini ? gemini[1] : body.model;
    const stream = gemini ? route.endsWith(':streamGenerateContent') : body.stream;
    hits.push({
      route, model, hasPrompt: raw.includes(prompt),
      auth: gemini ? req.headers['x-goog-api-key'] : req.headers.authorization
    });
    const response = gemini ? {
      candidates: [{ index: 0, content: { role: 'model', parts: [{ text: reply }] }, finishReason: 'STOP' }]
    } : chatCompletion(model, stream);
    const data = JSON.stringify(response);
    res.setHeader('Content-Type', stream ? 'text/event-stream' : 'application/json');
    res.end(stream ? 'data: ' + data + '\n\n' + (gemini ? '' : 'data: [DONE]\n\n') : data);
  });
}

for (const [command, model, args] of [
  ['gemini', 'gemini-2.5-flash', ['-p', prompt]],
  ['qwen', 'qwen-ais-local', ['-p', prompt]],
  ['opencode', 'ais-local', ['run', '--pure', prompt]],
  ['kilo', 'ais-local', ['run', '--pure', prompt]]
]) {
  const installed = which.sync(command, { nothrow: true });
  test(`installed ${command} uses the selected project account and local model`, {
    skip: installed ? false : command + ' not found on PATH'
  }, async t => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-native-' + command + '-'));
    const root = path.join(home, 'project');
    const nested = path.join(root, 'deep');
    const hits = [];
    const server = mockProvider(hits);
    t.after(() => {
      server.close();
      server.closeAllConnections?.();
      fs.rmSync(home, { recursive: true, force: true, maxRetries: 3 });
    });
    fs.mkdirSync(nested, { recursive: true });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    const url = 'http://127.0.0.1:' + server.address().port;
    const env = clientEnv(home, url);
    const checkLogin = seedLogin(home, command, model, url);
    const key = 'fake-ais-' + command;
    const gemini = command === 'gemini';
    const base = gemini ? '/gateway/v1beta' : '/gateway/v1';
    const run = async (cwd, args, input = '') => {
      const task = execute(process.execPath, [cli, ...args], { cwd, env, timeout: 45000 });
      task.child.stdin.end(input);
      const { stdout, stderr } = await task;
      assert.ok(!(stdout + stderr).includes(key), 'client output exposed the test key');
      return stdout + stderr;
    };
    await run(root, ['add', 'dev', '-t', command, '--base-url', url + base,
      '--model', model, '--key-stdin', '--use'], key + '\n');
    assert.match(await run(nested, [command, ...args]), /AIS_LOCAL_OK/);
    // OpenCode and Kilo may also ask the provider for a session title.
    assert.ok(hits.some(hit => hit.hasPrompt), 'no model request contained the test prompt');
    for (const hit of hits) {
      assert.equal(hit.route, base + (gemini ? '/models/' + model + ':streamGenerateContent' : '/chat/completions'));
      assert.equal(hit.model, model);
      assert.equal(hit.auth, gemini ? key : 'Bearer ' + key);
    }
    checkLogin?.();
  });
}
