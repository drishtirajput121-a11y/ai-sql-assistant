import { useState } from "react";
import { Trash2, ChevronDown, ShieldCheck, UserCheck, Eye, Crown } from "lucide-react";
import { updateMemberRole, removeWorkspaceMember } from "../../services/api";

const ROLE_CONFIG = {
  admin: {
    label: "Admin",
    icon: ShieldCheck,
    badge: "bg-purple-100 text-purple-700 border-purple-200",
  },
  analyst: {
    label: "Analyst",
    icon: UserCheck,
    badge: "bg-blue-100 text-blue-700 border-blue-200",
  },
  viewer: {
    label: "Viewer",
    icon: Eye,
    badge: "bg-slate-100 text-slate-600 border-slate-200",
  },
};

const ROLES = ["admin", "analyst", "viewer"];

function getInitials(name = "") {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts.length === 1 ? parts[0][0] : parts[0][0] + parts[parts.length - 1][0];
}

export default function MemberList({ members, workspaceId, ownerId, currentUserId, currentRole, onRefresh }) {
  const [loadingId, setLoadingId] = useState(null);

  const canManage = currentRole === "admin" || currentUserId === ownerId;

  const handleRoleChange = async (userId, newRole) => {
    setLoadingId(userId);
    try {
      await updateMemberRole(workspaceId, userId, newRole);
      onRefresh();
    } catch (e) {
      alert(e.message || "Failed to update member role");
    } finally {
      setLoadingId(null);
    }
  };

  const handleRemove = async (userId) => {
    if (!confirm("Are you sure you want to remove this member?")) return;
    setLoadingId(userId);
    try {
      await removeWorkspaceMember(workspaceId, userId);
      onRefresh();
    } catch (e) {
      alert(e.message || "Failed to remove member");
    } finally {
      setLoadingId(null);
    }
  };

  return (
    <div className="space-y-2">
      {members.map((m) => {
        const isOwner = m.user_id === ownerId;
        const config = ROLE_CONFIG[m.role] || ROLE_CONFIG.viewer;
        const RoleIcon = config.icon;

        return (
          <div
            key={m.user_id}
            className="flex items-center justify-between rounded-xl border border-slate-200 bg-surface p-3.5 shadow-sm transition-all hover:border-slate-300"
          >
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold uppercase text-slate-700">
                {getInitials(m.name)}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <p className="text-sm font-semibold text-slate-800">{m.name}</p>
                  {isOwner && (
                    <span className="flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                      <Crown size={10} /> Owner
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-500">{m.email}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {canManage && !isOwner ? (
                <div className="relative flex items-center">
                  <select
                    value={m.role}
                    disabled={loadingId === m.user_id}
                    onChange={(e) => handleRoleChange(m.user_id, e.target.value)}
                    className={`rounded-lg border px-2.5 py-1 text-xs font-semibold capitalize cursor-pointer focus:outline-none focus:ring-1 focus:ring-brand-500 ${config.badge}`}
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_CONFIG[r].label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold ${config.badge}`}>
                  <RoleIcon size={12} />
                  {config.label}
                </span>
              )}

              {canManage && !isOwner && m.user_id !== currentUserId && (
                <button
                  onClick={() => handleRemove(m.user_id)}
                  disabled={loadingId === m.user_id}
                  title="Remove member"
                  className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500 disabled:opacity-50"
                >
                  <Trash2 size={14} />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
