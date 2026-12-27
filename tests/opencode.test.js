const { test } = require('node:test');
const assert = require('node:assert/strict');
const agents = require('../src/agents/opencode');

for (const agent of agents) {
  const { command, type } = agent;
  const prefix = command.toUpperCase();
  const account = {
    name: 'example', type, id: 1, apiKey: 'private-test-key',
    apiUrl: 'https://gateway.example/tenant/v1/', model: 'team/custom-model:free'
  };
  const readConfig = plan => JSON.parse(plan.env[prefix + '_CONFIG_CONTENT']);

  test(`${type} uses an inline Chat Completions provider without exposing the key`, () => {
    const input = ['run', '--pure', '--continue', 'review this change'];
    const plan = agent.prepare(account, [...input]);
    const config = readConfig(plan);
    const [id] = config.enabled_providers;
    const provider = config.provider[id];
    assert.deepEqual(Object.keys(config.provider), [id]);
    assert.equal(provider.npm, '@ai-sdk/openai-compatible');
    assert.equal(provider.options.baseURL, 'https://gateway.example/tenant/v1');
    const key = 'AIS_' + prefix + '_API_KEY';
    assert.equal(plan.env[key], account.apiKey);
    assert.equal(provider.options.apiKey, '{env:' + key + '}');
    assert.deepEqual(provider.env, [key]);
    assert.ok(!JSON.stringify([config, plan.args]).includes(account.apiKey));
    assert.equal(config.model, id + '/' + account.model);
    assert.equal(config.small_model, config.model);
    assert.ok(Object.hasOwn(provider.models, account.model));
    assert.deepEqual(plan.args, ['run', '--model', config.model, ...input.slice(1)]);
    assert.deepEqual(agent.prepare(account, []).args, ['--model', config.model]);
    assert.deepEqual(agent.prepare(account, ['models']).args, ['models']);
    assert.ok(plan.unset.includes(prefix + '_API_KEY'));
  });

  test(`${type} isolates accounts and keeps the configured provider when resuming`, () => {
    const first = readConfig(agent.prepare(account, []));
    const second = agent.prepare({ ...account, apiUrl: '', id: 2, name: 'other' }, ['-c']);
    const config = readConfig(second);
    const [id] = config.enabled_providers;
    assert.notEqual(id, first.enabled_providers[0]);
    assert.equal(config.provider[id].options.baseURL, 'https://api.openai.com/v1');
    assert.deepEqual(second.args, ['--model', config.model, '-c']);
  });

  test(`${type} refuses template substitutions, misleading URLs and credential-printing commands`, () => {
    for (const model of [undefined, ' ', '{env:SECRET}', '{file:/private}', 'a\nb', '__proto__']) {
      assert.throws(() => agent.prepare({ ...account, model }, []), /model ID/);
    }
    for (const apiUrl of ['https://proxy.example/v1/chat/completions/',
      'https://proxy.example/{env:TENANT}', 'https://secret@proxy.example/v1']) {
      assert.throws(() => agent.validate({ ...account, apiUrl }), /base URL/);
    }
    for (const flags of [['--pure', 'debug', 'config'], ['config'], ['attach', 'http://localhost:4096'],
      ['run', '--attach=http://localhost:4096'], ['run', '-m', 'other/model']]) {
      assert.throws(() => agent.prepare(account, flags));
    }
    const prompt = ['--', '--model', '--attach', 'debug', 'config'];
    assert.deepEqual(agent.prepare(account, ['run', ...prompt]).args.slice(-prompt.length), prompt);
  });
}
