import { create } from 'zustand';
import { getAuthSession, loginAdmin, logoutAdmin } from '@/api/auth';
import { registerAuthFailureHandler } from '@/api/request';
import { advanceAuthEpoch, getAuthEpoch } from '@/lib/auth-epoch';
import { cleanDrafts } from '@/lib/editor-draft';
import { getEditorSession } from '@/lib/editor-session';
import { useConfirmStore } from './confirm';
import { pushToast } from './toast';
import type { AdminIdentity, LoginPayload } from '@/types/auth';

export type AuthStatus = 'loading' | 'guest' | 'admin' | 'expired' | 'error';

interface AuthState {
  status: AuthStatus;
  user: AdminIdentity | null;
  preservedPath: string | null;
  hydrate: (force?: boolean) => Promise<void>;
  login: (payload: LoginPayload) => Promise<void>;
  logout: () => Promise<void>;
  markGuest: () => void;
}

const guestState = { status: 'guest' as const, user: null, preservedPath: null };
let pendingCheck: Promise<void> | undefined;
// 防止重复点击覆盖全局确认弹窗的 Promise resolver。
let logoutPending = false;
let checkedAt = 0;

export const useAuthStore = create<AuthState>((set, get) => ({
  status: 'loading',
  user: null,
  preservedPath: null,

  async hydrate(force = false) {
    if (pendingCheck) return pendingCheck;
    if (!force && Date.now() - checkedAt < 30_000) return;
    // 失败也限制普通复核频率，避免离线时 focus/visibilitychange 连续提示。
    checkedAt = Date.now();
    const epoch = getAuthEpoch();
    pendingCheck = (async () => {
      try {
        const session = await getAuthSession();
        if (epoch !== getAuthEpoch()) return;
        checkedAt = Date.now();
        if (session.authenticated && session.user) {
          set({ status: 'admin', user: session.user, preservedPath: null });
        } else if (get().status === 'admin') get().markGuest();
        else if (get().status !== 'expired') set(guestState);
      } catch {
        if (epoch !== getAuthEpoch()) return;
        // 后台连接失败不会撤销已知会话，也不会卸载正在编辑的表单。
        if (get().status === 'loading') set({ status: 'error' });
        pushToast({
          title: '无法确认登录状态',
          description: '请检查网络后重试，当前编辑内容已保留。',
          variant: 'destructive'
        });
      }
    })().finally(() => {
      pendingCheck = undefined;
    });
    return pendingCheck;
  },

  async login(payload) {
    const epoch = advanceAuthEpoch();
    const session = await loginAdmin(payload);
    if (epoch !== getAuthEpoch()) throw new Error('登录状态已经变化，请重新尝试');
    if (!session.authenticated || !session.user) throw new Error('登录响应中缺少管理员会话');
    advanceAuthEpoch();
    checkedAt = Date.now();
    set({ status: 'admin', user: session.user, preservedPath: null });
  },

  async logout() {
    if (logoutPending) return;
    logoutPending = true;
    try {
      const editor = getEditorSession();
      if (editor?.dirty()) {
        const confirmed = await useConfirmStore.getState().confirm({
          title: '退出登录？',
          description: '当前内容尚未保存，退出将放弃修改并清理本标签页草稿。',
          confirmText: '放弃修改并退出',
          destructive: true
        });
        if (!confirmed) return;
      }
      await logoutAdmin();
      editor?.discard();
      try {
        cleanDrafts(sessionStorage, true);
      } catch {
        pushToast({
          title: '本地草稿清理失败',
          description: '请关闭当前标签页以清理本次编辑数据。',
          variant: 'destructive'
        });
      }
      advanceAuthEpoch();
      set(guestState);
    } finally {
      logoutPending = false;
    }
  },

  markGuest() {
    if (get().status !== 'admin') return;
    const editor = getEditorSession();
    editor?.flush();
    advanceAuthEpoch();
    set({ status: 'expired', user: null, preservedPath: editor?.path ?? null });
    if (!editor) pushToast({ title: '登录已过期，请重新登录', variant: 'destructive' });
  }
}));

registerAuthFailureHandler(() => useAuthStore.getState().markGuest());
