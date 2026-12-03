import { Autocomplete, Text, TextInput } from '@mantine/core';
import { usePolicies } from '../api/hooks/settings';

export type ProjectDraft = { name: string; region: string };

export function ProjectFields({ draft, patch, legacy = false }: { legacy?: boolean; draft: ProjectDraft; patch: (values: Partial<ProjectDraft>) => void }) {
  const { data: policies = [] } = usePolicies();
  const regions = [...new Set(policies.filter((p) => p.active && p.region).map((p) => p.region))];
  return <>
    <TextInput label="名称" required data-autofocus maxLength={100} value={draft.name} onChange={(e) => patch({ name: e.currentTarget.value })} />
    <Autocomplete label="立项地区" placeholder="选择或输入省、市名称" required={!legacy} description={legacy ? "历史项目可暂不补地区，继续使用原关联。" : undefined} maxLength={30} data={regions} value={draft.region} onChange={(region) => patch({ region })} />
    <Text size="xs" c="dimmed">名称请注明资助计划，单位项目请写明单位全称和类型。仅地区命中时只作建议，不参与自动审核。</Text>
  </>;
}
