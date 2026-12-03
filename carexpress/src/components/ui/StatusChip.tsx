import { clsx } from "clsx";

const TONES: Record<string, string> = {
  success: "bg-success-50 text-success",
  danger: "bg-danger-50 text-danger",
  brand: "bg-brand-50 text-brand-700",
  neutral: "bg-surface text-muted",
  dark: "bg-ink text-white",
};

const MAP: Record<string, keyof typeof TONES> = {
  confirmed: "success", in_progress: "dark", completed: "neutral", cancelled: "danger", expired: "neutral", pending_payment: "brand",
  paid: "success", deposit_paid: "brand", unpaid: "brand", cash_pending: "brand", cash_declared: "success", refunded: "neutral", partially_refunded: "neutral",
  succeeded: "success", failed: "danger", pending: "brand", processed: "success",
  approved: "success", rejected: "danger", missing: "neutral",
  published: "success", pending_review: "brand", draft: "neutral", paused: "neutral", suspended: "danger", archived: "neutral",
  active: "success", deleted: "neutral", open: "brand", closed: "neutral", resolved: "success", in_review: "brand",
};

export function StatusChip({ status, label, className }: { status: string; label: string; className?: string }) {
  return <span className={clsx("chip", TONES[MAP[status] || "neutral"], className)}>{label}</span>;
}
