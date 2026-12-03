import type { AttachmentKind, PolicyDocument, PolicyRule } from '../../api/types';
import { ATTACHMENT_KIND_LABELS } from '../../lib/status';

export const LEVELS: Record<string, string> = {
  national: '国家级', ministerial: '部委级', provincial: '省级地方制度',
  municipal: '市级地方制度', institution: '企业与单位',
};

export function groupPolicies(documents: PolicyDocument[], ascending: boolean) {
  const groups = [
    { label: '国家级', levels: ['national'] },
    { label: '部委级', levels: ['ministerial'] },
    { label: '地方级', levels: ['provincial', 'municipal'] },
    { label: '企业与单位', levels: ['institution'] },
    { label: '待核对层级', levels: [] },
  ];
  return groups.map(group => ({
    ...group, documents: documents.filter(doc => group.levels.length
      ? group.levels.includes(doc.level) : !Object.prototype.hasOwnProperty.call(LEVELS, doc.level))
      .sort((a, b) => {
        const x = a.published_on, y = b.published_on;
        if (!!x !== !!y) return x ? -1 : 1;
        return (x && y ? x.localeCompare(y) * (ascending ? 1 : -1) : 0)
          || a.title.localeCompare(b.title, 'zh-CN') || a.id - b.id;
      }),
  })).filter(group => group.levels.length || group.documents.length);
}

export function ruleCondition(rule: PolicyRule) {
  const c = rule.config;
  switch (rule.check_kind) {
    case 'reference': return '阅读参考，无自动判断条件';
    case 'keyword_review': return '名称或摘要包含任一关键词：' + (Array.isArray(c.keywords) ? c.keywords.join('、') : '待核对');
    case 'equipment_review': return '分类为设备，且已记录单价达到 ' +
      (typeof c.amount_gte === 'number' ? (c.amount_gte / 100).toLocaleString('zh-CN') + ' 元（含）' : '待核对门槛');
    case 'material_review': return '分类为“' + String(c.category) + '”且缺少' +
      (c.level === 'required' ? '必需' : '建议') + '材料“' +
      (ATTACHMENT_KIND_LABELS[c.attachment_kind as AttachmentKind] ?? '待核对凭证') +
      '”' + (c.page ? '，原文第 ' + String(c.page) + ' 页' : '');
    default: return '检查条件待核对';
  }
}
