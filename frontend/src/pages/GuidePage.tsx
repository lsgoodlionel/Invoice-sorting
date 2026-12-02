import { Alert, Badge, Button, Card, Checkbox, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api/client';
import { formatCents } from '../lib/money';

interface ReadyGroup { project_id: number | null; project_name: string; count: number; amount_cents: number }
interface Overview { unassigned: number; incomplete: number; policy_attention: number; policy_items: { id: number; label: string; project_name: string }[]; draft_batches: number; ready_groups: ReadyGroup[] }
interface Prepared { batch_id: number; export_id: number; count: number; download_url: string }

export function GuidePage() {
  const client = useQueryClient();
  const { data, isLoading } = useQuery({ queryKey: ['workflow-overview'], queryFn: () => api.get<Overview>('/workflow/overview') });
  const [duplex, setDuplex] = useState(false);
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const prepare = useMutation({
    mutationFn: (project_id: number | null) => api.post<Prepared>('/workflow/prepare-batch', { project_id, duplex }),
    onSuccess: async (result) => { setPrepared(result); await client.invalidateQueries({ queryKey: ['workflow-overview'] }); },
  });
  const steps = [
    { title: '1 收集凭证', description: '一次拖入发票、订单和付款凭证，系统先识别并给出归组建议。只检查有提示的组。', count: data?.unassigned ?? 0, countLabel: '份待归属', to: '/collect', action: '继续收集与确认' },
    { title: '2 补全清单', description: '优先补齐必需材料；项目关联制度后，详情会提示需要人工核对的条款。', count: data?.incomplete ?? 0, countLabel: '条缺材料', to: '/expenses?missing=true', action: '查看待补材料' },
    { title: '3 核对经费规则', description: '带制度警示的清单暂不进入快捷批次；查看原文与项目期限后再处理。', count: data?.policy_attention ?? 0, countLabel: '条待核对', to: '/settings?section=policies', action: '查看制度库' },
    { title: '4 打包外送', description: '按项目汇集凭证齐全且无制度警示的记录，一次生成批次和资料包。外发前仍可在批次内复核。', count: data?.draft_batches ?? 0, countLabel: '个待外发批次', to: '/batches', action: '查看批次' },
  ];
  return <Stack gap="lg" className="page">
    <div><Title order={1} className="page-title">办理导航</Title><Text size="sm" c="dimmed">按当前数据提示下一步；上传、审核与打包进度会保留在各页面。</Text></div>
    <SimpleGrid cols={{ base: 1, md: 2 }} spacing="md">
      {steps.map((step) => <Card key={step.title} withBorder radius="md" p="lg"><Stack gap="sm">
        <Group justify="space-between"><Text fw={700}>{step.title}</Text><Badge variant="light">{isLoading ? '读取中' : `${step.count} ${step.countLabel}`}</Badge></Group>
        <Text size="sm" c="dimmed">{step.description}</Text>
        <Button component={Link} to={step.to} size="xs" variant="light" w="fit-content">{step.action}</Button>
      </Stack></Card>)}
    </SimpleGrid>
    {(data?.policy_items ?? []).length > 0 && <Card withBorder radius="md" p="lg"><Stack gap="xs">
      <Text fw={700}>待核对的经费制度提示</Text>
      {data?.policy_items.map((item) => <Button key={item.id} component={Link} to={`/expenses?open=${item.id}`} variant="subtle" size="xs" w="fit-content">#{item.id} · {item.label} · {item.project_name}</Button>)}
      {(data?.policy_attention ?? 0) > 20 && <Text size="xs" c="dimmed">这里显示前 20 条；其余可在清单中继续查看。</Text>}
    </Stack></Card>}
    <Card withBorder radius="md" p="lg"><Stack gap="sm">
      <Title order={2} size="h3">快捷生成资料包</Title>
      <Text size="sm" c="dimmed">只纳入未分批、状态为“凭证齐全”、必需材料无缺项且无制度警示的记录。按经费项目分别处理，不会自动标记外发。</Text>
      <Checkbox label="双面打印，按订单补空白页" checked={duplex} onChange={(e) => setDuplex(e.currentTarget.checked)} />
      {(data?.ready_groups ?? []).length === 0 && <Text size="sm" c="dimmed">暂无符合快捷打包条件的记录。</Text>}
      {(data?.ready_groups ?? []).map((group) => <Group key={group.project_id ?? 'none'} justify="space-between" wrap="wrap">
        <Text size="sm">{group.project_name} · {group.count} 条 · {formatCents(group.amount_cents)}</Text>
        <Button size="xs" loading={prepare.isPending} onClick={() => prepare.mutate(group.project_id)}>生成批次与资料包</Button>
      </Group>)}
      {prepared && <Alert color="green" title={`已建立批次 · ${prepared.count} 条记录`}><Group gap="xs">
        <Button size="xs" component="a" href={prepared.download_url}>下载资料包</Button>
        <Button size="xs" variant="subtle" component={Link} to={`/batches?id=${prepared.batch_id}`}>核对批次</Button>
      </Group></Alert>}
    </Stack></Card>
  </Stack>;
}
