import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../client';
import { invalidateWorkflow } from './invalidate';
import { queryKeys } from './keys';

export interface NameRule {
  id: number;
  name: string;
  aliases: string[];
  suggestions: string[];
  title_terms: string[];
  region: string;
  enabled: boolean;
}
const path = '/project-name-rules';
const key = ['project-name-rules'] as const;
export const useProjectNames = () => useQuery({ queryKey: key, queryFn: () => api.get<NameRule[]>(path) });
export function useSaveProjectName() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: Omit<NameRule, 'id'> & { id?: number }) =>
      id ? api.put<NameRule>(`${path}/${id}`, body) : api.post<NameRule>(path, body),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: queryKeys.projects }),
      invalidateWorkflow(client),
    ]),
  });
}
