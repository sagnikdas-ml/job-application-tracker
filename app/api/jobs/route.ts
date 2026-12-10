import { handle, json, readJson } from "../../../lib/api";
import { addFollowUp, createApplication, deleteFollowUp, deleteInterview, listApplications, saveInterview, updateApplication } from "../../../lib/db";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return handle(request, "Loading applications", async (db) => json({ applications: await listApplications(db) }, 200, { "X-Data-Source": "d1" }));
}

export async function POST(request: Request) {
  return handle(request, "Saving", async (db) => {
    const body = await readJson(request);
    if (!body) return json({ error: "Invalid request" }, 400);
    const id = String(body.id || "");
    const changes = body.changes && typeof body.changes === "object" ? body.changes as Record<string, unknown> : {};
    let application;
    switch (body.action) {
      case "create":
        application = await createApplication(db, body.application && typeof body.application === "object" ? body.application as Record<string, unknown> : {});
        break;
      case "update":
        application = await updateApplication(db, id, changes);
        break;
      case "archive":
        application = await updateApplication(db, id, { archived: true });
        break;
      case "followUp":
        application = await addFollowUp(db, { applicationId: String(body.applicationId || ""), occurredAt: body.occurredAt, method: body.method, notes: body.notes });
        break;
      case "deleteFollowUp":
        application = await deleteFollowUp(db, String(body.followUpId || ""));
        break;
      case "saveInterview":
        application = await saveInterview(db, body.interview && typeof body.interview === "object" ? body.interview as Record<string, unknown> : {});
        break;
      case "deleteInterview":
        application = await deleteInterview(db, String(body.interviewId || ""));
        break;
      default:
        return json({ error: "Unsupported action" }, 400);
    }
    if (!application) return json({ error: "Application not found" }, 404);
    return json({ application });
  });
}
