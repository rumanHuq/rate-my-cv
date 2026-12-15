import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Container, Group, Stack, Text, Title } from "@mantine/core";
import { SignOutButton } from "#/components/SignOutButton/SignOutButton.tsx";
import { signOutFn } from "#/serverFunctions/authFunctions.ts";

interface AppPageProps {
  userId: string | null;
}

/** Protected page (FR-006): reachable only with a valid session. */
export function AppPage({ userId }: AppPageProps) {
  const navigate = useNavigate();
  const signOut = useServerFn(signOutFn);
  const [pending, setPending] = useState(false);

  const handleSignOut = async () => {
    setPending(true);
    try {
      await signOut();
      await navigate({ to: "/" });
    } finally {
      setPending(false);
    }
  };

  return (
    <Container size="md" py="xl">
      <Stack gap="md">
        <Group justify="space-between">
          <Title order={1}>Your dashboard</Title>
          <SignOutButton onSignOut={handleSignOut} pending={pending} />
        </Group>
        <Text>
          {userId ? `Signed in with OpenRouter (user ${userId}).` : "Signed in with OpenRouter."}{" "}
          Your CV analysis tools will appear here.
        </Text>
      </Stack>
    </Container>
  );
}
