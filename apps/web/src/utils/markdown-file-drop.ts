interface MarkdownFileDropOptions {
  /** 每次事件读取当前资格，避免保存、恢复与 React 提交之间的时间差。 */
  canImport: () => boolean;
  isVisible: () => boolean;
  onHoverChange: (hovering: boolean) => void;
  onFile: (file: File) => void;
  onReject: (message: string, busy: boolean) => void;
}

/** 文件在悬停期间处于浏览器保护模式，files 可能为空；文本和 URL 不属于文件。 */
export function hasFilePayload(transfer: DataTransfer | null): boolean {
  return Boolean(
    transfer &&
    (Array.from(transfer.types).includes('Files') ||
      Array.from(transfer.items).some((item) => item.kind === 'file') ||
      transfer.files.length > 0)
  );
}

/** 只在释放时读取文件句柄；目录不遍历，多文件不静默选取其中一个。 */
export function getDroppedMarkdownFile(transfer: DataTransfer): File {
  const items = Array.from(transfer.items).filter((item) => item.kind === 'file');
  if (items.some((item) => item.webkitGetAsEntry?.()?.isDirectory)) {
    throw new Error('不支持导入文件夹，请选择单个 .md 文件');
  }
  if (items.length > 1 || transfer.files.length > 1) {
    throw new Error('一次只能导入一个 .md 文件');
  }
  const file = transfer.files[0] ?? items[0]?.getAsFile();
  if (!file) throw new Error('无法读取文件，请选择单个 .md 文件');
  return file;
}

/**
 * 源码区 capture 先于 Monaco 的文件处理；窗口保护仅阻止文件默认导航，
 * 不停止区外事件传播，因此其他文件接收控件仍可处理自己的 drop。
 */
export function bindMarkdownFileDrop(
  pane: HTMLElement,
  ownerWindow: Window,
  options: MarkdownFileDropOptions
): () => void {
  let hovering = false;
  const handledDrops = new WeakSet<DragEvent>();
  const setHover = (next: boolean) => {
    if (next === hovering) return;
    hovering = next;
    options.onHoverChange(next);
  };
  const clear = () => setHover(false);
  const handleHover = (event: DragEvent) => {
    if (!hasFilePayload(event.dataTransfer) || !options.isVisible()) return;
    event.preventDefault();
    event.stopPropagation();
    const available = options.canImport();
    if (event.dataTransfer) event.dataTransfer.dropEffect = available ? 'copy' : 'none';
    setHover(available);
  };
  const pointerStillInside = (event: DragEvent) => {
    // 浏览器可能在子节点之间移动时不给 relatedTarget，使用实际落点补充判断。
    const hit = ownerWindow.document?.elementFromPoint(event.clientX, event.clientY);
    return Boolean(hit && pane.contains(hit));
  };
  const handleLeave = (event: DragEvent) => {
    // 子元素间移动不清除覆盖层，避免行号和 Monaco 内部节点引发闪烁。
    if (event.relatedTarget && pane.contains(event.relatedTarget as Node)) return;
    if (!event.relatedTarget && pointerStillInside(event)) return;
    clear();
  };
  const handleDrop = (event: DragEvent) => {
    clear();
    if (!hasFilePayload(event.dataTransfer) || !options.isVisible()) return;
    event.preventDefault();
    event.stopPropagation();
    if (handledDrops.has(event)) return;
    handledDrops.add(event);
    if (!options.canImport()) {
      options.onReject('当前无法导入 Markdown，请等待编辑器就绪或当前操作完成后重试', true);
      return;
    }
    try {
      options.onFile(getDroppedMarkdownFile(event.dataTransfer!));
    } catch (error) {
      options.onReject(error instanceof Error ? error.message : 'Markdown 文件读取失败', false);
    }
  };
  const protectNavigation = (event: DragEvent) => {
    // 原生文件输入依赖默认接收，显式接收区自行负责其文件行为。
    const target = event.target;
    const receiver =
      target && 'closest' in target && typeof target.closest === 'function'
        ? (target as Element).closest(
            'input[type="file"]:not(:disabled), [data-file-drop-receiver]'
          )
        : null;
    if (hasFilePayload(event.dataTransfer) && !receiver) event.preventDefault();
    if (event.type === 'drop') clear();
  };
  const handleWindowLeave = (event: DragEvent) => {
    if (!event.relatedTarget && !pointerStillInside(event)) clear();
  };
  const handleKey = (event: KeyboardEvent) => {
    if (event.key === 'Escape') clear();
  };
  pane.addEventListener('dragenter', handleHover, { capture: true });
  pane.addEventListener('dragover', handleHover, { capture: true });
  pane.addEventListener('dragleave', handleLeave, { capture: true });
  pane.addEventListener('drop', handleDrop, { capture: true });
  ownerWindow.addEventListener('dragover', protectNavigation, { capture: true });
  ownerWindow.addEventListener('drop', protectNavigation, { capture: true });
  ownerWindow.addEventListener('dragleave', handleWindowLeave);
  ownerWindow.addEventListener('dragend', clear, { capture: true });
  ownerWindow.addEventListener('blur', clear);
  ownerWindow.addEventListener('keydown', handleKey, { capture: true });
  return () => {
    pane.removeEventListener('dragenter', handleHover, { capture: true });
    pane.removeEventListener('dragover', handleHover, { capture: true });
    pane.removeEventListener('dragleave', handleLeave, { capture: true });
    pane.removeEventListener('drop', handleDrop, { capture: true });
    ownerWindow.removeEventListener('dragover', protectNavigation, { capture: true });
    ownerWindow.removeEventListener('drop', protectNavigation, { capture: true });
    ownerWindow.removeEventListener('dragleave', handleWindowLeave);
    ownerWindow.removeEventListener('dragend', clear, { capture: true });
    ownerWindow.removeEventListener('blur', clear);
    ownerWindow.removeEventListener('keydown', handleKey, { capture: true });
    clear();
  };
}
