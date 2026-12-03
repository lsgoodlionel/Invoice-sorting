import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, test } from 'vitest';
import type { PolicyDocument } from '../../api/types';
import { mockFetch } from '../../test/fetchMock';
import { renderWithProviders } from '../../test/render';
import { PolicyLibrary } from './PolicyLibrary';
import { groupPolicies, ruleCondition } from './policyPresentation';

const doc: PolicyDocument = {
  id: 1, code: 'abc', title: '预算办法', issuer: '主管部门', document_no: '测试文号',
  region: '全国', level: 'national', published_on: '2021-08-13', effective_on: '2021-08-05',
  expires_on: null, source_url: 'https://example.org', pdf_source_url: 'https://example.org/a.pdf',
  sha256: 'abc', summary: '适用范围说明', built_in: true, active: true, pdf_url: '/api/policies/1/pdf',
  rules: [{ id: 1, article: '第一条', title: '设备单价', explanation: '核对采购',
    check_kind: 'equipment_review', severity: 'warning', enabled: true, config: {amount_gte: 50000000} }],
};

test('orders both ways, keeps undated last and retains unrecognized levels', () => {
  const docs = [doc, {...doc, id: 2, published_on: null}, {...doc, id: 3, published_on: '2026-01-01'},
    {...doc, id: 4, level: 'unknown'}];
  expect(groupPolicies(docs, false)[0].documents.map(x => x.id)).toEqual([3, 1, 2]);
  expect(groupPolicies(docs, true)[0].documents.map(x => x.id)).toEqual([1, 3, 2]);
  expect(groupPolicies(docs, true).at(-1)?.documents[0].id).toBe(4);
  expect(ruleCondition({...doc.rules[0], check_kind: 'material_review',
    config: {category:'差旅', attachment_kind:'transport', level:'required', page:2}}))
    .toContain('必需材料“往来交通凭证”，原文第 2 页');
});

test('reads the hierarchy, publication date, source and actual equipment condition', async () => {
  mockFetch({'GET /api/policies': [doc]});
  const user = userEvent.setup();
  renderWithProviders(<PolicyLibrary readOnly />);
  await user.click(await screen.findByRole('button', {name: '国家级 · 1 份制度'}));
  expect(screen.getByRole('cell', { name: '2021-08-13' })).toBeVisible();
  await user.click(screen.getByRole('button', { name: '预算办法', expanded: false }));
  expect(await screen.findByText(/启用 · 人工复核警示 · 分类为设备，且已记录单价达到 500,000 元（含）/)).toBeInTheDocument();
  expect(await screen.findByRole('link', {name: '原文附件来源'})).toHaveAttribute('href', doc.pdf_source_url);
});

test('keeps groups in order and preserves expanded details when reversing dates', async () => {
  const newer = { ...doc, id: 2, title: '新办法', published_on: '2026-01-01' };
  mockFetch({ 'GET /api/policies': [doc, newer] });
  const user = userEvent.setup();
  renderWithProviders(<PolicyLibrary readOnly />);
  const group = await screen.findByRole('button', { name: '国家级 · 2 份制度' });
  expect(screen.getAllByRole('button').map(button => button.textContent)).toEqual([
    '+国家级 · 2 份制度', '+部委级 · 0 份制度', '+地方级 · 0 份制度', '+企业与单位 · 0 份制度',
  ]);
  await user.click(group);
  const titles = () => screen.getAllByRole('button', { name: /办法$/ }).map(node => node.textContent);
  expect(titles()).toEqual(['+新办法', '+预算办法']);
  await user.click(screen.getByRole('button', { name: '预算办法' }));
  await user.selectOptions(screen.getByLabelText('组内发布日期排序'), 'asc');
  expect(titles()).toEqual(['−预算办法', '+新办法']);
  await user.click(group);
  expect(screen.getByText('适用范围说明')).not.toBeVisible();
  await user.click(group);
  expect(screen.getByText('适用范围说明')).toBeVisible();
});
