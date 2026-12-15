import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useChat } from "@tanstack/ai-react";
import { Alert, Button, Group, Stack, Text, Textarea, Title } from "@mantine/core";
import { useNavigate } from "@tanstack/react-router";
import {
  analysisSchema,
  ERROR_MESSAGES,
  type Analysis,
  type ModelOption,
} from "#shared/contracts/cv-analysis/analysis.schema.ts";
import {
  RUBRIC_VERSION,
  band as scoreBand,
  overallScore,
  topPriorities,
} from "#shared/contracts/cv-analysis/analysis-scoring.ts";
import { signOutRequest } from "#client/api/authApi.ts";
import {
  CvAnalysisApiError,
  createAnalysisConnection,
  fetchModelList,
  parseCvFile,
} from "#client/api/cvAnalysisApi.ts";
import {
  DebugAnalysisView,
  type DebugErrorInfo,
  type DebugTiming,
} from "#client/components/cv-analysis/DebugAnalysisView/DebugAnalysisView.tsx";
import { CvFileInput } from "#client/components/cv-analysis/CvFileInput/CvFileInput.tsx";
import { ModelSelector } from "#client/components/cv-analysis/ModelSelector/ModelSelector.tsx";
import { DerivedScoreSummary } from "#client/components/cv-analysis/DerivedScoreSummary/DerivedScoreSummary.tsx";
import { PrivacyNotice } from "#client/components/cv-analysis/PrivacyNotice/PrivacyNotice.tsx";
import {
  acknowledgePrivacyNotice,
  hasAcknowledgedPrivacyNotice,
} from "#client/lib/cvAnalysisPrivacyNotice.ts";

/**
 * State-aware Phase 0 page: owns upload/parse state, model selection, the
 * useChat stream, and debug timing derivation. Components stay props-only.
 */
function extractRawText(error: Error): string | null {
  const direct = (error as { rawText?: unknown }).rawText;
  if (typeof direct === "string") return direct;
  const metadata = (error as { metadata?: { tanstack?: { rawText?: unknown } } }).metadata;
  return typeof metadata?.tanstack?.rawText === "string" ? metadata.tanstack.rawText : null;
}

function extractCode(error: Error): string | null {
  const code = (error as { code?: unknown }).code;
  if (typeof code === "string") return code;
  return error.name || null;
}

function mapDebugError(error: Error | undefined): DebugErrorInfo | null {
  if (!error) return null;
  const code = extractCode(error);
  const haystack = `${code ?? ""} ${error.message}`.toLowerCase();
  let exemplar: string = ERROR_MESSAGES.upstream_error;
  if (code === "session_expired" || haystack.includes("session_expired")) {
    // 003: must precede the 401 → unauthenticated branch below.
    exemplar = ERROR_MESSAGES.session_expired;
  } else if (
    haystack.includes("structured-output-parse-failed") ||
    haystack.includes("structured-output-validation-failed") ||
    haystack.includes("validation")
  ) {
    exemplar = ERROR_MESSAGES.validation_failed;
  } else if (haystack.includes("429") || haystack.includes("rate")) {
    exemplar = ERROR_MESSAGES.rate_limited;
  } else if (
    haystack.includes("truncat") ||
    haystack.includes("max_tokens") ||
    haystack.includes("output limit")
  ) {
    exemplar = ERROR_MESSAGES.truncated;
  } else if (code === "unauthenticated" || haystack.includes("401")) {
    exemplar = ERROR_MESSAGES.unauthenticated;
  }
  return { message: exemplar, rawText: extractRawText(error), code };
}

const subscribeNoop = () => () => {};
const getServerAcknowledgedSnapshot = () => false;

