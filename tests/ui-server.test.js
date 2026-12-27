const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const http = require('node:http');
const { once } = require('node:events');
const UIServer = require('../src/ui-server');

async function fixture(t) {
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'ais-ui-test-')));
  const oldCwd = process.cwd();
  const root = path.join(home, 'project');
  fs.mkdirSync(path.join(root, '.git'), { recursive: true });
  fs.mkdirSync(path.join(root, 'src'));
  process.chdir(path.join(root, 'src'));
  const dirs = {
    HOME: home, USERPROFILE: home, CLAUDE_CONFIG_DIR: path.join(home, 'cc'),
    CODEX_HOME: path.join(home, 'codex'), AIS_PRESETS_REGISTRY_URL: 'off'
  };
  const old = { ...process.env };
  Object.assign(process.env, dirs);
  const ui = new UIServer();
  const server = http.createServer((req, res) => ui.handleRequest(req, res));
  t.after(() => {
    server.close();
    server.closeAllConnections();
    process.chdir(oldCwd);
    for (const key of Object.keys(dirs)) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
    fs.rmSync(home, { recursive: true, force: true });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const api = async (pathname, method = 'GET', data, expected = 200) => {
    const response = await fetch(origin + '/api/' + pathname, {
      method, body: JSON.stringify(data), headers: { 'Content-Type': 'application/json', Origin: origin }
    });
    const json = await response.json();
    assert.equal(response.status, expected, pathname + ': ' + (json.error || response.statusText));
    return json;
  };
  return { root, api, origin };
}

test('web actions use the CLI project root, isolate tools and retain hidden credentials on edit', async t => {
  const { root, api, origin } = await fixture(t);
  const name = "团队 / O'Brien #1";
  const route = 'accounts/' + encodeURIComponent(name);
  const codex = { type: 'Codex', name, apiKey: 'dummy-secret', wireApi: 'chat' };
  const cc = { type: 'Claude', name: 'team', apiKey: 'dummy-cc', authMode: 'apiKey' };
  assert.deepEqual(await api('project'), { projectRoot: root, activeAccount: null, activeAccounts: {} });
  await api('accounts', 'POST', codex);
  await api('accounts', 'POST', cc);
  await api('accounts', 'POST', cc, 409);
  await api('accounts', 'POST', { name: 'bad', type: 'Codex', apiKey: 'test', envKey: 'PATH' }, 400);
  const accounts = await api('accounts');
  assert.equal(accounts[name].apiKey, undefined);
  assert.equal(accounts.team.apiKey, undefined);
  await api(route, 'PUT', { ...codex, apiKey: '', model: 'test-model' });
  assert.equal((await api('export')).accounts[name].apiKey, codex.apiKey);

  await api(route + '/use', 'POST');
  const selected = await api('accounts/team/use', 'POST');
  assert.deepEqual(selected.activeAccounts, { Claude: 'team', Codex: name });
  assert.equal(selected.activeAccount, 'team');
  assert.doesNotMatch(JSON.stringify(selected), /dummy-/);
  assert.equal((await api('env')).project.env.ANTHROPIC_API_KEY, cc.apiKey);
  assert.equal(fs.existsSync(path.join(root, '.codex-profile')), true);
  await api('accounts/missing/use', 'POST', undefined, 404);
  assert.deepEqual(await api('project'), selected);

  const blocked = await fetch(origin + '/api/export', { headers: { Origin: 'https://example.invalid' } });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.headers.get('access-control-allow-origin'), null);
  assert.equal((await fetch(origin + '/api/accounts/%zz/use', { method: 'POST' })).status, 400);
  assert.equal((await fetch(origin + '/api/accounts')).headers.get('cache-control'), 'no-store');
});

test('imports validate the whole batch before saving and preserve IDs on overwrite', async t => {
  const { api } = await fixture(t);
  const account = { type: 'Codex', apiKey: 'test', id: 123 };
  await api('import', 'POST', { accounts: { first: account, broken: null } }, 400);
  for (const invalid of [{ customEnv: ['not-a-map'] }, { customEnv: { NESTED: {} } }, { modelGroups: { invalid: null } }]) {
    await api('import', 'POST', { accounts: { first: account, broken: { ...account, ...invalid } } }, 400);
  }
  assert.deepEqual(await api('accounts'), {});
  const data = { accounts: { first: account } };
  assert.equal((await api('import', 'POST', data)).imported, 1);
  assert.equal((await api('import', 'POST', data)).skipped, 1);
  assert.equal((await api('accounts')).first.id, 1);
  await api('import', 'POST', { ...data, overwrite: true });
  assert.equal((await api('accounts')).first.id, 1);
});

