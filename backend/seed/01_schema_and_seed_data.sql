-- Demo e-commerce schema. Enough tables (12) that the RAG retrieval step
-- has something real to narrow down — e.g. asking about "top customers"
-- should retrieve customers/orders and skip warehouses/suppliers.

CREATE TABLE customers (
    customer_id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE categories (
    category_id SERIAL PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE products (
    product_id SERIAL PRIMARY KEY,
    category_id INTEGER REFERENCES categories(category_id),
    name TEXT NOT NULL,
    price NUMERIC(10, 2) NOT NULL,
    stock_quantity INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orders (
    order_id SERIAL PRIMARY KEY,
    customer_id INTEGER REFERENCES customers(customer_id),
    amount NUMERIC(10, 2) NOT NULL,
    order_date TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
    order_item_id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(order_id),
    product_id INTEGER REFERENCES products(product_id),
    quantity INTEGER NOT NULL,
    unit_price NUMERIC(10, 2) NOT NULL
);

CREATE TABLE payments (
    payment_id SERIAL PRIMARY KEY,
    order_id INTEGER REFERENCES orders(order_id),
    amount NUMERIC(10, 2) NOT NULL,
    payment_method TEXT NOT NULL,
    paid_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE shipping_addresses (
    address_id SERIAL PRIMARY KEY,
    customer_id INTEGER REFERENCES customers(customer_id),
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    postal_code TEXT NOT NULL
);

CREATE TABLE reviews (
    review_id SERIAL PRIMARY KEY,
    product_id INTEGER REFERENCES products(product_id),
    customer_id INTEGER REFERENCES customers(customer_id),
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment TEXT,
    created_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE suppliers (
    supplier_id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    contact_email TEXT
);

CREATE TABLE warehouses (
    warehouse_id SERIAL PRIMARY KEY,
    location TEXT NOT NULL
);

CREATE TABLE employees (
    employee_id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    hired_at TIMESTAMP NOT NULL DEFAULT now()
);

CREATE TABLE coupons (
    coupon_id SERIAL PRIMARY KEY,
    code TEXT UNIQUE NOT NULL,
    discount_percent INTEGER NOT NULL,
    expires_at TIMESTAMP
);

-- --- Seed data ---

INSERT INTO customers (name, email) VALUES
    ('Aarav Sharma', 'aarav.sharma@example.com'),
    ('Neha Gupta', 'neha.gupta@example.com'),
    ('Rohan Mehta', 'rohan.mehta@example.com'),
    ('Priya Singh', 'priya.singh@example.com'),
    ('Karan Verma', 'karan.verma@example.com'),
    ('Ananya Rao', 'ananya.rao@example.com'),
    ('Vikram Nair', 'vikram.nair@example.com');

INSERT INTO categories (name) VALUES
    ('Electronics'), ('Home & Kitchen'), ('Books'), ('Fashion');

INSERT INTO products (category_id, name, price, stock_quantity) VALUES
    (1, 'Wireless Mouse', 799.00, 120),
    (1, 'Bluetooth Headphones', 2499.00, 60),
    (2, 'Non-stick Pan', 1299.00, 40),
    (3, 'Atomic Habits', 399.00, 200),
    (4, 'Cotton T-Shirt', 599.00, 150);

INSERT INTO orders (customer_id, amount, order_date) VALUES
    (1, 12500.00, now() - interval '2 days'),
    (2, 9820.50, now() - interval '5 days'),
    (3, 7650.00, now() - interval '10 days'),
    (4, 6420.75, now() - interval '1 day'),
    (5, 5890.20, now() - interval '20 days'),
    (1, 2200.00, now() - interval '35 days'),
    (6, 3100.00, now() - interval '3 days');

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
    (1, 2, 2, 2499.00),
    (1, 1, 1, 799.00),
    (2, 4, 3, 399.00),
    (3, 3, 1, 1299.00),
    (4, 5, 2, 599.00);

INSERT INTO payments (order_id, amount, payment_method) VALUES
    (1, 12500.00, 'credit_card'),
    (2, 9820.50, 'upi'),
    (3, 7650.00, 'credit_card'),
    (4, 6420.75, 'debit_card'),
    (5, 5890.20, 'upi');

INSERT INTO shipping_addresses (customer_id, city, state, postal_code) VALUES
    (1, 'Delhi', 'Delhi', '110001'),
    (2, 'Mumbai', 'Maharashtra', '400001'),
    (3, 'Bengaluru', 'Karnataka', '560001');

INSERT INTO reviews (product_id, customer_id, rating, comment) VALUES
    (2, 1, 5, 'Great sound quality'),
    (4, 2, 4, 'Really helped build better habits'),
    (1, 3, 3, 'Works fine, a bit small');

INSERT INTO suppliers (name, contact_email) VALUES
    ('TechSource Pvt Ltd', 'sales@techsource.example'),
    ('HomeGoods Inc', 'contact@homegoods.example');

INSERT INTO warehouses (location) VALUES
    ('Delhi NCR'), ('Mumbai');

INSERT INTO employees (name, role) VALUES
    ('Sana Iyer', 'Warehouse Manager'),
    ('Arjun Kapoor', 'Support Lead');

INSERT INTO coupons (code, discount_percent, expires_at) VALUES
    ('WELCOME10', 10, now() + interval '30 days'),
    ('FESTIVE20', 20, now() + interval '10 days');
