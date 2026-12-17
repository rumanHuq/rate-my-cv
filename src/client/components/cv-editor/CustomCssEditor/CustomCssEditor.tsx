import { Textarea } from "@mantine/core";
import { cv_editor_custom_css_label } from "#/paraglide/messages.js";

interface CustomCssEditorProps {
  value: string;
  error: string | null;
  onChange: (value: string) => void;
}

/** Pure custom-CSS input (004 US6): invalid CSS is flagged beside the input. */
export function CustomCssEditor({ value, error, onChange }: CustomCssEditorProps) {
  return (
    <Textarea
      label={cv_editor_custom_css_label()}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      autosize
      minRows={4}
      error={error ?? undefined}
      spellCheck={false}
      styles={{
        input: {
          fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
          fontSize: 13,
        },
      }}
    />
  );
}
