import { Alert, Select, Stack, Switch, Text } from "@mantine/core";
import type { ModelOption } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * Presentational model picker (FR-001–FR-003): props only; the container
 * owns fetching, fallback adoption, and run state.
 */
export interface ModelSelectorProps {
  models: ModelOption[];
  value: string | null;
  onChange: (modelId: string | null) => void;
  includeNonStrict: boolean;
  onIncludeNonStrictChange: (include: boolean) => void;
  fallbackNotice: string | null;
  disabled?: boolean;
}

export function ModelSelector({
  models,
  value,
  onChange,
  includeNonStrict,
  onIncludeNonStrictChange,
  fallbackNotice,
  disabled = false,
}: ModelSelectorProps) {
  return (
    <Stack gap="xs">
      <Select
        label="Model"
        placeholder={models.length === 0 ? "No models available" : "Select a model"}
        data={models.map((m) => ({ value: m.id, label: `${m.label} (${m.capabilityTier})` }))}
        value={value}
        onChange={onChange}
        disabled={disabled || models.length === 0}
      />
      <Switch
        label="Include JSON-mode models"
        checked={includeNonStrict}
        onChange={(e) => onIncludeNonStrictChange(e.currentTarget.checked)}
        disabled={disabled}
      />
      {fallbackNotice && (
        <Alert color="yellow" role="status" title="Model changed">
          {fallbackNotice}
        </Alert>
      )}
      {models.length === 0 && (
        <Text size="sm" c="dimmed">
          No eligible free models are currently available. Please try again later.
        </Text>
      )}
    </Stack>
  );
}
