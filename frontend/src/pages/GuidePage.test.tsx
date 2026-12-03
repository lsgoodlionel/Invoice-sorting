import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, test } from 'vitest';
import { mockFetch } from '../test/fetchMock';
import { renderWithProviders } from '../test/render';
import { GuidePage } from './GuidePage';

describe('办理导航', () => {
  test('展示待办数量并按项目快捷建立批次与资料包', async () => {
    const user = userEvent.setup();
    const { calls } = mockFetch({
      'GET /api/workflow/overview': {
        spent: 1, policy_items: [{ id: 8, label: '样本', project_name: '科研A' }], unassigned: 2, incomplete: 1, policy_attention: 1, draft_batches: 0,
        ready_groups: [{ snapshot: 'preview', project_id: 3, project_name: '科研A', count: 2, amount_cents: 12300 }],
      },
      'POST /api/workflow/prepare-batch': {
        batch_id: 7, export_id: 9, count: 2, download_url: '/api/exports/9/file',
      },
    });
    renderWithProviders(<GuidePage />, { route: '/guide' });
    expect(await screen.findByText('2 份待归属')).toBeInTheDocument();
    expect(screen.getByText('科研A · 2 条 · ¥123.00')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '1 条待补凭证' })).toHaveAttribute('href', '/expenses?unbatched=true&status=spent');
    const warning = screen.getByRole('button', { name: '1 条制度警示' });
    expect(warning).toHaveTextContent('+');
    await user.click(warning);
    expect(warning).toHaveTextContent('−');
    expect(warning).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: /样本/ })).toHaveAttribute('href', '/expenses?open=8');
    await user.click(screen.getByRole('button', { name: '生成批次与资料包' }));
    expect(await screen.findByRole('link', { name: '下载资料包' })).toHaveAttribute('href', '/api/exports/9/file');
    expect(calls.find((call) => call.url === '/api/workflow/prepare-batch')?.body).toEqual({ project_id: 3, snapshot: 'preview', duplex: false });
    expect(calls.filter((call) => call.url === '/api/workflow/overview')).toHaveLength(2);
  });
});
