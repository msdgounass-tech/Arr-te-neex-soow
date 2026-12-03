"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { markNotificationsReadAction } from "@/app/actions";

export function MarkAllRead({ label }: { label: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <button className="btn btn-outline btn-sm" disabled={pending} onClick={() => start(async () => { await markNotificationsReadAction(); router.refresh(); })}>{label}</button>;
}
