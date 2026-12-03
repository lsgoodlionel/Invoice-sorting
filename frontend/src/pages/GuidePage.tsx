import { Stack, Title } from '@mantine/core';
import { WorkflowHint } from '../components/WorkflowHint';

export function GuidePage() {
  return <Stack gap="md" className="page">
    <Title order={1} className="page-title">办理导航</Title>
    <WorkflowHint page="guide" />
  </Stack>;
}
