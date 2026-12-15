import { Alert, Container, Stack, Text, Title } from "@mantine/core";
import { ConnectWithOpenRouter } from "#client/components/auth/ConnectWithOpenRouter/ConnectWithOpenRouter.tsx";
import type { AuthError } from "#shared/contracts/auth/index.ts";

const ERROR_MESSAGES: Record<AuthError, string> = {
  denied: "OpenRouter authentication was cancelled. You can try again when you're ready.",
  invalid: "That sign-in link was invalid or has expired. Please try connecting again.",
  missing_verifier: "We couldn't find your in-progress sign-in. Please try connecting again.",
  state_mismatch:
    "That sign-in link didn't match your browser session. Please try connecting again.",
  exchange_failed: "We couldn't complete sign-in with OpenRouter. Please try again.",
  session_expired: "Your session has ended. Please sign in with OpenRouter again.",
};

interface LandingProps {
  returnTo?: string;
  authError?: AuthError;
}

/** Data-aware landing page (Principle VII): sign-in prompt for visitors (FR-001). */
export function Landing({ returnTo, authError }: LandingProps) {
  return (
    <Container size="sm" py="xl">
      <Stack gap="lg" align="center">
        <Title order={1}>Rate My CV</Title>
        <Text ta="center">
          See how your CV performs against applicant tracking systems. To continue, sign in with
          your OpenRouter account — analyses run on your own account and model.
        </Text>
        {authError ? (
          <Alert color="red" role="alert" w="100%">
            {ERROR_MESSAGES[authError]}
          </Alert>
        ) : null}
        <ConnectWithOpenRouter returnTo={returnTo} />
      </Stack>
    </Container>
  );
}
