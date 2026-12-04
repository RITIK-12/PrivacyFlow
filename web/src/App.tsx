import { useEffect } from "react";
import { api } from "./api/client";
import { Shell } from "./components/Shell";
import { useRoute, useLinkHandler } from "./lib/router";
import { useAsync } from "./lib/useAsync";
import { Overview } from "./pages/Overview";
import { Traces } from "./pages/Traces";
import { PolicyPage } from "./pages/Policy";
import { Story } from "./pages/Story";
import { AlertsPage } from "./pages/Alerts";

export function App() {
  const route = useRoute();
  const meta = useAsync(() => api.meta(), []);
  const onLink = useLinkHandler();

  useEffect(() => {
    const titles: Record<string, string> = {
      story: "A data-flow firewall for AI agents",
      overview: "Results",
      traces: "Traces",
      alerts: "Alerts",
      policy: "Policy",
      notfound: "Not found",
    };
    document.title = `${titles[route.page]} | PrivacyFlow`;
  }, [route.page]);

  return (
    <Shell route={route} meta={meta.data}>
      {route.page === "story" && <Story meta={meta.data} />}
      {route.page === "overview" && <Overview meta={meta.data} />}
      {route.page === "traces" && (
        <Traces meta={meta.data} metaError={meta.error} scenarioId={route.scenario} initialMode={route.mode} initialSeq={route.seq} />
      )}
      {route.page === "alerts" && <AlertsPage />}
      {route.page === "policy" && <PolicyPage />}
      {route.page === "notfound" && (
        <div className="mx-auto max-w-[760px] px-6 py-24">
          <p className="eyebrow">Not found</p>
          <h1 className="h2 mt-3">This page does not exist</h1>
          <p className="mt-3 text-muted">Go back to the story, or open the trace explorer.</p>
          <div className="mt-7 flex gap-3">
            <a href="/" onClick={onLink} className="btn-primary px-4 py-2 text-[14px]">
              Read the story
            </a>
            <a href="/traces" onClick={onLink} className="btn-glass px-4 py-2 text-[14px]">
              Open traces
            </a>
          </div>
        </div>
      )}
    </Shell>
  );
}
