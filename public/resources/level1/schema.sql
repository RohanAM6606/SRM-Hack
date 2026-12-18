CREATE DATABASE IF NOT EXISTS api_arena_level1
  CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE api_arena_level1;

DROP TABLE IF EXISTS transactions;
DROP TABLE IF EXISTS customers;

CREATE TABLE customers (
  customer_id VARCHAR(10) PRIMARY KEY,
  full_name VARCHAR(100) NOT NULL,
  city VARCHAR(80) NOT NULL,
  joined_at DATE NOT NULL
);

CREATE TABLE transactions (
  transaction_id VARCHAR(12) PRIMARY KEY,
  customer_id VARCHAR(10) NOT NULL,
  amount DECIMAL(12,2) NOT NULL,
  status ENUM('COMPLETED','PENDING','FAILED') NOT NULL,
  created_at DATETIME NOT NULL,
  CONSTRAINT fk_transactions_customer
    FOREIGN KEY (customer_id) REFERENCES customers(customer_id),
  CONSTRAINT chk_transaction_amount CHECK (amount >= 0),
  INDEX idx_transactions_status_customer (status, customer_id)
);
