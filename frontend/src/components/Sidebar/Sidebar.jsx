import { useState } from "react";
import { Database } from "lucide-react";
import NavItem from "./NavItem";
import QuickActions from "./QuickActions";
import SidebarFooter from "./SidebarFooter";
import { navItems } from "../../data/mockData";

export default function Sidebar() {
  const [activeItem, setActiveItem] = useState("home");

  return (
    <aside className="flex h-screen w-72 flex-shrink-0 flex-col bg-navy-950 px-4 py-6">
      {/* Logo */}
      <div className="flex items-center gap-3 px-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600">
          <Database size={20} className="text-white" />
        </div>
        <div>
          <p className="text-base font-semibold text-white">AI SQL Assistant</p>
          <p className="text-xs text-slate-500">
            Natural Language &rarr; SQL &rarr; Insights
          </p>
        </div>
      </div>

      {/* Nav */}
      <nav className="mt-8 flex flex-col gap-1">
        {navItems.map((item) => (
          <NavItem
            key={item.id}
            label={item.label}
            icon={item.icon}
            active={activeItem === item.id}
            onClick={() => setActiveItem(item.id)}
          />
        ))}
      </nav>

      <div className="my-6 border-t border-white/10" />

      <QuickActions />

      <div className="flex-1" />

      <SidebarFooter />
    </aside>
  );
}
