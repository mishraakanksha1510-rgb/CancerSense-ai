import { Compass } from "lucide-react";
import { ButtonLink, EmptyState } from "../components/ui";

export default function NotFound() {
  return (
    <EmptyState icon={<Compass className="h-8 w-8" aria-hidden />} title="Page not found" action={<ButtonLink to="/">Back to dashboard</ButtonLink>}>
      The page you requested does not exist.
    </EmptyState>
  );
}
