import type { Metadata } from "next";
import { CreatePage } from "@/components/launchpad/CreateForm";

export const metadata: Metadata = { title: "Fair launch · HEXTRACE" };

export default function Page() {
  return <CreatePage mode="sale" />;
}
