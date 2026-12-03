import { Button, Group, Text } from '@mantine/core';

interface Props {
  scope: string;
  onChange: (expanded: boolean) => void;
}

export function ExpansionControls({ scope, onChange }: Props) {
  return (
    <Group gap="xs" role="group" aria-label={scope}>
      <Button type="button" size="xs" variant="light" onClick={() => onChange(true)}>全部展开</Button>
      <Button type="button" size="xs" variant="outline" onClick={() => onChange(false)}>全部收起</Button>
      <Text size="xs" c="dimmed">{scope}</Text>
    </Group>
  );
}
