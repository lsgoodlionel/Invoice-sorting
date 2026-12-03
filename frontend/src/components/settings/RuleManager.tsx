import { ExpansionControls } from './ExpansionControls';
import { AdjustmentHistory } from './Adjustments';
import { Badge, Button, Group, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { modals } from '@mantine/modals';
import { Fragment, useState } from 'react';
import { useCategories, useChecklistRules, useRemoveRule } from '../../api/hooks/settings';
import type { ChecklistRule } from '../../api/types';
import { describeCondition } from '../../lib/rules';
import { ATTACHMENT_KIND_LABELS } from '../../lib/status';
import { RuleModal } from './RuleModal';

function groupRules(rules: ChecklistRule[]) {
  const groups = new Map<ChecklistRule['category_id'], Map<ChecklistRule['attachment_kind'], ChecklistRule[]>>();
  for (const rule of rules) {
    const types = groups.get(rule.category_id) ?? new Map<ChecklistRule['attachment_kind'], ChecklistRule[]>();
    groups.set(rule.category_id, types);
    const rows = types.get(rule.attachment_kind) ?? [];
    rows.push(rule);
    types.set(rule.attachment_kind, rows);
  }
  return [...groups].sort(([a], [b]) => (a ?? -1) - (b ?? -1));
}

function GroupRow({ label, parent, count, open, toggle }: {
  label: string; parent?: string; count: number; open: boolean; toggle: () => void;
}) {
  return (
    <Table.Tr>
      <Table.Th colSpan={5} p={0} bg={parent ? undefined : 'var(--paper-bg)'}>
        <UnstyledButton w="100%" px="xs" mih={28} onClick={toggle} aria-expanded={open}
          aria-label={parent ? `${parent} · ${label}` : label}>
          <Group gap={6} wrap="nowrap">
            <Text component="span" aria-hidden fz={18} w={20} ta="center" c="var(--mantine-primary-color-filled)" style={{ flexShrink: 0 }}>{open ? '−' : '+'}</Text>
            <Text component="span" ml={parent ? 16 : 0} size="sm" fw={parent ? 500 : 700}>{label}</Text>
            <Text component="span" size="xs" c="dimmed">{count} 条</Text>
          </Group>
        </UnstyledButton>
      </Table.Th>
    </Table.Tr>
  );
}

export function RuleManager({ readOnly = false }: { readOnly?: boolean }) {
  const { data: rules = [] } = useChecklistRules();
  const { data: categories = [] } = useCategories();
  const remove = useRemoveRule();
  const [editing, setEditing] = useState<ChecklistRule | 'new' | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const groups = groupRules(rules);
  const setAll = (open: boolean) => {
    const keys = new Set<string>();
    if (open) {
      for (const [id, types] of groups) {
        const category = String(id ?? 'general');
        keys.add(category);
        for (const kind of types.keys()) keys.add(`${category}:${kind}`);
      }
    }
    setExpanded(keys);
  };
  const toggle = (key: string) => setExpanded((current) => {
    const next = new Set(current);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  });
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
      <ExpansionControls scope="全部分类与凭证类型" onChange={setAll} />
      <div className="table-scroll">
        <Table className="ledger-table" aria-label="凭证清单规则" miw={540} verticalSpacing={3} horizontalSpacing="xs" layout="fixed">
          <Table.Thead>
            <Table.Tr>
              <Table.Th w={100}>分类 / 类型</Table.Th>
              <Table.Th w={56}>级别</Table.Th>
              <Table.Th w="30%">条件</Table.Th>
              <Table.Th>提示</Table.Th>
              <Table.Th w={readOnly ? 84 : 110} ta="right">操作</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {groups.map(([id, types]) => {
              const category = categoryName(id);
              const key = String(id ?? 'general');
              const count = [...types.values()].reduce((sum, rows) => sum + rows.length, 0);
              return (
                <Fragment key={key}>
                  <GroupRow label={category} count={count} open={expanded.has(key)} toggle={() => toggle(key)} />
                  {expanded.has(key) && [...types].map(([kind, rows]) => {
                    const typeKey = `${key}:${kind}`;
                    return (
                      <Fragment key={typeKey}>
                        <GroupRow label={ATTACHMENT_KIND_LABELS[kind]} parent={category} count={rows.length}
                          open={expanded.has(typeKey)} toggle={() => toggle(typeKey)} />
                        {expanded.has(typeKey) && rows.map((rule) => (
                          <Table.Tr key={rule.id}>
                            <Table.Td><Text size="xs" c="dimmed" pl={20}>{ATTACHMENT_KIND_LABELS[kind]}</Text></Table.Td>
                            <Table.Td><Badge size="sm" variant={rule.level === 'required' ? 'light' : 'outline'} color={rule.level === 'required' ? 'ink' : 'gray'}>{rule.level === 'required' ? '必需' : '建议'}</Badge></Table.Td>
                            <Table.Td><Text size="xs" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{describeCondition(rule.condition)}</Text></Table.Td>
                            <Table.Td><Text size="xs" c="dimmed" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{rule.hint}</Text></Table.Td>
                            <Table.Td>
                              <Group gap={4} justify="flex-end" wrap="nowrap">
                                  <Button size="compact-xs" variant="subtle" onClick={() => setEditing(rule)}>{readOnly ? '申请调整' : '编辑'}</Button>
                                  {!readOnly && <Button size="compact-xs" variant="subtle" color="red" onClick={() => confirmRemove(rule)}>删除</Button>}
                              </Group>
                            </Table.Td>
                          </Table.Tr>
                        ))}
                      </Fragment>
                    );
                  })}
                </Fragment>
              );
            })}
          </Table.Tbody>
        </Table>
      </div>
      <RuleModal apply={readOnly} editing={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}
