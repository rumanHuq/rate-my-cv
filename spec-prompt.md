# Feature: Integrate a Full-Featured Markdown CV Editor

## Objective

Implement a complete Markdown-based CV/resume editor inspired by Oh My CV ([https://ohmycv.app/](https://ohmycv.app/)).

Reference repository:
[https://github.com/Renovamen/oh-my-cv](https://github.com/Renovamen/oh-my-cv)

The CV editor must be accessible at `/cv-editor` assuming user is authenticated

## Product Requirements

Implement the following capabilities

### 1. Markdown Editor

Provide a Markdown-based resume authoring interface.

Support:

- Headings.
- Paragraphs.
- Ordered and unordered lists.
- Nested lists.
- Bold and italic formatting.
- Hyperlinks.
- Inline code and code blocks.
- Horizontal separators.
- Multiline editing.
- Specialized syntax required by the advanced document features.

Markdown must remain the authoritative editable representation of the resume.

### 3. Live Document Preview

Provide a real-time rendered document preview.

Requirements:

- Update the preview when Markdown content changes.
- Reflect typography and appearance settings.
- Reflect page dimensions and margins.
- Display page boundaries.
- Support multiple pages.
- Preserve the original Markdown source.
- Handle invalid Markdown gracefully.

### 4. Document Rendering and Extensions

Implement Markdown rendering with support for:

- Standard Markdown syntax.
- Iconify icons.
- KaTeX mathematical notation.
- Document cross-references.
- Automatic casing corrections.
- Explicit line breaks.
- Explicit page breaks.
- Custom CSS.

The following reference syntax should be supported:

- `\\[10px]` — explicit line break with spacing.
- `\newpage` — explicit page break.

Support inline and block mathematical expressions.

Support references between document elements using the reference application's syntax. Inspect the reference implementation to establish the exact syntax and behaviour.

Casing correction should support known brand-name corrections, such as `Github` to `GitHub`, without modifying unrelated text.

### 5. Automatic Pagination Engine

Implement automatic pagination based on:

- Page dimensions.
- Page margins.
- Font family.
- Font size and line height.
- Rendered content dimensions.
- Explicit page-break instructions.

Requirements:

- Automatically distribute document content across pages.
- Create additional pages when content exceeds available space.
- Prevent unintended clipping and content loss.
- Recalculate pagination when content or document settings change.
- Handle paragraphs, headings and lists crossing page boundaries.
- Support explicit page breaks.
- Keep preview pagination consistent with PDF output.

The pagination engine must be treated as a distinct subsystem rather than simple CSS overflow.

### 6. Page Configuration

Support:

- A4 paper size.
- US Letter paper size.
- Configurable page margins.
- Automatic recalculation when page settings change.
- Independent configuration for each resume.

Investigate the reference implementation for additional page-layout options.

### 7. Typography Customization

Support:

- Google Fonts integration.
- Font selection.
- Document line-height customization.
- Consistent typography in preview and PDF output.
- Appropriate fallbacks when external fonts cannot load.

### 8. Appearance Customization

Support:

- Document theme colours.
- Line-height configuration.
- Custom CSS.
- Independent settings for each resume.
- Live preview updates.

Custom CSS must be scoped to the CV document and must not unintentionally affect the existing application or landing page.

### 9. PDF Export

Users must be able to export their resumes as PDF documents.

Requirements:

- A4 and US Letter support.
- Correct page dimensions.
- Accurate pagination.
- Consistent typography.
- Preserved document styling.
- Preserved supported icons.
- Preserved mathematical notation.
- No unintended clipping.
- Downloadable PDF output.
- Graceful error handling.

The exported PDF should visually correspond to the paginated document preview.

## Application Integration Requirements

The feature must integrate into the existing TanStack Start application.

### Architecture

- Reuse the existing application framework and infrastructure.
- Implement CV functionality as a distinct feature domain.
- Keep CV-specific components and business logic isolated.
- Keep resume persistence independent of unrelated application state.
- Avoid introducing a separate application, deployment or development server.
- Do not use an iframe to embed the CV editor.
- Respect existing project conventions and architecture.

### Rendering Constraints

- Respect TanStack Start's server-side rendering and hydration model.
- Browser-specific APIs must only be accessed in appropriate client-side contexts.
- Avoid accessing localStorage or DOM measurement APIs during server rendering.
- Ensure document rendering does not cause hydration inconsistencies.

## Quality Requirements

The implementation must include appropriate automated tests.

Prioritize deterministic tests for document rendering and pagination.
