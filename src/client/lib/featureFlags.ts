/**
 * Named feature flags (Constitution XIII): unfinished work merges to
 * trunk behind a default-off flag. This is the first-flagged feature's
 * mechanism pick: a compile-time module const (no env plumbing, no
 * server config exposure). Flip in the delivery slice; remove the
 * module + its route check in the post-release removal chore.
 */
export const cvEditorEnabled = true;
