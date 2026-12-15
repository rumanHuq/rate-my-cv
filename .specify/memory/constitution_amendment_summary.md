# Constitution Amendment Summary

**New version**: `1.2.0` (MINOR bump: 1 new principle added — XI. UI Consistency)  
**Previous version**: `1.1.0`  
**Last Amended**: `2026-12-15`  
**Rationale**: Added Mantine as the definitive UI component library and styling system, added UI Consistency principle, and clarified Structure and Naming Conventions principle.

## Changes Made

### 1. Added Principle XI. UI Consistency

- **UI MUST** be built from Mantine components wherever an equivalent exists. Custom components are created only when Mantine has no suitable one, and the reason is noted in the plan.
- **Styling MUST** use Mantine's own theming and styling mechanism. Ad-hoc inline styles and a second styling system MUST NOT be introduced without a recorded justification.
- **Accessibility provided by Mantine MUST NOT** be bypassed or overridden.

### 2. Modified Principle VII. Structure and Naming Conventions

- Updated `src/components/` description to clarify it holds project-specific components, including thin wrappers around Mantine components, and does not re-implement what the library provides.
- Added explicit note: "**This principle clarifies that `src/components/` holds project-specific components, including thin wrappers around Mantine components, and does not re-implement what the library provides.**"

### 3. Version Bump

- `1.1.0` → `1.2.0` (MINOR: new principle added)

### 4. README Update

- Changed **Styling: TBD** → **Styling: Mantine (component library and styling system)**

### 5. Sync Impact Report

Prepended as HTML comment at top of `.specify/memory/constitution.md`:

- Version change: `1.1.0 → 1.2.0` (MINOR: 1 new principle added: XI. UI Consistency)
- Added sections: XI. UI Consistency
- Modified principles: VII. Structure and Naming Conventions updated to reference Mantine
- Removed sections: None (styling decision resolved — Mantine is the definitive styling system)
- Templates requiring updates: ✅ plan-template.md, ✅ spec-template.md, ✅ tasks-template.md, ⚠ constitution-template.md, ⚠ README.md (pre-existing)

## Files Updated

| File                              | Change                                                                      |
| --------------------------------- | --------------------------------------------------------------------------- |
| `.specify/memory/constitution.md` | Full rewrite with Principle XI added, Principle VII updated, version bumped |
| `README.md`                       | Styling reference updated from `TBD` to `Mantine`                           |

## Validation Checks Passed

- ✅ No remaining `[ALL_CAPS` bracket tokens in constitution
- ✅ Version line matches Sync Impact Report (`1.2.0`)
- ✅ Dates in ISO format `YYYY-MM-DD` (`2026-12-15`)
- ✅ Principles are declarative using `MUST`/`SHOULD` with clear rationale
- ✅ No implementation details (languages, frameworks, APIs) in principles
- ✅ All three user-specified requirements implemented:
  1. Mantine added as fixed UI component library and styling system
  2. Principle "UI Consistency" added with all three sub-requirements
  3. Structure and naming principle clarified regarding `src/components/` and Mantine wrappers

## Suggested Commit Message

```
docs: amend constitution to v1.2.0 (add XI. UI Consistency + update VII. Structure & Naming Conventions)
```

## Readiness

The constitution is updated and validated. No further action required unless future amendments are needed. The project now has Mantine firmly established as the UI component library and styling system, with explicit rules about when custom components are permitted and accessibility must be preserved.
