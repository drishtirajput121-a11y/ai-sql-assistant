"""
Sample queries API — a curated list of example questions for new users.
"""

from fastapi import APIRouter

router = APIRouter(prefix="/api/samples", tags=["samples"])

# Static list — extend as you add more demo tables to the seed DB.
SAMPLE_QUERIES = [
    {
        "id": "s1",
        "category": "Aggregation",
        "title": "Top 5 customers by order amount",
        "question": "Show me the top 5 customers by total order amount and plot it as a bar chart.",
        "difficulty": "beginner",
        "icon": "BarChart3",
    },
    {
        "id": "s2",
        "category": "Aggregation",
        "title": "Total sales by product category",
        "question": "What are the total sales broken down by product category?",
        "difficulty": "beginner",
        "icon": "PieChart",
    },
    {
        "id": "s3",
        "category": "Filtering",
        "title": "Recent orders (last 30 days)",
        "question": "Show me all orders placed in the last 30 days.",
        "difficulty": "beginner",
        "icon": "Calendar",
    },
    {
        "id": "s4",
        "category": "Filtering",
        "title": "Customers with 5+ orders",
        "question": "Which customers have placed more than 5 orders?",
        "difficulty": "intermediate",
        "icon": "Users",
    },
    {
        "id": "s5",
        "category": "Analytics",
        "title": "Average order value",
        "question": "What is the average order value across all customers?",
        "difficulty": "beginner",
        "icon": "TrendingUp",
    },
    {
        "id": "s6",
        "category": "Analytics",
        "title": "Monthly revenue trend",
        "question": "Show me the monthly revenue trend for the past year as a line chart.",
        "difficulty": "intermediate",
        "icon": "LineChart",
    },
    {
        "id": "s7",
        "category": "Join",
        "title": "Customer order details",
        "question": "List all customers with their most recent order date and amount.",
        "difficulty": "intermediate",
        "icon": "Link",
    },
    {
        "id": "s8",
        "category": "Analytics",
        "title": "Highest single order",
        "question": "Which order has the highest amount and who placed it?",
        "difficulty": "beginner",
        "icon": "Award",
    },
]


@router.get("")
def list_samples():
    return {"samples": SAMPLE_QUERIES}
