import { Alert, Button, Divider, Drawer, Group, Loader, Stack, Text } from '@mantine/core';
import type { ReactNode } from 'react';
import { useSetChecklistState } from '../../api/hooks/attachments';
import { useExpense, useUploadExpenseAttachments } from '../../api/hooks/expenses';
import type { ExpenseDetail } from '../../api/types';
import { formatCents } from '../../lib/money';
import { ChecklistPanel } from '../ChecklistPanel';
import { AttachmentList } from './AttachmentList';
import { DangerZone } from './DangerZone';
import { ExpenseFields } from './ExpenseFields';
import { InvoiceMeta } from './InvoiceMeta';
import { RouteHint } from './RouteHint';
import { StatusSection } from './StatusSection';
import { TimelineSection } from './TimelineSection';
import { AmountComposition, LodgingBanner, TravelDateNotice, TripNotice } from './TravelInfo';

interface ExpenseDrawerProps {
  expenseId: number | null;
  onClose: () => void;
}

const DRAWER_WIDTH = 640;

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Stack gap="xs">
      <Divider label={<span className="section-label">{label}</span>} labelPosition="left" />
      {children}
    </Stack>
  );
}

function DrawerTitle({ expense }: { expense: ExpenseDetail }) {
  return (
    <Group justify="space-between" wrap="nowrap" w={DRAWER_WIDTH - 80}>
      <Text fw={600} truncate>
        {expense.merchant}
        {expense.summary && <Text span c="dimmed"> · {expense.summary}</Text>}
      </Text>
      <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
        <Text fw={700} size="lg" className="num">{formatCents(expense.amount_cents)}</Text>
        <AmountComposition amountCents={expense.amount_cents} attachments={expense.attachments} costLines={expense.trip?.cost_lines} />
      </Stack>
    </Group>
  );
}

function DrawerBody({ expense, onClose }: { expense: ExpenseDetail; onClose: () => void }) {
  const upload = useUploadExpenseAttachments(expense.id);
  const setChecklist = useSetChecklistState();
  return (
    <Stack gap="lg" pb="xl">
      <LodgingBanner attachments={expense.attachments} />
      <TravelDateNotice expense={expense} />
      <TripNotice expense={expense} />
      <StatusSection expense={expense} />
      <ExpenseFields expense={expense} />
      {expense.project_id !== null && <Section label="经费制度审核">
        {(expense.applicable_policies ?? []).length === 0 && <Text size="sm" c="dimmed">未匹配制度。请核对项目名称、立项地区和制度库。</Text>}
        {expense.applicable_policies?.map((policy) => <Stack key={policy.id} gap="xs">
          <Text size="sm" fw={600}>{policy.title} · {policy.document_no}</Text>
          <Text size="xs">{policy.match_kind === "region" ? "仅地区命中，适用待核对，不参与自动审核" : "适用范围待人工核对"}</Text>
          <Text size="xs" c="dimmed">生效 {policy.effective_on ?? '待核对'}{policy.expires_on ? ` · 有效至 ${policy.expires_on}` : ''}</Text>
          {policy.rules.map((rule, index) => <Text key={`${rule.article}-${index}`} size="sm">{rule.article} · {rule.title}：{rule.explanation}</Text>)}
          <Button size="compact-xs" variant="subtle" component="a" href={`/api/policies/${policy.id}/file`} target="_blank">查看制度原文</Button>
        </Stack>)}
        {(expense.policy_review ?? []).length === 0 ? <Text size="sm" c="dimmed">当前未发现可自动判定的制度警示；项目相关性、预算科目和单位内部规定仍需复核。</Text> :
          expense.policy_review?.map((finding, index) => <Alert key={`${finding.document_id}-${index}`} color={finding.severity === 'warning' ? 'orange' : 'gray'} title={`${finding.article} · ${finding.title}`}>
            <Text size="sm">{finding.message}</Text>
            {finding.document_id && <Button size="compact-xs" variant="subtle" component="a" href={`/api/policies/${finding.document_id}/file`} target="_blank">查看制度原文</Button>}
          </Alert>)}
      </Section>}
      <InvoiceMeta expense={expense} />
      <Section label="凭证清单">
        <ChecklistPanel
          items={expense.checklist}
          attachments={expense.attachments}
          isBusy={upload.isPending}
          onUpload={(kind, files) => upload.mutate({ files, kind })}
          onSetState={(id, state, reason) => setChecklist.mutate({ id, state, reason })}
        />
        <RouteHint text={expense.route_hint} />
      </Section>
      <Section label={`附件 ${expense.attachments.length}`}>
        <AttachmentList attachments={expense.attachments} />
      </Section>
      <Section label="时间线">
        <TimelineSection events={expense.timeline} />
      </Section>
      <Section label="危险操作">
        <DangerZone expense={expense} onDeleted={onClose} />
      </Section>
    </Stack>
  );
}

export function ExpenseDrawer({ expenseId, onClose }: ExpenseDrawerProps) {
  const { data, isLoading } = useExpense(expenseId);
  const expense = data && data.id === expenseId ? data : null;
  return (
    <Drawer
      opened={expenseId !== null}
      onClose={onClose}
      position="right"
      size={DRAWER_WIDTH}
      closeOnEscape
      title={expense ? <DrawerTitle expense={expense} /> : '支出详情'}
      styles={{ content: { background: 'var(--paper-bg)' }, header: { background: 'var(--paper-bg)', borderBottom: '1px solid var(--paper-line)' } }}
    >
      {isLoading && <Loader size="sm" mt="md" />}
      {expense && <DrawerBody expense={expense} onClose={onClose} />}
    </Drawer>
  );
}
