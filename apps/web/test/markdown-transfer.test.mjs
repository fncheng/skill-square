import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  readMarkdownFile,
  getMarkdownFileName,
  downloadMarkdownFile
} from '../src/utils/markdown-transfer.ts';
import { MARKDOWN_IMPORT_MAX_BYTES } from '../src/types/markdown-transfer.ts';

test('UTF-8 正文完整回读，支持 BOM、大写扩展名与空 MIME，不解析元数据', async () => {
  const source =
    '---\ntitle: 文件内标题\n---\n# 中文\r\n\r\n```mermaid\ngraph TD; A-->B\n```\n![图](./图.png)\n  ';
  const file = new File(['\ufeff', source], '笔记.MD');
  assert.equal(await readMarkdownFile(file), source);
});

test('空白、错误扩展名、错误编码、二进制与读取失败均拒绝', async () => {
  await assert.rejects(readMarkdownFile(new File([' \n\t'], 'empty.md')), /不能为空/);
  await assert.rejects(readMarkdownFile(new File(['正文'], 'note.json')), /\.md/);
  await assert.rejects(
    readMarkdownFile(new File([new Uint8Array([0xff, 0xfe, 0x61, 0x00])], 'utf16.md')),
    /UTF-8/
  );
  await assert.rejects(readMarkdownFile(new File(['正文\u0000'], 'binary.md')), /二进制/);
  const unreadable = new File(['正文'], 'unreadable.md');
  unreadable.arrayBuffer = async () => {
    throw new Error('read failed');
  };
  await assert.rejects(readMarkdownFile(unreadable), /无法读取/);
});

test('不拒绝不完整 Markdown 语法，不截断或去除正文空白', async () => {
  const source = '  # 标题\n```\n未闭合代码围栏\n  ';
  assert.equal(await readMarkdownFile(new File([source], 'note.md')), source);
});

test('文件大小边界按 UTF-8 字节计算，并给 JSON 转义及元数据保留空间', async () => {
  const boundary = new File(['a'.repeat(MARKDOWN_IMPORT_MAX_BYTES)], 'boundary.md');
  assert.equal((await readMarkdownFile(boundary)).length, MARKDOWN_IMPORT_MAX_BYTES);
  await assert.rejects(
    readMarkdownFile(new File(['a'.repeat(MARKDOWN_IMPORT_MAX_BYTES + 1)], 'large.md')),
    /512 KB/
  );
  await assert.rejects(
    readMarkdownFile(new File(['中'.repeat(Math.ceil(MARKDOWN_IMPORT_MAX_BYTES / 3))], '中文.md')),
    /512 KB/
  );
  const worstCaseJson = JSON.stringify({
    content: '\u0000'.repeat(MARKDOWN_IMPORT_MAX_BYTES),
    title: '标题'.repeat(100),
    tags: Array(20).fill('签'.repeat(80))
  });
  assert.ok(new TextEncoder().encode(worstCaseJson).byteLength < 6 * 1024 * 1024);
});

test('下载文件名处理非法字符、保留中文并避免重复扩展名', () => {
  assert.equal(getMarkdownFileName('学习笔记'), '学习笔记.md');
  assert.equal(getMarkdownFileName('笔记.MD'), '笔记.md');
  assert.equal(getMarkdownFileName('  a/b:c?  '), 'a-b-c-.md');
  assert.equal(getMarkdownFileName('...'), '未命名文档.md');
  assert.equal(getMarkdownFileName('CON'), '文档-CON.md');
});

test('下载仅输出原始正文快照，并清理临时链接和 URL', async (context) => {
  const content = '# 当前未保存正文\n\n[链接](https://example.com)\n';
  let blob;
  let clicked = false;
  let removed = false;
  let appended = false;
  let revoked;
  const link = {
    click() {
      clicked = true;
    },
    remove() {
      removed = true;
    }
  };
  context.mock.method(URL, 'createObjectURL', (value) => {
    blob = value;
    return 'blob:markdown';
  });
  context.mock.method(URL, 'revokeObjectURL', (value) => {
    revoked = value;
  });
  context.mock.method(globalThis, 'setTimeout', (callback) => {
    callback();
    return 0;
  });
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: {
      createElement: () => link,
      body: {
        appendChild() {
          appended = true;
        }
      }
    }
  });
  try {
    downloadMarkdownFile(content, '分享');
    assert.equal(await blob.text(), content);
    assert.equal(blob.type, 'text/markdown;charset=utf-8');
    assert.equal(link.download, '分享.md');
    assert.equal(link.href, 'blob:markdown');
    assert.ok(clicked && removed && appended);
    assert.equal(revoked, 'blob:markdown');
    assert.throws(() => downloadMarkdownFile(' \n', '空正文'), /正文为空/);
  } finally {
    if (descriptor) Object.defineProperty(globalThis, 'document', descriptor);
    else delete globalThis.document;
  }
});
