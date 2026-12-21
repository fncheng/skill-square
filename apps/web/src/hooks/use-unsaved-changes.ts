import { useEffect, useRef } from 'react';
import { useBlocker } from 'react-router-dom';

interface UnsavedOptions {
  isDirty?: () => boolean;
  baseline?: unknown;
  onDiscard?: () => void;
  /** 系统引导重新登录时保留草稿，避免显示“放弃修改”的普通离开确认。 */
  preserveOnLeave?: () => boolean;
  flush?: () => boolean;
}

/** 在加载完成和保存成功时记录快照，并保护尚未保存的表单。 */
export function useUnsavedChanges(value: unknown, ready = true, options: UnsavedOptions = {}) {
  const current = JSON.stringify(value);
  const snapshot = useRef(current);
  const state = useRef({ current, ready, options });
  const awaitingLoad = useRef(!ready);
  state.current = { current, ready, options };
  const dirty = () =>
    state.current.options.isDirty?.() ??
    state.current.current !==
      (state.current.options.baseline === undefined
        ? snapshot.current
        : JSON.stringify(state.current.options.baseline));

  useEffect(() => {
    if (!ready) awaitingLoad.current = true;
    else if (awaitingLoad.current) {
      snapshot.current = current;
      awaitingLoad.current = false;
    }
  }, [current, ready]);

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      (currentLocation.pathname !== nextLocation.pathname ||
        currentLocation.search !== nextLocation.search ||
        currentLocation.hash !== nextLocation.hash) &&
      state.current.ready &&
      dirty()
  );
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (state.current.options.preserveOnLeave?.()) {
      if (state.current.options.flush?.() !== false) blocker.proceed();
      else blocker.reset();
    } else if (window.confirm('内容尚未保存，确定放弃修改吗？')) {
      state.current.options.onDiscard?.();
      blocker.proceed();
    } else blocker.reset();
  }, [blocker]);
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      state.current.options.flush?.();
      if (!state.current.ready || !dirty()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  return {
    markSaved: (saved: unknown, displayed?: unknown) => {
      snapshot.current = JSON.stringify(saved);
      if (displayed !== undefined) state.current.current = JSON.stringify(displayed);
    }
  };
}
