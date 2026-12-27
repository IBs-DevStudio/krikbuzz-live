export const GROQ_FALLBACK_MODEL = "openai/gpt-oss-120b";
const caps = { commentary: 15, summary: 70 };
type Task = keyof typeof caps;
const usage = { commentary: 0, summary: 0 };
let day = "";
let retryAt = 0;

export function canTryGroq(task: Task): boolean {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) {
    day = today;
    usage.commentary = usage.summary = 0;
  }
  return process.env.GROQ_CRICKET_FALLBACK === "true" &&
    Boolean(process.env.GROQ_API_KEY?.trim()) &&
    Date.now() >= retryAt && usage[task] < caps[task];
}

const str = { type: "string" };
const object = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const schemas = {
  commentary: object({ lines: { type: "array", items: object({ seq: { type: "integer" }, text: str }) } }),
  summary: object({ summary: str, highlightIds: { type: "array", items: str } }),
};

export async function groqFallback(task: Task, system: string, payload: string): Promise<string | null> {
  if (!canTryGroq(task)) return null;
  usage[task]++;
  const start = Date.now();
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: "Bearer " + process.env.GROQ_API_KEY!.trim(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: GROQ_FALLBACK_MODEL, reasoning_effort: "low", max_completion_tokens: 1200,
        messages: [{ role: "system", content: system }, { role: "user", content: payload }],
        response_format: { type: "json_schema", json_schema: { name: task, strict: true, schema: schemas[task] } },
      }),
      signal: AbortSignal.timeout(task === "summary" ? 10000 : 5000),
    });
    console.info("[groq-fallback]", { task, status: res.status, durationMs: Date.now() - start });
    if (!res.ok) {
      const seconds = Number(res.headers.get("retry-after"));
      retryAt = Date.now() + Math.max(60, Number.isFinite(seconds) ? seconds : 0) * 1000;
      return null;
    }
    const text = (await res.json()).choices?.[0]?.message?.content;
    return typeof text === "string" ? text : null;
  } catch {
    retryAt = Date.now() + 60000;
    console.warn("[groq-fallback] Request failed", { task });
    return null;
  }
}
