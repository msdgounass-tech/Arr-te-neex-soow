import { redirect } from "next/navigation";

// La sécurité du compte est regroupée avec les paramètres.
export default function SecurityPage() { redirect("/compte/parametres#securite"); }
