import { Sparkles, Database } from "lucide-react";
import { useAuth } from "../../context/AuthContext";

export default function WelcomeBanner() {
  const { user } = useAuth();
  return (
    <div className="relative flex items-center justify-between overflow-hidden rounded-2xl bg-gradient-to-r from-indigo-100 via-purple-100 to-pink-100 p-6">
      <div className="max-w-xl">
        <div className="flex items-center gap-2 text-brand-700">
          <Sparkles size={18} />
          <h2 className="text-lg font-semibold text-slate-800">
            Welcome back, {user.name.split(" ")[0]}!
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Ask anything about your database in natural language. I'll generate
          the right SQL, validate it for security, execute it (read-only), and
          visualize the results.
        </p>
      </div>

      <div className="hidden h-16 w-16 flex-shrink-0 items-center justify-center rounded-xl bg-surface/60 sm:flex">
        <Database size={28} className="text-brand-600" />
      </div>
    </div>
  );
}
