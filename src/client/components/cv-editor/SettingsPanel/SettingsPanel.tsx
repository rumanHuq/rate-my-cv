import { ColorInput, NumberInput, Paper, Select, Slider, Stack, Text } from "@mantine/core";
import {
  cv_editor_font_label,
  cv_editor_font_size_label,
  cv_editor_line_height_label,
  cv_editor_margin_horizontal_label,
  cv_editor_margin_vertical_label,
  cv_editor_paper_label,
  cv_editor_paragraph_spacing_label,
  cv_editor_settings_heading,
  cv_editor_theme_label,
} from "#/paraglide/messages.js";
import type { DocumentSettings, PaperSize } from "#shared/contracts/cv-editor/index.ts";
import type { FontOption } from "#client/lib/cvEditor/fonts.ts";

interface SettingsPanelProps {
  settings: DocumentSettings;
  fonts: FontOption[];
  onChange: (patch: Partial<DocumentSettings>) => void;
}

/** Pure settings controls (004 FR-023–FR-028, ranges per Q4). */
export function SettingsPanel({ settings, fonts, onChange }: SettingsPanelProps) {
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <Text fw={600}>{cv_editor_settings_heading()}</Text>
        <Select
          label={cv_editor_paper_label()}
          value={settings.paperSize}
          onChange={(value) => {
            if (value) onChange({ paperSize: value as PaperSize });
          }}
          data={[
            { value: "A4", label: "A4 (210 × 297 mm)" },
            { value: "Letter", label: "US Letter (215.9 × 279.4 mm)" },
          ]}
        />
        <NumberInput
          label={cv_editor_margin_vertical_label()}
          min={5}
          max={50}
          step={1}
          value={settings.marginVerticalMm}
          onChange={(value) => {
            if (typeof value === "number") onChange({ marginVerticalMm: value });
          }}
        />
        <NumberInput
          label={cv_editor_margin_horizontal_label()}
          min={5}
          max={50}
          step={1}
          value={settings.marginHorizontalMm}
          onChange={(value) => {
            if (typeof value === "number") onChange({ marginHorizontalMm: value });
          }}
        />
        <Select
          label={cv_editor_font_label()}
          searchable
          value={settings.fontFamily}
          onChange={(value) => {
            if (value) onChange({ fontFamily: value });
          }}
          data={fonts.map((f) => f.family)}
        />
        <NumberInput
          label={cv_editor_font_size_label()}
          min={8}
          max={24}
          step={1}
          value={settings.fontSizePx}
          onChange={(value) => {
            if (typeof value === "number") onChange({ fontSizePx: value });
          }}
        />
        <Stack gap="xs">
          <Text size="sm">{cv_editor_line_height_label()}</Text>
          <Slider
            thumbLabel={cv_editor_line_height_label()}
            min={1}
            max={2}
            step={0.1}
            value={settings.lineHeight}
            onChange={(value) => onChange({ lineHeight: value })}
          />
        </Stack>
        <Stack gap="xs">
          <Text size="sm">{cv_editor_paragraph_spacing_label()}</Text>
          <Slider
            thumbLabel={cv_editor_paragraph_spacing_label()}
            min={0}
            max={24}
            step={1}
            value={settings.paragraphSpacingPx}
            onChange={(value) => onChange({ paragraphSpacingPx: value })}
          />
        </Stack>
        <ColorInput
          label={cv_editor_theme_label()}
          value={settings.themeColor}
          onChange={(value) => onChange({ themeColor: value })}
        />
      </Stack>
    </Paper>
  );
}
