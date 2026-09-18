# AI SQL Assistant — Frontend

React + Tailwind CSS frontend for the AI SQL Assistant project, matching the
UI design. Currently wired to mock data in `src/data/mockData.js` — swap
those with real calls to the FastAPI backend when it's ready.

## Setup

```bash
npm install
npm run dev
```

Then open the URL Vite prints (usually `http://localhost:5173`).

## Folder structure

```
src/
├── components/
│   ├── Sidebar/          # Logo, nav, quick actions, footer banner
│   ├── Topbar/            # Connection status, notifications, user menu
│   ├── Chat/              # Welcome banner, messages, SQL block,
│   │                      # validation badge, results table/chart, input
│   └── RightPanel/        # Query details, explanation, history, schema
├── data/
│   └── mockData.js        # All placeholder data — swap for API responses
├── App.jsx                # Composes the full layout
├── main.jsx                # React entry point
└── index.css                # Tailwind directives
```

## Responsive layout

- **Sidebar**: on phones/tablets (< 768px) it slides in as an overlay drawer;
  on desktop it stays in the layout but can be collapsed to reclaim space.
  Toggle it with the menu (☰) button in the top bar.
- **Right panel** (Query Details/Explanation/History/Schema): hidden by
  default below 1280px so it never gets cramped or cut off. Toggle it with
  the panel icon next to the bell in the top bar. Below 1024px it opens as
  an overlay drawer; at 1024px and up it sits inline and is **resizable** —
  drag the thin strip on its left edge to make it wider or narrower
  (clamped between 280px and 520px).
- Both panels close automatically if you tap outside them on small screens.

## Connecting to the backend

In `src/App.jsx`, `handleSend` is where a user's typed question should be
sent to the backend, e.g.:

```js
const handleSend = async (message) => {
  const res = await fetch("/api/query", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  const data = await res.json();
  // update state with data.sql, data.rows, data.chart, etc.
};
```

Each card (`SQLBlock`, `ResultsTable`, `ResultsChart`, `QueryDetailsCard`,
etc.) takes plain props/data, so once the backend returns real data you just
pass it down instead of the mock values.
