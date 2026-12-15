import { Button } from "@mantine/core";

interface ConnectWithOpenRouterProps {
  /** Internal path to return to after sign-in (defaults server-side to /app). */
  returnTo?: string;
}

/** Presentational sign-in link (Principle VII/XI: Mantine only). */
export function ConnectWithOpenRouter({ returnTo }: ConnectWithOpenRouterProps) {
  const href = returnTo
    ? `/api/auth/login?returnTo=${encodeURIComponent(returnTo)}`
    : "/api/auth/login";
  return (
    <Button component="a" href={href} size="lg">
      Connect with OpenRouter
    </Button>
  );
}
