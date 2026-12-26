const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { infer, fingerprint, prompt, selectionPrompt, apiEndpoint, parseModelJson } = require('./model');

const keys = ['FOOTBALL_BACKEND', 'FOOTBALL_MODEL', 'FOOTBALL_API_URL', 'FOOTBALL_API_KEY',
  'FOOTBALL_API_TIMEOUT_MS', 'FOOTBALL_API_MAX_TOKENS', 'FOOTBALL_API_THINKING'];
let saved;

test.beforeEach(() => {
  saved = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  for (const key of keys) delete process.env[key];
});

test.afterEach(() => {
  for (const key of keys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

async function serve(handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise(resolve => {
      server.close(resolve);
      server.closeAllConnections?.();
    })
  };
}

test('API 后端发送 OpenAI 兼容请求并解析 JSON 代码块', async () => {
  let seen;
  const mock = await serve(async (req, res) => {
    let body = '';
    for await (const chunk of req) body += chunk;
    seen = {
      method: req.method,
      url: req.url,
      authorization: req.headers.authorization,
      contentType: req.headers['content-type'],
      body: JSON.parse(body)
    };
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: '```json\n{"changes":[{"id":null}]}\n```' }, finish_reason: 'stop' }] }));
  });
  try {
    process.env.FOOTBALL_BACKEND = 'api';
    process.env.FOOTBALL_API_URL = mock.url + '/v1/';
    process.env.FOOTBALL_API_KEY = 'test-secret-key';
    process.env.FOOTBALL_MODEL = 'deepseek-chat';
    const input = { team: 19, private: false, games: [], records: [] };
    const result = await infer(input);
    assert.deepEqual(result, { changes: [{ id: null }] });
    assert.equal(seen.method, 'POST');
    assert.equal(seen.url, '/v1/chat/completions');
    assert.equal(seen.authorization, 'Bearer test-secret-key');
    assert.match(seen.contentType, /^application\/json/);
    assert.equal(seen.body.model, 'deepseek-chat');
    assert.equal(seen.body.stream, false);
    assert.equal(seen.body.max_tokens, undefined);
    assert.equal(seen.body.thinking, undefined);
    assert.equal(seen.body.messages.length, 2);
    assert.equal(seen.body.messages[0].content, prompt);
    assert.deepEqual(JSON.parse(seen.body.messages[1].content), input);
    const key = fingerprint();
    assert.ok(!key.includes('test-secret-key'));
    assert.match(key, /\/v1\/chat\/completions#deepseek-chat#default#default$/);
  } finally {
    await mock.close();
  }
});

test('筛选请求使用 selectionPrompt 并支持输出上限与思考模式', async () => {
  let body;
  const mock = await serve(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    body = JSON.parse(raw);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: '{"ranking":[]}' }, finish_reason: 'stop' }] }));
  });
  try {
    process.env.FOOTBALL_BACKEND = 'api';
    process.env.FOOTBALL_API_URL = mock.url + '/chat/completions';
    process.env.FOOTBALL_API_KEY = 'test-secret-key';
    process.env.FOOTBALL_MODEL = 'deepseek-chat';
    process.env.FOOTBALL_API_MAX_TOKENS = '2048';
    process.env.FOOTBALL_API_THINKING = 'disabled';
    const result = await infer({ selection: true, records: [] });
    assert.deepEqual(result, { ranking: [] });
    assert.equal(body.max_tokens, 2048);
    assert.deepEqual(body.thinking, { type: 'disabled' });
    assert.equal(body.messages[0].content, selectionPrompt);
    assert.match(fingerprint(), /#2048#disabled$/);
  } finally {
    await mock.close();
  }
});

test('API 错误映射为可读错误且不泄露密钥', async () => {
  let mode = 'quota';
  const mock = await serve((req, res) => {
    if (mode === 'quota') {
      res.writeHead(429, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: { message: 'quota exceeded for test-secret-key' } }));
    } else if (mode === 'plain') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'not json' }, finish_reason: 'stop' }] }));
    } else {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: '{"changes":[' }, finish_reason: 'length' }] }));
    }
  });
  try {
    process.env.FOOTBALL_BACKEND = 'api';
    process.env.FOOTBALL_API_URL = mock.url + '/v1';
    process.env.FOOTBALL_API_KEY = 'test-secret-key';
    process.env.FOOTBALL_MODEL = 'deepseek-chat';
    await assert.rejects(() => infer({ selection: true, records: [] }), error => {
      assert.match(error.message, /^模型 API 额度或频率受限（429）/);
      assert.ok(!error.message.includes('test-secret-key'));
      return true;
    });
    mode = 'plain';
    await assert.rejects(() => infer({ selection: true, records: [] }), /^Error: 模型未返回 JSON$/);
    mode = 'length';
    await assert.rejects(() => infer({ selection: true, records: [] }), /^Error: 模型 API 输出被截断/);
  } finally {
    await mock.close();
  }
});

test('默认仍走 Codex，外部 API 指纹与 Codex 隔离', () => {
  assert.equal(fingerprint(), 'gpt-6-sol');
  process.env.FOOTBALL_MODEL = 'gpt-6.3-astra';
  assert.equal(fingerprint(), 'gpt-6.3-astra');
  process.env.FOOTBALL_BACKEND = 'api';
  process.env.FOOTBALL_API_URL = 'https://api.deepseek.com';
  process.env.FOOTBALL_API_KEY = 'test-secret-key';
  process.env.FOOTBALL_MODEL = 'deepseek-chat';
  assert.equal(fingerprint(), 'api:https://api.deepseek.com/chat/completions#deepseek-chat#default#default');
  assert.equal(apiEndpoint('https://openrouter.ai/api/v1/'), 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(apiEndpoint('https://example.com/v1/chat/completions'), 'https://example.com/v1/chat/completions');
  assert.throws(() => apiEndpoint('http://example.com/v1'), /HTTPS/);
  process.env.FOOTBALL_API_THINKING = 'sometimes';
  assert.throws(() => infer({ selection: true, records: [] }), /^Error: 模型 API 思考模式设置无效$/);
  delete process.env.FOOTBALL_API_THINKING;
  delete process.env.FOOTBALL_API_KEY;
  assert.throws(() => infer({ selection: true, records: [] }), /^Error: 模型 API 密钥未配置$/);
});

test('模型 JSON 容忍思考块、代码围栏和前后说明', () => {
  assert.deepEqual(parseModelJson('<think>说明 {不是 JSON}</think>\n```json\n{"ok":true}\n```'), { ok: true });
  assert.deepEqual(parseModelJson('结果如下：{"ok":true} 以上。'), { ok: true });
  assert.throws(() => parseModelJson('没有结构化结果'), /模型未返回 JSON/);
});
