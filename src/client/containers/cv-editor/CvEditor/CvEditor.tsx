import { useMemo, useState } from "react";
import { Alert, Button, Container, Group, Modal, Stack, Text, Title } from "@mantine/core";
import {
  cv_editor_cancel,
  cv_editor_casing_corrected,
  cv_editor_correct_casing,
  cv_editor_custom_css_invalid,
  cv_editor_delete_confirm_action,
  cv_editor_delete_confirm_body,
  cv_editor_delete_confirm_title,
  cv_editor_export_failed,
  cv_editor_export_label,
  cv_editor_loading,
  cv_editor_preview_label,
  cv_editor_source_label,
  cv_editor_storage_warning,
  cv_editor_title,
} from "#/paraglide/messages.js";
import { CrossTabPrompt } from "#client/components/cv-editor/CrossTabPrompt/CrossTabPrompt.tsx";
import { CustomCssEditor } from "#client/components/cv-editor/CustomCssEditor/CustomCssEditor.tsx";
import { DocumentPreview } from "#client/components/cv-editor/DocumentPreview/DocumentPreview.tsx";
import { ResumeBar } from "#client/components/cv-editor/ResumeBar/ResumeBar.tsx";
import { MarkdownEditor } from "#client/components/cv-editor/MarkdownEditor/MarkdownEditor.tsx";
import { SettingsPanel } from "#client/components/cv-editor/SettingsPanel/SettingsPanel.tsx";
import { useCvEditorStore } from "#client/hooks/useCvEditorStore.ts";
import { useDocumentFont } from "#client/hooks/useDocumentFont.ts";
import { usePagination } from "#client/hooks/usePagination.ts";
import { CURATED_FONTS, loadGoogleFont } from "#client/lib/cvEditor/fonts.ts";
import {
  buildPrintSnapshot,
  buildPrintStylesheet,
  runPrintExport,
} from "#client/lib/cvEditor/printExport.ts";
import { applyCasingToSource } from "#client/lib/cvEditor/casing.ts";
import { compileCustomCss } from "#client/lib/cvEditor/customCss.ts";
import { renderMarkdown } from "#client/lib/cvEditor/markdown.ts";
import { sanitizeHtml } from "#client/lib/cvEditor/sanitize.ts";

interface CvEditorProps {
  partitionId: string | null;
}

/**
 * State-aware CV editor container (004 US1): wires store → markdown →
 * pagination → preview. All browser-only work happens in hooks/effects
 * after load, so SSR markup never contains stored resume content (FR-002).
 */