export function AnalyzeCv() {
  const navigate = useNavigate();
  const [jobDescription, setJobDescription] = useState("");
  const [cvText, setCvText] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [models, setModels] = useState<ModelOption[]>([]);
  const [modelId, setModelId] = useState<string | null>(null);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [includeNonStrict, setIncludeNonStrict] = useState(false);
  const storedAcknowledged = useSyncExternalStore(
    subscribeNoop,
    hasAcknowledgedPrivacyNotice,
    getServerAcknowledgedSnapshot,
  );
  const [localAcknowledged, setLocalAcknowledged] = useState(false);
  const privacyAcknowledged = storedAcknowledged || localAcknowledged;

  function handleAcknowledgePrivacy() {
    acknowledgePrivacyNotice();
    setLocalAcknowledged(true);
    setFormError(null);
  }
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const modelIdRef = useRef<string | null>(null);

  const selectModel = useCallback((id: string | null) => {
    modelIdRef.current = id;
    setModelId(id);
  }, []);
  const [timing, setTiming] = useState<DebugTiming>({
    startedAt: null,
    firstFieldAt: null,
    finishedAt: null,
    deliveryMode: "unknown",
  });

  const connection = useMemo(() => createAnalysisConnection(), []);
  const [threadId] = useState(() => crypto.randomUUID());
  const chat = useChat({ connection, outputSchema: analysisSchema, threadId });
  const { sendMessage, isLoading, partial, final, error, messages, stop } = chat;

  useEffect(() => {
    let cancelled = false;
    fetchModelList(includeNonStrict)
      .then((list) => {
        if (cancelled) return;
        setModels(list.models);
        setModelsError(null);
        const current = modelIdRef.current;
        const currentAvailable = current !== null && list.models.some((m) => m.id === current);
        if (!currentAvailable && list.defaultModelId) {
          if (current !== null) {
            const fallback = list.models.find((m) => m.id === list.defaultModelId);
            setFallbackNotice(
              `Your selected model is no longer available. Using ${fallback?.label ?? list.defaultModelId}.`,
            );
          }
          selectModel(list.defaultModelId);
        } else if (!currentAvailable) {
          selectModel(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (err instanceof CvAnalysisApiError && err.code === "session_expired") {
          void navigate({ to: "/", search: { auth_error: "session_expired" } });
          return;
        }
        if (err instanceof CvAnalysisApiError && err.status === 401) {
          void navigate({ to: "/" });
          return;
        }
        setModelsError(err instanceof Error ? err.message : ERROR_MESSAGES.catalog_unavailable);
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, includeNonStrict, selectModel]);

  const hasPartial =
    partial !== null && typeof partial === "object" && Object.keys(partial).length > 0;
  // Render-phase derived timing (React-endorsed adjust-state-during-render
  // pattern): timestamps are recorded the first render each condition holds.
  if (hasPartial && timing.firstFieldAt === null && timing.startedAt !== null) {
    setTiming((t) => ({ ...t, firstFieldAt: Date.now(), deliveryMode: "progressive" }));
  }
  if (final && timing.finishedAt === null) {
    setTiming((t) => ({
      ...t,
      finishedAt: Date.now(),
      deliveryMode: t.firstFieldAt !== null || hasPartial ? "progressive" : "all-at-once",
    }));
  }
  if (error && timing.finishedAt === null) {
    setTiming((t) => (t.finishedAt === null ? { ...t, finishedAt: Date.now() } : t));
  }

  useEffect(() => {
    const message = error ? mapDebugError(error)?.message : undefined;
    if (message === ERROR_MESSAGES.session_expired) {
      // Stream already started, so the server could not clear the cookie;
      // sign out client-side, then land with the expiry notice (003).
      void (async () => {
        await signOutRequest().catch(() => undefined);
        await navigate({ to: "/", search: { auth_error: "session_expired" } });
      })();
    } else if (message === ERROR_MESSAGES.unauthenticated) {
      void navigate({ to: "/" });
    }
  }, [error, navigate]);

  async function handleFile(file: File | null) {
    setParseError(null);
    setSelectedFile(file);
    if (!file) {
      setCvText(null);
      return;
    }
    setParsing(true);
    try {
      const result = await parseCvFile(file);
      setCvText(result.text);
    } catch (err) {
      setCvText(null);
      if (err instanceof CvAnalysisApiError && err.status === 401) {
        void navigate({ to: "/" });
        return;
      }
      setParseError(err instanceof Error ? err.message : ERROR_MESSAGES.parse_failed);
    } finally {
      setParsing(false);
    }
  }

  async function handleAnalyze() {
    setFormError(null);
    if (!privacyAcknowledged) {
      setFormError("Please acknowledge the privacy notice before running an analysis.");
      return;
    }
    if (!cvText || cvText.trim().length === 0) {
      setFormError("Please upload a CV file first.");
      return;
    }
    if (jobDescription.trim().length === 0) {
      setFormError("Please paste the job description.");
      return;
    }
    if (!modelId) {
      setFormError(ERROR_MESSAGES.no_eligible_model);
      return;
    }
    setTiming({
      startedAt: Date.now(),
      firstFieldAt: null,
      finishedAt: null,
      deliveryMode: "unknown",
    });
    await sendMessage("Analyze the CV against the job description.", {
      body: { modelId, cvText, jobDescription, includeNonStrictModels: includeNonStrict },
      whenBusy: "interrupt",
    });
  }

  const data = (final ?? (hasPartial ? partial : null)) as Analysis | null;
  const debugError = mapDebugError(error);
  const derivedScore = data ? overallScore(data.categories) : null;
  const derivedBand = scoreBand(derivedScore);
  const derivedPriorities = data ? topPriorities(data) : [];

  return (
    <Stack gap="md">
      <Title order={2}>Analyze your CV</Title>

      {!privacyAcknowledged && <PrivacyNotice onAcknowledge={handleAcknowledgePrivacy} />}

      {modelsError && (
        <Alert color="red" role="alert" title="Model list unavailable">
          {modelsError}
        </Alert>
      )}

      <ModelSelector
        models={models}
        value={modelId}
        onChange={selectModel}
        includeNonStrict={includeNonStrict}
        onIncludeNonStrictChange={setIncludeNonStrict}
        fallbackNotice={fallbackNotice}
      />

      <CvFileInput
        value={selectedFile}
        onChange={(f) => void handleFile(f)}
        error={parseError}
        disabled={parsing}
      />
      {parsing && <div role="status">Reading your CV…</div>}

      <Textarea
        label="Job description"
        placeholder="Paste the job description here"
        resize="vertical"
        value={jobDescription}
        onChange={(e) => setJobDescription(e.currentTarget.value)}
      />

      {formError && (
        <Alert color="yellow" role="alert" title="Almost there">
          {formError}
        </Alert>
      )}

      <Group>
        <Button
          type="button"
          onClick={() => void handleAnalyze()}
          disabled={parsing}
          loading={isLoading && !hasPartial}
        >
          Analyze
        </Button>
        {isLoading && (
          <Button type="button" variant="default" onClick={stop}>
            Cancel
          </Button>
        )}
      </Group>

      {debugError && !isLoading && (
        <Group gap="xs" align="center">
          <Button type="button" variant="default" onClick={() => void handleAnalyze()}>
            Try again
          </Button>
          <Text size="sm" c="dimmed">
            or switch models above — your CV and job description are kept.
          </Text>
        </Group>
      )}

      <DerivedScoreSummary score={derivedScore} band={derivedBand} priorities={derivedPriorities} />

      <DebugAnalysisView
        data={data}
        isFinal={final !== null}
        error={debugError}
        isLoading={isLoading}
        modelId={modelId ?? "—"}
        rubricVersion={RUBRIC_VERSION}
        timing={timing}
        rawParts={messages}
      />
    </Stack>
  );
}