test('edit, reapply and recreate distinguish a selected account from its effective settings', async t => {
  const { root, api } = await fixture(t);
  const cc = { name: 'team', type: 'Claude', apiKey: 'dummy-cc', authMode: 'apiKey' };
  const customEnv = { SERVICE_A: 'sensitive-value', SERVICE_B: 'manual-before' };
  const codex = { name: 'work', type: 'Codex', apiKey: 'dummy-codex', model: 'original' };
  const file = path.join(root, '.claude', 'settings.local.json');
  const projectFile = path.join(root, '.ais-project-config');
  const env = () => JSON.parse(fs.readFileSync(file, 'utf8')).env;
  await api('accounts', 'POST', { ...cc, customEnv });
  await api('accounts', 'POST', codex);
  await api('accounts/team/use', 'POST');
  const selected = await api('accounts/work/use', 'POST');
  assert.equal(selected.staleAccounts, undefined);
  assert.doesNotMatch(fs.readFileSync(projectFile, 'utf8'), /sensitive-value|dummy-cc|dummy-codex/);

  await api('accounts/team', 'PUT', { ...cc, customEnv, apiKey: '', description: 'updated' });
  await api('accounts/work', 'PUT', { ...codex, apiKey: 'rotated' });
  assert.deepEqual(await api('project'), selected, 'metadata and injected Codex keys need no reapply');

  const local = JSON.parse(fs.readFileSync(file, 'utf8'));
  local.env.SERVICE_B = 'manual-after';
  local.env.UNRELATED = 'mine';
  fs.writeFileSync(file, JSON.stringify(local));
  await api('accounts/team', 'PUT', { ...cc, apiKey: '' });
  assert.deepEqual((await api('project')).staleAccounts, { Claude: 'team' });
  assert.equal(env().SERVICE_A, 'sensitive-value', 'status does not change settings');
  await api('accounts/work', 'PUT', { ...codex, model: 'edited', apiKey: '' });
  assert.deepEqual((await api('project')).staleAccounts, { Claude: 'team', Codex: 'work' });
  assert.deepEqual((await api('accounts/team/use', 'POST')).staleAccounts, { Codex: 'work' });
  assert.equal(env().SERVICE_A, undefined);
  assert.equal(env().SERVICE_B, 'manual-after');
  assert.equal(env().UNRELATED, 'mine');
  assert.deepEqual(await api('accounts/work/use', 'POST'), selected);

  const next = { ...cc, apiUrl: 'https://new.example', customEnv: { REMOVE_ME: 'retired' } };
  await api('accounts/team', 'PUT', next);
  assert.deepEqual((await api('project')).staleAccounts, { Claude: 'team' });
  await api('accounts/team/use', 'POST');
  assert.equal(env().ANTHROPIC_BASE_URL, next.apiUrl);
  await api('accounts/team', 'DELETE');
  await api('accounts', 'POST', { ...cc, apiKey: 'replacement' });
  assert.deepEqual((await api('project')).activeAccounts, { Codex: 'work' });
  assert.equal(env().ANTHROPIC_API_KEY, cc.apiKey, 'no implicit selection by name');
  await api('accounts/team/use', 'POST');
  assert.equal(env().ANTHROPIC_API_KEY, 'replacement');
  assert.equal(env().REMOVE_ME, undefined);
});

test('an in-flight reachability check cannot label a different endpoint or a replacement account', async t => {
  const { api } = await fixture(t);
  const endpoint = http.createServer();
  endpoint.listen(0, '127.0.0.1');
  await once(endpoint, 'listening');
  t.after(() => {
    endpoint.close();
    endpoint.closeAllConnections();
  });
  const url = 'http://127.0.0.1:' + endpoint.address().port;
  const account = { type: 'Codex', name: 'test', apiKey: 'check-secret', apiUrl: url };
  await api('accounts', 'POST', account);
  async function check(expected, edit) {
    const request = once(endpoint, 'request');
    const pending = api('accounts/test/check', 'POST', undefined, expected);
    const [req, res] = await request;
    assert.equal(req.method, 'HEAD');
    assert.doesNotMatch(JSON.stringify(req.headers), /check-secret/);
    await edit();
    res.writeHead(401);
    res.end();
    return pending;
  }
  assert.equal((await check(200, async () => {})).status, 'available');
  const original = (await api('accounts')).test.lastCheck;
  await api('accounts/test', 'PUT', { ...account, description: 'new note' });
  assert.deepEqual((await api('accounts')).test.lastCheck, original);
  await check(409, () => api('accounts/test', 'PUT', { ...account, apiUrl: url + '/other' }));
  assert.equal((await api('accounts')).test.lastCheck, undefined);
  await check(409, async () => {
    await api('accounts/test', 'DELETE');
    await api('accounts', 'POST', { ...account, apiUrl: url + '/other' });
  });
  assert.equal((await api('accounts')).test.lastCheck, undefined);
});

