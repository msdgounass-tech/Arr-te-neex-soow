import { Icon } from "@/components/ui/Icon";

/** Signature visuelle de Shoppy AI : utilisée uniquement là où l'intelligence artificielle intervient. */
export function AiBadge({ label = "Shoppy AI" }: { label?: string }) {
  return <span className="ai-badge"><Icon name="sparkles" size={13} />{label}</span>;
}
