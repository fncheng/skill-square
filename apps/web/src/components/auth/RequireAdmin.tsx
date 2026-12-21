import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/auth';
import { useLayoutEffect, useRef } from 'react';
import { Button } from '@/components/ui/button';

export function RequireAdmin() {
  const location = useLocation();
  const status = useAuthStore((state) => state.status);
  const preservedPath = useAuthStore((state) => state.preservedPath);
  const admittedPath = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (status === 'admin') admittedPath.current = location.pathname;
  }, [status, location.pathname]);

  if (status === 'loading') {
    return <div className="loading-panel">正在确认管理员身份...</div>;
  }

  if (status === 'error') {
    return (
      <div className="loading-panel">
        无法确认登录状态，请检查网络。
        <Button onClick={() => void useAuthStore.getState().hydrate(true)}>重试</Button>
      </div>
    );
  }

  const preservingEditor =
    status === 'expired' &&
    preservedPath === location.pathname &&
    admittedPath.current === location.pathname;
  if (status !== 'admin' && !preservingEditor) {
    const returnTo = `${location.pathname}${location.search}${location.hash}`;
    return <Navigate to={`/login?returnTo=${encodeURIComponent(returnTo)}`} replace />;
  }

  return <Outlet />;
}
