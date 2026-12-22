import { MARKDOWN_IMPORT_MAX_BYTES } from '../types/markdown-transfer.ts';

/** 读取单篇 UTF-8 Markdown；不解析 frontmatter 或改写正文。 */
export async function readMarkdownFile(file: File): Promise<string> {
  if (!/\.md$/i.test(file.name)) {
    throw new Error('请选择 .md 格式的 Markdown 文件。');
  }
  if (file.size > MARKDOWN_IMPORT_MAX_BYTES) {
    throw new Error('Markdown 文件不能超过 512 KB。');
  }

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new Error('无法读取 Markdown 文件，请重新选择。');
  }
  if (buffer.byteLength > MARKDOWN_IMPORT_MAX_BYTES) {
    throw new Error('Markdown 文件不能超过 512 KB。');
  }

  let content: string;
  try {
    // fatal 防止非 UTF-8 文件被替换字符静默损坏；解码器自动去除 UTF-8 BOM。
    content = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    throw new Error('文件不是有效的 UTF-8 文本，请以 UTF-8 编码保存后重试。');
  }
  if (!content.trim()) {
    throw new Error('Markdown 文件正文不能为空。');
  }
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(content)) {
    throw new Error('文件包含二进制或不支持的控制字符，请选择 UTF-8 Markdown 文本。');
  }
  return content;
}

/** 只处理下载文件名，正文中的标题和其他内容保持原样。 */
export function getMarkdownFileName(title: string): string {
  const normalized = title
    .trim()
    .replace(/\.md$/i, '')
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '-')
    .replace(/[. ]+$/g, '');
  const safeTitle = Array.from(normalized).slice(0, 120).join('') || '未命名文档';
  const reservedName = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(safeTitle);
  return `${reservedName ? `文档-${safeTitle}` : safeTitle}.md`;
}

/** 发起当前正文快照的下载，不保存业务记录或改变草稿状态。 */
export function downloadMarkdownFile(content: string, title: string): void {
  if (!content.trim()) {
    throw new Error('正文为空，无法导出 Markdown。');
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  try {
    link.href = url;
    link.download = getMarkdownFileName(title);
    document.body.appendChild(link);
    link.click();
  } finally {
    link.remove();
    // 延迟释放，避免浏览器在消费下载地址前失效。
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}
