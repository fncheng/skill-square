import { useParams } from 'react-router-dom';
import { KnowledgeEditor } from '@/components/markdown/KnowledgeEditor';

export function SolutionEditor() {
  const { id } = useParams<{ id: string }>();
  return <KnowledgeEditor key={id ?? 'new'} resource="solutions" id={id} />;
}
