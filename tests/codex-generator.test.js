const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const CodexGenerator = require('../src/generators/codex-generator');

function fixture(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-codex-'));
  const root = path.join(base, 'project');
  const home = path.join(base, 'codex home');
  const ref = path.join(root, '.codex-profile');
  fs.mkdirSync(root);
  const saved = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  t.after(() => {
    if (saved === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = saved;
    fs.rmSync(base, { recursive: true, force: true });
  });
  return { root, home, ref, generator: new CodexGenerator(root) };
}

test('uses a standalone Responses profile and never changes Codex login or global settings', t => {
  const { home, ref, generator } = fixture(t);
  const account = { name: 'work', apiKey: 'private_token', model: 'my-model' };
  const { content, profileName, profilePath, envKey } = generator.describe(account);
  assert.equal(fs.existsSync(home), false);
  assert.equal(fs.existsSync(ref), false);
  assert.equal(profilePath, path.join(home, profileName + '.config.toml'));
  assert.equal(envKey, 'AIS_USER_API_KEY');

  fs.mkdirSync(home);
  const auth = path.join(home, 'auth.json');
  const config = path.join(home, 'config.toml');
  fs.writeFileSync(auth, '{"tokens":{"id_token":"keep-me"}}');
  fs.writeFileSync(config, 'model = "keep-model"\n');
  fs.writeFileSync(ref, 'ais_project'); // legacy AIS reference

  for (const wireApi of [undefined, 'chat', 'responses', 'env']) {
    assert.deepEqual(generator.generate({ ...account, wireApi }), { profileName, profilePath, envKey });
    assert.equal(fs.readFileSync(ref, 'utf8'), profileName);
    assert.equal(fs.readFileSync(profilePath, 'utf8'), content);
    assert.equal(fs.readFileSync(config, 'utf8'), 'model = "keep-model"\n');
    assert.equal(fs.readFileSync(auth, 'utf8'), '{"tokens":{"id_token":"keep-me"}}');
  }
  assert.match(content, /^wire_api = "responses"$/m);
  assert.match(content, /^env_key = "AIS_USER_API_KEY"$/m);
  assert.match(content, /^model = "my-model"$/m);
  assert.ok(content.includes('base_url = "https://api.openai.com/v1"'));
  assert.ok(content.includes(`model_provider = "${profileName}"`));
  assert.ok(content.includes(`[model_providers.${profileName}]`));
  assert.doesNotMatch(content, /private_token|\[profiles\.|requires_openai_auth|Authorization/);
  if (process.platform !== 'win32') assert.equal(fs.statSync(profilePath).mode & 0o777, 0o600);
});

test('switching replaces only the project profile and retains custom key variables', t => {
  const { home, generator } = fixture(t);
  const { profilePath } = generator.generate({ apiUrl: 'http://127.0.0.1:8080/', model: 'old' });
  assert.ok(fs.readFileSync(profilePath, 'utf8').includes('base_url = "http://127.0.0.1:8080/v1"'));
  const updated = generator.generate({
    apiUrl: 'https://proxy.example/v2/custom///',
    wireApi: 'env',
    envKey: 'WORK_KEY'
  });
  assert.equal(updated.profilePath, profilePath);
  assert.equal(updated.envKey, 'WORK_KEY');
  const content = fs.readFileSync(profilePath, 'utf8');
  assert.ok(content.includes('base_url = "https://proxy.example/v2/custom"'));
  assert.match(content, /^env_key = "WORK_KEY"$/m);
  assert.doesNotMatch(content, /127\.0\.0\.1|^model =/m);
  assert.deepEqual(fs.readdirSync(home), [path.basename(profilePath)]);
});

test('same directory names in different roots stay distinct and TOML values are escaped', t => {
  const { home, root } = fixture(t);
  const project = '团队 Acme.ai [work]';
  const first = new CodexGenerator(path.join(root, 'a', project));
  const second = new CodexGenerator(path.join(root, 'b', project));
  const account = { name: '../foo"]', model: 'a"b\\c' };
  const profile = first.describe(account);
  assert.notEqual(profile.profileName, second.describe(account).profileName);
  assert.match(profile.profileName, /^[a-zA-Z0-9_-]+$/);
  assert.equal(path.dirname(profile.profilePath), home);
  assert.ok(profile.content.includes('model = "a\\"b\\\\c"'));
  assert.equal(profile.content.includes(account.name), false);
});

test('invalid input fails before creating files or echoing credentials', t => {
  const { home, ref, generator } = fixture(t);
  for (const account of [
    { envKey: 'KEY"\nfoo = "bar' }, { envKey: 'PATH' }, { envKey: 'NODE_OPTIONS' },
    { apiUrl: 'file:///tmp' }, { apiUrl: 'https://user:secret@example.org' },
    { apiUrl: 'https://host/v1?key=secret' }, { model: 'multi\nline' }
  ]) {
    assert.throws(() => generator.generate(account), err => !err.message.includes('secret'));
  }
  assert.equal(fs.existsSync(ref), false);
  assert.equal(fs.existsSync(home), false);
});

test('foreign profiles and project references are preserved', t => {
  const { home, ref, generator } = fixture(t);
  const { profilePath } = generator.describe({});
  fs.writeFileSync(ref, 'handwritten');
  assert.throws(() => generator.generate({}), /Not an AIS file/);
  assert.equal(fs.readFileSync(ref, 'utf8'), 'handwritten');
  assert.equal(fs.existsSync(profilePath), false);

  fs.writeFileSync(ref, 'ais_project');
  fs.mkdirSync(home);
  fs.writeFileSync(profilePath, 'model = "personal"');
  assert.throws(() => generator.generate({}), /Not an AIS file/);
  assert.equal(fs.readFileSync(profilePath, 'utf8'), 'model = "personal"');
  assert.equal(fs.readFileSync(ref, 'utf8'), 'ais_project');
});

test('symlinked project reference is never followed', { skip: process.platform === 'win32' }, t => {
  const { ref, root, generator } = fixture(t);
  const target = path.join(root, 'target');
  fs.writeFileSync(target, 'ais_project');
  fs.symlinkSync(target, ref);
  assert.throws(() => generator.generate({}), /Not an AIS file/);
  assert.equal(fs.readFileSync(target, 'utf8'), 'ais_project');
  assert.ok(fs.lstatSync(ref).isSymbolicLink());
});
