import { Alert, Button, Checkbox, Stack, Text } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../../api/client';
import { invalidateWorkflow } from '../../api/hooks/invalidate';
import { queryKeys } from '../../api/hooks/keys';

interface Proposal {
  id: string; category: string; label: string; level: string;
  page: number; quote: string; exists: boolean;
}

export function PolicyProposals({ id }: { id: number }) {
  const client = useQueryClient();
  const [ids, select] = useState<string[]>([]);
  const url = `/policies/${id}/proposals`;
  const preview = useMutation({ mutationFn: () => api.get<Proposal[]>(url) });
  const confirm = useMutation({
    mutationFn: () => api.post<number>(url, { ids }),
    onSuccess: async () => {
      select([]);
      preview.reset();
      await Promise.all([client.invalidateQueries({ queryKey: queryKeys.checklistRules }), invalidateWorkflow(client)]);
    },
  });
  return <Stack gap="xs">
    <Button variant="light" loading={preview.isPending} disabled={confirm.isPending}
      onClick={() => { select([]); confirm.reset(); preview.mutate(); }}>识别分类凭证规则</Button>
    {preview.data?.length === 0 && <Text>未识别到明确要求。请使用带文字的 PDF，如“设备报销须附合同、验收单”。扫描件请先转为文字，复杂条款请手动配置。</Text>}
    {!!preview.data?.length && <>
      <Alert color="orange">请核对原文及上下文，仅勾选通用要求。确认后作为独立规则适用于本账套该分类的所有项目，不受制度日期限制。已有规则保留，必需优先。可在凭证清单规则中修改或删除。</Alert>
      <Checkbox.Group value={ids} onChange={select}>
        <Stack gap="xs">{preview.data.map(row => <Checkbox key={row.id} value={row.id}
          disabled={row.exists || confirm.isPending}
          label={`${row.category} · ${row.level === 'required' ? '必需' : '建议'} · ${row.label}${row.exists ? '（已有规则）' : ''}`}
          description={`第 ${row.page} 页 · ${row.quote}`} />)}</Stack>
      </Checkbox.Group>
      <Button disabled={!ids.length || ids.length > 500} loading={confirm.isPending} onClick={() => confirm.mutate()}>确认生效（{ids.length} 项）</Button>
      {ids.length > 500 && <Text>每次最多确认 500 项。</Text>}
    </>}
    {confirm.isSuccess && <Text>已新增 {confirm.data} 项分类凭证规则，重复项已跳过。</Text>}
    {(preview.error || confirm.error) && <Alert color="red">{(preview.error ?? confirm.error)?.message}</Alert>}
  </Stack>;
}
