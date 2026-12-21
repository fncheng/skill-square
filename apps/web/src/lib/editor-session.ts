/** 仅注册当前已挂载的编辑器，认证切换前同步保存最新输入。 */
export interface EditorSession {
  path: string;
  flush: () => boolean;
  dirty: () => boolean;
  discard: () => void;
  download: () => void;
}

let activeEditor: EditorSession | undefined;

export function registerEditorSession(editor: EditorSession) {
  activeEditor = editor;
  return () => {
    if (activeEditor === editor) activeEditor = undefined;
  };
}

export function getEditorSession() {
  return activeEditor;
}
