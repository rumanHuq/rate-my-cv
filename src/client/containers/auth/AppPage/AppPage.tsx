import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Container, Group, Stack, Text, Title } from "@mantine/core";
import { signOutRequest } from "#client/api/authApi.ts";
import { SignOutButton } from "#client/components/auth/SignOutButton/SignOutButton.tsx";
import { AnalyzeCv } from "#client/containers/cv-analysis/AnalyzeCv/AnalyzeCv.tsx";

interface AppPageProps {
  userId: string | null;
}

/** Protected page (FR-006): reachable only with a valid session. */
export function AppPage({ userId }: AppPageProps) {
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);

  const handleSignOut = async () => {
    setPending(true);
    try {
      await signOutRequest();
      await navigate({ to: "/" });
    } finally {
      setPending(false);
    }
  };

  return (
    <Container size="md" py="xl">
      <Stack gap="md">
        <Group justify="space-between">
          <Title order={1}>Your Dashboard</Title>
          <SignOutButton onSignOut={handleSignOut} pending={pending} />
        </Group>
        <Text>
          {userId ? `Signed in with OpenRouter (user ${userId}).` : "Signed in with OpenRouter."}
        </Text>
        <AnalyzeCv />
      </Stack>
    </Container>
  );
}
