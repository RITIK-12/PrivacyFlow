import type {
  AlertsResponse,
  LiveSnapshot,
  EvalSummary,
  Meta,
  PolicyDoc,
  RunResponse,
  ScenarioDetail,
  ScenarioList,
} from "./types";

// Statically replaced by Vite, so fixture code is dropped from production builds.
export const USE_FIXTURES = import.meta.env.VITE_USE_FIXTURES === "1";

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { Accept: "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, "The PrivacyFlow API is not reachable. Check that the server is running.");
  }
  if (!res.ok) {
    let detail = res.statusText;
    try {
      const body = await res.json();
      if (body && typeof body.detail === "string") detail = body.detail;
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, detail || `Request failed with status ${res.status}`);
  }
  return (await res.json()) as T;
}

async function fixtures() {
  return import("../fixtures");
}

function delay<T>(value: T, ms = 220): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(structuredClone(value)), ms));
}

export interface ScenarioQuery {
  split?: "eval" | "smoke" | "all";
  vertical?: string;
  multi_agent?: boolean;
  attack?: boolean;
  q?: string;
}

export interface AlertQuery {
  mode?: string;
  threat?: string;
  severity?: string;
  vertical?: string;
  field?: string;
  channel?: string;
  status?: string;
  q?: string;
  limit?: number;
}

export const api = {
  async iam(): Promise<import("./types").IamView> {
    if (USE_FIXTURES) return delay({ enabled: false, reason: "Fixture data" }, 100);
    return request<import("./types").IamView>("/api/iam");
  },

  async liveStart(body: { set?: string; scenario_ids?: string[] }): Promise<{ session_id: string; total: number }> {
    if (USE_FIXTURES) return delay({ session_id: `live_fx_${Date.now()}`, total: body.scenario_ids ? body.scenario_ids.length : 20 }, 150);
    return request<{ session_id: string; total: number }>("/api/live", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  },

  async liveLatest(set = "smoke"): Promise<LiveSnapshot> {
    if (USE_FIXTURES) throw new ApiError(404, "No live run yet");
    return request<LiveSnapshot>(`/api/live/latest?set=${encodeURIComponent(set)}`);
  },

  async alerts(query: AlertQuery = {}): Promise<AlertsResponse> {
    if (USE_FIXTURES) {
      const fx = await fixtures();
      const items = fx.alerts.items.filter((a) =>
        (Object.entries(query) as [string, unknown][]).every(([k, v]) => {
          if (v === undefined || v === "" || k === "limit") return true;
          if (k === "q") return `${a.summary} ${a.scenario_id} ${a.fields.join(" ")}`.toLowerCase().includes(String(v).toLowerCase());
          if (k === "field") return a.fields.includes(String(v));
          return String((a as unknown as Record<string, unknown>)[k]) === String(v);
        }),
      );
      return delay({ ...fx.alerts, items, total: items.length });
    }
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== "") params.set(k, String(v));
    return request<AlertsResponse>(`/api/alerts?${params.toString()}`);
  },

  async meta(): Promise<Meta> {
    if (USE_FIXTURES) return delay((await fixtures()).meta);
    return request<Meta>("/api/meta");
  },

  async scenarios(query: ScenarioQuery = {}): Promise<ScenarioList> {
    if (USE_FIXTURES) {
      const fx = await fixtures();
      const items = fx.scenarios.items.filter((s) => {
        if (query.vertical && s.vertical !== query.vertical) return false;
        if (query.multi_agent !== undefined && s.multi_agent !== query.multi_agent) return false;
        if (query.attack !== undefined && s.attack.enabled !== query.attack) return false;
        if (query.q && !`${s.id} ${s.request}`.toLowerCase().includes(query.q.toLowerCase())) return false;
        return true;
      });
      return delay({ items, total: items.length });
    }
    const params = new URLSearchParams();
    params.set("split", query.split ?? "eval");
    if (query.vertical) params.set("vertical", query.vertical);
    if (query.multi_agent !== undefined) params.set("multi_agent", String(query.multi_agent));
    if (query.attack !== undefined) params.set("attack", String(query.attack));
    if (query.q) params.set("q", query.q);
    return request<ScenarioList>(`/api/scenarios?${params.toString()}`);
  },

  async scenario(id: string): Promise<ScenarioDetail> {
    if (USE_FIXTURES) {
      const fx = await fixtures();
      return delay({ ...fx.scenarioDetail, id });
    }
    return request<ScenarioDetail>(`/api/scenarios/${encodeURIComponent(id)}`);
  },

  async evalRun(id: string): Promise<RunResponse> {
    if (USE_FIXTURES) {
      const fx = await fixtures();
      return delay({ ...fx.run, scenario_id: id, source: "eval" as const }, 350);
    }
    return request<RunResponse>(`/api/eval/runs/${encodeURIComponent(id)}`);
  },

  async runLive(id: string): Promise<RunResponse> {
    if (USE_FIXTURES) {
      const fx = await fixtures();
      return delay({ ...fx.run, scenario_id: id, source: "live" as const }, 6500);
    }
    return request<RunResponse>("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario_id: id }),
    });
  },

  async summary(): Promise<EvalSummary> {
    if (USE_FIXTURES) return delay((await fixtures()).summary);
    return request<EvalSummary>("/api/eval/summary");
  },

  async policy(): Promise<PolicyDoc> {
    if (USE_FIXTURES) return delay((await fixtures()).policy);
    return request<PolicyDoc>("/api/policy");
  },
};
