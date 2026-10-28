# AI SQL Assistant — Frontend

React + Tailwind CSS frontend for the AI SQL Assistant project. Built with
Vite, Recharts, and Lucide React, and connected out of the box to the FastAPI
backend (`http://localhost:8000`).

## Setup & Running with Vite

### Prerequisites
- Node.js version 18.0.0 or higher (`node -v`)
- npm version 9.0.0 or higher (`npm -v`)

### Steps

```bash
# 1. Install dependencies
npm install

# 2. Start Vite development server (with Hot Module Replacement)
npm run dev
```

Then open the URL printed by Vite in your browser:
👉 **`http://localhost:5173`**

### Available Scripts

- `npm run dev`: Starts Vite local dev server with lightning-fast HMR at `http://localhost:5173`.
- `npm run build`: Bundles the React application into production assets inside `dist/`.
- `npm run preview`: Serves the production build locally at `http://localhost:4173` for testing.

### Vite Configuration (`vite.config.js`)
Configured to use `@vitejs/plugin-react` and fixed to port `5173` to match the FastAPI CORS whitelist (`FRONTEND_ORIGIN`):

```js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
  },
});
```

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

The frontend is already configured to communicate with the FastAPI backend at `http://localhost:8000` (defined as `API_BASE` in `src/App.jsx`).

Endpoints consumed:
- `POST /api/query`: Sends user prompts with session ID, receives generated SQL, AST validation status, execution rows/columns, automatic chart config, and explanation.
- `GET /api/history`: Populates the Query History sidebar and drawer.
- `GET /api/schema`: Fetches real-time introspected database tables, columns, and keys.
- `POST /api/optimize`: Requests query execution plan suggestions and index recommendations.
- `POST /api/explain-simple`: Requests plain-English conceptual breakdowns of SQL queries.
- `GET /api/rate-limit`: Displays remaining daily queries and reset timers.
