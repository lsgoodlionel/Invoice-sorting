import { AdjustmentHistory } from './Adjustments';
import { Accordion, Badge, Button, Group, Stack, Table, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { useState } from 'react';
import { useCategories, useChecklistRules, useRemoveRule } from '../../api/hooks/settings';
import type { ChecklistRule } from '../../api/types';
import { describeCondition } from '../../lib/rules';
import { ATTACHMENT_KIND_LABELS } from '../../lib/status';
import { RuleModal } from './RuleModal';

/** readOnly：非管理员只读，隐藏新增、编辑与删除。 */
export function RuleManager({ readOnly = false }: { readOnly?: boolean }) {
  const { data: rules = [] } = useChecklistRules();
  const { data: categories = [] } = useCategories();
  const remove = useRemoveRule();
  const [editing, setEditing] = useState<ChecklistRule | 'new' | null>(null);
  const grouped = [...new Set(rules.map((rule) => rule.category_id))].sort((a, b) => String(a ?? '').localeCompare(String(b ?? ''))).map((id) => ({ id, types: [...new Set(rules.filter((rule) => rule.category_id === id).map((rule) => rule.attachment_kind))] }));
  const categoryName = (id: number | null) => (id === null ? '通用' : (categories.find((c) => c.id === id)?.name ?? `#${id}`));
  const confirmRemove = (rule: ChecklistRule) =>
    modals.openConfirmModal({
      title: '删除规则',
      children: <Text size="sm">删除后相关记录的凭证清单会重新计算。</Text>,
      labels: { confirm: '删除', cancel: '取消' },
      confirmProps: { color: 'red' },
      onConfirm: () => remove.mutate(rule.id),
    });
  return (
    <Stack gap="xs">
      <Group justify="space-between">
        <Text size="xs" c="dimmed">规则只做提醒，以学校现行规定为准。</Text>
        <AdjustmentHistory kind="rule" admin={!readOnly} /><Button size="xs" variant="outline" onClick={() => setEditing('new')}>{readOnly ? '申请新增规则' : '新增规则'}</Button>
      </Group>
      <Accordion variant="separated" multiple>
      {grouped.map((group) => <Accordion.Item key={group.id ?? 'general'} value={String(group.id ?? 'general')}>
        <Accordion.Control>{categoryName(group.id)} · {rules.filter((rule) => rule.category_id === group.id).length} 条</Accordion.Control>
        <Accordion.Panel><Accordion variant="contained" multiple>
        {group.types.map((kind) => <Accordion.Item key={kind} value={kind}>
          <Accordion.Control>{ATTACHMENT_KIND_LABELS[kind]} · {rules.filter((rule) => rule.category_id === group.id && rule.attachment_kind === kind).length} 条</Accordion.Control>
          <Accordion.Panel><div className="table-scroll">
        <Table className="ledger-table" miw={720}>
          <Table.Thead><Table.Tr><Table.Th>分类</Table.Th><Table.Th>附件类型</Table.Th><Table.Th>级别</Table.Th><Table.Th>条件</Table.Th><Table.Th>提示</Table.Th><Table.Th /></Table.Tr></Table.Thead>
          <Table.Tbody>
            {rules.filter((rule) => rule.category_id === group.id && rule.attachment_kind === kind).map((rule) => (
              <Table.Tr key={rule.id}>
                <Table.Td>{categoryName(rule.category_id)}</Table.Td>
                <Table.Td>{ATTACHMENT_KIND_LABELS[rule.attachment_kind]}</Table.Td>
                <Table.Td><Badge size="sm" variant={rule.level === 'required' ? 'light' : 'outline'} color={rule.level === 'required' ? 'ink' : 'gray'}>{rule.level === 'required' ? '必需' : '建议'}</Badge></Table.Td>
                <Table.Td><Text size="xs" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{describeCondition(rule.condition)}</Text></Table.Td>
                <Table.Td><Text size="xs" c="dimmed" style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>{rule.hint}</Text></Table.Td>
                <Table.Td>
                  <Group gap={4} justify="flex-end" wrap="nowrap">
                      <Button size="compact-xs" variant="subtle" onClick={() => setEditing(rule)}>{readOnly ? '申请调整' : '编辑'}</Button>
                      {!readOnly && <Button size="compact-xs" variant="subtle" color="red" onClick={() => confirmRemove(rule)}>删除</Button>}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </div></Accordion.Panel></Accordion.Item>)}
        </Accordion></Accordion.Panel></Accordion.Item>)}
      </Accordion>
      <RuleModal apply={readOnly} editing={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}
