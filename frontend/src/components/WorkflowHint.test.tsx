import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { App } from '../App';
import { AUTHENTICATED } from '../test/authStatus';
import { mockFetch } from '../test/fetchMock';
import { makeAttachment } from '../test/fixtures';
import { renderWithProviders } from '../test/render';

const overview = '/api/workflow/overview';

function setup(route: string) {
  const { calls } = mockFetch({
    'GET /api/auth/status': AUTHENTICATED,
    'GET /api/dashboard': { missing: [], overdue: [], spent_without_invoice: [], unassigned_count: 1 },
    'GET /api/license/status': { state: 'active' },
    'GET /api/quota': { enforced: false },
    'GET /api/settings': { inbox_dir: '/收件箱' },
    'GET /api/attachments/unassigned': [makeAttachment({ id: 8 })],
    'GET /api/expenses': { items: [], total: 0, total_cents: 0, status_counts: {} },
    'GET /api/projects': [],
    'GET /api/categories': [],
    'GET /api/batches': [],
    [`GET ${overview}`]: {
      unassigned: 1, spent: 1, incomplete: 2, policy_attention: 0, policy_items: [], draft_batches: 3,
      ready_groups: [{ project_id: 1, project_name: '课题甲', count: 4, amount_cents: 9900, snapshot: 'snapshot' }],
    },
  });
  renderWithProviders(<App />, { route });
  return (url: string) => calls.filter((call) => call.url === url).length;
}

test('首页直接收集，清单和批次复用概览，快捷打包在批次内展开', async () => {
  const user = userEvent.setup();
  const requests = setup('/');
  const hint = within(await screen.findByRole('region', { name: '办理提示' }, { timeout: 5000 }));
  expect(await hint.findByText('1 份待归属')).toHaveAttribute('href', '#unassigned');
  expect(screen.queryByRole('link', { name: '办理导航' })).toBeNull();
  expect(requests('/api/attachments/unassigned')).toBe(1);
  expect(requests(overview)).toBe(0);
  await user.click(hint.getByText('核对清单'));
  expect(await screen.findByText('2 条缺材料', {}, { timeout: 5000 })).toHaveAttribute('href', expect.stringContaining('missing=true'));
  await user.click(screen.getByText('4 条可打包，前往批次'));
  expect(await screen.findByText('3 个待外发批次', {}, { timeout: 5000 })).toHaveAttribute('href', '/batches?batch_status=draft');
  expect(screen.queryByText('生成批次与资料包')).toBeNull();
  const toggle = screen.getByRole('button', { name: /按项目打包/ });
  expect(toggle).toHaveTextContent('+');
  await user.click(toggle);
  expect(toggle).toHaveTextContent('−');
  expect(screen.getByText('课题甲 · 4 条 · ¥99.00')).toBeVisible();
  expect(screen.getByText('生成批次与资料包')).toBeVisible();
  await user.click(toggle);
  expect(toggle).toHaveAttribute('aria-expanded', 'false');
  expect(screen.queryByText('生成批次与资料包')).toBeNull();
  expect(requests(overview)).toBe(1);
}, 15000);

test('保留旧办理导航地址', async () => {
  setup('/guide');
  expect(await screen.findByRole('heading', { name: '办理导航' }, { timeout: 5000 })).toBeVisible();
  expect(await screen.findByText('生成批次与资料包')).toBeVisible();
});
