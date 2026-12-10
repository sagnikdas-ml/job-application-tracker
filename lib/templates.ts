import type { Application } from "./types.ts";

/** Short, editable outreach drafts. They are starting points: always personalise before sending. */
export type TemplateId = "follow-up" | "check-in" | "thank-you" | "referral" | "offer-timeline";

export const TEMPLATES: { id: TemplateId; label: string }[] = [
  { id: "follow-up", label: "Follow up on my application" },
  { id: "check-in", label: "Check in after a conversation" },
  { id: "thank-you", label: "Thank-you after an interview" },
  { id: "referral", label: "Ask an employee for a referral" },
  { id: "offer-timeline", label: "Ask about the decision timeline" },
];

export function renderTemplate(id: TemplateId, application: Application, senderName: string) {
  const hello = application.contactName ? `Hi ${application.contactName.split(" ")[0]},` : "Hello,";
  const role = `${application.position} role at ${application.company}`;
  const applied = application.appliedAt ? new Date(application.appliedAt).toLocaleDateString("en-GB", { day: "numeric", month: "long" }) : "recently";
  const sign = `Best regards,\n${senderName}`;
  switch (id) {
    case "follow-up":
      return { subject: `Following up: ${application.position} application`, body: `${hello}\n\nI applied for the ${role} on ${applied} and wanted to briefly reiterate my interest. My background in applied AI and data engineering — production RAG and LLM fine-tuning, plus six years of GCP/BigQuery data pipelines and regulated data platforms — maps closely to what the team is looking for.\n\nI would be glad to share more detail or a short walkthrough of relevant work. Is there any update on the timeline?\n\n${sign}` };
    case "check-in":
      return { subject: `Checking in — ${application.position}`, body: `${hello}\n\nThank you again for our conversation about the ${role}. I am still very interested and wanted to check whether there is any news on next steps, or anything else I can provide.\n\n${sign}` };
    case "thank-you":
      return { subject: `Thank you — ${application.position} interview`, body: `${hello}\n\nThank you for taking the time to speak with me about the ${role}. I especially enjoyed discussing [specific topic], and it reinforced my enthusiasm for the team's work.\n\nPlease let me know if I can provide anything else. I look forward to hearing about next steps.\n\n${sign}` };
    case "referral":
      return { subject: `Question about the ${application.position} role`, body: `Hi [Name],\n\nI came across the ${role} and noticed you work on [team/area]. I am an AI and data engineer finishing an M.Sc. in AI & Robotics at UTN, with six years of experience across data platforms and applied ML.\n\nWould you be open to a quick chat about the team, or to referring me if you think I could be a fit? Happy to send my CV.\n\n${sign}` };
    case "offer-timeline":
      return { subject: `Timeline for the ${application.position} role`, body: `${hello}\n\nI remain very excited about the ${role}. I am also in process with other companies, so I wanted to ask about your expected decision timeline so I can plan accordingly. ${application.company} is my preferred option.\n\n${sign}` };
  }
}

export function mailtoLink(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}
