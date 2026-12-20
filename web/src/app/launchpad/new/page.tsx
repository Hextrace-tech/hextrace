import { redirect } from "next/navigation";

// Old links (/launchpad/new?mode=…) go to the page for that launch type; without a type, back to the choice.
export default async function Page({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  redirect(mode === "instant" ? "/launchpad/new/instant" : mode === "sale" ? "/launchpad/new/sale" : "/launchpad");
}
