import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, test } from 'vitest';
import { mockFetch } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { ProjectFields } from '../ProjectFields';
import { ProjectNameLibrary } from './ProjectNameLibrary';

const url = '/api/project-name-rules';
const row = { category: 'provincial', id: 1, name: '海星计划', title_terms: ['海洋资助'], aliases: ['海星'], suggestions: ['青年海星课题'], region: '上海', enabled: true };

test('members can search conditions without write controls', async () => {
  mockFetch({ [`GET ${url}`]: [row, { ...row, id: 2, name: '晨光', title_terms: ['其他'] }] });
  const user = userEvent.setup();
  renderWithProviders(<ProjectNameLibrary readOnly />);
  await user.type(screen.getByLabelText('查询名称或条件'), '海洋资助');
  await user.click(await screen.findByRole('button', { name: '海星计划', expanded: false }));
  expect(screen.getByText(/制度标题关键词.*海洋资助/)).toBeVisible();
  expect(screen.queryByText(/晨光/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /编辑|新增/ })).not.toBeInTheDocument();
  expect(screen.getByRole('cell', { name: '上海' })).toBeVisible();
  expect(screen.getByRole('cell', { name: '启用' })).toBeVisible();
  const toggle = screen.getByRole('button', { name: '海星计划', expanded: true });
  expect(toggle).toHaveTextContent('−');
  await user.click(toggle);
  expect(toggle).toHaveTextContent('+');
  expect(screen.queryByText(/制度标题关键词.*海洋资助/)).not.toBeInTheDocument();
});

function Fields() {
  const [draft, set] = useState({ name: '', region: '' });
  return <ProjectFields draft={draft} patch={(p) => set({ ...draft, ...p })} />;
}

test('editing configured suggestions refreshes project form options', async () => {
  let current = row;
  const { calls } = mockFetch({
    [`GET ${url}`]: () => ({ data: [current] }),
    [`PUT ${url}/1`]: ({ body }: { body: object }) => ({ data: current = { ...current, ...body } }),
    'GET /api/projects': [], 'GET /api/policies': [],
  });
  const user = userEvent.setup();
  renderWithProviders(<><ProjectNameLibrary readOnly={false} /><Fields /></>);
  await user.click(await screen.findByRole('button', { name: '海星计划', expanded: false }));
  await user.click(screen.getByRole('button', { name: '编辑海星计划' }));
  await user.selectOptions(screen.getByLabelText('项目分类'), 'enterprise');
  const names = screen.getByLabelText('建议项目名称');
  await user.clear(names);
  await user.type(names, '新版海星课题');
  await user.click(screen.getByRole('button', { name: '保存名称条件' }));
  await waitFor(() => expect(calls.find((c) => c.method === 'PUT')?.body)
    .toMatchObject({ category: 'enterprise', suggestions: ['新版海星课题'], title_terms: ['海洋资助'] }));
  await user.type(screen.getByRole('combobox', { name: /名称/ }), '新版');
  expect(await screen.findByRole('option', { name: '新版海星课题' })).toBeVisible();
});

test('orders all seven sources and toggles groups and details together', async () => {
  const sources = ['national', 'ministry', 'provincial', 'local', 'enterprise', 'other_vertical', 'other_horizontal'];
  mockFetch({ [`GET ${url}`]: sources.reverse().map((category, id) => ({ ...row, category, id: id + 1, name: '课题' + id })) });
  const user = userEvent.setup();
  renderWithProviders(<ProjectNameLibrary readOnly />);
  const groups = await screen.findAllByRole('button', { name: /· 1 项/ });
  ['国家', '部委', '省级', '地方', '企业', '其他纵向', '其他横向'].forEach((name, index) =>
    expect(groups[index]).toHaveTextContent(name));
  await user.click(screen.getByRole('button', { name: '全部展开' }));
  expect(screen.getAllByText(/制度标题关键词.*海洋资助/)).toHaveLength(7);
  await user.click(screen.getByRole('button', { name: '全部收起' }));
  expect(screen.queryByRole('button', { name: /课题/ })).toBeNull();
  await user.click(groups[0]);
  expect(screen.getByRole('button', { name: '课题6', expanded: false })).toBeVisible();
  await user.type(screen.getByLabelText('查询名称或条件'), '企业');
  expect(screen.getByRole('button', { name: '课题2' })).toBeVisible();
  expect(screen.queryByRole('button', { name: '课题6' })).toBeNull();
});
