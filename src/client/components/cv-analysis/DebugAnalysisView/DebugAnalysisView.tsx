import { useState } from "react";
import { Alert, Badge, Button, Card, Code, Group, Stack, Text, Title } from "@mantine/core";
import type { Analysis } from "#shared/contracts/cv-analysis/analysis.schema.ts";

/**
 * Presentational debug view (FR-014): output determined entirely by props.
 * Renders only items whose key fields exist while streaming; raw model text
 * appears only inside the collapsed-by-default debug panel.
 */
export interface DebugTiming {
  startedAt: number | null;
  firstFieldAt: number | null;
  finishedAt: number | null;
  deliveryMode: "progressive" | "all-at-once" | "unknown";
}

export interface DebugErrorInfo {
  message: string;
  rawText?: string | null;
  code?: string | null;
}

export interface DebugAnalysisViewProps {
  data: Analysis | null;
  isFinal: boolean;
  error: DebugErrorInfo | null;
  isLoading: boolean;
  modelId: string;
  rubricVersion: string;
  timing: DebugTiming;
  rawParts: unknown;
}

function formatElapsed(start: number | null, end: number | null): string {
  if (start === null || end === null) return "—";
  return `${Math.max(0, end - start)} ms`;
}

export function DebugAnalysisView(props: DebugAnalysisViewProps) {
  const [debugOpen, setDebugOpen] = useState(false);
  const { data, isFinal, error, isLoading } = props;

  const statusText = error
    ? "Analysis failed"
    : isFinal
      ? "Analysis complete"
      : isLoading
        ? data
          ? "Receiving results…"
          : "Analyzing…"
        : data
          ? "Result ready"
          : "Ready";

  const categories = (data?.categories ?? []).filter(
    (c) => c && typeof c.id === "string" && typeof c.score === "number",
  );
  const gaps = (data?.gaps ?? []).filter(
    (g) => g && typeof g.requirement === "string" && typeof g.severity === "string",
  );
  const matched = (data?.keywords?.matched ?? []).filter((k) => k && typeof k.term === "string");
  const missing = (data?.keywords?.missing ?? []).filter((k) => k && typeof k.term === "string");
  const atsChecks = (data?.atsChecks ?? []).filter(
    (c) => c && typeof c.check === "string" && typeof c.passed === "boolean",
  );
  const rewrites = (data?.rewrites ?? []).filter(
    (r) => r && typeof r.original === "string" && typeof r.improved === "string",
  );

  return (
    <Stack gap="md">
      <Text role="status" aria-live="polite">
        {statusText}
      </Text>

      {error && (
        <Alert color="red" role="alert" title="Analysis failed">
          {error.message}
        </Alert>
      )}

      {data?.summary && typeof data.summary.verdict === "string" && (
        <Card withBorder padding="md">
          <Stack gap="xs">
            <Group gap="xs">
              <Title order={3}>Summary</Title>
              {typeof data.summary.fitLevel === "string" && (
                <Badge variant="light">{data.summary.fitLevel}</Badge>
              )}
            </Group>
            {typeof data.summary.jobTitle === "string" && <Text>{data.summary.jobTitle}</Text>}
            <Text>{data.summary.verdict}</Text>
          </Stack>
        </Card>
      )}

      {categories.length > 0 && (
        <Stack gap="xs">
          <Title order={3}>Categories</Title>
          {categories.map((c, i) => (
            <Stack key={`${c.id}-${i}`} gap={2}>
              <Group gap="xs">
                <Text fw={600}>{c.id}</Text>
                <Text>{c.score}</Text>
                {typeof c.rationale === "string" && <Text>{c.rationale}</Text>}
              </Group>
              {Array.isArray(c.strengths) &&
                c.strengths
                  .filter((s) => typeof s === "string")
                  .map((s, j) => (
                    <Text key={j} size="sm" c="dimmed">
                      Strength: {s}
                    </Text>
                  ))}
            </Stack>
          ))}
        </Stack>
      )}

      {(matched.length > 0 || missing.length > 0) && (
        <Stack gap="xs">
          <Title order={3}>Keywords</Title>
          {matched.map((k, i) => (
            <Text key={`m-${i}`}>
              Matched: {k.term}
              {k.evidence ? ` — “${k.evidence}”` : " — Not found in CV"}
            </Text>
          ))}
          {missing.map((k, i) => (
            <Text key={`x-${i}`}>
              Missing: {k.term} ({k.importance}){k.context ? ` — ${k.context}` : ""}
            </Text>
          ))}
        </Stack>
      )}

      {gaps.length > 0 && (
        <Stack gap="xs">
          <Title order={3}>Gaps</Title>
          {gaps.map((g, i) => (
            <Stack key={`g-${i}`} gap={2}>
              <Text fw={600}>
                {g.requirement} <Badge variant="outline">{g.severity}</Badge>{" "}
                <Badge variant="light">{g.status}</Badge>
              </Text>
              <Text>{g.evidence ? `“${g.evidence}”` : "Not found in CV"}</Text>
              <Text>{g.advice}</Text>
              {g.example && <Text>Example: {g.example}</Text>}
            </Stack>
          ))}
        </Stack>
      )}

      {atsChecks.length > 0 && (
        <Stack gap="xs">
          <Title order={3}>ATS checks</Title>
          {atsChecks.map((c, i) => (
            <Text key={`a-${i}`}>
              {c.passed ? "Passed" : "Failed"}: {c.check} — {c.detail}
              {c.fix ? ` Fix: ${c.fix}` : ""}
            </Text>
          ))}
        </Stack>
      )}

      {rewrites.length > 0 && (
        <Stack gap="xs">
          <Title order={3}>Rewrites</Title>
          {rewrites.map((r, i) => (
            <Stack key={`r-${i}`} gap={2}>
              <Text>
                <Text span fw={600}>
                  {r.section}
                </Text>{" "}
                — {r.original}
              </Text>
              <Text>Improved: {r.improved}</Text>
              <Text>{r.reason}</Text>
            </Stack>
          ))}
        </Stack>
      )}

      {!data && !error && !isLoading && (
        <Text>No analysis yet. Upload a CV and start an analysis.</Text>
      )}

      <Stack gap="xs">
        <Group>
          <Button
            type="button"
            variant="subtle"
            size="xs"
            aria-expanded={debugOpen}
            onClick={() => setDebugOpen((open) => !open)}
          >
            {debugOpen ? "Hide raw debug output" : "Show raw debug output"}
          </Button>
        </Group>
        {debugOpen && (
          <Stack gap="xs">
            <Text size="sm">
              Model: {props.modelId} · Rubric: {props.rubricVersion}
            </Text>
            <Text size="sm">
              Time to first field:{" "}
              {formatElapsed(props.timing.startedAt, props.timing.firstFieldAt)}
            </Text>
            <Text size="sm">
              Time to final: {formatElapsed(props.timing.startedAt, props.timing.finishedAt)}
            </Text>
            <Text size="sm">Delivery: {props.timing.deliveryMode}</Text>
            {error?.rawText && (
              <Stack gap={2}>
                <Text size="sm" fw={600}>
                  Raw model output (debug only)
                </Text>
                <Code block>{error.rawText}</Code>
              </Stack>
            )}
            <Stack gap={2}>
              <Text size="sm" fw={600}>
                Raw message parts
              </Text>
              <Code block>{JSON.stringify(props.rawParts, null, 2)}</Code>
            </Stack>
            {data && (
              <Stack gap={2}>
                <Text size="sm" fw={600}>
                  {isFinal ? "Final result JSON" : "Live partial JSON"}
                </Text>
                <Code block>{JSON.stringify(data, null, 2)}</Code>
              </Stack>
            )}
          </Stack>
        )}
      </Stack>
    </Stack>
  );
}