test('env rejects invalid requests without falling back to user settings', async t => {
  const { api, origin } = await fixture(t);
  const file = path.join(process.env.CLAUDE_CONFIG_DIR, 'settings.json');
  fs.mkdirSync(path.dirname(file));
  const before = '{"env":{"KEEP":"old","EMPTY":""},"permissions":{"allow":["Read"]}}';
  fs.writeFileSync(file, before);
  await api('env?level=bad', 'GET', undefined, 400);
  await api('env?level=user&level=project', 'GET', undefined, 400);
  await api('env?level=project', 'POST', { key: 'KEEP', value: 'bad' }, 400);
  await api('env/clear?level=bad', 'POST', { level: 'user' }, 400);
  for (const level of ['unknown', 'all', '', null, 123, 'project']) {
    await api('env', 'POST', { level, key: 'KEEP', value: 'replaced' }, 400);
    await api('env/clear', 'POST', { level }, 400);
  }
  for (const level of ['unknown', 'all', '', 'project']) {
    await api('env/KEEP?level=' + level, 'DELETE', undefined, 400);
  }
  for (const key of ['bad-key', '__proto__', '', ['VAR']]) {
    await api('env', 'POST', { key, value: 'x' }, 400);
  }
  for (const value of [null, '', '  ', '\0', 1, [], {}]) {
    await api('env', 'POST', { key: 'KEEP', value }, 400);
  }
  await api('env/__proto__?level=user', 'DELETE', undefined, 400);
  await api('env/clear', 'POST', undefined, 400);
  await api('env/clear', 'POST', {}, 400);
  const response = await fetch(origin + '/api/env/clear', { method: 'POST', body: 'invalid-private-key' });
  assert.equal(response.status, 400);
  assert.doesNotMatch(await response.text(), /private-key/);
  assert.equal(fs.readFileSync(file, 'utf8'), before);
  await api('env/EMPTY?level=user', 'DELETE');
  await api('env/EMPTY?level=user', 'DELETE', undefined, 404);
  await api('env', 'POST', { key: 'NEW', value: '0' });
  assert.deepEqual((await api('env?level=user')).user.env, { KEEP: 'old', NEW: '0' });
  await api('env/clear', 'POST', { level: 'user' });
  assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { env: {}, permissions: { allow: ['Read'] } });
});

test('web env settings protect links and isolate project changes', async t => {
  const { api, root } = await fixture(t);
  fs.writeFileSync(path.join(root, '.ais-project-config'), '{}');
  await api('env', 'POST', { level: 'project', key: 'HERE', value: 'local' });
  const file = path.join(root, '.claude', 'settings.local.json');
  const first = await api('env?level=project');
  assert.equal(first.project.configPath, file);
  assert.equal(first.project.env.HERE, 'local');
  assert.equal(first.user, null);
  await api('env/clear', 'POST', { level: 'project' });
  assert.deepEqual((await api('env')).project.env, {});
  assert.ok(!fs.existsSync(process.env.CLAUDE_CONFIG_DIR));
  if (process.platform === 'win32') return;
  const outside = path.join(root, 'external');
  const original = '{"env":{"OTHER":"private-value"}}';
  fs.writeFileSync(outside, original);
  fs.unlinkSync(file);
  fs.symlinkSync(outside, file);
  const denied = await api('env?level=project', 'GET', undefined, 400);
  assert.doesNotMatch(JSON.stringify(denied), /private-value/);
  await api('env/clear', 'POST', { level: 'project' }, 400);
  await api('env/OTHER?level=project', 'DELETE', undefined, 400);
  await api('env', 'POST', { key: 'OTHER', value: 'changed', level: 'project' }, 400);
  assert.ok(fs.lstatSync(file).isSymbolicLink());
  assert.equal(fs.readFileSync(outside, 'utf8'), original);
  fs.symlinkSync(root, process.env.CLAUDE_CONFIG_DIR);
  await api('env', 'POST', { key: 'OTHER', value: 'changed', level: 'user' }, 400);
  assert.ok(!fs.existsSync(path.join(root, 'settings.json')));
});

test('launcher accounts use live edits without writing credentials to the project or changing another tool', async t => {
  const { root, api } = await fixture(t);
  const gemini = { name: 'google', type: 'Gemini', apiKey: 'fake-gemini', model: 'one' };
  await api('accounts', 'POST', gemini);
  await api('accounts', 'POST', { name: 'other', type: 'OpenCode', apiKey: 'fake-oc' }, 400);
  await api('accounts', 'POST', { name: 'other', type: 'OpenCode', apiKey: 'fake-oc', model: 'model-x' });
  await api('accounts/google/use', 'POST');
  const selected = await api('accounts/other/use', 'POST');
  assert.deepEqual(selected.activeAccounts, { Gemini: 'google', OpenCode: 'other' });
  const file = path.join(root, '.ais-project-config');
  const original = fs.readFileSync(file, 'utf8');
  assert.doesNotMatch(original, /fake-|model-x/);
  assert.equal(fs.existsSync(path.join(root, '.claude')), false);
  await api('accounts/google', 'PUT', { ...gemini, type: 'Claude', apiKey: '' }, 400);
  await api('accounts/google', 'PUT', { ...gemini, apiKey: '', model: 'two' });
  assert.equal((await api('export')).accounts.google.apiKey, 'fake-gemini');
  assert.equal((await api('accounts')).google.model, 'two');
  assert.equal((await api('accounts')).google.apiKey, undefined);
  assert.deepEqual(await api('project'), selected);
  assert.equal(fs.readFileSync(file, 'utf8'), original);
});
