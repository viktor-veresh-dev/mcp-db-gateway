-- scripts/seed.sql
-- -----------------------------------------------------------------------------
-- Demo seed data: small e-commerce schema with customers, products, and orders.
-- Designed to showcase every MCP tool:
--   list_tables     -> sees 3 tables
--   describe_table  -> rich column metadata (PK, FK, types, nullability)
--   query           -> meaningful JOIN queries across all 3 tables
-- -----------------------------------------------------------------------------

-- Schema

CREATE TABLE IF NOT EXISTS customers (
  id         SERIAL       PRIMARY KEY,
  name       VARCHAR(120) NOT NULL,
  email      VARCHAR(254) NOT NULL UNIQUE,
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS products (
  id          SERIAL         PRIMARY KEY,
  name        VARCHAR(200)   NOT NULL,
  price       NUMERIC(10, 2) NOT NULL CHECK (price >= 0),
  category    VARCHAR(80)    NOT NULL,
  stock_count INTEGER        NOT NULL DEFAULT 0 CHECK (stock_count >= 0)
);

CREATE TABLE IF NOT EXISTS orders (
  id          SERIAL         PRIMARY KEY,
  customer_id INTEGER        NOT NULL REFERENCES customers(id),
  product_id  INTEGER        NOT NULL REFERENCES products(id),
  quantity    INTEGER        NOT NULL CHECK (quantity > 0),
  total       NUMERIC(10, 2) NOT NULL CHECK (total >= 0),
  status      VARCHAR(20)    NOT NULL DEFAULT 'pending'
                             CHECK (status IN ('pending', 'shipped', 'delivered', 'cancelled')),
  ordered_at  TIMESTAMPTZ    NOT NULL DEFAULT NOW()
);

-- Seed data

INSERT INTO customers (name, email, created_at) VALUES
  ('Alice Martin',    'alice@example.com',   '2024-01-10 09:00:00+00'),
  ('Bob Chen',        'bob@example.com',     '2024-01-15 11:30:00+00'),
  ('Clara Dupont',    'clara@example.com',   '2024-02-03 14:00:00+00'),
  ('David Kim',       'david@example.com',   '2024-02-20 08:45:00+00'),
  ('Eva Rossi',       'eva@example.com',     '2024-03-05 16:20:00+00')
ON CONFLICT (email) DO NOTHING;

INSERT INTO products (name, price, category, stock_count) VALUES
  ('Mechanical Keyboard',      89.99,  'Electronics', 42),
  ('USB-C Hub 7-in-1',         34.99,  'Electronics', 118),
  ('Standing Desk Mat',        49.99,  'Office',      75),
  ('Noise-Cancelling Earbuds', 129.99, 'Electronics', 30),
  ('Bamboo Monitor Stand',     39.99,  'Office',      61),
  ('Webcam 1080p',             59.99,  'Electronics', 55),
  ('Ergonomic Mouse',          44.99,  'Electronics', 83)
ON CONFLICT DO NOTHING;

INSERT INTO orders (customer_id, product_id, quantity, total, status, ordered_at) VALUES
  (1, 1, 1,  89.99, 'delivered', '2024-02-01 10:00:00+00'),
  (1, 3, 2,  99.98, 'delivered', '2024-02-14 12:30:00+00'),
  (2, 2, 1,  34.99, 'shipped',   '2024-02-18 09:15:00+00'),
  (2, 4, 1, 129.99, 'delivered', '2024-03-01 08:00:00+00'),
  (3, 5, 1,  39.99, 'delivered', '2024-03-10 17:00:00+00'),
  (3, 6, 1,  59.99, 'pending',   '2024-04-02 14:00:00+00'),
  (4, 1, 2, 179.98, 'shipped',   '2024-04-05 11:00:00+00'),
  (4, 7, 1,  44.99, 'pending',   '2024-04-10 15:30:00+00'),
  (5, 2, 3, 104.97, 'delivered', '2024-04-12 09:45:00+00'),
  (5, 4, 1, 129.99, 'cancelled', '2024-04-15 13:00:00+00'),
  (1, 7, 1,  44.99, 'pending',   '2024-04-16 10:00:00+00'),
  (3, 2, 2,  69.98, 'pending',   '2024-04-16 11:30:00+00')
ON CONFLICT DO NOTHING;
