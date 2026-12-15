import { Alert, Button, Stack, Text } from "@mantine/core";

/** Presentational first-run privacy notice (FR-008): container owns acknowledgement state. */
export interface PrivacyNoticeProps {
  onAcknowledge: () => void;
}

export function PrivacyNotice({ onAcknowledge }: PrivacyNoticeProps) {
  return (
    <Alert color="yellow" role="alert" title="Before your first analysis">
      <Stack gap="xs">
        <Text size="sm">
          Your CV text will be sent to OpenRouter and the underlying model provider to run this
          analysis. Free models may log or train on prompts depending on the provider. Please only
          submit a CV you are comfortable sharing on that basis.
        </Text>
        <Button
          type="button"
          size="xs"
          variant="default"
          onClick={onAcknowledge}
          style={{ alignSelf: "flex-start" }}
        >
          I understand
        </Button>
      </Stack>
    </Alert>
  );
}
