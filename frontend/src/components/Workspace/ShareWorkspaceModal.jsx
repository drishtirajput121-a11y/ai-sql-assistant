import { useState } from "react";
import { X, Copy, Check, Mail } from "lucide-react";
import { createWorkspaceInvite } from "../../services/api";

const ROLES = [
  { value: "viewer", label: "Viewer", desc: "Read-only — can view data, schemas and history (cannot modify)" },
  { value: "analyst", label: "Analyst", desc: "Can view and modify data (SELECT, INSERT, UPDATE, DELETE)" },
  { value: "admin", label: "Admin", desc: "Full access — manage workspace, files, members & data" },
];

export default function ShareWorkspaceModal({ workspaceId, onClose }) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("viewer");
  const [loading, setLoading] = useState(false);
  const [inviteLink, setInviteLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const handleGenerate = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const data = await createWorkspaceInvite(workspaceId, email.trim() || null, role);
      const base = window.location.origin;
      setInviteLink(`${base}${data.invite_link}`);
    } catch (err) {
      setError(err.message || "Failed to generate invite.");
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(inviteLink).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
        <button onClick={onClose} className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100">
          <X size={18} />
        </button>
        <h2 className="mb-1 text-lg font-semibold text-slate-800">Share Workspace</h2>
        <p className="mb-5 text-sm text-slate-500">Generate a secure invite link. Links expire in 72 hours.</p>

        {!inviteLink ? (
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">Email (optional)</label>
              <div className="relative">
                <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="colleague@example.com"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
                />
              </div>
              <p className="mt-1 text-xs text-slate-400">Leave blank to generate a shareable link for anyone.</p>
            </div>

            <div>
              <label className="mb-2 block text-sm font-medium text-slate-700">Role</label>
              <div className="space-y-2">
                {ROLES.map((r) => (
                  <label key={r.value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${role === r.value ? "border-brand-500 bg-brand-50" : "border-slate-200 hover:border-slate-300"}`}>
                    <input
                      type="radio"
                      name="role"
                      value={r.value}
                      checked={role === r.value}
                      onChange={() => setRole(r.value)}
                      className="mt-0.5"
                    />
                    <div>
                      <p className="text-sm font-medium text-slate-700">{r.label}</p>
                      <p className="text-xs text-slate-500">{r.desc}</p>
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button type="button" onClick={onClose} className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100">
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading}
                className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading ? "Generating…" : "Generate Invite Link"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-700">
              ✅ Invite link generated! Share it with your colleague.
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-medium text-slate-700">Invite Link</label>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={inviteLink}
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-700 bg-slate-50"
                />
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-100"
                >
                  {copied ? <Check size={14} className="text-emerald-600" /> : <Copy size={14} />}
                  {copied ? "Copied!" : "Copy"}
                </button>
              </div>
            </div>
            <div className="flex justify-between">
              <button
                onClick={() => setInviteLink("")}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Generate Another
              </button>
              <button onClick={onClose} className="rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700">
                Done
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
