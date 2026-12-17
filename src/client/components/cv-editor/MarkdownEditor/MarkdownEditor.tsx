import { Textarea } from "@mantine/core";

interface MarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  label: string;
}

/** Pure source editor pane (004 research §7): Mantine Textarea, no state. */
export function MarkdownEditor({ value, onChange, label }: MarkdownEditorProps) {
  return (
    <Textarea
      label={label}
      value={value}
      onChange={(event) => onChange(event.currentTarget.value)}
      autosize
      minRows={24}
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
