import { Badge, Card, Group, List, Stack, Text } from "@mantine/core";
import type { FitLevel } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/** Presentational derived-score summary: all values computed by the container via shared scoring. */
export interface DerivedScoreSummaryProps {
  score: number | null;
  band: FitLevel | null;
  priorities: string[];
}

export function DerivedScoreSummary({ score, band, priorities }: DerivedScoreSummaryProps) {
  if (score === null) {
    return <Text c="dimmed">No score yet — analysis results will appear here.</Text>;
  }
  return (
    <Card withBorder padding="md">
      <Stack gap="xs">
        <Group gap="xs">
          <Text fw={700} size="lg">
            Overall score: {score}
          </Text>
          {band && <Badge variant="light">{band}</Badge>}
        </Group>
        {priorities.length > 0 && (
          <Stack gap={2}>
            <Text fw={600} size="sm">
              Top priorities
            </Text>
            <List size="sm">
              {priorities.map((p, i) => (
                <List.Item key={`${p}-${i}`}>{p}</List.Item>
              ))}
            </List>
          </Stack>
        )}
      </Stack>
    </Card>
  );
}
