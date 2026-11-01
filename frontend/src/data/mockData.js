// All mock data lives here. Replace these exports with real API calls
// (e.g. fetch("/api/query") ) once the FastAPI backend is connected.

export const currentUser = {
  name: "Drishti Rajput",
  initials: "D",
};

export const connectionStatus = {
  label: "Connected to PostgreSQL",
  connected: true,
};

export const navItems = [
  { id: "home", label: "Home", icon: "Home", path: "/" },
  { id: "new-query", label: "New Query", icon: "Plus", path: "/new-query" },
  { id: "query-history", label: "Query History", icon: "History", path: "/query-history" },
  { id: "database-schema", label: "Database Schema", icon: "Database", path: "/database-schema" },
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
  {
    id: "generate-erd",
    title: "Generate ER Diagram",
    subtitle: "Visualize relationships",
    icon: "Workflow",
  },
];

export const chatThread = {
  userMessage: {
    text: "Show me the top 5 customers by total order amount and plot it as a bar chart.",
    time: "4:12 PM",
  },
  assistantIntro:
    "Sure! I'll fetch the top 5 customers by total order amount from the database, execute the query, and show you the results with a bar chart.",
};

export const generatedSQL = `SELECT c.customer_id, c.name, SUM(o.amount) AS total_order_amount
FROM customers c
JOIN orders o ON c.customer_id = o.customer_id
GROUP BY c.customer_id, c.name
ORDER BY total_order_amount DESC
LIMIT 5;`;

export const validation = {
  passed: true,
  message: "No harmful operations detected. This is a read-only query.",
};

export const resultColumns = ["customer_id", "name", "total_order_amount"];

export const resultRows = [
  { customer_id: 101, name: "Aarav Sharma", total_order_amount: 12500.0 },
  { customer_id: 203, name: "Neha Gupta", total_order_amount: 9820.5 },
  { customer_id: 317, name: "Rohan Mehta", total_order_amount: 7650.0 },
  { customer_id: 284, name: "Priya Singh", total_order_amount: 6420.75 },
  { customer_id: 156, name: "Karan Verma", total_order_amount: 5890.2 },
];

export const chartData = resultRows.map((row) => ({
  name: row.name,
  total: row.total_order_amount,
}));

export const queryDetails = {
  database: "PostgreSQL",
  executionTime: "342 ms",
  rowsReturned: 5,
  queryType: "Read Only",
};

export const queryExplanation =
  "This query selects the customer_id, name and total_order_amount by joining the customers and orders tables. It groups the results by customer and sorts them in descending order of total_order_amount, returning the top 5 customers.";

export const queryHistory = [
  {
    id: 1,
    title: "Top 5 customers by total order amount",
    time: "Today, 4:12 PM",
    icon: "BarChart3",
  },
  {
    id: 2,
    title: "Total sales by product category",
    time: "Today, 3:48 PM",
    icon: "MessageSquare",
  },
  {
    id: 3,
    title: "Orders placed in last 30 days",
    time: "Today, 3:32 PM",
    icon: "MessageSquare",
  },
  {
    id: 4,
    title: "Customers with more than 5 orders",
    time: "Today, 3:15 PM",
    icon: "MessageSquare",
  },
  {
    id: 5,
    title: "Average order value",
    time: "Today, 2:50 PM",
    icon: "MessageSquare",
  },
];

export const databaseSchema = [
  {
    schema: "public",
    tables: [
      {
        name: "customers",
        columns: [
          { name: "customer_id", tag: "PK" },
          { name: "name", tag: null },
          { name: "email", tag: null },
          { name: "created_at", tag: null },
        ],
      },
      {
        name: "orders",
        columns: [
          { name: "order_id", tag: "PK" },
          { name: "customer_id", tag: "FK" },
          { name: "amount", tag: null },
          { name: "order_date", tag: null },
        ],
      },
    ],
  },
];
