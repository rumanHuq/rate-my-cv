# Clarification: 001-openrouter-pkce-auth

## Question 1: Session Storage Mechanism

**Q1 (Multiple Choice):** What session storage mechanism should be used for authentication state?

- A) In-memory session (lost on restart)
- B) Database-backed session (persistent, survives restarts)
- C) Secure HTTP-only cookie (client-side, signed)
- D) JWT stored in local storage (less secure for server-side auth)

**Recommended: B** - Database-backed session provides the best balance of persistence and security, survives process restarts, and aligns with the assumption that "the app can store session data server-side."

You can reply with the option letter (e.g., "A"), accept the recommendation by saying "yes" or "recommended", or provide your own short answer.