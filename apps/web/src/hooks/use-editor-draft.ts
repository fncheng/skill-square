import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { draftKey, readDraft, sameInput } from '@/lib/editor-draft';
import { registerEditorSession } from '@/lib/editor-session';
import { useAuthStore } from '@/stores/auth';
import { pushToast } from '@/stores/toast';
import { useUnsavedChanges } from './use-unsaved-changes';
import type { DraftResource, EditorDraft, EditorInput } from '@/types/editor-draft';

const emptyInput: EditorInput = {
  form: { title: '', summary: '', content: '', category: '', tags: [] },
  tagsText: ''
};

/** 同步维护最新输入；保存、认证切换和卸载前均可立即写入当前标签页草稿。 */
export function useEditorDraft(resource: DraftResource, id: string | undefined, path: string) {
  const [input, setInput] = useState<EditorInput>(emptyInput);
  const [baseline, setBaseline] = useState<EditorInput>(emptyInput);
  const [ready, setReady] = useState(false);
  const [recovery, setRecovery] = useState<EditorDraft | null>(null);
  const [storageError, setStorageError] = useState(false);
  const latest = useRef({
    input: emptyInput,
    baseline: emptyInput,
    ready: false,
    recovery: null as EditorDraft | null,
    updatedAt: undefined as string | undefined,
    id
  });
  const warned = useRef(false);
  const dirty = () =>
    latest.current.ready &&
    (Boolean(latest.current.recovery) || !sameInput(latest.current.input, latest.current.baseline));

  const storageFailure = () => {
    setStorageError(true);
    if (!warned.current) {
      warned.current = true;
      pushToast({
        title: '草稿暂存失败',
        description: '内容仍在当前页面，请先下载草稿，避免刷新或关闭页面。',
        variant: 'destructive'
      });
    }
  };

  const flush = () => {
    const current = latest.current;
    if (!current.ready || current.recovery) return true;
    try {
      const key = draftKey(resource, current.id);
      if (!dirty()) sessionStorage.removeItem(key);
      else
        sessionStorage.setItem(
          key,
          JSON.stringify({
            schemaVersion: 1,
            owner: 'admin',
            resourceType: resource,
            resourceId: current.id ?? 'new',
            input: current.input,
            baseline: current.baseline,
            baseUpdatedAt: current.updatedAt,
            savedAt: Date.now()
          } satisfies EditorDraft)
        );
      warned.current = false;
      setStorageError(false);
      return true;
    } catch {
      storageFailure();
      return false;
    }
  };

  const update = (next: EditorInput | ((previous: EditorInput) => EditorInput)) => {
    const value = typeof next === 'function' ? next(latest.current.input) : next;
    latest.current.input = value;
    setInput(value);
  };

  const discard = () => {
    // 先清除同步脏标记，主动退出后不会被导航确认或卸载清理重新写回。
    latest.current.baseline = latest.current.input;
    latest.current.recovery = null;
    setBaseline(latest.current.baseline);
    setRecovery(null);
    try {
      sessionStorage.removeItem(draftKey(resource, latest.current.id));
    } catch {
      storageFailure();
    }
  };

  const download = () => {
    const data = latest.current.recovery?.input ?? latest.current.input;
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `${resource}-${latest.current.id ?? 'new'}-草稿.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const initialize = (
    serverInput: EditorInput,
    updatedAt?: string,
    restoredInput?: EditorInput
  ) => {
    // 必须先确立服务器基线，再恢复输入，离开确认才会继续识别未保存修改。
    latest.current.baseline = serverInput;
    latest.current.updatedAt = updatedAt;
    setBaseline(serverInput);
    let candidate: EditorDraft | null = null;
    try {
      candidate = readDraft(sessionStorage, resource, id);
    } catch {
      storageFailure();
    }
    const conflict =
      candidate &&
      candidate.baseUpdatedAt !== updatedAt &&
      !sameInput(candidate.baseline, serverInput);
    latest.current.recovery = conflict ? candidate : null;
    setRecovery(latest.current.recovery);
    update(restoredInput ?? (candidate && !conflict ? candidate.input : serverInput));
    latest.current.ready = true;
    setReady(true);
    if (candidate && !conflict && !restoredInput) pushToast({ title: '已恢复未保存内容' });
  };

  const resolveRecovery = (restore: boolean) => {
    const candidate = latest.current.recovery;
    latest.current.recovery = null;
    setRecovery(null);
    if (restore && candidate) update(candidate.input);
    flush();
  };

  const saved = (submitted: EditorInput, updatedAt: string, savedId: string) => {
    const oldKey = draftKey(resource, latest.current.id);
    latest.current.baseline = submitted;
    latest.current.updatedAt = updatedAt;
    latest.current.id = savedId;
    setBaseline(submitted);
    // 新建成功后立即迁移键，确保卸载或刷新不会再恢复成一篇待新建内容。
    try {
      sessionStorage.removeItem(oldKey);
    } catch {
      storageFailure();
    }
    flush();
  };

  // 使用稳定注册对象读取最新闭包，避免更新输入时反复卸载认证保护。
  const actions = useRef({ flush, dirty, discard, download });
  actions.current = { flush, dirty, discard, download };
  useLayoutEffect(
    () =>
      registerEditorSession({
        path,
        flush: () => actions.current.flush(),
        dirty: () => actions.current.dirty(),
        discard: () => actions.current.discard(),
        download: () => actions.current.download()
      }),
    [path]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => actions.current.flush(), 300);
    return () => window.clearTimeout(timer);
  }, [input, ready, recovery]);

  useEffect(
    () => () => {
      actions.current.flush();
    },
    []
  );
  useUnsavedChanges(input, ready, {
    baseline,
    isDirty: dirty,
    onDiscard: discard,
    flush,
    preserveOnLeave: () => useAuthStore.getState().status === 'expired'
  });

  return {
    input,
    getInput: () => latest.current.input,
    update,
    ready,
    recovery,
    initialize,
    resolveRecovery,
    flush,
    saved,
    download,
    storageError
  };
}
