import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  bindMarkdownFileDrop,
  getDroppedMarkdownFile,
  hasFilePayload
} from '../src/utils/markdown-file-drop.ts';
import { readMarkdownFile } from '../src/utils/markdown-transfer.ts';

const file = new File(['# 正文'], 'note.md');
function transfer(files = [], items = [], types = ['Files']) {
  return { files, items, types, dropEffect: 'none' };
}
function drag(type, dataTransfer, relatedTarget = null) {
  const event = new Event(type, { cancelable: true, bubbles: true });
  Object.assign(event, { dataTransfer, relatedTarget });
  return event;
}
function harness() {
  const pane = new EventTarget();
  const child = {};
  pane.contains = (node) => node === child;
  const ownerWindow = new EventTarget();
  const state = { available: true, visible: true, hover: [], files: [], errors: [] };
  const cleanup = bindMarkdownFileDrop(pane, ownerWindow, {
    canImport: () => state.available,
    isVisible: () => state.visible,
    onHoverChange: (value) => state.hover.push(value),
    onFile: (value) => {
      state.files.push(value);
      if (state.lockOnImport) state.available = false;
    },
    onReject: (message, busy) => state.errors.push({ message, busy })
  });
  return { pane, child, ownerWindow, state, cleanup };
}

test('保护模式识别 Files 和 file item，普通文本/链接完全保留原事件', () => {
  assert.ok(hasFilePayload(transfer()));
  assert.ok(hasFilePayload(transfer([], [{ kind: 'file' }], [])));
  assert.ok(hasFilePayload(transfer([file], [], [])));
  assert.equal(hasFilePayload(null), false);
  const h = harness();
  for (const types of [['text/plain'], ['text/uri-list']]) {
    const payload = transfer([], [{ kind: 'string' }], types);
    assert.equal(hasFilePayload(payload), false);
    for (const type of ['dragenter', 'dragover', 'drop']) {
      const event = drag(type, payload);
      h.pane.dispatchEvent(event);
      h.ownerWindow.dispatchEvent(event);
      assert.equal(event.defaultPrevented, false);
      assert.equal(event.cancelBubble, false);
    }
  }
  assert.deepEqual(h.state.hover, []);
  assert.deepEqual(h.state.files, []);
  h.cleanup();
});

test('只在 drop 取文件，完整文件复用 Markdown 读取校验，重复同一事件仅导入一次', async () => {
  const h = harness();
  let reads = 0;
  const payload = transfer(
    [],
    [
      {
        kind: 'file',
        getAsFile: () => {
          reads++;
          return file;
        }
      }
    ]
  );
  for (const type of ['dragenter', 'dragover', 'dragover'])
    h.pane.dispatchEvent(drag(type, payload));
  assert.equal(reads, 0);
  assert.equal(payload.dropEffect, 'copy');
  assert.deepEqual(h.state.hover, [true]);
  const event = drag('drop', payload);
  h.pane.dispatchEvent(event);
  h.pane.dispatchEvent(event);
  assert.ok(event.defaultPrevented);
  assert.equal(reads, 1);
  assert.deepEqual(h.state.files, [file]);
  assert.equal(await readMarkdownFile(h.state.files[0]), '# 正文');
  assert.deepEqual(h.state.hover, [true, false]);
  h.cleanup();
});

test('单文件、混合多文件、目录和无法读取载荷按整次规则处理，不遍历目录', () => {
  assert.equal(getDroppedMarkdownFile(transfer([file])), file);
  const second = new File(['{}'], 'other.json');
  assert.throws(() => getDroppedMarkdownFile(transfer([file, second])), /一次只能/);
  assert.throws(
    () => getDroppedMarkdownFile(transfer([], [{ kind: 'file' }, { kind: 'file' }])),
    /一次只能/
  );
  let traversed = false;
  const entry = {
    isDirectory: true,
    createReader: () => {
      traversed = true;
      throw new Error();
    }
  };
  const h = harness();
  h.pane.dispatchEvent(
    drag('drop', transfer([], [{ kind: 'file', webkitGetAsEntry: () => entry }]))
  );
  assert.equal(traversed, false);
  assert.match(h.state.errors[0].message, /文件夹/);
  assert.deepEqual(h.state.files, []);
  assert.throws(() => getDroppedMarkdownFile(transfer()), /无法读取/);
  h.cleanup();
});

