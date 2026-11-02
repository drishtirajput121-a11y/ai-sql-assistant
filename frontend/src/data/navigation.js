// Sidebar navigation and quick-action links.

export const navItems = [
  { id: "home", label: "Home", icon: "Home", path: "/" },
  { id: "new-query", label: "New Query", icon: "Plus", path: "/new-query" },
  { id: "query-history", label: "Query History", icon: "History", path: "/query-history" },
  { id: "workspaces", label: "Workspaces", icon: "Users", path: "/workspaces" },
  { id: "settings", label: "Settings", icon: "Settings", path: "/settings" },
];

export const quickActions = [
  {
    id: "sample-queries",
    title: "Sample Queries",
    subtitle: "Try example questions",
    icon: "MessageSquareText",
    path: "/sample-queries",
  },
  {
    id: "view-schema",
    title: "View Schema",
    subtitle: "Explore database structure",
    icon: "Database",
    path: "/database-schema",
  },
];