export function CvEditor({ partitionId }: CvEditorProps) {
  const store = useCvEditorStore({ partitionId });
  const active = store.activeResume;
  const source = active?.source ?? "";

  const html = useMemo(
    () => (store.status === "ready" && active ? sanitizeHtml(renderMarkdown(source)) : ""),
    [active, source, store.status],
  );

  // Custom CSS: compile scoped derivation per render; the last-valid
  // compiled text per resume is retained in state (updated only from
  // the change handler) so invalid typing keeps prior styling (FR-029).
  const [lastValidCss, setLastValidCss] = useState<{ resumeId: string; cssText: string }>({
    resumeId: "",
    cssText: "",
  });
  const activeId = active?.id ?? "";
  const activeCustomCss = active?.customCss ?? "";
  const compiledCss = useMemo(
    () => compileCustomCss(activeCustomCss, { keyframeSuffix: `-${activeId.slice(0, 8)}` }),
    [activeCustomCss, activeId],
  );
  const customCssText = active
    ? compiledCss.ok
      ? compiledCss.cssText
      : lastValidCss.resumeId === active.id
        ? lastValidCss.cssText
        : ""
    : null;
  const customCssError = active && !compiledCss.ok ? cv_editor_custom_css_invalid() : null;
  const handleCustomCssChange = (value: string) => {
    store.setCustomCss(value);
    if (!active) return;
    const result = compileCustomCss(value, { keyframeSuffix: `-${active.id.slice(0, 8)}` });
    if (result.ok) setLastValidCss({ resumeId: active.id, cssText: result.cssText });
  };

  const font = useDocumentFont(active?.settings.fontFamily ?? "Inter");

  const { pages, whenSettled } = usePagination({
    html,
    settings: active?.settings ?? {
      paperSize: "A4",
      marginVerticalMm: 15,
      marginHorizontalMm: 15,
      fontFamily: "Inter",
      fontSizePx: 14,
      lineHeight: 1.4,
      paragraphSpacingPx: 6,
      themeColor: "#2563eb",
    },
    canMeasure: store.status === "ready" && active !== null && !font.isLoading,
    measureTick: font.readyTick,
    customCssText,
  });

  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [casingReport, setCasingReport] = useState<string | null>(null);

  const handleCorrectCasing = () => {
    if (!active) return;
    const result = applyCasingToSource(active.source);
    if (result.changed.length > 0) store.setSource(result.code);
    const pairs = [...new Set(result.changed.map((c) => `${c.from} → ${c.to}`))].join(" · ");
    setCasingReport(
      `${cv_editor_casing_corrected({ count: result.changed.length })}${pairs ? ` ${pairs}` : ""}`,
    );
  };

  const handleExport = async () => {
    if (!active) return;
    setExportError(null);
    try {
      store.flush();
      await loadGoogleFont(active.settings.fontFamily);
      await whenSettled();
      const snapshot = buildPrintSnapshot({
        name: active.name,
        pages,
        settings: active.settings,
      });
      runPrintExport(snapshot, {
        print: () => window.print(),
        setTitle: (title) => {
          document.title = title;
        },
        getTitle: () => document.title,
      });
    } catch {
      setExportError(cv_editor_export_failed());
    }
  };

  if (store.status === "loading" || !active) {
    return (
      <Container size="md" py="xl">
        <Text>{cv_editor_loading()}</Text>
      </Container>
    );
  }

  return (
    <>
      <Container size="xl" py="xl" className="rmc-cv-screen-root">
        <Stack gap="md">
          <Group justify="space-between">
            <Title order={1}>{cv_editor_title()}</Title>
            <Button onClick={() => void handleExport()}>{cv_editor_export_label()}</Button>
          </Group>
          {exportError ? (
            <Alert color="red" role="alert">
              {exportError}
            </Alert>
          ) : null}
          <ResumeBar
            resumes={store.envelope?.resumes ?? []}
            activeId={active.id}
            onSelect={(id) => store.switchResume(id)}
            onCreate={() => store.createResume()}
            onRename={(id, name) => store.renameResume(id, name)}
            onDeleteRequest={() => setDeleteConfirmOpen(true)}
          />
          {store.memoryOnly ? (
            <Alert color="yellow" role="alert">
              {cv_editor_storage_warning()}
            </Alert>
          ) : null}
          <Group align="flex-start" grow>
            <Stack gap="md">
              <MarkdownEditor
                label={cv_editor_source_label()}
                value={source}
                onChange={(value) => store.setSource(value)}
              />
              <Group>
                <Button variant="light" size="compact-sm" onClick={handleCorrectCasing}>
                  {cv_editor_correct_casing()}
                </Button>
              </Group>
              {casingReport ? (
                <Alert color="blue" role="status">
                  {casingReport}
                </Alert>
              ) : null}
              <SettingsPanel
                settings={active.settings}
                fonts={CURATED_FONTS}
                onChange={(patch) => store.updateSettings(patch)}
              />
              <CustomCssEditor
                value={active.customCss}
                error={customCssError}
                onChange={handleCustomCssChange}
              />
            </Stack>
            <Stack gap="xs">
              <Text fw={600}>{cv_editor_preview_label()}</Text>
              <DocumentPreview
                pages={pages}
                settings={active.settings}
                customCssText={customCssText}
              />
            </Stack>
          </Group>
          <Modal
            opened={deleteConfirmOpen}
            onClose={() => setDeleteConfirmOpen(false)}
            title={cv_editor_delete_confirm_title()}
            centered
          >
            <Text size="sm">{cv_editor_delete_confirm_body()}</Text>
            <Group justify="flex-end" mt="md">
              <Button variant="outline" onClick={() => setDeleteConfirmOpen(false)}>
                {cv_editor_cancel()}
              </Button>
              <Button
                color="red"
                onClick={() => {
                  store.deleteResume(active.id);
                  setDeleteConfirmOpen(false);
                }}
              >
                {cv_editor_delete_confirm_action()}
              </Button>
            </Group>
          </Modal>
          <CrossTabPrompt
            opened={store.conflict !== null}
            onKeepMine={() => store.keepMine()}
            onLoadLatest={() => store.loadLatest()}
          />
        </Stack>
      </Container>
      <div className="rmc-cv-print-root" aria-hidden="true">
        <style>{buildPrintStylesheet(active.settings.paperSize)}</style>
        <DocumentPreview
          pages={pages}
          settings={active.settings}
          customCssText={customCssText}
          sheetTestId="cv-page-print"
        />
      </div>
    </>
  );
}
