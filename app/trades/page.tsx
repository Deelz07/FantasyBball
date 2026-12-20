import type { Metadata } from "next";

import { SiteNav } from "@/components/SiteNav";
import { TradeBoard } from "@/components/TradeBoard";

export const metadata: Metadata = {
  title: "Trades | Fantasy Basketball",
  description:
    "Compare rest-of-season projection ranks with season and last-30 ranks, then find the trades those gaps point to.",
};

export default function TradesPage() {
  return (
    <main>
      <SiteNav current="trades" />
      <TradeBoard />
    </main>
  );
}
