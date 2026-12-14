import { createFileRoute } from "@tanstack/react-router";

function Home() {
  return (
    <div>
      <p>Let's go'</p>
    </div>
  );
}

export const Route = createFileRoute("/")({ component: Home });
