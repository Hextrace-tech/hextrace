"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { isAddress } from "viem";
import { AuctionView } from "@/components/launchpad/AuctionView";
import { NeedsDeploy, Notice } from "@/components/launchpad/ui";

// The auction is named in the query (?a=0x…), which is only known in the browser, so the view sits behind Suspense.
export default function AuctionPage() {
  return (
    <Suspense fallback={<p className="hx-sub">Loading the sale…</p>}>
      <Inner />
    </Suspense>
  );
}

function Inner() {
  const a = useSearchParams().get("a") ?? "";
  if (!isAddress(a)) return <Notice tone="fail">This link does not name a valid sale address.</Notice>;
  return <NeedsDeploy>{(d) => <AuctionView d={d} auction={a} />}</NeedsDeploy>;
}
