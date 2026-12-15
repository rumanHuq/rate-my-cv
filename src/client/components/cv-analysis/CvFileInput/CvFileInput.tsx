import { Alert, FileInput, Stack } from "@mantine/core";

/**
 * Presentational CV file picker: no preview/editor in v1 (FR-004). The
 * container owns parsing state; this component only renders input + error.
 */
export interface CvFileInputProps {
  value: File | null;
  onChange: (file: File | null) => void;
  error: string | null;
  disabled?: boolean;
}

export function CvFileInput({ value, onChange, error, disabled = false }: CvFileInputProps) {
  return (
    <Stack gap="xs">
      <FileInput
        label="CV file"
        description="PDF, DOCX, ODT, Markdown (.md), or TXT, up to 10 MB"
        placeholder="Choose a file"
        accept=".pdf,.docx,.odt,.md,.markdown,.txt"
        value={value}
        onChange={onChange}
        disabled={disabled}
      />
      {error && (
        <Alert color="red" role="alert" title="Couldn't read that file">
          {error}
        </Alert>
      )}
    </Stack>
  );
}
