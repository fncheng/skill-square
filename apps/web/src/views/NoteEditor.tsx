import { useParams } from 'react-router-dom';
import { KnowledgeEditor } from '@/components/markdown/KnowledgeEditor';

export function NoteEditor() {
  const { id } = useParams<{ id: string }>();
  return <KnowledgeEditor key={id ?? 'new'} resource="notes" id={id} />;
}
