import { InfoDialog } from "@/components/kova/Dialogs";
import { roleLabel, type Role } from "@/lib/roles";

const steps: Record<Role, { name: string; text: string }[]> = {
  admin: [
    { name: "Find workers", text: "In Workers → Find workers, enter the skill, site location and start date. Matches explain why they fit; unconfirmed availability is listed separately." },
    { name: "Confirm availability", text: "Call or message the worker yourself, then record the outcome and confirm their availability." },
    { name: "Review applications", text: "Paste a message into the parser or add an application, check every field, then approve or reject." },
    { name: "Post an apply link", text: "In Applications → Apply links, make a link (for any work or one project), copy it and post it on Facebook or in a group chat. Workers apply from their phone without an account; each one arrives as New for you to review. Turn a link off when you have enough." },
    { name: "Staff projects", text: "Set each site’s skill needs, shortlist candidates and deploy the ones who agree: no approval step. Mark them Completed when the job ends; they still count toward the need. When a job ends, say whether you’d hire the worker again." },
    { name: "Manage access", text: "In Settings → User access, use Invite people to email someone a link; they choose their own username and password and join with the role you picked. Use Edit on a person to change their role, email or access, or to set a new password. You can’t suspend or demote yourself. Add an email to older accounts so people can reset a forgotten password themselves." },
    { name: "Keep skills up to date", text: "In Settings → Skills, add new trades, rename them, or turn off ones you no longer use. Add the words people write for each skill (English or Filipino) so the message parser recognizes them." },
    { name: "Report and export", text: "Reports show current figures. Export the worker list as CSV from Reports — it holds contact details, so store it securely." },
    { name: "Check other roles", text: "Use View as on Your profile to see the screens another role gets. You stay signed in as yourself." },
    { name: "Set up project teams", text: "On each project, choose its Project owner and add its Deployers. Owners request workers; Deployers assign them. In Settings → User access, use Edit and tick Can also edit workers to let an owner or Deployer update workers too." },
  ],
  contributor: [
    { name: "Find workers", text: "In Workers → Find workers, search by skill, location and start date to see who fits and who needs a call." },
    { name: "Add and update workers", text: "Add workers by hand, paste a message into the parser, or add many from a file: Workers → More → Add many from a file. Review the fields, then save." },
    { name: "Renew certifications", text: "Home lists certifications expiring in the next 30 days, and the bell tells you at 30 days, 7 days and on expiry." },
    { name: "Keep availability fresh", text: "In Workers → Update availability, confirm workers you’ve spoken to recently. Under Week plan, tap each day to mark it Free, Busy or On leave." },
    { name: "Stay informed", text: "The bell lists changes made by others. Reports show current figures for skills, availability and staffing." },
  ],
  owner: [
    { name: "Request workers", text: "Open one of your projects and add a staffing need: the skill and how many workers. Change the number any time; the project’s Deployers are told right away." },
    { name: "Follow progress", text: "The project shows who is deployed and who has finished for each need. A filled request leaves the dashboard and the bell. The bell tells you when workers are assigned." },
    { name: "Need a change?", text: "Ask an Admin to edit the project’s details or its Deployers." },
  ],
  deployer: [
    { name: "See what’s needed", text: "Worker requests on your dashboard lists every open request on your projects: the skill, how many are still missing and when the owner asked. The bell tells you when the owner asks for more." },
    { name: "Find and assign workers", text: "Use Find workers on a need, shortlist and call candidates, then tap Deploy on the ones who agree: no approval needed. The request closes once it’s filled. Mark workers Completed when the job ends." },
    { name: "Post an apply link", text: "On your project’s page, under Apply links, make a link and post it. Workers who apply show up under Applications for an Admin to approve." },
    { name: "Only your projects", text: "You can assign workers on the projects an Admin gave you. Everything else is read-only." },
  ],
  viewer: [
    { name: "Find workers", text: "In Workers → Find workers, search by skill, location and start date. You can view results but not change records." },
    { name: "Browse records", text: "Open workers, projects, assignments and reports to see the current state. The bell lists recent changes." },
    { name: "Need a change?", text: "Ask an Admin or Contributor to update a record." },
  ],
};

export function HelpDialog({ open, onOpenChange, role }: { open: boolean; onOpenChange: (o: boolean) => void; role: Role }) {
  return (
    <InfoDialog
      open={open}
      onOpenChange={onOpenChange}
      title="How this works"
      description={`What you can do as ${roleLabel[role]}.`}
    >
      <ol className="k-help-steps">
        {steps[role].map((s) => (
          <li key={s.name}><strong>{s.name}</strong><span>{s.text}</span></li>
        ))}
      </ol>
      <div className="k-form-actions" style={{ marginTop: 0 }}>
        <button type="button" className="k-btn k-btn-outline" onClick={() => onOpenChange(false)}>Close</button>
      </div>
    </InfoDialog>
  );
}
