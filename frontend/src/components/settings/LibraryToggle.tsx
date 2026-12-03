import { Text, UnstyledButton } from '@mantine/core';
import type { ReactNode } from 'react';

interface ToggleProps {
  label: string;
  expanded: boolean;
  onToggle: () => void;
}

export function LibraryToggle({ label, expanded, onToggle }: ToggleProps) {
  return (
    <UnstyledButton type="button" aria-expanded={expanded} onClick={onToggle}
      style={{ display: 'flex', alignItems: 'center', gap: 6, width: '100%', minHeight: 28,
        fontSize: 'inherit', overflowWrap: 'anywhere' }}>
      <Text component="span" aria-hidden size="sm" fw={700} w={16} ta="center" c="ink"
        style={{ flexShrink: 0 }}>{expanded ? '−' : '+'}</Text>
      {label}
    </UnstyledButton>
  );
}

export function LibraryForm({ children, ...toggle }: ToggleProps & { children: ReactNode }) {
  return (
    <div>
      <LibraryToggle {...toggle} />
      <div hidden={!toggle.expanded}>{children}</div>
    </div>
  );
}
