import { Alert, Anchor, Button, Card, Checkbox, Group, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { queryKeys } from '../api/hooks/keys';
import { invalidateWorkflow } from '../api/hooks/invalidate';
import { api, errorMessage } from '../api/client';
import { formatCents } from '../lib/money';

interface ReadyGroup { snapshot: string; project_id: number | null; project_name: string; count: number; amount_cents: number }
interface Overview { spent: number; unassigned: number; incomplete: number; policy_attention: number; policy_items: { id: number; label: string; project_name: string }[]; draft_batches: number; ready_groups: ReadyGroup[] }
interface Prepared { batch_id: number; export_id: number; count: number; download_url: string }

export function GuidePage() {
  const client = useQueryClient();
  const { data, isError, refetch, isFetching } = useQuery({ queryKey: queryKeys.workflowOverview, queryFn: () => api.get<Overview>('/workflow/overview') });
  const [duplex, setDuplex] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const prepare = useMutation({
    mutationFn: ({ project_id, snapshot }: ReadyGroup) => api.post<Prepared>('/workflow/prepare-batch', { project_id, snapshot, duplex }),
    onSuccess: async (result) => { setPrepared(result); await invalidateWorkflow(client); },
    meta: { silent: true },
    onError: () => client.invalidateQueries({ queryKey: queryKeys.workflowOverview }),
  });

  return <Stack gap="md" className="page">
    <Title order={1} className="page-title">办理导航</Title>
    {isError && <Alert color="red" title="待办读取失败">
      <Button size="xs" onClick={() => void refetch()} loading={isFetching}>重新读取</Button>
    </Alert>}
    {!data && !isError && <Text role="status">正在读取待办…</Text>}
    {data && !isError && <>
      <Card withBorder radius="md"><Group justify="space-between">
        <Title order={2} size="h4">1 收集凭证</Title>
        <Button component={Link} to="/collect">{data.unassigned ? `${data.unassigned} 份待归属` : '上传凭证'}</Button>
      </Group></Card>
      <Card withBorder radius="md"><Stack gap="xs">
        <Group justify="space-between">
          <Title order={2} size="h4">2 核对清单</Title>
          <Group gap="xs">
            {data.spent > 0 && <Button variant="light" component={Link} to="/expenses?unbatched=true&status=spent">{data.spent} 条待补凭证</Button>}
            {data.incomplete > 0 && <Button variant="light" component={Link} to="/expenses?unbatched=true&missing=true&status=spent,invoiced,complete">{data.incomplete} 条缺材料</Button>}
            <Anchor component={Link} to="/expenses">全部清单</Anchor>
          </Group>
        </Group>
        {data.policy_attention > 0 && <details>
          <summary style={{ cursor: 'pointer' }}>{data.policy_attention} 条制度警示，展开核对</summary>
          <Stack gap="xs" mt="xs">
            {data.policy_items?.map((item) => <Anchor key={item.id} component={Link} to={`/expenses?open=${item.id}`} size="sm" style={{ overflowWrap: 'anywhere' }}>#{item.id} · {item.label} · {item.project_name}</Anchor>)}
            {data.policy_attention > 20 && <Text size="xs">显示前 20 条，处理后自动补入后续记录。</Text>}
            <Anchor component={Link} to="/settings?section=policies" size="sm">查看制度库</Anchor>
          </Stack>
        </details>}
      </Stack></Card>
      <Card withBorder radius="md"><Stack gap="sm">
        <Group justify="space-between">
          <Title order={2} size="h4">3 打包外发</Title>
          <Anchor component={Link} to="/batches">{data.draft_batches ? `${data.draft_batches} 个待外发批次` : '查看批次'}</Anchor>
        </Group>
        <Text size="sm" c="dimmed">仅打包未分批、凭证齐全、材料无缺项且无制度警示的清单。请核对批次后再标记外发。</Text>
        {data.ready_groups.length === 0 ? <Text size="sm">暂无可打包清单</Text> :
          <Checkbox disabled={prepare.isPending} label="双面打印，按订单补空白页" checked={duplex} onChange={(e) => setDuplex(e.currentTarget.checked)} />}
        {data.ready_groups.map((group) => <Group key={group.project_id ?? 'none'} justify="space-between">
          <Text size="sm">{group.project_name} · {group.count} 条 · {formatCents(group.amount_cents)}</Text>
          <Button size="xs" disabled={prepare.isPending || isFetching} loading={prepare.isPending && prepare.variables.project_id === group.project_id}
            onClick={() => prepare.mutate(group)}>生成批次与资料包</Button>
        </Group>)}
      </Stack></Card>
    </>}
    {prepare.isError && <Alert color="red">{errorMessage(prepare.error)}</Alert>}
      {prepared && <Alert color="green" title={`已建立批次 · ${prepared.count} 条记录`}><Group gap="xs">
        <Button size="xs" component="a" href={prepared.download_url}>下载资料包</Button>
        <Button size="xs" variant="subtle" component={Link} to={`/batches?id=${prepared.batch_id}`}>核对批次</Button>
      </Group></Alert>}
  </Stack>;
}
