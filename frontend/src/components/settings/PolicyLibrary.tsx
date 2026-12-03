import { Accordion, Alert, Badge, Button, FileInput, Group, Modal, NativeSelect, NumberInput, Stack, Text, Textarea, TextInput } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api, request } from '../../api/client';
import { usePolicies } from '../../api/hooks/settings';
import type { PolicyDocument } from '../../api/types';

import { invalidateWorkflow } from '../../api/hooks/invalidate';
import { PolicyProposals } from './PolicyProposals';

const LEVELS: Record<string, string> = {
  national: '国家级', ministerial: '部委级', provincial: '地方级', municipal: '地方级', institution: '企业与单位',
};

function PolicyRules({ document, readOnly }: { document: PolicyDocument; readOnly: boolean }) {
  const client = useQueryClient();
  const [article, setArticle] = useState('');
  const [title, setTitle] = useState('');
  const [explanation, setExplanation] = useState('');
  const [kind, setKind] = useState('reference');
  const [keywords, setKeywords] = useState('');
  const [amount, setAmount] = useState<number | string>('');
  const remove = useMutation({
    mutationFn: (ruleId: number) => api.del(`/policies/${document.id}/materials/${ruleId}`),
    onSuccess: () => Promise.all([client.invalidateQueries({ queryKey: ['policies'] }), client.invalidateQueries({ queryKey: ['projects'] }), invalidateWorkflow(client)]),
  });
  const add = useMutation({
    mutationFn: () => api.post(`/policies/${document.id}/rules`, {
      article, title, explanation, check_kind: kind,
      keywords: keywords.split(/[、,，]/).map((word) => word.trim()).filter(Boolean),
      amount_gte: kind === 'equipment_review' && amount !== '' ? Math.round(Number(amount) * 100) : null,
      severity: kind === 'reference' ? 'info' : 'warning',
    }),
    onSuccess: async () => {
      setTitle(''); setExplanation(''); setArticle(''); setKeywords(''); setAmount('');
      await Promise.all([client.invalidateQueries({ queryKey: ['policies'] }), client.invalidateQueries({ queryKey: ['projects'] }), invalidateWorkflow(client)]);
    },
  });
  return <Stack gap="xs">
    {document.rules.length === 0 && <Text size="sm" c="dimmed">尚未录入审核规则；该制度目前仅供查阅，不触发自动审核。</Text>}
    {document.rules.map((rule) => <Alert key={rule.id} color={rule.severity === 'warning' ? 'orange' : 'gray'} title={`${rule.article} · ${rule.title}`}>
      <Text size="sm">{rule.explanation}</Text>
      <Text size="xs" c="dimmed">{rule.check_kind === 'reference' ? '阅读参考' : '符合条件时提示人工核对'}</Text>
      {rule.check_kind === 'material_review' && !readOnly && !document.built_in &&
        <Button size="xs" variant="subtle" loading={remove.isPending}
          onClick={() => { if (window.confirm(`撤销关联项目规则“${rule.title}”？`)) remove.mutate(rule.id); }}>撤销项目规则</Button>}
    </Alert>)}
    {remove.error && <Alert color="red">{remove.error.message}</Alert>}
    {!readOnly && !document.built_in && <Accordion><Accordion.Item value="new"><Accordion.Control>录入核对过的条款</Accordion.Control><Accordion.Panel>
      <Stack gap="xs">
        <TextInput label="条款" value={article} onChange={(e) => setArticle(e.currentTarget.value)} placeholder="如：第十五条" />
        <TextInput label="规则名称" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Textarea label="可读说明" value={explanation} onChange={(e) => setExplanation(e.currentTarget.value)} />
        <NativeSelect label="检查方式" value={kind} onChange={(e) => setKind(e.currentTarget.value)} data={[{ value: 'reference', label: '仅展示' }, { value: 'keyword_review', label: '关键词命中提示' }, { value: 'equipment_review', label: '设备金额达到门槛提示' }]} />
        {kind === 'keyword_review' && <TextInput label="关键词（逗号分隔）" value={keywords} onChange={(e) => setKeywords(e.currentTarget.value)} />}
        {kind === 'equipment_review' && <NumberInput label="设备金额门槛（元）" min={0} value={amount} onChange={setAmount} />}
        <Button disabled={!title.trim() || (kind === 'keyword_review' && !keywords.trim()) || (kind === 'equipment_review' && amount === '')} loading={add.isPending} onClick={() => add.mutate()}>保存规则</Button>
      </Stack>
    </Accordion.Panel></Accordion.Item></Accordion>}
  </Stack>;
}

