import { Alert, Button, Checkbox, Group, Modal, NativeSelect, Stack, Text, Textarea, TextInput, Title, Table } from '@mantine/core';
import { ExpansionControls } from './ExpansionControls';
import { LibraryToggle } from './LibraryToggle';
import { Fragment, useState } from 'react';
import { projectCategories, type ProjectCategory, useProjectNames, useSaveProjectName, type NameRule } from '../../api/hooks/projectNames';

const categories = (Object.keys(projectCategories) as ProjectCategory[]).map((value) => ({
  value, label: projectCategories[value],
}));
const blank = { category: '' as ProjectCategory | '', name: '', aliases: '', suggestions: '', title_terms: '', region: '', enabled: true };
const terms = (s: string) => [...new Set(s.split(/[,，、\n]/).map((v) => v.trim()).filter(Boolean))];
const lists = [
  ['aliases', '项目别名'], ['suggestions', '建议项目名称'], ['title_terms', '制度标题关键词'],
] as const;

export function ProjectNameLibrary({ readOnly }: { readOnly: boolean }) {
  const { data: rows = [], error, isLoading } = useProjectNames();
  const save = useSaveProjectName();
  const [expanded, setExpanded] = useState<number[]>([]);
  const [collapsed, setCollapsed] = useState<ProjectCategory[]>([]);
  const [query, setQuery] = useState('');
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [draft, setDraft] = useState(blank);
  const open = (r?: NameRule) => {
    save.reset();
    setDraft(r ? { ...r, aliases: r.aliases.join('\n'), suggestions: r.suggestions.join('\n'), title_terms: r.title_terms.join('\n') } : blank);
    setEditing(r?.id ?? 'new');
  };
  const filtered = rows.filter((r) =>
    [projectCategories[r.category], r.name, ...r.suggestions, ...r.aliases, ...r.title_terms, r.region].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const groups = categories.map(({ value, label }) => ({
    value, label, items: filtered.filter((r) => (r.category || 'other_vertical') === value),
  })).filter((g) => g.items.length);
  const setAll = (open: boolean) => {
    setCollapsed(open ? [] : categories.map((c) => c.value));
    setExpanded(open ? rows.map((r) => r.id) : []);
  };
  return <Stack>
    <Title order={3}>项目名称库与自动关联条件</Title>
    <Text size="sm">按主要资助来源分类。政府项目按主管层级分为国家、部委、省级（含直辖市本级）和地方（地市、区县）。企业委托归企业，其余按纵向资助或横向合作归类。分类仅用于查找，不影响制度匹配。</Text>
    <Text size="sm">项目名称包含类别名称、任一别名或建议名称，且制度标题包含任一关键词时，按立项地区匹配。命中多个类别时请人工确认。单位制度还须命中发布单位。</Text>
    <Group align="end"><TextInput label="查询名称或条件" value={query} onChange={(e) => { setQuery(e.currentTarget.value); setCollapsed([]); }} />
      {!readOnly && <Button onClick={() => open()}>新增名称类别</Button>}</Group>
    {filtered.length > 0 && <ExpansionControls scope="全部项目分类和名称详情" onChange={setAll} />}
    {error && <Alert color="red">项目名称库加载失败，请重试。</Alert>}
    {isLoading && <Text>正在加载名称库…</Text>}
    {!error && !isLoading && !filtered.length && <Text>无匹配类别</Text>}
    {filtered.length > 0 && (
      <Table aria-label="项目名称库" verticalSpacing={3} horizontalSpacing="xs"
        style={{ tableLayout: 'fixed', overflowWrap: 'anywhere' }}>
        <Table.Thead><Table.Tr>
          <Table.Th>名称类别</Table.Th>
          <Table.Th w="28%">限定立项地区</Table.Th>
          <Table.Th w={64}>状态</Table.Th>
        </Table.Tr></Table.Thead>
        <Table.Tbody>
          {groups.map(({ value, label, items }) => {
            const closed = collapsed.includes(value);
            return <Fragment key={value}>
              <Table.Tr>
                <Table.Th colSpan={3} bg="var(--paper-bg)">
                  <LibraryToggle label={`${label} · ${items.length} 项`} expanded={!closed}
                    onToggle={() => setCollapsed(closed ? collapsed.filter((c) => c !== value) : [...collapsed, value])} />
                </Table.Th>
              </Table.Tr>
              {!closed && items.map((r) => {
                const visible = expanded.includes(r.id);
                return <Fragment key={r.id}>
                  <Table.Tr>
                    <Table.Td pl={24}>
                      <LibraryToggle label={r.name} expanded={visible} onToggle={() =>
                        setExpanded(visible ? expanded.filter(id => id !== r.id) : [...expanded, r.id])} />
                    </Table.Td>
                    <Table.Td>{r.region || '不限'}</Table.Td>
                    <Table.Td>{r.enabled ? '启用' : '停用'}</Table.Td>
                  </Table.Tr>
                  {visible && <Table.Tr><Table.Td colSpan={3}>
                    <Stack gap={3} pl={22} py={4} align="flex-start">
                      {lists.map(([key, label]) => <Text size="sm" key={key}>{label}　{r[key].join('、') || '无'}</Text>)}
                      {!readOnly && <Button size="xs" variant="light" onClick={() => open(r)}>编辑{r.name}</Button>}
                    </Stack>
                  </Table.Td></Table.Tr>}
                </Fragment>;
              })}
            </Fragment>;
          })}
        </Table.Tbody>
      </Table>
    )}
    <Modal opened={editing !== null} onClose={() => setEditing(null)} title="维护项目名称类别">
      <Stack>
        <NativeSelect label="项目分类" data={[{ value: '', label: '按名称和地区自动推断', disabled: editing !== 'new' }, ...categories]}
          value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.currentTarget.value as ProjectCategory | '' })} />
        <TextInput label="类别名称" required maxLength={100} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.currentTarget.value })} />
        <TextInput label="限定立项地区" placeholder="留空表示不限" maxLength={30} value={draft.region} onChange={(e) => setDraft({ ...draft, region: e.currentTarget.value })} />
        {lists.map(([key, label]) => <Textarea key={key} label={label} required={key === 'title_terms'} description="多个值用换行或逗号分隔"
          value={draft[key]} onChange={(e) => setDraft({ ...draft, [key]: e.currentTarget.value })} />)}
        <Checkbox label="启用此类别" checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.currentTarget.checked })} />
        {save.error && <Alert color="red">{save.error.message}</Alert>}
        <Button loading={save.isPending} disabled={!draft.name.trim() || !terms(draft.title_terms).length} onClick={() =>
          save.mutate({ ...draft, category: draft.category || undefined, id: typeof editing === 'number' ? editing : undefined, aliases: terms(draft.aliases),
            suggestions: terms(draft.suggestions), title_terms: terms(draft.title_terms) }, { onSuccess: () => setEditing(null) })}>保存名称条件</Button>
      </Stack>
    </Modal>
  </Stack>;
}
