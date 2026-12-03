import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import { mockFetch } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { PolicyProposals } from './PolicyProposals';

test.each(['project', 'ledger'])('requires explicit selection for %s', async (scope) => {
  const user = userEvent.setup();
  const row = { id: 'one', page: 1, quote: '图书须附合同', category: '图书', label: '合同', level: 'required', exists: false };
  const { calls } = mockFetch({ 'GET /api/policies/1/proposals': [row], 'POST /api/policies/1/proposals': 1 });
  renderWithProviders(<PolicyProposals id={1} />);
  await user.click(screen.getByText('识别分类凭证规则'));
  expect(await screen.findByRole('button', { name: /确认生效/ })).toBeDisabled();
  await user.click(screen.getByRole('checkbox'));
  expect(screen.getByLabelText('生效范围')).toHaveValue('project');
  if (scope === 'ledger') {
    await user.selectOptions(screen.getByLabelText('生效范围'), scope);
    expect(screen.getByRole('button', { name: /确认生效/ })).toBeDisabled();
    await user.click(screen.getByRole('checkbox'));
  }
  await user.click(screen.getByRole('button', { name: /确认生效/ }));
  expect(calls.find(call => call.method === 'POST')?.body).toEqual({ ids: ['one'], scope });
  expect(await screen.findByText(/已新增 1 项/)).toBeInTheDocument();
});
