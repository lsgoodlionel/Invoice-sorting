import { Autocomplete, Text } from '@mantine/core';
import { usePolicies, useProjects } from '../api/hooks/settings';

export type ProjectDraft = { name: string; region: string };

export function ProjectFields({ draft, patch, legacy = false }: { legacy?: boolean; draft: ProjectDraft; patch: (values: Partial<ProjectDraft>) => void }) {
  const { data: policies = [] } = usePolicies();
  const { data: projects = [] } = useProjects();
  const suggested = [
    '国家自然科学基金面上项目', '国家自然科学基金青年科学基金项目（A类）',
    '国家自然科学基金青年科学基金项目（B类）', '国家自然科学基金青年科学基金项目（C类）',
    '国家自然科学基金重点项目', '国家自然科学基金地区科学基金项目',
    '国家自然科学基金联合基金项目', '国家自然科学基金重大研究计划项目',
    '国家重点研发计划重点专项', '国家社会科学基金重点项目',
    '国家社会科学基金一般项目', '国家社会科学基金青年项目',
  ];
  const names = [...new Set([...projects.map((project) => project.name), ...suggested])];
  const regions = [...new Set(policies.filter((p) => p.active && p.region).map((p) => p.region))];
  return <>
    <Autocomplete label="名称" required data-autofocus maxLength={100} data={names} value={draft.name} onChange={(name) => patch({ name })} description="可选择常见项目类别，也可输入任务书上的完整课题" />
    <Autocomplete label="立项地区" placeholder="选择或输入省、市名称" required={!legacy} description={legacy ? "历史项目可暂不补地区，继续使用原关联。" : undefined} maxLength={30} data={regions} value={draft.region} onChange={(region) => patch({ region })} />
    <Text size="xs" c="dimmed">常见项目类别参考国家自然科学基金委、科技部和全国哲学社会科学工作办公室公开目录。实际名称请以立项文件为准。名称请注明资助计划，单位项目请写明单位全称和类型。仅地区命中时只作建议，不参与自动审核。</Text>
  </>;
}
