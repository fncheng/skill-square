import type { NotePayload } from './domain';

export type DraftResource = 'notes' | 'solutions';

/** 笔记与解决方案的完整编辑输入，保留尚未规范化的标签文本。 */
export interface EditorInput {
  form: NotePayload;
  tagsText: string;
}

export interface EditorDraft {
  schemaVersion: 1;
  owner: 'admin';
  resourceType: DraftResource;
  resourceId: string;
  input: EditorInput;
  baseline: EditorInput;
  baseUpdatedAt?: string;
  savedAt: number;
}
