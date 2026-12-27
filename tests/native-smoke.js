// Opt-in: npm run test:native. Exercise the installed CLIs with fake accounts,
// isolated client homes, deliberately stale defaults and a loopback model API.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const execute = promisify(execFile);
const cli = path.resolve(__dirname, '../bin/ais.js');
const reply = 'AIS_LOCAL_OK';
const usage = { input_tokens: 3, output_tokens: 3 };

function claude(model) {
  const message = {
    id: 'msg_test', type: 'message', model, role: 'assistant', usage,
    content: [{ type: 'text', text: reply }], stop_reason: 'end_turn', stop_sequence: null
  };
  return [message, [
    ['message_start', { message: { ...message, content: [], stop_reason: null } }],
    ['content_block_start', { index: 0, content_block: { type: 'text', text: '' } }],
    ['content_block_delta', { index: 0, delta: { type: 'text_delta', text: reply } }],
    ['content_block_stop', { index: 0 }],
    ['message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage }],
    ['message_stop', {}]
  ]];
}

function codex(model) {
  const item = {
    id: 'msg_test', type: 'message', role: 'assistant', status: 'completed',
    content: [{ type: 'output_text', text: reply, annotations: [] }]
  };
  const response = {
    id: 'resp_test', object: 'response', created_at: Math.floor(Date.now() / 1000),
    model, status: 'completed', output: [item], usage: { ...usage, total_tokens: 6 }
  };
  return [response, [
    ['response.created', { response: { ...response, status: 'in_progress', output: [] } }],
    ['response.output_item.added', { output_index: 0, item: { ...item, content: [], status: 'in_progress' } }],
    ['response.output_text.delta', { item_id: item.id, output_index: 0, content_index: 0, delta: reply }],
    ['response.output_item.done', { output_index: 0, item }],
    ['response.completed', { response }]
  ]];
}

test('installed Claude Code and Codex CLI complete a turn on the selected local provider', async t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais native '));
  const root = path.join(home, 'project');
  const subdir = path.join(root, 'deep');
  const user = path.join(home, 'cc settings');
  const hits = [];
  const server = http.createServer(async (req, res) => {
    const route = req.url.split('?')[0];
    if (req.method !== 'POST' || !/\/(responses|messages|count_tokens)$/.test(route)) {
      res.writeHead(404).end();
      return;
    }
    let raw = '';
    req.setEncoding('utf8');
    for await (const chunk of req) raw += chunk;
    const { model, stream } = JSON.parse(raw);
    if (route.endsWith('/count_tokens')) return res.end(JSON.stringify({ input_tokens: 3 }));
    hits.push([route, req.headers.authorization, req.headers['x-api-key']]);
    const [json, events] = route.endsWith('/responses') ? codex(model) : claude(model);
    res.setHeader('Content-Type', stream ? 'text/event-stream' : 'application/json');
    res.end(stream ? events.map(([type, data]) =>
      `event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`).join('') : JSON.stringify(json));
  });
  t.after(() => {
    server.close();
    server.closeAllConnections?.();
    fs.rmSync(home, { recursive: true, force: true });
  });
  fs.mkdirSync(subdir, { recursive: true });
  fs.mkdirSync(user);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const url = 'http://127.0.0.1:' + server.address().port;
  const stale = {
    ANTHROPIC_BASE_URL: url + '/old', ANTHROPIC_AUTH_TOKEN: 'old-token', ANTHROPIC_API_KEY: 'old-key'
  };
  fs.writeFileSync(path.join(user, 'settings.json'), JSON.stringify({ env: stale }));
  const env = {
    PATH: process.env.PATH, HOME: home, USERPROFILE: home, TMPDIR: home, TMP: home, TEMP: home,
    USER: 'test', TERM: 'dumb', LC_ALL: 'en_US.UTF-8', CODEX_HOME: path.join(home, 'codex'),
    CLAUDE_CONFIG_DIR: user, CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1',
    OPENAI_BASE_URL: url + '/old', OPENAI_API_KEY: 'stale', AIS_PRESETS_REGISTRY_URL: 'off', ...stale
  };
  if (process.platform === 'win32') {
    Object.assign(env, { SystemRoot: process.env.SystemRoot, APPDATA: home, LOCALAPPDATA: home });
  }
  const run = async (args, input = '') => {
    const task = execute(process.execPath, [cli, ...args], { env, cwd: input ? root : subdir, timeout: 30000 });
    task.child.stdin.end(input);
    return (await task).stdout;
  };
  for (const mode of ['apiKey', 'token']) {
    await run(['add', mode, '-t', 'cc', '--key-stdin', '--use', '--base-url', url + '/right', '--auth-mode', mode], 'fake-cc');
    assert.match(await run(['cc', '-p', 'Reply OK', '--max-turns', '1']), /AIS_LOCAL_OK/);
    const auth = mode === 'apiKey' ? [undefined, 'fake-cc'] : ['Bearer fake-cc', undefined];
    assert.deepEqual(hits.splice(0), [['/right/v1/messages', ...auth]]);
    assert.equal(fs.readdirSync(home).some(file => file.startsWith('ais-cc-')), false);
  }
  await run(['add', 'dev', '-t', 'codex', '--key-stdin', '--use', '--base-url', url, '--model', 'gpt-5'], 'fake-codex');
  assert.match(await run(['codex', 'exec', '--strict-config', '--skip-git-repo-check', '--ephemeral',
    '--sandbox', 'read-only', 'Reply OK']), /AIS_LOCAL_OK/);
  assert.deepEqual(hits, [['/v1/responses', 'Bearer fake-codex', undefined]]);
});
