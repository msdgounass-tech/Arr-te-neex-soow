import type { PartialMessages } from "../index";
import core from "./en/core";
import pub from "./en/public";
import account from "./en/account";
import owner from "./en/owner";
import admin from "./en/admin";
import pages from "./en/pages";

/** English. Any missing key falls back to French. */
const en: PartialMessages = { ...core, ...pub, ...account, ...owner, ...admin, ...pages };
export default en;
