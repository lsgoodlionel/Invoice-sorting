import { ProjectFields, type ProjectDraft as Draft } from './ProjectFields';
import { Button, Group, Modal, Stack } from '@mantine/core';
import { useEffect, useState } from 'react';
import { useSaveProject } from '../api/hooks/settings';
import type { Project } from '../api/types';

interface ProjectCreateModalProps {
  opened: boolean;
  onClose: () => void;
  onCreated: (project: Project) => void;
}

const emptyDraft = (): Draft => ({ name: '', region: '' });

/**
 * 不使用 form：弹窗常嵌在其他表单内，React 事件会穿过 portal 冒泡触发外层提交。
 */
export function ProjectCreateModal({ opened, onClose, onCreated }: ProjectCreateModalProps) {
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const save = useSaveProject();

  useEffect(() => {
    if (opened) setDraft(emptyDraft());
  }, [opened]);

  const patch = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));
  const isValid = !!draft.name.trim() && !!draft.region.trim();

  const submit = () => {
    if (!isValid) return;
    const input = { name: draft.name.trim(), region: draft.region.trim() };
    save.mutate(
      { id: null, input },
      {
        onSuccess: (project) => {
          onClose();
          onCreated(project);
        },
      },
    );
  };

  return (
    <Modal opened={opened} onClose={onClose} title="新建经费项目" size="sm">
      <Stack gap="sm">
        <ProjectFields draft={draft} patch={patch} />
        <Group justify="flex-end" mt="xs">
          <Button variant="subtle" onClick={onClose}>取消</Button>
          <Button variant="filled" disabled={!isValid} loading={save.isPending} onClick={submit}>创建并选中</Button>
        </Group>
      </Stack>
    </Modal>
  );
}