export function PolicyLibrary({ readOnly }: { readOnly: boolean }) {
  const { data: documents = [] } = usePolicies();
  const client = useQueryClient();
  const [opened, setOpened] = useState<string | null>(null);
  const grouped = [
    { label: '国家级', levels: ['national'] },
    { label: '部委级', levels: ['ministerial'] },
    { label: '地方级', levels: ['provincial', 'municipal'] },
    { label: '企业与单位', levels: ['institution'] },
  ].map((group) => ({ ...group, documents: documents.filter((item) => group.levels.includes(item.level)).sort((a, b) => (b.published_on ?? '').localeCompare(a.published_on ?? '') || a.title.localeCompare(b.title, 'zh-CN')) }));
  const [preview, setPreview] = useState<PolicyDocument | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [issuer, setIssuer] = useState('');
  const [number, setNumber] = useState('');
  const [level, setLevel] = useState('institution');
  const [region, setRegion] = useState('');
  const [source, setSource] = useState('');
  const [publishedOn, setPublishedOn] = useState('');
  const [effectiveOn, setEffectiveOn] = useState('');
  const [expiresOn, setExpiresOn] = useState('');
  const upload = useMutation({
    mutationFn: () => {
      const form = new FormData();
      if (file) form.append('file', file);
      Object.entries({ title, issuer, document_no: number, level, region, source_url: source }).forEach(([key, value]) => form.append(key, value));
      if (publishedOn) form.append('published_on', publishedOn);
      if (effectiveOn) form.append('effective_on', effectiveOn);
      if (expiresOn) form.append('expires_on', expiresOn);
      return request<PolicyDocument>('/policies', { method: 'POST', form });
    },
    onSuccess: async (saved) => { setOpened(String(saved.id)); setFile(null); setTitle(''); setPublishedOn(''); setEffectiveOn(''); setExpiresOn(''); await Promise.all([client.invalidateQueries({ queryKey: ['policies'] }), client.invalidateQueries({ queryKey: ['projects'] }), invalidateWorkflow(client)]); },
  });
  return <Stack gap="md">
    <Text size="sm" c="dimmed">原文 PDF 随账套保存；条款显示来源与适用范围。项目匹配制度后，清单详情会提示可自动识别的风险，其他条款供人工核对。</Text>
    <Accordion variant="separated" multiple>
      {grouped.map((group) => <Accordion.Item key={group.label} value={group.label}>
        <Accordion.Control>{group.label} · {group.documents.length} 份制度</Accordion.Control>
        <Accordion.Panel><Accordion variant="contained" value={opened} onChange={setOpened}>
      {group.documents.map((document) => <Accordion.Item key={document.id} value={String(document.id)}>
        <Accordion.Control><Group gap="xs"><Badge variant="light">{LEVELS[document.level] ?? document.level}</Badge><Text fw={600}>{document.title}</Text><Text size="xs" c="dimmed">{document.document_no}</Text></Group></Accordion.Control>
        <Accordion.Panel><Stack gap="sm">
          <Text size="sm">{document.summary}</Text>
          <Text size="xs" c="dimmed">{document.issuer} · {document.region} · 生效 {document.effective_on ?? '待核对'}{document.expires_on ? ` · 有效至 ${document.expires_on}` : ''}</Text>
          <Group gap="xs">
            <Button size="xs" variant="outline" onClick={() => setPreview(document)}>在线预览 PDF</Button>
            <Button size="xs" component="a" href={`${document.pdf_url}?download=1`}>下载完整 PDF</Button>
            {document.source_url && <Button size="xs" variant="subtle" component="a" href={document.source_url} target="_blank" rel="noreferrer">主管部门原文</Button>}
          </Group>
          <Text size="xs" c="dimmed">文件 SHA-256：{document.sha256}</Text>
          {!readOnly && !document.built_in && <PolicyProposals id={document.id} />}
          <PolicyRules document={document} readOnly={readOnly} />
        </Stack></Accordion.Panel>
      </Accordion.Item>)}
        </Accordion></Accordion.Panel>
      </Accordion.Item>)}
    </Accordion>
    {!readOnly && <Accordion><Accordion.Item value="upload"><Accordion.Control>上传本单位或其他地区管理制度</Accordion.Control><Accordion.Panel>
      <Stack gap="xs">
        <Text size="sm">保存后，在展开的制度中点击“识别分类凭证规则”，核对并确认后生效。</Text>
        <FileInput label="制度原文 PDF" accept="application/pdf" value={file} onChange={setFile} />
        <TextInput label="制度名称" value={title} onChange={(e) => setTitle(e.currentTarget.value)} />
        <Group grow><TextInput label="发文机关" value={issuer} onChange={(e) => setIssuer(e.currentTarget.value)} /><TextInput label="文号" value={number} onChange={(e) => setNumber(e.currentTarget.value)} /></Group>
        <Group grow><NativeSelect label="层级" data={Object.entries(LEVELS).map(([value, label]) => ({ value, label }))} value={level} onChange={(e) => setLevel(e.currentTarget.value)} /><TextInput label="适用地区" value={region} onChange={(e) => setRegion(e.currentTarget.value)} /></Group>
        <TextInput label="官方来源地址" value={source} onChange={(e) => setSource(e.currentTarget.value)} />
        <Group grow><TextInput type="date" label="发布日期" value={publishedOn} onChange={(e) => setPublishedOn(e.currentTarget.value)} /><TextInput type="date" label="生效日期" value={effectiveOn} onChange={(e) => setEffectiveOn(e.currentTarget.value)} /><TextInput type="date" label="失效日期（可空）" value={expiresOn} onChange={(e) => setExpiresOn(e.currentTarget.value)} /></Group>
        <Button disabled={!file || !title.trim()} loading={upload.isPending} onClick={() => upload.mutate()}>保存 PDF 到制度库</Button>
      </Stack>
    </Accordion.Panel></Accordion.Item></Accordion>}
    <Modal opened={preview !== null} onClose={() => setPreview(null)} title={preview?.title} size="90vw">
      {preview && <iframe title={`${preview.title} PDF 预览`} src={preview.pdf_url} style={{ width: '100%', height: '75vh', border: 0 }} />}
    </Modal>
  </Stack>;
}
