import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { ChevronDown, Download, FileJson, FileText } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { downloadMarkdownFile } from '@/utils/markdown-transfer';

interface MarkdownExportMenuProps {
  content: string;
  title: string;
  exportingJson: boolean;
  onExportJson: () => Promise<void>;
}

/** 区分正文文件与完整迁移文件；Markdown 直接使用详情页已加载的快照。 */
export function MarkdownExportMenu({
  content,
  title,
  exportingJson,
  onExportJson
}: MarkdownExportMenuProps) {
  const { toast } = useToast();
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const initialFocusRef = useRef<'first' | 'last'>('first');
  const [open, setOpen] = useState(false);
  const markdownDisabled = !content.trim();

  const closeMenu = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const openMenu = (initialFocus: 'first' | 'last' = 'first') => {
    initialFocusRef.current = initialFocus;
    setOpen(true);
  };

  useLayoutEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    const trigger = triggerRef.current?.getBoundingClientRect();
    if (!menu || !trigger) return;

    const margin = 16;
    const gap = 8;
    const viewportHeight = window.innerHeight;
    const menuWidth = menu.getBoundingClientRect().width;
    const desiredHeight = menu.scrollHeight + menu.offsetHeight - menu.clientHeight;
    const belowTop = Math.max(margin, trigger.bottom + gap);
    const aboveBottom = Math.min(viewportHeight - margin, trigger.top - gap);
    const availableBelow = Math.max(0, viewportHeight - margin - belowTop);
    const availableAbove = Math.max(0, aboveBottom - margin);
    const placeBelow = availableBelow >= desiredHeight || availableBelow >= availableAbove;
    let availableHeight = placeBelow ? availableBelow : availableAbove;
    let top = placeBelow ? belowTop : aboveBottom - Math.min(desiredHeight, availableHeight);
    // 极短视口无足够锚定空间时，使用视口内的可滚动区域，保持菜单可操作。
    if (availableHeight < 80) {
      availableHeight = Math.max(0, viewportHeight - margin * 2);
      top = margin;
    }
    const preferredLeft =
      trigger.right >= menuWidth + margin ? trigger.right - menuWidth : trigger.left;
    const left = Math.max(margin, Math.min(preferredLeft, window.innerWidth - margin - menuWidth));
    // 仅浮层定位依赖实时几何信息，通过 ref 写入；外观样式仍统一使用 Tailwind。
    menu.style.top = `${top}px`;
    menu.style.left = `${left}px`;
    menu.style.maxHeight = `${availableHeight}px`;

    const items = menu?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
    const initialItem = initialFocusRef.current === 'last' ? items?.[items.length - 1] : items?.[0];
    (initialItem ?? menu)?.focus();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;

    const handleOutsidePointer = (event: PointerEvent) => {
      if (!(event.target instanceof Node) || containerRef.current?.contains(event.target)) return;
      const menuHadFocus = Boolean(menu?.contains(document.activeElement));
      setOpen(false);
      // 点击外部控件保留其焦点；点击非交互区域时避免焦点落到被卸载的菜单上。
      requestAnimationFrame(() => {
        if (menuHadFocus && document.activeElement === document.body) triggerRef.current?.focus();
      });
    };
    const handleViewportChange = () => {
      setOpen(false);
      if (menu?.contains(document.activeElement)) triggerRef.current?.focus();
    };
    const handleScroll = (event: Event) => {
      // 菜单内部滚动包括键盘导航引起的自动滚动，不应中断格式选择。
      if (event.target instanceof Node && menu?.contains(event.target)) return;
      handleViewportChange();
    };
    document.addEventListener('pointerdown', handleOutsidePointer);
    window.addEventListener('resize', handleViewportChange);
    // 页面或外部容器滚动时关闭，防止固定浮层与原触发位置分离。
    window.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handleOutsidePointer);
      window.removeEventListener('resize', handleViewportChange);
      window.removeEventListener('scroll', handleScroll, true);
    };
  }, [open]);

  const handleMenuKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu();
      return;
    }
    if (event.key === 'Tab') {
      // 从触发按钮继续正常的 Tab 顺序，避免菜单卸载后焦点丢失。
      closeMenu();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? []
    );
    if (!items.length) return;
    const currentIndex = items.findIndex((item) => item === document.activeElement);
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? items.length - 1
          : (currentIndex + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[nextIndex]?.focus();
  };

  const exportMarkdown = () => {
    closeMenu();
    if (markdownDisabled) return;
    try {
      downloadMarkdownFile(content, title);
      toast({ title: '已发起 Markdown 下载', variant: 'success' });
    } catch (error) {
      toast({
        title: 'Markdown 导出失败',
        description: error instanceof Error ? error.message : 'Markdown 文件生成失败。',
        variant: 'destructive'
      });
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex shrink-0">
      <Button
        ref={triggerRef}
        type="button"
        variant="outline"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-busy={exportingJson}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            openMenu(event.key === 'ArrowUp' ? 'last' : 'first');
          }
        }}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
        {exportingJson ? '正在导出 JSON...' : '导出'}
        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
      </Button>
      {open ? (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label="导出格式"
          tabIndex={-1}
          onKeyDown={handleMenuKeyDown}
          onBlur={(event) => {
            if (!containerRef.current?.contains(event.relatedTarget)) setOpen(false);
          }}
          className="fixed left-0 top-0 z-50 w-80 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-md border bg-popover p-1 text-popover-foreground shadow-md outline-none"
        >
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={markdownDisabled}
            onClick={exportMarkdown}
            className="flex w-full items-start gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileText className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <span className="block font-medium">Markdown（.md）</span>
              <span className="mt-1 block text-xs text-muted-foreground">
                {markdownDisabled
                  ? '正文为空，无法导出 Markdown'
                  : '仅正文，适合阅读、分享和外部编辑'}
              </span>
            </span>
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            disabled={exportingJson}
            onClick={() => {
              closeMenu();
              void onExportJson();
            }}
            className="flex w-full items-start gap-2 rounded-sm px-3 py-2 text-left text-sm outline-none hover:bg-accent focus:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
          >
            <FileJson className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="min-w-0 break-words">
              <span className="block font-medium">
                {exportingJson ? '正在导出 JSON...' : 'JSON 迁移文件（.json）'}
              </span>
              <span className="mt-1 block text-xs text-muted-foreground">
                包含正文、元数据和批注
              </span>
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
