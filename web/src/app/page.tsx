import { Audience } from "@/components/Audience";
import { Cta, Footer } from "@/components/Closing";
import { Faq } from "@/components/Faq";
import { Hero } from "@/components/Hero";
import { InspectWindow } from "@/components/InspectWindow";
import { LaunchSection } from "@/components/LaunchSection";
import { Nav } from "@/components/Nav";
import { Principles } from "@/components/Principles";
import { ProofCard } from "@/components/ProofCard";
import { Proofs, Sources } from "@/components/Sections";
import { Status } from "@/components/Status";
import { StickyFacts } from "@/components/StickyFacts";
import { Watch } from "@/components/Watch";

export default function Home() {
  return (
    <>
      <Nav variant="landing" />
      <main>
        <Hero />
        <InspectWindow />
        <Sources />
        <Proofs />
        <StickyFacts />
        <Principles />
        <Audience />
        <Watch />
        <LaunchSection />
        <ProofCard />
        <Status />
        <Faq />
        <Cta />
      </main>
      <Footer />
    </>
  );
}
