import { useState } from "react";
import { X, Link2, Loader2 } from "lucide-react";
import { acceptInvite, previewInvite } from "../../services/api";

function extractInviteToken(input) {
  const trimmed = (input || "").trim();
  if (!trimmed) return "";
  const match = trimmed.match(/\/join\/([^/?#]+)/i);
  if (match && match[1]) return match[1].trim();
  return trimmed.replace(/^\/+|\/+$/g, "");
}

export default function JoinByLinkModal({ onClose, onJoined }) {
  const [linkInput, setLinkInput] = useState("");
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const token = extractInviteToken(linkInput);

  const handlePreview = async (e) => {
    e.preventDefault();
    if (!token) {
      setError("Please paste an invite link or token.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const info = await previewInvite(token);
      setPreview(info);
    } catch (err) {
      setError(err.message || "Invite link is invalid or has expired.");
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async () => {
    if (!token) return;
    setLoading(true);
    setError("");
    try {
      const res = await acceptInvite(token);
      const ws = res?.workspace;
      if (ws?.id) {
        localStorage.setItem("activeWorkspaceId", ws.id);
      }
      onJoined?.(ws);
    } catch (err) {
      setError(err.message || "Failed to join workspace.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="relative w-full max-w-md rounded-2xl bg-surface p-6 shadow-xl">
        <button
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-slate-400 hover:bg-slate-100"
        >
          <X size={18} />
        </button>

        <h2 className="mb-1 text-lg font-semibold text-slate-800">Join Workspace via Link</h2>
        <p className="mb-4 text-xs text-slate-500">
          Paste the invite link or token shared by a workspace admin.
        </p>

        {!preview ? (
          <form onSubmit={handlePreview} className="space-y-4">
            <div>
              <label className="mb-1 block text-sm font-medium text-slate-700">
                Invite Link or Token *
              </label>
              <div className="relative">
                <Link2 size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={linkInput}
                  onChange={(e) => {
                    setLinkInput(e.target.value);
                    setError("");
                  }}
                  placeholder="https://.../join/abc123... or paste token"
                  className="w-full rounded-lg border border-slate-300 pl-9 pr-3 py-2 text-sm text-slate-800 focus:border-brand-500 focus:outline-none"
                  required
                  autoFocus
                />
              </div>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || !token}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                {loading ? "Checking…" : "Continue"}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4">
            <div className="rounded-xl border border-brand-200 bg-brand-50/50 p-4 text-sm text-slate-700">
              <p className="font-semibold text-slate-800">{preview.workspace_name}</p>
              <p className="mt-1 text-xs text-slate-500">
                You will join this workspace as{" "}
                <span className="font-semibold capitalize text-brand-700">{preview.role}</span>.
              </p>
            </div>

            {error && <p className="text-sm text-red-600">{error}</p>}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setPreview(null);
                  setError("");
                }}
                className="rounded-lg px-4 py-2 text-sm text-slate-600 hover:bg-slate-100"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleJoin}
                disabled={loading}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand-600 px-5 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
              >
                {loading && <Loader2 size={14} className="animate-spin" />}
                {loading ? "Joining…" : "Join Workspace"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

