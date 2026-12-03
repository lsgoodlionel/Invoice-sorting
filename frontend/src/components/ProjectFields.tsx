import { Autocomplete, Text } from '@mantine/core';
import { usePolicies, useProjects } from '../api/hooks/settings';

import { useProjectNames } from '../api/hooks/projectNames';

export type ProjectDraft = { name: string; region: string };

export function ProjectFields({ draft, patch, legacy = false }: { legacy?: boolean; draft: ProjectDraft; patch: (values: Partial<ProjectDraft>) => void }) {
  const { data: policies = [] } = usePolicies();
  const { data: projects = [] } = useProjects();
  const { data: library = [] } = useProjectNames();
  const suggested = library.filter((r) => r.enabled).flatMap((r) => [r.name, ...r.suggestions]);
  const names = [...new Set([...projects.map((project) => project.name), ...suggested])];
  const regions = [...new Set(policies.filter((p) => p.active && p.region).map((p) => p.region))];
  return <>
    <Autocomplete label="名称" required data-autofocus maxLength={100} data={names} value={draft.name} onChange={(name) => patch({ name })} description="可选择常见项目类别，也可输入任务书上的完整课题" />
    <Autocomplete label="立项地区" placeholder="选择或输入省、市名称" required={!legacy} description={legacy ? "历史项目可暂不补地区，继续使用原关联。" : undefined} maxLength={30} data={regions} value={draft.region} onChange={(region) => patch({ region })} />
    <Text size="xs" c="dimmed">名称建议来自当前账套的项目名称库和已有课题。实际名称请以立项文件为准。名称请注明资助计划，单位项目请写明单位全称和类型。仅地区命中时只作建议，不参与自动审核。</Text>
  </>;
}
