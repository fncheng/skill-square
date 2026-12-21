import { useEffect } from 'react';
import { useAuthStore } from '@/stores/auth';
import { useLocation } from 'react-router-dom';
import { ReauthDialog } from './ReauthDialog';
import { cleanDrafts } from '@/lib/editor-draft';

export function AuthBootstrap() {
  const hydrate = useAuthStore((state) => state.hydrate);
  const { pathname } = useLocation();

  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'visible') void hydrate();
    };
    refresh();
    try {
      cleanDrafts(sessionStorage);
    } catch {
      /* 编辑器会单独展示存储异常。 */
    }
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [hydrate]);

  useEffect(() => {
    if (/^\/(notes|solutions)\/(new|[^/]+\/edit)$/.test(pathname)) void hydrate(true);
  }, [hydrate, pathname]);

  return <ReauthDialog />;
}
