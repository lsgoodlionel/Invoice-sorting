import { describe, expect, test } from 'vitest';
import { resolveSection, visibleSections } from './settingsSections';

describe('settingsSections', () => {
  test('成员看不到管理员分区，推荐好友只在可推荐时出现', () => {
    const member = visibleSections({ isAdmin: false, canRefer: false }).map((s) => s.key);
    expect(member).toEqual(['general', 'categories', 'projects', 'rules', 'policies', 'security', 'about']);

    const referrer = visibleSections({ isAdmin: false, canRefer: true }).map((s) => s.key);
    expect(referrer).toContain('referral');
  });

  test('地址栏分区不存在或无权访问时回到第一个可见分区', () => {
    const sections = visibleSections({ isAdmin: false, canRefer: false });
    expect(resolveSection('users', sections).key).toBe('general');
    expect(resolveSection(null, sections).key).toBe('general');
    expect(resolveSection('projects', sections).key).toBe('projects');
  });

  test('旧地址 ?section=ledger 指向改名后的「备份与搬迁」', () => {
    const sections = visibleSections({ isAdmin: true, canRefer: false });
    expect(resolveSection('ledger', sections).key).toBe('backup');
  });

  test('旧分类整理链接定位分类，导航只有一个分类页签', () => {
    const sections = visibleSections({ isAdmin: true, canRefer: true });
    expect(resolveSection('reclassify', sections).key).toBe('categories');
    expect(sections.map((section) => section.key)).not.toContain('reclassify');
  });
});
