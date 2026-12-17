import type { CSSProperties } from "react";
import { PAPER_SIZES, type DocumentSettings } from "#shared/contracts/cv-editor/index.ts";
import { documentFontStack } from "#client/lib/cvEditor/fonts.ts";
import "./DocumentPreview.css";

interface DocumentPreviewProps {
  /** Per page: HTML fragment strings (already sanitised upstream). */
  pages: string[][];
  settings: DocumentSettings;
  /** Compiled scoped custom CSS (US6); applied inside the document root only. */
  customCssText?: string | null;
  className?: string;
  /** Sheet test-id (screen default; print root uses its own). */
  sheetTestId?: string;
}

/**
 * Pure presentational paper sheets (004 FR-007). Page geometry comes
 * from settings; fragment HTML is produced by usePagination.
 */
export function DocumentPreview({
  pages,
  settings,
  customCssText,
  className,
  sheetTestId = "cv-page",
}: DocumentPreviewProps) {
  const paper = PAPER_SIZES[settings.paperSize];
  const style = {
    "--rmc-cv-theme": settings.themeColor,
    "--rmc-cv-para-spacing": `${settings.paragraphSpacingPx}px`,
    fontFamily: documentFontStack(settings.fontFamily),
    fontSize: `${settings.fontSizePx}px`,
    lineHeight: settings.lineHeight,
  } as CSSProperties;
  const sheetStyle: CSSProperties = {
    width: `${paper.widthMm}mm`,
    height: `${paper.heightMm}mm`,
    padding: `${settings.marginVerticalMm}mm ${settings.marginHorizontalMm}mm`,
  };
  const shown = pages.length > 0 ? pages : [[]];
  return (
    <div className={`rmc-cv-doc ${className ?? ""}`} style={style}>
      {customCssText ? <style>{customCssText}</style> : null}
      {shown.map((page, pageIndex) => (
        <section key={pageIndex} className="cv-page" style={sheetStyle} data-testid={sheetTestId}>
          {page.map((fragmentHtml, fragmentIndex) => (
            <div
              key={fragmentIndex}
              className="cv-fragment"
              dangerouslySetInnerHTML={{ __html: fragmentHtml }}
            />
          ))}
        </section>
      ))}
    </div>
  );
}
