import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { AdminLoginForm } from './AdminLoginForm';
import { Button } from '@/components/ui/button';
import { getEditorSession } from '@/lib/editor-session';
import { useAuthStore } from '@/stores/auth';
import { pushToast } from '@/stores/toast';

/** 原生 dialog 进入浏览器顶层，保持全屏编辑器和草稿，同时锁定后台交互。 */
export function ReauthDialog() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const status = useAuthStore((state) => state.status);
  const preservedPath = useAuthStore((state) => state.preservedPath);
  const active = status === 'expired' && preservedPath === pathname;
  const dialog = useRef<HTMLDialogElement>(null);
  const [paused, setPaused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [storageBlocked, setStorageBlocked] = useState(false);
  const titleId = useId();

  useEffect(() => {
    if (!active) {
      setPaused(false);
      setStorageBlocked(false);
      return;
    }
    const element = dialog.current;
    element?.showModal();
    element?.querySelector<HTMLInputElement>('input[type="password"]')?.focus();
    return () => {
      element?.close();
    };
  }, [active]);

  if (!active) return null;
  const leave = () => {
    const editor = getEditorSession();
    if (editor?.flush() === false) {
      setStorageBlocked(true);
      return;
    }
    navigate(pathname.startsWith('/notes') ? '/notes' : '/solutions');
  };

  return createPortal(
    <dialog
      ref={dialog}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal="true"
      className="max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-lg border bg-background p-6 text-foreground shadow-xl backdrop:bg-slate-950/40"
      onKeyDown={(event) => event.stopPropagation()}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) setPaused(true);
      }}
    >
      <h2 id={titleId} className="text-lg font-semibold">
        {paused ? '编辑已暂停' : '登录已过期'}
      </h2>
      <p className="mb-5 mt-2 text-sm leading-6 text-muted-foreground">
        当前编辑内容仍在此页面。重新登录后可以继续编辑并再次保存。
      </p>
      {storageBlocked && (
        <p className="mb-4 text-sm text-destructive" role="alert">
          无法暂存草稿，请先下载备份，再重新登录保存。当前页面将继续保留。
        </p>
      )}
      {paused ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => getEditorSession()?.download()}>
            下载草稿
          </Button>
          <Button variant="outline" onClick={leave}>
            保留草稿并返回列表
          </Button>
          <Button onClick={() => setPaused(false)}>重新登录</Button>
        </div>
      ) : (
        <AdminLoginForm
          onBusyChange={setBusy}
          onCancel={() => setPaused(true)}
          onSuccess={() =>
            pushToast({
              title: '登录成功',
              description: '编辑内容已保留，请再次保存。',
              variant: 'success'
            })
          }
        />
      )}
    </dialog>,
    document.body
  );
}
