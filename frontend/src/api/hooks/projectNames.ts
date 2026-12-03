import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../client';
import { invalidateWorkflow } from './invalidate';
import { queryKeys } from './keys';

export const projectCategories = {
  national: '国家', ministry: '部委', provincial: '省级', local: '地方',
  enterprise: '企业', other_vertical: '其他纵向', other_horizontal: '其他横向',
} as const;
export type ProjectCategory = keyof typeof projectCategories;

export interface NameRule {
  category: ProjectCategory;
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
    mutationFn: ({ id, ...body }: Omit<NameRule, 'id' | 'category'> & { id?: number; category?: ProjectCategory }) =>
      id ? api.put<NameRule>(`${path}/${id}`, body) : api.post<NameRule>(path, body),
    onSuccess: () => Promise.all([
      client.invalidateQueries({ queryKey: key }),
      client.invalidateQueries({ queryKey: queryKeys.projects }),
      invalidateWorkflow(client),
    ]),
  });
}
