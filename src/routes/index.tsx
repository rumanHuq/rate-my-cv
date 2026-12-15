import { Demo } from "#/components/MantineDemo.tsx";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Demo });
