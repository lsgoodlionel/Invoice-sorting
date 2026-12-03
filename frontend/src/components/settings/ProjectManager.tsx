import { ProjectFields, type ProjectDraft as ProjectInput } from '../ProjectFields';
import { Badge, Button, Group, Modal, MultiSelect, Stack, Table, Text } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useDeactivateProject, usePolicies, useProjects, useSaveProject } from '../../api/hooks/settings';
import type { Project } from '../../api/types';

const emptyInput = (): ProjectInput => ({ name: '', region: '' });

function ProjectModal({ editing, onClose }: { editing: Project | 'new' | null; onClose: () => void }) {
  const [input, setInput] = useState<ProjectInput>(emptyInput);
  const save = useSaveProject();
  const { data: policies = [] } = usePolicies();
  const [confirmed, setConfirmed] = useState<string[] | null>(null);
  const previous = editing && editing !== 'new' ? editing.policy_document_ids ?? [] : [];
  useEffect(() => {
    setConfirmed(null);
    if (editing === 'new') setInput(emptyInput());
    else if (editing) setInput({ name: editing.name, region: editing.region ?? '' });
  }, [editing]);
  const patch = (p: Partial<ProjectInput>) => setInput((current) => ({ ...current, ...p }));
  const submit = () =>
    save.mutate({ id: editing === 'new' || !editing ? null : editing.id, input: { ...(confirmed ? { policy_document_ids: confirmed.map(Number) } : {}), region: input.region.trim(), name: input.name.trim() } }, { onSuccess: onClose });
  return (
    <Modal opened={editing !== null} onClose={onClose} title={editing === 'new' ? '新增经费项目' : '编辑经费项目'}>
      <Stack gap="sm">
        <ProjectFields draft={input} patch={patch} />
        <details>
          <summary>手动确认或补充制度（可选）</summary>
          <MultiSelect label="人工确认的制度" searchable maxValues={30}
            description="确认后参与审查。修改名称或地区会保留手选制度，请同步核对。"
            data={policies.filter((p) => p.active).map((p) => ({ value: String(p.id), label: p.title }))}
            value={confirmed ?? previous.map(String)} onChange={setConfirmed} />
        </details>
        <Group justify="flex-end">
          <Button variant="subtle" onClick={onClose}>取消</Button>
          <Button variant="filled" disabled={!input.name.trim() || !input.region.trim()} loading={save.isPending} onClick={submit}>保存</Button>
        </Group>
      </Stack>
    </Modal>
  );
}

export function ProjectManager() {
  const { data = [] } = useProjects();
  const { data: policies = [] } = usePolicies();
  const deactivate = useDeactivateProject();
  const save = useSaveProject();
  const [editing, setEditing] = useState<Project | 'new' | null>(null);
  return (
    <Stack gap="xs">
      <Group justify="flex-end"><Button size="xs" variant="outline" onClick={() => setEditing('new')}>新增项目</Button></Group>
      {data.length === 0 ? (
        <Text size="sm" c="dimmed">还没有经费项目。项目可用于筛选与批次限定。</Text>
      ) : (
        <Table className="ledger-table">
          <Table.Thead><Table.Tr><Table.Th>名称</Table.Th><Table.Th>立项地区</Table.Th><Table.Th>匹配制度（待核对）</Table.Th><Table.Th>状态</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {data.map((project) => (
              <Table.Tr key={project.id}>
                <Table.Td>{project.name}</Table.Td>
                <Table.Td>{project.region || '待补充（历史关联）'}</Table.Td>
                <Table.Td>{Object.entries(project.policy_matches ?? {}).length ? Object.entries(project.policy_matches ?? {}).map(([id, kind]) =>
                  <Text size="xs" key={id}>{kind === 'region' ? '地区建议' : ['manual', 'legacy'].includes(kind) ? '人工关联' : '自动匹配'} · {policies.find((p) => p.id === Number(id))?.title ?? '制度待核对'}</Text>) : '未匹配，请核对制度库'}</Table.Td>
                <Table.Td><Badge size="sm" variant="light" color={project.active ? 'ink' : 'gray'}>{project.active ? '启用' : '停用'}</Badge></Table.Td>
                <Table.Td>
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                    <Button size="compact-xs" variant="subtle" onClick={() => setEditing(project)}>编辑</Button>
                    {project.active ? (
                      <Button size="compact-xs" variant="subtle" color="red" onClick={() => deactivate.mutate(project.id)}>停用</Button>
                    ) : (
                      <Button size="compact-xs" variant="subtle" onClick={() => save.mutate({ id: project.id, input: { name: project.name, active: true } })}>启用</Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <ProjectModal editing={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}
