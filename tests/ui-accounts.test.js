const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const UIServer = require('../src/ui-server');

test('the browser can parse the bundled UI and the account form has unique fields', () => {
  const html = UIServer.prototype.getHTMLContent();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  new vm.Script(script);
  const fields = [...html.split('<script>')[0].matchAll(/ id="([^"]+)"/g)].map(match => match[1]);
  assert.equal(fields.length, new Set(fields).size);
  assert.match(html, /type="password" id="apiKey"/);
  assert.match(script, /function useAccount\(/);
  const metadata = JSON.parse(script.match(/const agentMetadata = (\[.*\]);/)[1]);
  assert.deepEqual(metadata, JSON.parse(JSON.stringify(require('../src/agents').publicAgents())));
});

// Exercise the shipped client in Node without requiring a browser or accessing
// a real home directory.
function client(agentMetadata = []) {
  const fields = new Map();
  const document = {
    getElementById(id) {
      if (!fields.has(id)) fields.set(id, { value: '', addEventListener() {}, querySelectorAll: () => [] });
      return fields.get(id);
    },
    querySelectorAll: () => []
  };
  const context = vm.createContext({
    document, URL, accounts: {}, editingAccount: null, currentLang: 'zh',
    activeModelGroup: null, agentMetadata, t: key => key
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../src/ui/accounts.js'), 'utf8'), context);
  return { context, field: document.getElementById };
}

const launchers = [
  { type: 'Example', command: 'ex', name: 'Example CLI', aliases: ['example-cli'], keyLabel: 'EXAMPLE_KEY',
    baseUrl: 'https://example.invalid/v1', model: true, modelRequired: true, modelPlaceholder: 'provider/model',
    hint: '使用提示', hintEn: 'Usage hint' },
  { type: 'Minimal', command: 'minimal', name: 'Minimal App', keyLabel: 'MINIMAL_TOKEN', baseUrl: null, model: false }
];

test('the add form, tool filter and empty state share one list across language changes', () => {
  const { context, field } = client(launchers);
  context.el = (tag, attrs, children) => ({ tag, attrs, children });
  const lists = ['agentTypeOptions', 'agentFilterOptions', 'addAgent'].map(field);
  for (const list of lists) {
    list.options = [];
    list.appendChild = option => list.options.push(option);
    list.querySelector = () => list.options[0];
  }
  context.initAgentOptions();
  context.currentLang = 'en';
  context.initAgentOptions();
  for (const list of lists) {
    assert.deepEqual(list.options.map(o => [o.attrs.value, o.children]), launchers.map(a => [a.type, a.name]));
  }
});

test('public tool settings control visible fields, localized hints and the account payload', () => {
  const { context, field } = client(launchers);
  field('accountType').value = 'Example';
  field('apiKey').value = 'fake';
  field('apiUrl').value = 'https://test.invalid/';
  field('simpleModel').value = '  ';
  context.toggleModelFields();
  assert.equal(field('apiUrl').placeholder, launchers[0].baseUrl);
  assert.equal(field('agentHint').textContent, '使用提示');
  assert.equal(field('keyLabel').textContent, 'EXAMPLE_KEY *');
  assert.equal(field('customEnvGroup').hidden, true);
  assert.equal(field('simpleModel').required, true);
  assert.equal(field('simpleModel').placeholder, 'provider/model');
  assert.throws(() => context.formDataForAccount(), /modelRequired/);
  field('simpleModel').value = ' test-model ';
  assert.deepEqual({ ...context.formDataForAccount() }, {
    type: 'Example', apiKey: 'fake', model: 'test-model', apiUrl: 'https://test.invalid/', email: '', description: ''
  });
  context.currentLang = 'en';
  context.toggleModelFields();
  assert.equal(field('agentHint').textContent, 'Usage hint');

  field('accountType').value = 'Minimal';
  context.toggleModelFields();
  assert.equal(field('simpleModel').disabled, true);
  assert.equal(field('simpleModel').required, false);
  assert.equal(field('apiUrl').disabled, true);
  assert.equal(field('apiUrlGroup').hidden, true);
  assert.equal(context.formDataForAccount().apiUrl, '');
  assert.equal(context.formDataForAccount().model, undefined);
  assert.equal(context.displayBaseUrl({ type: 'Minimal', apiUrl: 'https://stale.invalid/' }), '');
});

test('changing a new account clears credentials and tool settings, editing locks the tool', () => {
  const { context, field } = client(launchers);
  const inputs = {
    accountType: 'Example', accountName: 'work', email: 'me@example.invalid', description: 'note',
    apiKey: 'fake', apiUrl: 'https://stale.invalid/', simpleModel: 'stale-model'
  };
  for (const [id, value] of Object.entries(inputs)) field(id).value = value;
  field('accountForm').reset = () => Object.keys(inputs).forEach(id => { field(id).value = ''; });
  field('envVarsList').replaceChildren = field('modelGroupsList').replaceChildren = () => {};
  context.changeAccountType();
  for (const id of ['accountType', 'accountName', 'email', 'description']) assert.equal(field(id).value, inputs[id]);
  for (const id of ['apiKey', 'apiUrl', 'simpleModel']) assert.equal(field(id).value, '');

  context.accounts.work = { type: 'Example' };
  context.editingAccount = 'work';
  field('accountType').value = 'Minimal';
  assert.throws(() => context.formDataForAccount(), /typeLocked/);
});

test('tool search uses display name, command, aliases and key label, never the secret', () => {
  const { context } = client(launchers);
  const account = { type: 'Example', apiKey: 'secret-do-not-match' };
  for (const term of ['example cli', 'ais ex', 'example-cli', 'ais example-cli', 'example.invalid', 'example_key']) {
    assert.equal(context.matchesSearch('work', account, term), true, term);
  }
  assert.equal(context.matchesSearch('work', account, 'secret-do-not-match'), false);
  assert.equal(context.matchesSearch('work', account, 'ais cc'), false);
});

test('bound launchers have independent slots and commands, unbound tools stay out of the project panel', () => {
  const { context, field } = client(launchers);
  context.accounts.work = { type: 'Example' };
  context.editingAccount = 'work';
  field('accountType').value = 'Example';
  context.el = (tag, attrs, children) => ({ tag, attrs, children });
  field('copyIcon').content = { cloneNode() {} };
  let slots;
  field('bindings').replaceChildren = (...nodes) => { slots = nodes; };
  vm.runInContext("project = { projectRoot: '/project', activeAccounts: { Example: 'work' } }", context);
  context.renderProject();
  assert.equal(slots.length, 3);
  assert.equal(slots[2].attrs['data-account'], 'work');
  assert.match(slots[2].children[1].attrs['aria-label'], /ais ex/);
  assert.equal(context.bindingFor('work', 'Claude').active, false);
  context.updateSaveOptions();
  assert.equal(field('saveAndApply').hidden, true);
  assert.equal(field('saveOnly').type, 'submit');
  assert.equal(field('boundHint').textContent, 'launcherBound');
});

test('a launcher card offers switching before binding and command copy afterwards without exposing the key', () => {
  const { context, field } = client(launchers);
  context.el = (tag, attrs, children) => ({ tag, attrs, children });
  field('copyIcon').content = { cloneNode() {} };
  const account = { type: 'Minimal', apiKey: 'never-render-this-secret' };
  vm.runInContext('project = { activeAccounts: {} }', context);
  const before = context.accountCard('work', account);
  assert.match(before.children[1].children[0].attrs.className, /apply-account/);
  assert.equal(before.children[1].children[1], undefined); // no supported host to check
  vm.runInContext("project.activeAccounts.Minimal = 'work'", context);
  const after = context.accountCard('work', account);
  assert.match(after.children[1].children[0].attrs['aria-label'], /ais minimal/);
  assert.doesNotMatch(JSON.stringify([before, after]), /never-render-this-secret/);
});

test('Codex sends only its own model and credential settings, including a custom env key', () => {
  const { context, field } = client();
  field('accountType').value = 'Codex';
  field('simpleModel').value = ' test-model ';
  field('wireApi').value = 'env';
  field('envKey').value = 'EXAMPLE_KEY';
  field('authMode').value = 'token';
  context.toggleModelFields();
  const data = context.formDataForAccount();
  assert.equal(data.wireApi, 'env');
  assert.equal(data.envKey, 'EXAMPLE_KEY');
  assert.equal(data.model, 'test-model');
  assert.equal(data.authMode, undefined);
  field('wireApi').value = 'responses';
  context.toggleEnvKeyField();
  assert.equal(field('envKey').disabled, true);
  assert.equal(context.formDataForAccount().envKey, undefined);
});

test('new Claude accounts choose auth by URL and store the simple model as a model group', () => {
  const { context, field } = client();
  field('accountType').value = 'Claude';
  field('claudeDefault').value = 'test-model';
  context.setAuthDefault();
  assert.equal(context.formDataForAccount().authMode, 'apiKey');
  for (const url of ['https://api.anthropic.com', 'https://api.anthropic.com/']) {
    field('apiUrl').value = url;
    context.setAuthDefault();
    assert.equal(context.formDataForAccount().authMode, 'apiKey');
  }
  field('apiUrl').value = 'https://example.invalid';
  context.setAuthDefault();
  const data = context.formDataForAccount();
  assert.equal(data.authMode, 'token');
  assert.equal(data.modelGroups[data.activeModelGroup].DEFAULT_MODEL, 'test-model');
  assert.equal(data.wireApi, undefined);
});

test('search uses exact #IDs, tool names and displayed endpoints without URL credentials', () => {
  const { context } = client();
  const cc = { type: 'Claude', id: 15 };
  const codex = { type: 'Codex', id: 1 };
  for (const term of ['#15', '15', 'cc', 'claude code', 'api.anthropic.com']) {
    assert.ok(context.matchesSearch('example', cc, term), term);
  }
  assert.equal(context.matchesSearch('example', cc, '#1'), false);
  for (const term of ['#1', 'codex cli', 'api.openai.com/v1']) {
    assert.ok(context.matchesSearch('example', codex, term), term);
  }
  codex.apiUrl = 'https://alice:private@relay.example.org/?foo=token#secret';
  assert.equal(context.displayBaseUrl(codex), 'https://relay.example.org/v1');
  assert.equal(context.matchesSearch('example', codex, 'relay.example.org/v1'), true);
  for (const term of ['alice', 'private', 'token', 'secret', 'api.openai.com']) {
    assert.equal(context.matchesSearch('example', codex, term), false, term);
  }
});

test('the ID button copies a numeric switch command and provides a fallback if clipboard access fails', async () => {
  const { context, field } = client();
  const messages = [];
  context.showToast = message => messages.push(message);
  context.el = (tag, attrs, children) => ({ tag, attrs, children });
  field('copyIcon').content = { cloneNode() {} };
  const button = context.copyCommand('ais use 42', 42);
  assert.equal(button.children[0].children, '#42');
  assert.match(button.attrs['aria-label'], /ais use 42/);
  await button.attrs.onClick();
  assert.equal(messages[0], 'launch ais use 42');
  const writes = [];
  context.navigator = { clipboard: { writeText: async value => { writes.push(value); } } };
  await button.attrs.onClick();
  assert.deepEqual(writes, ['ais use 42']);
  assert.match(messages[1], /copiedUse/);
});

test('applying an account sends only its encoded name and retains the previous bindings on errors', async () => {
  const { context } = client();
  const name = "prod/工作 #1";
  context.accounts[name] = { type: 'Codex' };
  const state = { activeAccounts: { Claude: 'personal', Codex: name } };
  const messages = [];
  context.renderAccounts = () => {};
  context.showToast = (...args) => messages.push(args);
  context.fetch = async (url, options) => {
    assert.equal(url, '/api/accounts/' + encodeURIComponent(name) + '/use');
    assert.equal(options.method, 'POST');
    assert.equal(options.body, undefined);
    return { ok: true, json: async () => state };
  };
  await context.useAccount(name);
  assert.equal(vm.runInContext('project', context), state);
  assert.match(messages[0][0], /ais codex/);
  context.fetch = async () => ({ ok: false, json: async () => ({ error: 'invalid project' }) });
  await context.useAccount('other');
  assert.equal(vm.runInContext('project', context), state);
  assert.match(messages[1][0], /invalid project/);
  assert.equal(messages[1][1], 'error');
});

test('stale selections require reapplying, with no launch hint until the server reports a match', async () => {
  const { context, field } = client();
  const name = 'work';
  context.accounts[name] = { type: 'Codex' };
  context.editingAccount = name;
  field('accountType').value = 'Codex';
  const state = { activeAccounts: { Codex: name }, staleAccounts: { Codex: name } };
  const messages = [];
  context.renderAccounts = () => {};
  context.showToast = (...args) => messages.push(args);
  context.fetch = async () => ({ ok: true, json: async () => state });
  await context.useAccount(name);
  assert.equal(context.bindingFor(name, 'Codex').stale, true);
  assert.equal(context.bindingFor(name, 'Claude').active, false);
  assert.equal(messages[0][0], 'stillStale');

  context.updateSaveOptions();
  assert.equal(field('saveOnly').type, 'button');
  assert.equal(field('boundHint').hidden, false);
  delete state.staleAccounts;
  await context.useAccount(name);
  assert.equal(context.bindingFor(name, 'Codex').stale, false);
  assert.match(messages[1][0], /ais codex/);

  context.editingAccount = null;
  context.updateSaveOptions();
  assert.equal(field('saveOnly').type, 'submit');
  assert.equal(field('boundHint').hidden, true);
});

test('import cancellation sends nothing and a JSON overwrite flag never grants permission', async () => {
  const { context } = client();
  const batch = { accounts: { example: { type: 'Codex', apiKey: 'fake' } }, overwrite: true };
  const file = { text: async () => JSON.stringify(batch) };
  const input = { files: [file], value: 'example.json' };
  const requests = [];
  context.fetch = async (url, options) => {
    requests.push({ url, body: JSON.parse(options.body) });
    return { ok: true, json: async () => ({ success: true }) };
  };
  context.showToast = () => {};
  context.loadAccounts = async () => {};
  context.confirmImport = async () => null;
  await context.importAccounts(input);
  assert.equal(input.value, '');
  assert.equal(requests.length, 0);

  context.confirmImport = async () => ({ overwrite: false });
  await context.importAccounts(input);
  assert.deepEqual(requests, [{ url: '/api/import', body: { accounts: batch.accounts, overwrite: false } }]);
});

test('malformed import files never echo a fragment of their credentials', async () => {
  const { context } = client();
  const messages = [];
  context.showToast = message => messages.push(message);
  await context.importAccounts({ files: [{ text: async () => 'private-token' }] });
  assert.match(messages[0], /invalidImport/);
  assert.doesNotMatch(messages[0], /private-token/);
});

test('import dialog resets prior acceptance on Escape and skips matching names by default', async () => {
  const { context, field } = client();
  context.accounts.work = { type: 'Codex' };
  context.el = (tag, attrs, children) => ({ tag, attrs, children });
  field('importList').replaceChildren = () => {};
  const dialog = field('importModal');
  let finish;
  dialog.addEventListener = (event, callback) => { if (event === 'close') finish = callback; };
  dialog.showModal = () => {};

  const first = context.confirmImport(['work']);
  assert.equal(field('importOverwrite').checked, false);
  field('importOverwrite').checked = true;
  dialog.returnValue = 'import';
  finish();
  assert.equal((await first).overwrite, true);

  const second = context.confirmImport(['work']);
  assert.equal(field('importOverwrite').checked, false);
  finish(); // Escape closes the dialog without setting returnValue.
  assert.equal(await second, null);
});

test('a superseded host check displays the server error without changing the account', async () => {
  const { context } = client();
  context.accounts.work = { type: 'Codex' };
  context.renderCheck = () => {};
  context.fetch = async () => ({ ok: false, status: 409, json: async () => ({ error: 'Account changed' }) });
  const warnings = [];
  context.showToast = (...args) => warnings.push(args);
  const button = {};
  await context.checkAccount('work', button);
  assert.equal(button.disabled, false);
  assert.equal(context.accounts.work.lastCheck, undefined);
  assert.deepEqual(warnings, [['Account changed', 'error']]);
});
