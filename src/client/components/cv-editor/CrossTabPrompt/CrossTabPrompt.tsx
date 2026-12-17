import { Button, Group, Modal, Text } from "@mantine/core";
import {
  cv_editor_conflict_body,
  cv_editor_conflict_title,
  cv_editor_keep_mine,
  cv_editor_load_latest,
} from "#/paraglide/messages.js";

interface CrossTabPromptProps {
  opened: boolean;
  onKeepMine: () => void;
  onLoadLatest: () => void;
}

/** Pure Q5 cross-tab conflict prompt: never a silent overwrite. */
export function CrossTabPrompt({ opened, onKeepMine, onLoadLatest }: CrossTabPromptProps) {
  return (
    <Modal
      opened={opened}
      onClose={() => undefined}
      title={cv_editor_conflict_title()}
      centered
      withCloseButton={false}
      closeOnClickOutside={false}
      closeOnEscape={false}
    >
      <Text size="sm">{cv_editor_conflict_body()}</Text>
      <Group justify="flex-end" mt="md">
        <Button variant="outline" onClick={onLoadLatest}>
          {cv_editor_load_latest()}
        </Button>
        <Button onClick={onKeepMine}>{cv_editor_keep_mine()}</Button>
      </Group>
    </Modal>
  );
}
