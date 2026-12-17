import { useState } from "react";
import { Button, Group, TextInput } from "@mantine/core";
import {
  cv_editor_delete_resume,
  cv_editor_new_resume,
  cv_editor_rename_action,
  cv_editor_rename_label,
} from "#/paraglide/messages.js";

export interface ResumeSummary {
  id: string;
  name: string;
}

interface ResumeBarProps {
  resumes: ResumeSummary[];
  activeId: string;
  onSelect: (id: string) => void;
  onCreate: () => void;
  onRename: (id: string, name: string) => void;
  onDeleteRequest: () => void;
}

/** Pure resume switcher/creator/renamer/deleter (004 US4, FR-030). */
export function ResumeBar(props: ResumeBarProps) {
  // Keyed remount per active resume resets the rename draft.
  return <ResumeBarInner key={props.activeId} {...props} />;
}

function ResumeBarInner({
  resumes,
  activeId,
  onSelect,
  onCreate,
  onRename,
  onDeleteRequest,
}: ResumeBarProps) {
  const active = resumes.find((r) => r.id === activeId);
  const [draftName, setDraftName] = useState(active?.name ?? "");

  return (
    <Group align="flex-end" gap="sm">
      <Group gap="xs">
        {resumes.map((resume) => (
          <Button
            key={resume.id}
            size="compact-sm"
            variant={resume.id === activeId ? "filled" : "outline"}
            onClick={() => onSelect(resume.id)}
          >
            {resume.name}
          </Button>
        ))}
        <Button size="compact-sm" variant="light" onClick={onCreate}>
          {cv_editor_new_resume()}
        </Button>
      </Group>
      <TextInput
        label={cv_editor_rename_label()}
        value={draftName}
        onChange={(event) => setDraftName(event.currentTarget.value)}
      />
      <Button
        size="compact-sm"
        variant="outline"
        disabled={!draftName.trim()}
        onClick={() => onRename(activeId, draftName)}
      >
        {cv_editor_rename_action()}
      </Button>
      <Button size="compact-sm" color="red" variant="outline" onClick={onDeleteRequest}>
        {cv_editor_delete_resume()}
      </Button>
    </Group>
  );
}
