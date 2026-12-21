import assert from 'node:assert/strict';
import { mock, test } from 'node:test';
import { deferred, MemoryStorage } from './helpers.mjs';

const authenticated = { authenticated: true, user: { username: 'admin', role: 'admin' } };
let session = async () => authenticated;
let login = async () => authenticated;
let logout = async () => {};
let confirm = async () => true;
let failAuthentication;
const toasts = [];
mock.module(new URL('../src/api/auth.ts', import.meta.url).href, {
  namedExports: {
    getAuthSession: () => session(),
    loginAdmin: () => login(),
    logoutAdmin: () => logout()
  }
});
mock.module(new URL('../src/api/request.ts', import.meta.url).href, {
  namedExports: {
    registerAuthFailureHandler(handler) {
      failAuthentication = handler;
    }
  }
});
mock.module(new URL('../src/stores/toast.ts', import.meta.url).href, {
  namedExports: { pushToast: (value) => toasts.push(value) }
});
mock.module(new URL('../src/stores/confirm.ts', import.meta.url).href, {
  namedExports: { useConfirmStore: { getState: () => ({ confirm: () => confirm() }) } }
});
const { useAuthStore } = await import('../src/stores/auth.ts');
const { getAuthEpoch } = await import('../src/lib/auth-epoch.ts');
const { registerEditorSession } = await import('../src/lib/editor-session.ts');
const { draftKey } = await import('../src/lib/editor-draft.ts');
globalThis.sessionStorage = new MemoryStorage();

test('会话过期前同步保存，多个 401 只触发一次且清除管理员身份', () => {
  useAuthStore.setState({ status: 'admin', user: authenticated.user, preservedPath: null });
  let writes = 0;
  const unregister = registerEditorSession({
    path: '/notes/one/edit',
    flush() {
      assert.equal(useAuthStore.getState().status, 'admin');
      writes++;
      return true;
    },
    dirty: () => true,
    discard() {},
    download() {}
  });
  const before = getAuthEpoch();
  failAuthentication();
  failAuthentication();
  assert.equal(writes, 1);
  assert.equal(getAuthEpoch(), before + 1);
  assert.equal(useAuthStore.getState().status, 'expired');
  assert.equal(useAuthStore.getState().user, null);
  assert.equal(useAuthStore.getState().preservedPath, '/notes/one/edit');
  unregister();
});

test('登录失败保留过期状态，成功登录恢复会话但不重放任何保存', async () => {
  useAuthStore.setState({ status: 'expired', user: null, preservedPath: '/solutions/one/edit' });
  login = async () => {
    throw new Error('密码错误');
  };
  await assert.rejects(
    useAuthStore.getState().login({ username: 'admin', password: 'invalid' }),
    /密码错误/
  );
  assert.equal(useAuthStore.getState().status, 'expired');
  assert.equal(useAuthStore.getState().preservedPath, '/solutions/one/edit');
  login = async () => authenticated;
  await useAuthStore.getState().login({ username: 'admin', password: 'test-only' });
  assert.equal(useAuthStore.getState().status, 'admin');
  assert.equal(useAuthStore.getState().preservedPath, null);
});

test('并发会话查询去重；新登录后的旧查询不能撤销登录', async () => {
  const request = deferred();
  let requests = 0;
  session = () => {
    requests++;
    return request.promise;
  };
  const first = useAuthStore.getState().hydrate(true);
  const second = useAuthStore.getState().hydrate(true);
  assert.equal(requests, 1);
  await useAuthStore.getState().login({ username: 'admin', password: 'test-only' });
  request.resolve({ authenticated: false, user: null });
  await Promise.all([first, second]);
  assert.equal(useAuthStore.getState().status, 'admin');
});

test('后台网络异常保留管理员及编辑状态，初次查询失败可以重试', async () => {
  session = async () => {
    throw new Error('offline');
  };
  useAuthStore.setState({ status: 'admin', user: authenticated.user });
  await useAuthStore.getState().hydrate(true);
  assert.equal(useAuthStore.getState().status, 'admin');
  useAuthStore.setState({ status: 'loading', user: null });
  await useAuthStore.getState().hydrate(true);
  assert.equal(useAuthStore.getState().status, 'error');
  session = async () => authenticated;
  await useAuthStore.getState().hydrate(true);
  assert.equal(useAuthStore.getState().status, 'admin');
});

test('取消退出或退出请求失败不丢内容，成功退出才清理当前草稿', async () => {
  let discarded = 0;
  const unregister = registerEditorSession({
    path: '/notes/one/edit',
    flush: () => true,
    dirty: () => true,
    discard() {
      discarded++;
    },
    download() {}
  });
  sessionStorage.setItem(draftKey('notes'), 'test draft');
  confirm = async () => false;
  await useAuthStore.getState().logout();
  assert.equal(useAuthStore.getState().status, 'admin');
  assert.equal(discarded, 0);
  confirm = async () => true;
  logout = async () => {
    throw new Error('offline');
  };
  await assert.rejects(useAuthStore.getState().logout(), /offline/);
  assert.equal(discarded, 0);
  assert.notEqual(sessionStorage.getItem(draftKey('notes')), null);
  logout = async () => {};
  await useAuthStore.getState().logout();
  assert.equal(discarded, 1);
  assert.equal(sessionStorage.getItem(draftKey('notes')), null);
  assert.equal(useAuthStore.getState().status, 'guest');
  unregister();
});
