import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { mockFetch } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { RuleManager } from './RuleManager';

const hint = '请附支付记录和完整的银行流水，核对收款企业及金额。'.repeat(4);
const rule = { id: 7, category_id: null, attachment_kind: 'payment', level: 'required',
  condition: { enterprise_names: ['第一企业有限公司', '第二企业有限公司'] }, hint };

function setup(readOnly = false) {
  const user = userEvent.setup();
  const { calls } = mockFetch({
    'GET /api/categories': [{ id: 2, name: '材料费' }],
    'GET /api/checklist-rules': [rule, { ...rule, id: 8, category_id: 2, hint: '仅材料费' }],
    'POST /api/adjustments/rule': {},
  });
  renderWithProviders(<RuleManager readOnly={readOnly} />);
  return { user, calls };
}

test('one continuous table expands category and type independently and preserves full text', async () => {
  const { user } = setup();
  const general = await screen.findByRole('button', { name: '通用' });
  expect(general).toHaveTextContent('+');
  await user.click(general);
  const payment = screen.getByRole('button', { name: '通用 · 支付记录' });
  expect(payment).toHaveAttribute('aria-expanded', 'false');
  await user.click(payment);
  expect(payment).toHaveTextContent('−');
  expect(screen.getByText(hint)).toBeVisible();
  expect(screen.getByText(/第一企业有限公司、第二企业有限公司/)).toBeVisible();
  expect(screen.getByRole('button', { name: '删除' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: '材料费' }));
  expect(screen.getByRole('button', { name: '材料费 · 支付记录' })).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('仅材料费')).toBeNull();
  expect(screen.getAllByRole('table')).toHaveLength(1);
  await user.click(general);
  expect(screen.queryByText(hint)).toBeNull();
  await user.click(general);
  expect(screen.getByText(hint)).toBeVisible();
  await user.click(screen.getByRole('button', { name: '编辑' }));
  expect(await screen.findByText('编辑凭证规则')).toBeVisible();
});

test('member submits an adjustment for the expanded row without a direct write', async () => {
  const { user, calls } = setup(true);
  await user.click(await screen.findByRole('button', { name: '通用' }));
  await user.click(screen.getByRole('button', { name: '通用 · 支付记录' }));
  expect(screen.queryByRole('button', { name: /编辑|删除/ })).toBeNull();
  await user.click(screen.getByRole('button', { name: '申请调整' }));
  await user.type(await screen.findByLabelText(/申请理由/), '补充说明');
  await user.click(screen.getByRole('button', { name: '提交申请' }));
  await waitFor(() => expect(calls.filter((c) => c.method !== 'GET')).toMatchObject([
    { method: 'POST', url: '/api/adjustments/rule', body: { target_id: 7, reason: '补充说明' } },
  ]));
});

test.each([true, false])('keyboard expands and clears every category and type, readOnly=%s', async (readOnly) => {
  const { user } = setup(readOnly);
  const general = await screen.findByRole('button', { name: '通用' });
  expect(screen.getByRole('group', { name: '全部分类与凭证类型' })).toBeVisible();
  await user.click(general);
  const expand = screen.getByRole('button', { name: '全部展开' });
  expand.focus();
  await user.keyboard(' ');
  expect(screen.getAllByRole('button', { expanded: true })).toHaveLength(4);
  expect(screen.getByText(hint)).toBeVisible();
  expect(screen.getByText('仅材料费')).toBeVisible();
  expect(screen.getAllByRole('button', { name: readOnly ? '申请调整' : '编辑' })).toHaveLength(2);
  await user.tab();
  expect(screen.getByRole('button', { name: '全部收起' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.queryByText('仅材料费')).toBeNull();
  expect(general).toHaveAttribute('aria-expanded', 'false');
  await user.click(general);
  expect(screen.getByRole('button', { name: '通用 · 支付记录', expanded: false })).toBeVisible();
  expect(screen.queryByText(hint)).toBeNull();
});
