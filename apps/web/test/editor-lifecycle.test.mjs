import assert from 'node:assert/strict';
import { mock, test, beforeEach } from 'node:test';
import { MemoryStorage } from './helpers.mjs';

// 隔离 React 渲染器，只驱动真实 hook 的表单与草稿控制逻辑；不替代浏览器验收。
let slots = [];
let cursor = 0;
let unsavedOptions;
const useState = (initial) => {
  const index = cursor++;
  if (!(index in slots)) slots[index] = initial;
  return [
    slots[index],
    (value) => {
      slots[index] = value;
    }
  ];
};
mock.module('react', {
  namedExports: {
    useState,
    useRef(initial) {
      const [value] = useState({ current: initial });
      return value;
    },
    useEffect() {},
    useLayoutEffect() {}
  }
});
mock.module(new URL('../src/hooks/use-unsaved-changes.ts', import.meta.url).href, {
  namedExports: {
    useUnsavedChanges(_input, _ready, options) {
      unsavedOptions = options;
    }
  }
});
mock.module(new URL('../src/stores/auth.ts', import.meta.url).href, {
  namedExports: {
    useAuthStore: { getState: () => ({ status: 'admin' }) }
  }
});
mock.module(new URL('../src/stores/toast.ts', import.meta.url).href, {
  namedExports: { pushToast() {} }
});
const { useEditorDraft } = await import('../src/hooks/use-editor-draft.ts');
const { draftKey, readDraft } = await import('../src/lib/editor-draft.ts');
const server = {
  form: {
    title: '原标题',
    summary: '原摘要',
    content: '原正文',
    category: '原分类',
    tags: ['原标签']
  },
  tagsText: '原标签'
};
const changed = {
  form: {
    title: '新标题',
    summary: '新摘要',
    content: '新正文',
    category: '新分类',
    tags: ['原标签']
  },
  tagsText: '新标签，未规范化输入'
};

function render(id = 'one') {
  cursor = 0;
  const recordId = id === null ? undefined : id;
  return useEditorDraft('notes', recordId, `/notes/${recordId ?? 'new'}/edit`);
}
function seed(baseline = server, input = changed) {
  sessionStorage.setItem(
    draftKey('notes', 'one'),
    JSON.stringify({
      schemaVersion: 1,
      owner: 'admin',
      resourceType: 'notes',
      resourceId: 'one',
      input,
      baseline,
      baseUpdatedAt: 'old',
      savedAt: Date.now()
    })
  );
}
beforeEach(() => {
  slots = [];
  cursor = 0;
  globalThis.sessionStorage = new MemoryStorage();
});

test('详情加载前不写空表单；恢复后仍识别全部字段为未保存', () => {
  seed();
  const editor = render();
  editor.flush();
  assert.deepEqual(readDraft(sessionStorage, 'notes', 'one').input, changed);
  editor.initialize(server, 'old');
  const restored = render();
  assert.deepEqual(restored.input, changed);
  assert.equal(unsavedOptions.isDirty(), true);
});

test('快速输入后立即认证失效写入最新值，无需等待防抖和 React 重渲染', () => {
  const editor = render();
  editor.initialize(server, 'old');
  editor.update(changed);
  editor.update((previous) => ({ ...previous, tagsText: '最后一刻输入' }));
  assert.equal(editor.flush(), true);
  const stored = readDraft(sessionStorage, 'notes', 'one');
  assert.equal(stored.input.tagsText, '最后一刻输入');
  assert.deepEqual(stored.input.form, changed.form);
});

test('服务器变更时不自动覆盖任一版本，选择后才恢复或清理', () => {
  seed();
  const editor = render();
  const newerServer = { ...server, form: { ...server.form, content: '其他标签页更新' } };
  editor.initialize(newerServer, 'new');
  assert.deepEqual(render().input, newerServer);
  assert.equal(unsavedOptions.isDirty(), true);
  editor.flush();
  assert.deepEqual(readDraft(sessionStorage, 'notes', 'one').input, changed);
  editor.resolveRecovery(true);
  assert.deepEqual(render().input, changed);
  assert.deepEqual(readDraft(sessionStorage, 'notes', 'one').baseline, newerServer);
  assert.equal(unsavedOptions.isDirty(), true);
});

test('明确使用服务器内容后清理草稿，恢复干净基线', () => {
  seed();
  const editor = render();
  editor.initialize({ ...server, tagsText: '服务器更新' }, 'new');
  editor.resolveRecovery(false);
  render();
  assert.equal(unsavedOptions.isDirty(), false);
  assert.equal(readDraft(sessionStorage, 'notes', 'one'), null);
});

test('保存请求期间的新输入保留为差异，后续成功保存才清理', () => {
  const editor = render();
  editor.initialize(server, 'old');
  editor.update(changed);
  const submitted = editor.getInput();
  const latest = { ...changed, tagsText: '请求期间的后续输入' };
  editor.update(latest);
  editor.saved(submitted, 'new', 'one');
  assert.deepEqual(readDraft(sessionStorage, 'notes', 'one').input, latest);
  assert.deepEqual(readDraft(sessionStorage, 'notes', 'one').baseline, submitted);
  editor.saved(latest, 'newer', 'one');
  render();
  assert.equal(readDraft(sessionStorage, 'notes', 'one'), null);
  assert.equal(unsavedOptions.isDirty(), false);
});

test('新建成功立即迁移草稿键，避免刷新后重复新建', () => {
  const editor = render(null);
  editor.initialize(server);
  editor.update(changed);
  editor.flush();
  editor.update({ ...changed, tagsText: '后续修改' });
  editor.saved(changed, 'saved', 'created-id');
  assert.equal(readDraft(sessionStorage, 'notes'), null);
  assert.equal(readDraft(sessionStorage, 'notes', 'created-id').input.tagsText, '后续修改');
});

test('确认放弃后立即清除同步脏标记，卸载写入不会复活草稿', () => {
  seed();
  const editor = render();
  editor.initialize(server, 'old');
  render();
  unsavedOptions.onDiscard();
  assert.equal(unsavedOptions.isDirty(), false);
  editor.flush();
  assert.equal(readDraft(sessionStorage, 'notes', 'one'), null);
});

test('存储空间不足仍保留最新内存输入，并明确返回暂存失败', () => {
  const editor = render();
  editor.initialize(server, 'old');
  editor.update(changed);
  sessionStorage.setItem = () => {
    throw new Error('quota');
  };
  assert.equal(editor.flush(), false);
  assert.deepEqual(editor.getInput(), changed);
  assert.equal(render().storageError, true);
});
