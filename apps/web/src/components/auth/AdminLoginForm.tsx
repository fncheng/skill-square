import { useState, type FormEvent } from 'react';
import { isAxiosError } from 'axios';
import { KeyRound, LogIn } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useAuthStore } from '@/stores/auth';

interface AdminLoginFormProps {
  onSuccess: () => void;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
}

/** 完整登录页与过期登录弹窗共用的认证表单。 */
export function AdminLoginForm({ onSuccess, onCancel, onBusyChange }: AdminLoginFormProps) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;
    setError('');
    setSubmitting(true);
    onBusyChange?.(true);
    try {
      await useAuthStore.getState().login({ username: username.trim(), password });
      onSuccess();
    } catch (requestError) {
      setError(
        isAxiosError(requestError)
          ? requestError.response?.data?.message || '登录失败，请稍后重试'
          : requestError instanceof Error
            ? requestError.message
            : '登录失败，请稍后重试'
      );
    } finally {
      setSubmitting(false);
      onBusyChange?.(false);
    }
  };

  return (
    <form className="grid gap-4" onSubmit={handleSubmit}>
      <label className="grid gap-1.5">
        <span className="text-sm font-bold text-slate-700">用户名</span>
        <Input
          value={username}
          autoComplete="username"
          maxLength={80}
          disabled={submitting}
          onChange={(event) => setUsername(event.target.value)}
        />
      </label>
      <label className="grid gap-1.5">
        <span className="text-sm font-bold text-slate-700">密码</span>
        <div className="relative">
          <KeyRound className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <Input
            value={password}
            type="password"
            autoComplete="current-password"
            maxLength={128}
            className="pl-9"
            disabled={submitting}
            autoFocus
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
      </label>
      {error && (
        <p
          className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          role="alert"
        >
          {error}
        </p>
      )}
      <div className={onCancel ? 'flex flex-wrap justify-end gap-2' : 'grid'}>
        {onCancel && (
          <Button type="button" variant="outline" disabled={submitting} onClick={onCancel}>
            暂不登录
          </Button>
        )}
        <Button
          type="submit"
          size={onCancel ? 'default' : 'lg'}
          disabled={submitting || !username.trim() || !password}
        >
          <LogIn className="h-4 w-4" />
          {submitting ? '正在登录...' : '登录'}
        </Button>
      </div>
    </form>
  );
}
