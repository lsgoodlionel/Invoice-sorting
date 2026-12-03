import { Alert, Button, Group, Modal, Stack, Text, Textarea } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { notifications } from '@mantine/notifications';
import { useCurrentUser } from '../auth/CurrentUserContext';
import { useState } from 'react';
import { api } from '../../api/client';
import { useCategories } from '../../api/hooks/settings';
import { invalidateWorkflow } from '../../api/hooks/invalidate';
import { queryKeys } from '../../api/hooks/keys';
import type { CategoryInput, ChecklistRuleInput } from '../../api/types';
import { describeCondition } from '../../lib/rules';
import { ATTACHMENT_KIND_LABELS } from '../../lib/status';

type Kind = 'category' | 'rule';
type Proposal = CategoryInput | ChecklistRuleInput;
interface Entry {
  id: number; target_id: number | null; status: 'pending' | 'approved' | 'rejected';
  before: Proposal | null; proposed: Proposal; reason: string; applicant: string;
  reviewer: string | null; decision_note: string | null; created_at: string; decided_at: string | null;
}

export function useApplyAdjustment(kind: Kind) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { id: number | null; input: Proposal; reason: string }) =>
      api.post(`/adjustments/${kind}`, { target_id: body.id, proposed: body.input, reason: body.reason }),
    onSuccess: () => { notifications.show({ message: '申请已提交，可在我的调整申请中查看进度' }); return client.invalidateQueries({ queryKey: ['adjustments', kind] }); },
  });
}

function explain(data: Proposal, categoryName: (id: number | null) => string) {
  if ('name' in data) return `${data.name} · 颜色 ${data.color} · 关键词 ${data.keywords?.join('、') || '无'} · 办理路径 ${data.route_hint || '未填写'} · ${data.requires_lab_platform ? '需要' : '无需'}平台申请`;
  return `${categoryName(data.category_id)} · ${ATTACHMENT_KIND_LABELS[data.attachment_kind]} · ${data.level === 'required' ? '必需' : '建议'} · ${describeCondition(data.condition)} · ${data.hint || '无提示'}`;
}

export function AdjustmentHistory({ kind, admin }: { kind: Kind; admin: boolean }) {
  const { user } = useCurrentUser();
  const [opened, setOpened] = useState(false);
  const [notes, setNotes] = useState<Record<number, string>>({});
  const client = useQueryClient();
  const { data: categories = [] } = useCategories();
  const name = (id: number | null) => id === null ? '通用' : categories.find(c => c.id === id)?.name ?? `分类 #${id}`;
  const history = useQuery({ queryKey: ['adjustments', kind, user?.id ?? null, admin], queryFn: () => api.get<Entry[]>(`/adjustments?kind=${kind}`), enabled: opened });
  const decide = useMutation({
    mutationFn: ({ id, decision }: { id: number; decision: string }) =>
      api.post(`/adjustments/${id}/decision`, { decision, note: (notes[id] ?? '').trim() }),
    onSuccess: async () => {
      await Promise.all([client.invalidateQueries({ queryKey: ['adjustments', kind] }),
        client.invalidateQueries({ queryKey: queryKeys.categories }), client.invalidateQueries({ queryKey: queryKeys.checklistRules }), invalidateWorkflow(client)]);
    },
    onError: () => { void history.refetch(); },
  });
  const title = admin ? '审批调整申请' : '我的调整申请';
  return <><Button size="xs" variant="light" onClick={() => setOpened(true)}>{title}</Button>
    <Modal opened={opened} onClose={() => setOpened(false)} title={title} size="lg"><Stack>
      {history.isLoading && <Text>正在读取申请…</Text>}
      {(history.error || decide.error) && <Alert color="red">{(history.error ?? decide.error)?.message}</Alert>}
      {history.data?.length === 0 && <Text>暂无申请</Text>}
      {history.data?.map(row => <Stack gap="xs" key={row.id}>
        <Text fw={600}>#{row.id} · {row.before ? '修改' : '新增'} · {{ pending: '待审批', approved: '已批准', rejected: '已驳回' }[row.status]}</Text>
        <Text size="sm">{row.applicant} · {new Date(row.created_at).toLocaleString()} · {row.reason}</Text>
        {row.before && <Text size="sm">原配置　{explain(row.before, name)}</Text>}
        <Text size="sm">申请配置　{explain(row.proposed, name)}</Text>
        {row.reviewer && <Text size="sm">审批人　{row.reviewer} · {row.decided_at && new Date(row.decided_at).toLocaleString()} · {row.decision_note || '无附言'}</Text>}
        {admin && row.status === 'pending' && <>
          <Textarea label="审批意见（驳回时必填）" maxLength={500} value={notes[row.id] ?? ''} onChange={e => setNotes({ ...notes, [row.id]: e.currentTarget.value })} />
          <Group><Button disabled={decide.isPending} onClick={() => decide.mutate({ id: row.id, decision: 'approve' })}>批准并生效</Button>
            <Button variant="outline" disabled={decide.isPending || !notes[row.id]?.trim()} onClick={() => decide.mutate({ id: row.id, decision: 'reject' })}>驳回</Button></Group>
        </>}
      </Stack>)}
    </Stack></Modal></>;
}
