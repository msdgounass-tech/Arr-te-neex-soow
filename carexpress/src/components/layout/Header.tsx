import { currentUser } from "@/server/session";
import { unreadCounts } from "@/server/services/social";
import { HeaderClient } from "./HeaderClient";

export async function Header() {
  const user = await currentUser();
  const counts = user ? await unreadCounts(user.id).catch(() => ({ notifications: 0, messages: 0 })) : { notifications: 0, messages: 0 };
  return (
    <HeaderClient
      user={user ? { name: user.fullName, isOwner: user.isOwner, isAdmin: !!user.admin, verified: user.emailVerified && user.phoneVerified } : null}
      counts={counts}
    />
  );
}
