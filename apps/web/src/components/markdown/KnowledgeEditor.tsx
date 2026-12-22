import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Check, Maximize2 } from 'lucide-react';
import { MarkdownEditorPanel } from '@/components/markdown/MarkdownEditorPanel';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { PageHead } from '@/components/layout/PageHead';
import { useToast } from '@/hooks/use-toast';
import { useEditorDraft } from '@/hooks/use-editor-draft';
import { useAuthStore } from '@/stores/auth';
import { createNote, getNote, getNotes, updateNote } from '@/api/notes';
import { createSolution, getSolution, getSolutions, updateSolution } from '@/api/solutions';
import { readDraft } from '@/lib/editor-draft';
import type { NotePayload } from '@/types/domain';
import type { DraftResource, EditorInput } from '@/types/editor-draft';

const resources = {
  notes: { label: '笔记', get: getNote, list: getNotes, create: createNote, update: updateNote },
  solutions: {
    label: '解决方案',
    get: getSolution,
    list: getSolutions,
    create: createSolution,
    update: updateSolution
  }
};

interface EditorNavigationState {
  fullscreen?: boolean;
  created?: { id: string; input: EditorInput; baseline: EditorInput; updatedAt: string };
}

/** 笔记与解决方案共享编辑生命周期，保持认证恢复、草稿及保存行为一致。 */
export function KnowledgeEditor({ resource, id }: { resource: DraftResource; id?: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { toast } = useToast();
  const api = resources[resource];
  const label = api.label;
  const isEdit = Boolean(id);
  const navigationState = location.state as EditorNavigationState | null;
  const created = navigationState?.created?.id === id ? navigationState?.created : undefined;
  const [fullscreen, setFullscreen] = useState(navigationState?.fullscreen === true);
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [importing, setImporting] = useState(false);
  const importingRef = useRef(false);
  const authStatus = useAuthStore((state) => state.status);
  const handleImportingChange = (next: boolean) => {
    importingRef.current = next;
    setImporting(next);
  };
  const activeRef = useRef(true);
  // 已创建记录的响应可能先于重新登录返回，后续保存仍须更新同一记录。
  const savedIdRef = useRef(id);
  const [categoryOptions, setCategoryOptions] = useState<string[]>([]);
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const draft = useEditorDraft(resource, id, location.pathname);
  const { form, tagsText } = draft.input;
  const updateForm = (updater: (previous: NotePayload) => NotePayload) =>
    draft.update((previous) => ({ ...previous, form: updater(previous.form) }));
  const updateTagsText = (value: string) =>
    draft.update((previous) => ({ ...previous, tagsText: value }));

  useEffect(() => {
    activeRef.current = true;
    return () => {
      activeRef.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .list()
      .then((list) => {
        if (active)
          setCategoryOptions(
            Array.from(new Set(list.map((item) => item.category).filter(Boolean)))
          );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [api]);

  useEffect(() => {
    let active = true;
    setLoadState('loading');
    if (created) {
      draft.initialize(created.baseline, created.updatedAt, created.input);
      setLoadState('ready');
      navigate(location.pathname, { replace: true, state: null });
    } else if (id) {
      void api
        .get(id)
        .then((record) => {
          if (!active) return;
          const input: EditorInput = {
            form: {
              title: record.title,
              summary: record.summary,
              content: record.content,
              category: record.category,
              tags: [...record.tags]
            },
            tagsText: record.tags.join(', ')
          };
          draft.initialize(input, record.updatedAt);
          setLoadState('ready');
        })
        .catch(() => {
          if (active) setLoadState('error');
        });
    } else {
      draft.initialize({
        form: { title: '', summary: '', content: '', category: '', tags: [] },
        tagsText: ''
      });
      setLoadState('ready');
    }
    return () => {
      active = false;
    };
    // 编辑器按资源 id 挂载；认证恢复和草稿更新不会触发详情重新回填。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, id, loadAttempt]);

  /** 保留失败输入，不重放请求；再次登录后由用户明确点击保存。 */
  const handleSubmit = async (keepFullscreen = false) => {
    if (
      savingRef.current ||
      importingRef.current ||
      draft.recovery ||
      useAuthStore.getState().status !== 'admin'
    )
      return;
    const submitted = draft.getInput();
    if (!submitted.form.title.trim()) {
      toast({ title: '请输入标题', variant: 'destructive' });
      return;
    }
    if (!submitted.form.content.trim()) {
      toast({ title: '请输入正文内容', variant: 'destructive' });
      return;
    }
    const tags = Array.from(
      new Set(
        submitted.tagsText
          .split(/[,，]/)
          .map((tag) => tag.trim())
          .filter(Boolean)
      )
    );
    if (!tags.length) {
      toast({ title: '请至少添加一个标签', variant: 'destructive' });
      return;
    }
    draft.flush();
    savingRef.current = true;
    setSaving(true);
    try {
      const payload: NotePayload = {
        title: submitted.form.title.trim(),
        summary: submitted.form.summary.trim(),
        content: submitted.form.content,
        category: submitted.form.category.trim(),
        tags
      };
      const record = savedIdRef.current
        ? await api.update(savedIdRef.current, payload)
        : await api.create(payload);
      // 已放弃、退出或切换资源后，迟到保存响应不能重新写入本地草稿。
      if (!activeRef.current || useAuthStore.getState().status === 'guest') return;
      savedIdRef.current = record.id;
      draft.saved(submitted, record.updatedAt, record.id);
      toast({ title: `${label}已保存`, variant: 'success' });
      if (useAuthStore.getState().status !== 'admin') return;
      if (keepFullscreen || JSON.stringify(draft.getInput()) !== JSON.stringify(submitted)) {
        setFullscreen(keepFullscreen);
        if (!isEdit)
          navigate(`/${resource}/${record.id}/edit`, {
            replace: true,
            state: {
              fullscreen: keepFullscreen,
              created: {
                id: record.id,
                input: draft.getInput(),
                baseline: submitted,
                updatedAt: record.updatedAt
              }
            }
          });
        return;
      }
      navigate(`/${resource}/${record.id}`);
    } catch {
      // 请求拦截器负责认证弹窗或网络错误提示，此处保留输入并终止跳转。
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const downloadStored = () => {
    try {
      const stored = readDraft(sessionStorage, resource, id);
      if (!stored) {
        toast({ title: '没有可恢复的草稿' });
        return;
      }
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(stored.input, null, 2)], { type: 'application/json' })
      );
      const link = document.createElement('a');
      link.href = url;
      link.download = `${resource}-${id ?? 'new'}-草稿.json`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      toast({ title: '无法读取草稿', variant: 'destructive' });
    }
  };
  if (loadState !== 'ready' || !draft.ready) {
    return (
      <section className="p-6">
        {loadState === 'loading' ? (
          '正在加载内容…'
        ) : (
          <div className="grid justify-items-start gap-3">
            <p>加载失败，草稿仍保留，可以重试或下载备份。</p>
            <Button onClick={() => setLoadAttempt((value) => value + 1)}>重试</Button>
            <Button variant="outline" onClick={downloadStored}>
              下载已有草稿
            </Button>
          </div>
        )}
      </section>
    );
  }

  return (
    <section>
      <PageHead
        title={`${isEdit ? '编辑' : '新建'}${label}`}
        subtitle="维护标题、摘要、分类、标签与 Markdown 正文内容。"
        back={isEdit && id ? `/${resource}/${id}` : `/${resource}`}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              disabled={Boolean(draft.recovery)}
              onClick={() => setFullscreen(true)}
            >
              <Maximize2 className="h-4 w-4" />
              全屏
            </Button>
            <Button
              disabled={saving || importing || Boolean(draft.recovery)}
              onClick={() => void handleSubmit()}
            >
              <Check className="h-4 w-4" />
              {saving ? '保存中...' : '保存'}
            </Button>
          </>
        }
      />

      {draft.storageError && (
        <div className="mx-6 mb-4 rounded-md border border-destructive p-3 text-sm" role="alert">
          草稿暂存失败，内容仍在当前页面。请先下载草稿，避免刷新或关闭页面。
          <Button variant="outline" onClick={draft.download}>
            下载草稿
          </Button>
        </div>
      )}
      {draft.recovery && (
        <div className="mx-6 mb-4 grid gap-3 rounded-md border bg-muted p-4" role="alert">
          <p>服务器内容与草稿的原始版本不同。请选择要继续编辑的内容，尚未向服务器提交任何修改。</p>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => draft.resolveRecovery(true)}>恢复本地草稿</Button>
            <Button variant="outline" onClick={() => draft.resolveRecovery(false)}>
              使用服务器内容
            </Button>
            <Button variant="outline" onClick={draft.download}>
              下载草稿备份
            </Button>
          </div>
        </div>
      )}
      <MarkdownEditorPanel
        title="正文内容"
        value={form.content}
        onChange={(content) => updateForm((prev) => ({ ...prev, content }))}
        fullscreen={fullscreen}
        onFullscreenChange={setFullscreen}
        fullscreenTitle={form.title || `未命名${label}`}
        onSave={() => void handleSubmit(true)}
        saving={saving || Boolean(draft.recovery)}
        fileOperations={{
          resourceKey: `${resource}:${id ?? 'new'}`,
          documentTitle: form.title,
          disabled: Boolean(draft.recovery) || authStatus !== 'admin',
          onImportingChange: handleImportingChange
        }}
        metadata={
          <>
            <label className="form-field">
              <span className="form-label">标题</span>
              <Input
                value={form.title}
                maxLength={200}
                placeholder={`输入${label}标题`}
                onChange={(event) => updateForm((prev) => ({ ...prev, title: event.target.value }))}
              />
              <span className="text-xs text-muted-foreground">{form.title.length}/200</span>
            </label>

            <label className="form-field">
              <span className="form-label">摘要</span>
              <Textarea
                value={form.summary}
                maxLength={500}
                rows={4}
                placeholder={`一句话概括该${label}，展示在列表卡片上`}
                onChange={(event) =>
                  updateForm((prev) => ({ ...prev, summary: event.target.value }))
                }
              />
              <span className="text-xs text-muted-foreground">{form.summary.length}/500</span>
            </label>

            <label className="form-field">
              <span className="form-label">分类</span>
              <Input
                value={form.category}
                maxLength={80}
                placeholder={resource === 'notes' ? '如 Linux、Git、算法' : '如 Codex、部署、环境'}
                list={`${resource}-category-options`}
                onChange={(event) =>
                  updateForm((prev) => ({ ...prev, category: event.target.value }))
                }
              />
              <datalist id={`${resource}-category-options`}>
                {categoryOptions.map((category) => (
                  <option key={category} value={category} />
                ))}
              </datalist>
            </label>

            <label className="form-field">
              <span className="form-label">
                标签 <span className="text-destructive">*</span>
              </span>
              <Input
                value={tagsText}
                placeholder={
                  resource === 'notes'
                    ? '多个标签用逗号分隔，如 Linux, Shell'
                    : '多个标签用逗号分隔，如 Codex, CLAUDE.md'
                }
                onChange={(event) => updateTagsText(event.target.value)}
              />
              <span className="text-xs text-muted-foreground">
                至少填写一个，使用中文或英文逗号分隔，自动去重。
              </span>
            </label>
          </>
        }
      />
    </section>
  );
}
