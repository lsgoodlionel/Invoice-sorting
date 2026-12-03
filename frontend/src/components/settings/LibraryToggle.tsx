import { Text, UnstyledButton } from '@mantine/core';
import { useState, type ReactNode } from 'react';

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

export function LibraryForm({ label, children }: { label: string; children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <div>
      <LibraryToggle label={label} expanded={expanded} onToggle={() => setExpanded(!expanded)} />
      <div hidden={!expanded}>{children}</div>
    </div>
  );
}