test('源码区 capture 阻止文件继续落入 Monaco，区外只防导航而不抢其他接收控件', () => {
  const h = harness();
  let sourceStopped = 0;
  const inside = drag('drop', transfer([file]));
  inside.stopPropagation = () => sourceStopped++;
  h.pane.dispatchEvent(inside);
  assert.equal(sourceStopped, 1);
  for (const type of ['dragover', 'drop']) {
    const outside = drag(type, transfer([file]));
    let stopped = false;
    outside.stopPropagation = () => {
      stopped = true;
    };
    let otherReceiver = false;
    h.ownerWindow.addEventListener(
      type,
      () => {
        otherReceiver = true;
      },
      { once: true }
    );
    h.ownerWindow.dispatchEvent(outside);
    assert.ok(outside.defaultPrevented);
    assert.equal(stopped, false);
    assert.ok(otherReceiver);
  }
  assert.equal(h.state.files.length, 1);
  h.cleanup();
  const afterUnmount = drag('drop', transfer([file]));
  h.ownerWindow.dispatchEvent(afterUnmount);
  assert.equal(afterUnmount.defaultPrevented, false);
});

test('嵌套元素移动不闪烁，移出、取消、失焦、区外释放及清理均撤销悬停', () => {
  const h = harness();
  h.pane.dispatchEvent(drag('dragenter', transfer()));
  h.pane.dispatchEvent(drag('dragleave', transfer(), h.child));
  h.pane.dispatchEvent(drag('dragenter', transfer()));
  assert.deepEqual(h.state.hover, [true]);
  const escape = new Event('keydown');
  Object.assign(escape, { key: 'Escape' });
  for (const event of [
    drag('dragleave', transfer()),
    new Event('dragend'),
    new Event('blur'),
    drag('drop', transfer([file])),
    escape
  ]) {
    h.ownerWindow.dispatchEvent(event);
    assert.equal(h.state.hover.at(-1), false);
    h.pane.dispatchEvent(drag('dragenter', transfer()));
  }
  h.cleanup();
  assert.equal(h.state.hover.at(-1), false);
});

test('区外原生文件输入与显式接收控件保留默认行为，不导入正文', () => {
  const h = harness();
  // EventTarget 模拟浏览器事件目标；窗口捕获使用目标的 closest 判断合法接收区。
  h.ownerWindow.closest = (selector) => {
    assert.equal(selector, 'input[type="file"]:not(:disabled), [data-file-drop-receiver]');
    return {};
  };
  for (const type of ['dragover', 'drop']) {
    const event = drag(type, transfer([file]));
    h.ownerWindow.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  }
  assert.deepEqual(h.state.files, []);
  h.cleanup();
});

test('子节点先 enter 后 leave 且 relatedTarget=null 时，通过落点保持悬停稳定', () => {
  const h = harness();
  let hit = h.child;
  h.ownerWindow.document = { elementFromPoint: () => hit };
  h.pane.dispatchEvent(drag('dragenter', transfer()));
  h.pane.dispatchEvent(drag('dragenter', transfer()));
  h.pane.dispatchEvent(drag('dragleave', transfer()));
  h.ownerWindow.dispatchEvent(drag('dragleave', transfer()));
  assert.deepEqual(h.state.hover, [true]);
  hit = null;
  h.ownerWindow.dispatchEvent(drag('dragleave', transfer()));
  assert.deepEqual(h.state.hover, [true, false]);
  h.cleanup();
});

test('保存/导入/确认等同步资格变化即时拒绝，不排队；忙碌 drop 仅提示一次，恢复后可导入', () => {
  const h = harness();
  h.pane.dispatchEvent(drag('dragenter', transfer()));
  h.state.available = false;
  const over = drag('dragover', transfer());
  h.pane.dispatchEvent(over);
  assert.equal(over.dataTransfer.dropEffect, 'none');
  assert.deepEqual(h.state.hover, [true, false]);
  const event = drag('drop', transfer([file]));
  h.pane.dispatchEvent(event);
  h.pane.dispatchEvent(event);
  assert.equal(h.state.errors.length, 1);
  assert.equal(h.state.errors[0].busy, true);
  assert.equal(h.state.files.length, 0);
  h.state.available = true;
  h.state.lockOnImport = true;
  h.pane.dispatchEvent(drag('drop', transfer([file])));
  assert.equal(h.state.files.length, 1);
  // 不同的第二次 drop 也必须读取同步锁，不能等 React 更新禁用状态。
  h.pane.dispatchEvent(drag('drop', transfer([file])));
  assert.equal(h.state.files.length, 1);
  assert.equal(h.state.errors.length, 2);
  h.state.visible = false;
  h.pane.dispatchEvent(drag('drop', transfer([file])));
  assert.equal(h.state.files.length, 1);
  h.cleanup();
});
