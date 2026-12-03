import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { mockFetch } from '../../test/fetchMock';
import { makeProject } from '../../test/fixtures';
import { renderWithProviders } from '../../test/render';
import { ProjectManager } from './ProjectManager';

test('confirming a regional suggestion preserves existing manual bindings', async () => {
  const user = userEvent.setup();
  const project = makeProject({ id: 9, name: '课题', region: '上海', policy_document_ids: [2],
    policy_matches: { 1: 'region', 2: 'manual', 3: 'region' } });
  const { calls } = mockFetch({
    'GET /api/projects': () => ({ data: [project] }),
    'GET /api/policies': () => ({ data: ['地方制度', '单位制度', '其他制度'].map((title, i) =>
      ({ id: i + 1, title, region: '上海', active: true })) }),
    'PATCH /api/projects/9': () => ({ data: project }),
  });
  renderWithProviders(<ProjectManager />);
  await user.click(await screen.findByRole('button', { name: '编辑' }));
  await user.click(await screen.findByText(/手动确认或补充/));
  await user.click(screen.getByLabelText(/人工确认的制度/, { selector: 'input' }));
  await user.click(await screen.findByRole('option', { name: '地方制度' }));
  await user.click(screen.getByRole('button', { name: '保存' }));
  await waitFor(() => expect(calls.find((call) => call.method === 'PATCH')?.body)
    .toEqual({ name: '课题', region: '上海', policy_document_ids: [2, 1] }));
});
