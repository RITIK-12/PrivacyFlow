import { useEffect } from "react";
import { api } from "./api/client";
import { Shell } from "./components/Shell";
import { useAsync } from "./lib/useAsync";
import { scrollToSection } from "./lib/router";
import { Overview } from "./pages/Overview";
import { Hero, Domains, DatasetPolicy, AgentAccess } from "./pages/Board";
import { Live } from "./pages/Live";

export function App() {
  const meta = useAsync(() => api.meta(), []);

  useEffect(() => {
    document.title = "PrivacyFlow";
    const hash = window.location.hash.replace("#", "");
    if (hash) setTimeout(() => scrollToSection(hash, "auto"), 350);
  }, []);

  return (
    <Shell meta={meta.data}>
      <section id="story" className="scroll-mt-24">
        <Hero meta={meta.data} />
      </section>
      <section id="domains" className="scroll-mt-24 pt-24">
        <Domains />
      </section>
      <section id="agents" className="scroll-mt-24 pt-24">
        <AgentAccess />
      </section>
      <section id="live" className="scroll-mt-24 pt-16">
        <Live onOpenTraces={() => {}} />
      </section>
      <section id="dataset" className="scroll-mt-24 pt-24">
        <DatasetPolicy />
      </section>
      <section id="results" className="scroll-mt-24 pt-24">
        <Overview meta={meta.data} />
      </section>
    </Shell>
  );
}
