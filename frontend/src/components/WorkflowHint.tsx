import { Alert, Anchor, Button, Checkbox, Group, Stack, Text } from '@mantine/core';
import { skipToken, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import type { Attachment } from '../api/types';
import { queryKeys } from '../api/hooks/keys';
import { invalidateWorkflow } from '../api/hooks/invalidate';
import { api, errorMessage } from '../api/client';
import { LibraryToggle } from './settings/LibraryToggle';
import { formatCents } from '../lib/money';

interface ReadyGroup { snapshot: string; project_id: number | null; project_name: string; count: number; amount_cents: number }
interface Overview { spent: number; unassigned: number; incomplete: number; policy_attention: number; policy_items: { id: number; label: string; project_name: string }[]; draft_batches: number; ready_groups: ReadyGroup[] }
interface Prepared { batch_id: number; export_id: number; count: number; download_url: string }

type Props =
  | { page: 'expenses'; onOpen: (id: number) => void }
  | { page: 'guide' | 'batches' };

function ExpenseTasks({ data, onOpen }: { data: Overview; onOpen?: (id: number) => void }) {
  const [expanded, setExpanded] = useState(false);
  return <>
    {data.spent > 0 && <Anchor size="sm" component={Link} to="/expenses?unbatched=true&status=spent">{data.spent} 条待补凭证</Anchor>}
    {data.incomplete > 0 && <Anchor size="sm" component={Link} to="/expenses?unbatched=true&missing=true&status=spent,invoiced,complete">{data.incomplete} 条缺材料</Anchor>}
    {data.policy_attention > 0 && <div>
      <LibraryToggle label={`${data.policy_attention} 条制度警示`} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      {expanded && <Stack gap="xs" mt="xs">
        {data.policy_items?.map((item) => {
          const label = `#${item.id} · ${item.label} · ${item.project_name}`;
          return onOpen
            ? <Anchor key={item.id} component="button" size="sm" ta="left" onClick={() => onOpen(item.id)}>{label}</Anchor>
            : <Anchor key={item.id} component={Link} size="sm" to={`/expenses?open=${item.id}`}>{label}</Anchor>;
        })}
        {data.policy_attention > 20 && <Text size="xs">显示前 20 条，处理后自动补入后续记录。</Text>}
        <Anchor component={Link} to="/settings?section=policies" size="sm">查看制度库</Anchor>
      </Stack>}
    </div>}
  </>;
}

function readyCount(data: Overview) {
  return data.ready_groups.reduce((sum, group) => sum + group.count, 0);
}

function Packing({ data, isFetching, compact }: { data: Overview; isFetching: boolean; compact: boolean }) {
  const client = useQueryClient();
  const [expanded, setExpanded] = useState(!compact);
  const [duplex, setDuplex] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const prepare = useMutation({
    mutationFn: ({ project_id, snapshot }: ReadyGroup) => api.post<Prepared>('/workflow/prepare-batch', { project_id, snapshot, duplex }),
    onSuccess: async (result) => { setPrepared(result); await invalidateWorkflow(client); },
    meta: { silent: true },
    onError: () => client.invalidateQueries({ queryKey: queryKeys.workflowOverview }),
  });

  const count = readyCount(data);
  return <Stack gap="xs">
    <Group gap="md">
      {data.draft_batches > 0 && <Anchor component={Link} size="sm" to="/batches?batch_status=draft">{data.draft_batches} 个待外发批次</Anchor>}
      {count > 0 && <div>
        <LibraryToggle label={`${count} 条可打包 · 按项目打包`} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      </div>}
      {compact && !count && !data.draft_batches && <Anchor component={Link} size="sm" to="/expenses?unbatched=true">核对未分批清单</Anchor>}
      {!compact && <Anchor component={Link} size="sm" to="/batches">查看批次</Anchor>}
    </Group>
    {expanded && count > 0 && <>
        <Text size="sm" c="dimmed">核对项目和金额后生成，外发前请复核批次。</Text>
        <Checkbox disabled={prepare.isPending} label="双面打印，按订单补空白页" checked={duplex} onChange={(e) => setDuplex(e.currentTarget.checked)} />
        {data.ready_groups.map((group) => <Group key={group.project_id ?? 'none'} justify="space-between">
          <Text size="sm">{group.project_name} · {group.count} 条 · {formatCents(group.amount_cents)}</Text>
          <Button size="xs" disabled={prepare.isPending || isFetching} loading={prepare.isPending && prepare.variables.project_id === group.project_id}
            onClick={() => prepare.mutate(group)}>生成批次与资料包</Button>
        </Group>)}
    </>}
    {prepare.isError && <Alert color="red">{errorMessage(prepare.error)}</Alert>}
    {prepared && <Alert color="green" title={`已建立批次 · ${prepared.count} 条记录`}><Group gap="xs">
        <Button size="xs" component="a" href={prepared.download_url}>下载资料包</Button>
        <Button size="xs" variant="subtle" component={Link} to={`/batches?id=${prepared.batch_id}`}>核对批次</Button>
      </Group></Alert>}
  </Stack>;
}

export function CollectHint() {
  // 待归属区负责加载和定时刷新，提示只订阅同一份附件数据。
  const { data: count } = useQuery({
    queryKey: queryKeys.unassigned,
    queryFn: skipToken,
    select: (files: Attachment[]) => files.length,
  });
  return <Group gap="md" role="region" aria-label="办理提示">
    {count ? <Anchor size="sm" href="#unassigned">{count} 份待归属</Anchor>
      : <Text size="sm" c="dimmed">上传后确认分组</Text>}
    <Anchor component={Link} size="sm" to="/expenses">核对清单</Anchor>
  </Group>;
}

export function WorkflowHint(props: Props) {
  const { data, isError, isFetching, refetch } = useQuery({
    queryKey: queryKeys.workflowOverview,
    queryFn: () => api.get<Overview>('/workflow/overview'),
    staleTime: 30_000,
    meta: { silent: true },
  });
  if (isError && !data) return <Anchor component="button" size="sm" onClick={() => void refetch()}>待办读取失败，重试</Anchor>;
  if (!data) return null;

  const guide = props.page === 'guide';
  const ready = readyCount(data);
  return <Stack gap="xs" fz="sm" aria-label="办理提示" role="region" style={{ overflowWrap: 'anywhere' }}>
    {isError && <Anchor component="button" size="sm" onClick={() => void refetch()}>待办更新失败，重新读取</Anchor>}
    {guide && <Group gap="md">
      <Anchor component={Link} size="sm" to="/collect">{data.unassigned ? `${data.unassigned} 份待归属` : '上传凭证'}</Anchor>
      <Anchor component={Link} size="sm" to="/expenses">核对清单</Anchor>
    </Group>}
    {(guide || props.page === 'expenses') && <Group gap="md" align="flex-start">
      <ExpenseTasks data={data} onOpen={props.page === 'expenses' ? props.onOpen : undefined} />
      {!guide && (ready > 0
        ? <Anchor component={Link} size="sm" to="/batches">{ready} 条可打包，前往批次</Anchor>
        : <Anchor component={Link} size="sm" to="/collect">收集凭证</Anchor>)}
    </Group>}
    {(guide || props.page === 'batches') && <Packing data={data} compact={!guide} isFetching={isFetching || isError} />}
  </Stack>;
}
