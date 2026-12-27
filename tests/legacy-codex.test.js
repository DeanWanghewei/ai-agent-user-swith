const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { inspectLegacyCodex } = require('../src/config/legacy-codex');

function fixture(t, text) {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'ais-legacy-'));
  const file = path.join(home, 'config.toml');
  const saved = process.env.CODEX_HOME;
  process.env.CODEX_HOME = home;
  t.after(() => {
    if (saved === undefined) delete process.env.CODEX_HOME;
    else process.env.CODEX_HOME = saved;
    fs.rmSync(home, { recursive: true, force: true });
  });
  if (text != null) fs.writeFileSync(file, text);
  return { home, file, read: () => fs.readFileSync(file, 'utf8') };
}

const legacy = `# AIS Profile for project: /work/test
[profiles.ais_test]
model_provider = "ais_provider"
model = "original"

[model_providers.ais_provider]
name = "ais_provider"
base_url = "https://gateway.example.com/v1"
wire_api = "chat"
http_headers = { "Authorization" = "Bearer sample-secret" }
`;

test('missing config is not created even in fix mode', t => {
  const { home, file } = fixture(t);
  assert.deepEqual(inspectLegacyCodex({ fix: true }), { path: file, count: 0 });
  assert.deepEqual(fs.readdirSync(home), []);
});

test('doctor is read-only by default and explicit repair saves a private, exact backup', t => {
  const second = `# AIS Profile for project: /other
[profiles.ais_other]
model_provider = 'ais_work-2'
[model_providers.ais_work-2] # my changes
name = 'ais_work-2'
  wire_api='chat' # chat comments stay
env_key = "USER_KEY"`;
  const original = (legacy + second).replaceAll('\n', '\r\n');
  const { home, file, read } = fixture(t, original);
  for (const options of [undefined, { fix: false }, { fix: 'false' }]) {
    assert.deepEqual(inspectLegacyCodex(options), { path: file, count: 2 });
    assert.equal(read(), original);
    assert.deepEqual(fs.readdirSync(home), ['config.toml']);
  }

  const { count, backupPath } = inspectLegacyCodex({ fix: true });
  assert.equal(count, 2);
  assert.equal(fs.readFileSync(backupPath, 'utf8'), original);
  if (process.platform !== 'win32') assert.equal(fs.statSync(backupPath).mode & 0o777, 0o600);
  assert.equal(read(), original.replace('"chat"', '"responses"').replace("'chat'", "'responses'"));
  assert.deepEqual(inspectLegacyCodex({ fix: true }), { path: file, count: 0 });
  assert.equal(fs.readdirSync(home).length, 2);
});

test('ignores multiline examples, inline values, comments and unowned providers', t => {
  const other = `# Not a string opener: """
notes = """
\\\""" is escaped
${legacy}""""
more = '''
${legacy}'''''
dict = {
  wire_api = "chat"
}
[model_providers.manual]
wire_api = "chat"
[profiles.ais_handwritten]
model_provider = "ais_handwritten"
[model_providers.ais_handwritten]
wire_api = "chat"
# wire_api = "chat"
`;
  const { read } = fixture(t, other + legacy);
  const { count, manualCount } = inspectLegacyCodex({ fix: true });
  assert.equal(count, 1);
  assert.equal(manualCount, 2);
  assert.equal(read(), other + legacy.replace('"chat"', '"responses"'));
});

test('a marker cannot authorize an unrelated provider or an orphaned AIS section', t => {
  const original = legacy.replace('model_provider = "ais_provider"', 'model_provider = "ais_other"');
  const { home, file, read } = fixture(t, original);
  assert.deepEqual(inspectLegacyCodex({ fix: true }), { path: file, count: 0, manualCount: 1 });
  assert.equal(read(), original);
  assert.deepEqual(fs.readdirSync(home), ['config.toml']);
});

test('unclosed strings and invalid UTF-8 are left for manual review', t => {
  const { home, file } = fixture(t);
  for (const invalid of [Buffer.from(legacy + 'notes = """'), Buffer.concat([Buffer.from(legacy), Buffer.from([255])])]) {
    fs.writeFileSync(file, invalid);
    assert.equal(inspectLegacyCodex({ fix: true }).manualCount, 1);
    assert.deepEqual(fs.readFileSync(file), invalid);
    assert.deepEqual(fs.readdirSync(home), ['config.toml']);
  }
});

test('repair does not follow a symlink or replace its target', { skip: process.platform === 'win32' }, t => {
  const { home, file } = fixture(t);
  const target = path.join(home, 'personal.toml');
  fs.writeFileSync(target, legacy);
  fs.symlinkSync(target, file);
  assert.equal(inspectLegacyCodex({ fix: true }).count, 0);
  assert.equal(fs.readFileSync(target, 'utf8'), legacy);
  assert.ok(fs.lstatSync(file).isSymbolicLink());
});
