import core from "./fr/core";
import pub from "./fr/public";
import account from "./fr/account";
import owner from "./fr/owner";
import admin from "./fr/admin";
import pages from "./fr/pages";

/** Langue de référence : toutes les clés existent en français. */
const fr = { ...core, ...pub, ...account, ...owner, ...admin, ...pages };

export default fr;
