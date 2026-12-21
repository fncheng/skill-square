import { ShieldCheck } from 'lucide-react';
import { AdminLoginForm } from '@/components/auth/AdminLoginForm';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
import { useAuthStore } from '@/stores/auth';

function resolveReturnTarget(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/prompts';
  }
  return value;
}

export function Login() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const status = useAuthStore((state) => state.status);
  const returnTo = resolveReturnTarget(searchParams.get('returnTo'));
  if (status === 'loading') {
    return <div className="loading-panel">正在确认登录状态...</div>;
  }

  if (status === 'admin') {
    return <Navigate to={returnTo} replace />;
  }

  if (status === 'error')
    return (
      <div className="loading-panel">
        无法确认登录状态。
        <Button onClick={() => void useAuthStore.getState().hydrate(true)}>重试</Button>
      </div>
    );

  return (
    <main className="mx-auto grid min-h-screen w-full max-w-md place-items-center px-6 py-10">
      <div className="w-full rounded-xl border bg-white p-7 shadow-xl shadow-slate-950/5">
        <div className="mb-6 grid justify-items-center gap-3 text-center">
          <span className="grid h-12 w-12 place-items-center rounded-xl bg-primary text-primary-foreground shadow-lg shadow-indigo-500/20">
            <ShieldCheck className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-xl font-black text-slate-900">管理员登录</h1>
            <p className="mt-1.5 text-sm leading-6 text-slate-500">
              访客可以继续浏览内容，数据管理操作仅向 Admin 开放。
            </p>
          </div>
        </div>

        <AdminLoginForm onSuccess={() => navigate(returnTo, { replace: true })} />
      </div>
    </main>
  );
}
