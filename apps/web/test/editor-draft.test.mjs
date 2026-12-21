import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MemoryStorage } from './helpers.mjs';
import { cleanDrafts, draftKey, readDraft, DRAFT_TTL } from '../src/lib/editor-draft.ts';

const input = {
  form: { title: '标题', summary: '摘要', content: '正文', category: '分类', tags: ['标签'] },
  tagsText: '标签， 第二个标签'
};
const createDraft = (overrides = {}) => ({
  schemaVersion: 1,
  owner: 'admin',
  resourceType: 'notes',
  resourceId: 'one',
  input,
  baseline: input,
  savedAt: 1000,
  ...overrides
});

test('完整恢复原始输入，并隔离资源类型、记录和新建草稿', () => {
  const storage = new MemoryStorage();
  const value = createDraft();
  storage.setItem(draftKey('notes', 'one'), JSON.stringify(value));
  assert.deepEqual(readDraft(storage, 'notes', 'one', 1001), value);
  assert.equal(readDraft(storage, 'solutions', 'one', 1001), null);
  assert.equal(readDraft(storage, 'notes', 'two', 1001), null);
  assert.equal(readDraft(storage, 'notes', undefined, 1001), null);
});

test('损坏、错误版本、错误身份、非法字段和过期草稿不会回填', () => {
  for (const raw of [
    '{',
    'null',
    '42',
    JSON.stringify(createDraft({ schemaVersion: 2 })),
    JSON.stringify(createDraft({ owner: 'guest' })),
    JSON.stringify(createDraft({ input: { form: {} } })),
    JSON.stringify(createDraft({ input: { ...input, form: { ...input.form, tags: [3] } } })),
    JSON.stringify(createDraft({ savedAt: -DRAFT_TTL })),
    JSON.stringify(createDraft({ savedAt: 9999 }))
  ]) {
    const storage = new MemoryStorage();
    storage.setItem(draftKey('notes', 'one'), raw);
    assert.equal(readDraft(storage, 'notes', 'one', 1001), null);
    assert.equal(storage.length, 0);
  }
});

test('到期清理及退出清理只处理本应用管理员草稿', () => {
  const storage = new MemoryStorage();
  storage.setItem('other-application', 'preserve');
  storage.setItem(draftKey('notes', 'one'), JSON.stringify(createDraft()));
  storage.setItem(draftKey('notes', 'old'), JSON.stringify(createDraft({ savedAt: -DRAFT_TTL })));
  cleanDrafts(storage, false, 1001);
  assert.equal(storage.length, 2);
  cleanDrafts(storage, true);
  assert.equal(storage.length, 1);
  assert.equal(storage.getItem('other-application'), 'preserve');
});

test('存储不可用时抛给调用方处理，不能伪装为已保存或无草稿', () => {
  assert.throws(
    () =>
      readDraft(
        {
          getItem() {
            throw new Error('blocked');
          }
        },
        'notes'
      ),
    /blocked/
  );
});
