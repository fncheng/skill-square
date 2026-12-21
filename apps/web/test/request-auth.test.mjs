import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { deferred } from './helpers.mjs';

const toasts = [];
mock.module(new URL('../src/stores/toast.ts', import.meta.url).href, {
  namedExports: { pushToast: (value) => toasts.push(value) }
});
const { http, registerAuthFailureHandler } = await import('../src/api/request.ts');
const { advanceAuthEpoch } = await import('../src/lib/auth-epoch.ts');
let resets = 0;
registerAuthFailureHandler(() => {
  resets++;
  advanceAuthEpoch();
});

test('旧会话的迟到 401 不撤销新会话，也不产生重复错误提示', async () => {
  const pending = deferred();
  http.defaults.adapter = async (config) => {
    await pending.promise;
    throw { config, response: { status: 401 } };
  };
  const request = http.get('/notes/one');
  await Promise.resolve();
  advanceAuthEpoch();
  pending.resolve();
  await assert.rejects(request);
  assert.equal(resets, 0);
  assert.equal(toasts.length, 0);
});

test('同一代会话多个业务 401 只重置一次；登录错误不触发过期', async () => {
  const pending = deferred();
  http.defaults.adapter = async (config) => {
    await pending.promise;
    throw { config, response: { status: 401 } };
  };
  const requests = [http.post('/notes', {}), http.put('/solutions/one', {})];
  const results = Promise.allSettled(requests);
  await Promise.resolve();
  pending.resolve();
  assert.ok((await results).every((result) => result.status === 'rejected'));
  assert.equal(resets, 1);
  await assert.rejects(
    http.post('/auth/login', {}, { skipAuthReset: true, skipGlobalErrorToast: true })
  );
  assert.equal(resets, 1);
  assert.equal(toasts.length, 0);
});

test('网络和服务异常保留认证状态，仍显示普通错误提示', async () => {
  http.defaults.adapter = async (config) => {
    throw { config, response: { status: 500, data: { message: '服务异常' } } };
  };
  await assert.rejects(http.put('/notes/one', {}));
  assert.equal(resets, 1);
  assert.equal(toasts.at(-1).description, '服务异常');
});
