import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { mockFetch } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { AdjustmentHistory } from './Adjustments';
import { CategoryManager } from './CategoryManager';
import { RuleManager } from './RuleManager';

test.each(['category', 'rule'])('member submits %s without a direct write', async kind => {
  const user = userEvent.setup();
  const { calls } = mockFetch({ 'GET /api/categories': [], 'GET /api/checklist-rules': [], [`POST /api/adjustments/${kind}`]: {} });
  renderWithProviders(kind === 'category' ? <CategoryManager readOnly /> : <RuleManager readOnly />);
  await user.click(screen.getByText(kind === 'category' ? '申请新增分类' : '申请新增规则'));
  if (kind === 'category') await user.type(screen.getByLabelText(/名称/), '样品');
  expect(screen.getByRole('button', { name: '提交申请' })).toBeDisabled();
  await user.type(screen.getByLabelText(/申请理由/), '补全材料');
  await user.click(screen.getByText('提交申请'));
  await waitFor(() => expect(calls.filter(c => c.method === 'POST')).toHaveLength(1));
  expect(calls.find(c => c.method === 'POST')).toMatchObject({url: `/api/adjustments/${kind}`, body: { reason: '补全材料', target_id: null }});
});

test('admin checks proposal and submits a reason for rejection', async () => {
  const user = userEvent.setup();
  const { calls } = mockFetch({ 'GET /api/categories': [], 'GET /api/adjustments': [{ id: 7, status: 'pending', applicant: '李老师', created_at: '2026-12-03', reason: '课题分类', proposed: {name:'样品'} }], 'POST /api/adjustments/7/decision': {} });
  renderWithProviders(<AdjustmentHistory kind="category" admin />);
  await user.click(screen.getByText('审批调整申请'));
  expect(await screen.findByText(/申请配置.*样品/)).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '驳回' })).toBeDisabled();
  await user.type(screen.getByLabelText(/审批意见/), '已有同类');
  await user.click(screen.getByText('驳回'));
  await waitFor(() => expect(calls.find(c => c.method === 'POST')?.body).toEqual({ decision: 'reject', note: '已有同类' }));
});
