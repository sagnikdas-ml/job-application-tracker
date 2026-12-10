import { handle, json, readJson } from "../../../lib/api";
import { importJobFromUrl } from "../../../lib/job-sources";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  return handle(request, "Importing job link", async () => {
    const body = await readJson(request);
    const url = typeof body?.url === "string" ? body.url : "";
    if (!url) return json({ error: "Paste a job posting link first" }, 400);
    try {
      return json({ job: await importJobFromUrl(url) });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not read that page";
      return json({ error: `Could not import that link (${message}). Paste the job description instead.` }, 422);
    }
  });
}
