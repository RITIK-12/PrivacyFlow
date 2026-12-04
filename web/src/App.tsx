import { useEffect } from "react";
import { api } from "./api/client";
import { Shell } from "./components/Shell";
import { useRoute, useLinkHandler } from "./lib/router";
import { useAsync } from "./lib/useAsync";
import { Overview } from "./pages/Overview";
import { Traces } from "./pages/Traces";
import { PolicyPage } from "./pages/Policy";

export function App() {
  const route = useRoute();
  const meta = useAsync(() => api.meta(), []);
  const onLink = useLinkHandler();

  useEffect(() => {
    const titles: Record<string, string> = {
      overview: "Results",
      traces: "Traces",
      policy: "Policy",
      notfound: "Not found",
    };
    document.title = `${titles[route.page]} | PrivacyFlow`;
  }, [route.page]);

  return (
    <Shell route={route} meta={meta.data}>
      {route.page === "overview" && <Overview meta={meta.data} />}
      {route.page === "traces" && <Traces meta={meta.data} metaError={meta.error} scenarioId={route.scenario} />}
      {route.page === "policy" && <PolicyPage />}
      {route.page === "notfound" && (
        <div className="mx-auto max-w-[760px] px-6 py-24">
          <h1 className="text-[28px] font-semibold">This page does not exist</h1>
          <p className="mt-2 text-muted">Go back to the evaluation results or open the trace explorer.</p>
          <div className="mt-6 flex gap-3">
            <a href="/" onClick={onLink} className="rounded-md bg-text px-3 py-2 text-[14px] font-medium text-night">
              Open results
            </a>
            <a href="/traces" onClick={onLink} className="rounded-md border border-line-strong px-3 py-2 text-[14px]">
              Open traces
            </a>
          </div>
        </div>
      )}
    </Shell>
  );
}
