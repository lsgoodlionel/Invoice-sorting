import { Accordion, Group, Stack, Tabs, Text, Title, VisuallyHidden } from '@mantine/core';
import { IconLock } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { useSearchParams } from 'react-router';
import { useAuthStatus } from '../api/hooks/auth';
import { useCurrentUser } from '../components/auth/CurrentUserContext';
import { CategoryManager } from '../components/settings/CategoryManager';
import { DiagnosticsSection } from '../components/settings/DiagnosticsSection';
import { GeneralSettings } from '../components/settings/GeneralSettings';
import { LedgerTransferSection } from '../components/settings/ledger/LedgerTransferSection';
import { ProjectNameLibrary } from '../components/settings/ProjectNameLibrary';
import { ProjectManager } from '../components/settings/ProjectManager';
import { PolicyLibrary } from '../components/settings/PolicyLibrary';
import { ReferralSection } from '../components/settings/referral/ReferralSection';
import { ReclassifySection } from '../components/settings/ReclassifySection';
import { RuleManager } from '../components/settings/RuleManager';
import { SecuritySettings } from '../components/settings/SecuritySettings';
import { UserManager } from '../components/settings/users/UserManager';
import { AboutSystem } from '../components/settings/AboutSystem';
import {
  resolveSection,
  visibleSections,
  type SettingsSectionDef,
  type SettingsSectionKey,
} from '../lib/settingsSections';

const SECTION_PARAM = 'section';

function renderSection(key: SettingsSectionKey, isReadOnly: boolean, showReclassify: boolean): ReactNode {
  switch (key) {
    case 'general': return <GeneralSettings readOnly={isReadOnly} />;
    case 'categories':
      return (
        <Stack>
          {!isReadOnly && (
            <Accordion key={String(showReclassify)} defaultValue={showReclassify ? 'reclassify' : null} variant="contained">
              <Accordion.Item value="reclassify">
                <Accordion.Control>分类整理</Accordion.Control>
                <Accordion.Panel><ReclassifySection /></Accordion.Panel>
              </Accordion.Item>
            </Accordion>
          )}
          <CategoryManager readOnly={isReadOnly} />
        </Stack>
      );
    case 'projects': return <Stack><ProjectManager /><ProjectNameLibrary readOnly={isReadOnly} /></Stack>;
    case 'rules': return <RuleManager readOnly={isReadOnly} />;
    case 'policies': return <PolicyLibrary readOnly={isReadOnly} />;
    case 'users': return <UserManager />;
    case 'referral': return <ReferralSection />;
    case 'security': return <SecuritySettings />;
    case 'backup': return <LedgerTransferSection />;
    case 'diagnostics': return <DiagnosticsSection />;
    case 'about': return <AboutSystem />;
  }
}

function SectionHeader({ section, isReadOnly }: { section: SettingsSectionDef; isReadOnly: boolean }) {
  return (
    <Stack gap={4}>
      <VisuallyHidden component="h2">{section.label}</VisuallyHidden>
      <Text size="sm" c="dimmed">{section.description}</Text>
      {isReadOnly && section.isAdminEditable && (
        <Group gap={4} c="dimmed">
          <IconLock size={12} stroke={1.6} aria-hidden="true" />
          <Text size="xs">仅管理员可修改</Text>
        </Group>
      )}
    </Stack>
  );
}

export function SettingsPage() {
  const { isAdmin, user } = useCurrentUser();
  const { data: status } = useAuthStatus();
  const [params, setParams] = useSearchParams();
  const canRefer = Boolean(status?.multi_tenant && status.auth_enabled && user);
  const sections = visibleSections({ isAdmin, canRefer });
  const requested = params.get(SECTION_PARAM);
  const active = resolveSection(requested, sections);
  const isReadOnly = !isAdmin;

  const select = (key: string | null) => {
    if (!key || key === active.key) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set(SECTION_PARAM, key);
      return next;
    });
  };

  return (
    <Stack gap="lg" className="page">
      <Title order={1} className="page-title">设置</Title>
      <Tabs value={active.key} onChange={select} keepMounted={false}>
        <Tabs.List aria-label="设置分区">
          {sections.map(({ key, label }) => (
            <Tabs.Tab key={key} value={key}>{label}</Tabs.Tab>
          ))}
        </Tabs.List>
        {sections.map((section) => (
          <Tabs.Panel key={section.key} value={section.key} pt="md">
            <Stack>
              <SectionHeader section={section} isReadOnly={isReadOnly} />
              {renderSection(section.key, isReadOnly, requested === 'reclassify')}
            </Stack>
          </Tabs.Panel>
        ))}
      </Tabs>
    </Stack>
  );
}
