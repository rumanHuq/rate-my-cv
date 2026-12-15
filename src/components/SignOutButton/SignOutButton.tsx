import { Button } from "@mantine/core";

interface SignOutButtonProps {
  onSignOut: () => void;
  pending?: boolean;
}

/** Presentational sign-out button; the container owns the mutation. */
export function SignOutButton({ onSignOut, pending }: SignOutButtonProps) {
  return (
    <Button variant="default" onClick={onSignOut} loading={pending}>
      Sign out
    </Button>
  );
}
