import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Users, Loader2, CheckCircle, AlertTriangle } from "lucide-react";
import { previewInvite, acceptInvite } from "../services/api";
import { useAuth } from "../context/AuthContext";

const ROLE_LABELS = { admin: "Admin", analyst: "Analyst", viewer: "Viewer" };

export default function JoinWorkspacePage() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { isAuthenticated } = useAuth();
  const [preview, setPreview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(false);

  useEffect(() => {
    if (!token) return;
    previewInvite(token)
      .then(setPreview)
      .catch((e) => setError(e.message || "Invalid invite link."))
      .finally(() => setLoading(false));
  }, [token]);

  const handleJoin = async () => {
    if (!isAuthenticated) {
      navigate(`/login?next=/join/${token}`);
      return;
    }
    setJoining(true);
    try {
      const res = await acceptInvite(token);
      setJoined(true);
      // Remember the joined workspace as active and land on its shared schema.
      const wsId = res?.workspace?.id;
      if (wsId) {
        localStorage.setItem("activeWorkspaceId", wsId);
      }
      setTimeout(() => navigate(wsId ? `/database-schema?workspace=${wsId}` : "/workspaces"), 2000);
    } catch (e) {
      setError(e.message || "Failed to join workspace.");
    } finally {
      setJoining(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-surface p-8 shadow-lg text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-indigo-500">
          <Users size={28} className="text-white" />
        </div>

        {loading && <Loader2 size={24} className="mx-auto animate-spin text-brand-500" />}

        {!loading && error && (
          <>
            <AlertTriangle size={32} className="mx-auto mb-3 text-red-400" />
            <h2 className="text-lg font-semibold text-slate-800">Invalid Invite</h2>
            <p className="mt-2 text-sm text-slate-500">{error}</p>
            <button
              onClick={() => navigate("/")}
              className="mt-6 rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-brand-700"
            >
              Go Home
            </button>
          </>
        )}

        {!loading && !error && preview && !joined && (
          <>
            <h2 className="text-lg font-semibold text-slate-800">You're Invited!</h2>
            <p className="mt-2 text-sm text-slate-500">
              Join <strong>{preview.workspace_name}</strong> as a{" "}
              <span className="font-semibold text-brand-600">{ROLE_LABELS[preview.role] || preview.role}</span>.
            </p>
            {!isAuthenticated && (
              <p className="mt-3 text-xs text-slate-400">You'll need to log in or sign up first.</p>
            )}
            <button
              onClick={handleJoin}
              disabled={joining}
              className="mt-6 w-full rounded-xl bg-brand-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-50"
            >
              {joining ? "Joining…" : isAuthenticated ? "Accept Invitation" : "Log in to Join"}
            </button>
            <button
              onClick={() => navigate("/")}
              className="mt-2 w-full rounded-xl px-6 py-2.5 text-sm text-slate-500 hover:bg-slate-100"
            >
              Maybe Later
            </button>
          </>
        )}

        {joined && (
          <>
            <CheckCircle size={32} className="mx-auto mb-3 text-emerald-500" />
            <h2 className="text-lg font-semibold text-slate-800">You've Joined!</h2>
            <p className="mt-2 text-sm text-slate-500">Redirecting to your workspaces…</p>
          </>
        )}
      </div>
    </div>
  );
}

