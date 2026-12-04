import { redirect } from "next/navigation";

// Les adresses sont regroupées avec le profil.
export default function AddressesPage() { redirect("/compte/profil#adresses"); }
