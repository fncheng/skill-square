import type { DraftResource, EditorDraft, EditorInput } from '../types/editor-draft';

export const DRAFT_PREFIX = 'prompt-skill-manager:editor-draft:v1:admin:';
export const DRAFT_TTL = 24 * 60 * 60 * 1000;

/** 按资源隔离当前标签页草稿，不保存认证凭据。 */
export function draftKey(resource: DraftResource, id = 'new') {
  return `${DRAFT_PREFIX}${resource}:${id}`;
}

function isInput(value: unknown): value is EditorInput {
  if (!value || typeof value !== 'object') return false;
  const input = value as Partial<EditorInput>;
  const form = input.form;
  return Boolean(
    form &&
    typeof input.tagsText === 'string' &&
    typeof form.title === 'string' &&
    typeof form.summary === 'string' &&
    typeof form.content === 'string' &&
    typeof form.category === 'string' &&
    Array.isArray(form.tags) &&
    form.tags.every((tag) => typeof tag === 'string')
  );
}

/** 损坏、过期及其他结构版本的草稿不得回填表单。存储异常交给调用方处理。 */
export function readDraft(storage: Storage, resource: DraftResource, id = 'new', now = Date.now()) {
  const key = draftKey(resource, id);
  const raw = storage.getItem(key);
  if (!raw) return null;
  let candidate: Partial<EditorDraft> | null = null;
  try {
    candidate = JSON.parse(raw) as Partial<EditorDraft>;
  } catch {
    /* 下方统一清理损坏草稿。 */
  }
  if (
    !candidate ||
    candidate.schemaVersion !== 1 ||
    candidate.owner !== 'admin' ||
    candidate.resourceType !== resource ||
    candidate.resourceId !== id ||
    !isInput(candidate.input) ||
    !isInput(candidate.baseline) ||
    typeof candidate.savedAt !== 'number' ||
    !Number.isFinite(candidate.savedAt) ||
    now - candidate.savedAt > DRAFT_TTL ||
    candidate.savedAt > now ||
    (candidate.baseUpdatedAt !== undefined && typeof candidate.baseUpdatedAt !== 'string')
  ) {
    storage.removeItem(key);
    return null;
  }
  return candidate as EditorDraft;
}

export function sameInput(left: EditorInput, right: EditorInput) {
  return JSON.stringify(left) === JSON.stringify(right);
}

/** 清理主动退出的管理员草稿，或初始化时清理已过期记录。 */
export function cleanDrafts(storage: Storage, all = false, now = Date.now()) {
  for (let index = storage.length - 1; index >= 0; index -= 1) {
    const key = storage.key(index);
    if (!key?.startsWith(DRAFT_PREFIX)) continue;
    if (all) {
      storage.removeItem(key);
      continue;
    }
    try {
      const value = JSON.parse(storage.getItem(key) ?? 'null') as Partial<EditorDraft> | null;
      if (
        !value ||
        typeof value.savedAt !== 'number' ||
        !Number.isFinite(value.savedAt) ||
        now - value.savedAt > DRAFT_TTL ||
        value.savedAt > now
      )
        storage.removeItem(key);
    } catch {
      storage.removeItem(key);
    }
  }
}
