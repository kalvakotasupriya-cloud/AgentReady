# AgentReady

AgentReady is a merchant catalog and AI-buyer readiness platform built for AI-driven commerce.

The idea is simple: before an AI shopping agent can safely recommend and purchase a product, the merchant's catalog needs to contain reliable product information, clear variants, accurate inventory, and enough information for the transaction to be completed safely.

AgentReady helps merchants prepare their catalog for this workflow and provides a controlled path from product discovery to payment.

## Live Demo

[AgentReady - Live Demo](https://agent-ready-npi1.vercel.app/)

## What It Does

AgentReady provides an end-to-end flow:

**Merchant CSV → Catalog Validation → Agent Readiness Audit → AI Buyer → Variant Inventory Validation → Customer Approval → Razorpay Test Payment → Server-Side Verification**

The application has two main sides:

- A merchant side for importing and validating catalog data.
- An AI buyer side for discovering products and going through a controlled purchase flow.

## Key Features

### 1. Merchant Catalog Import

Merchants can upload a CSV containing product information such as:

- Product name
- Price
- Currency
- Stock
- Description
- Category
- Brand
- Variants
- Variant availability
- Variant-level stock

The CSV is validated on the server before the data is saved.

This helps prevent incomplete or invalid catalog information from reaching the AI buyer.

### 2. Variant-Level Inventory

Products that have variants maintain inventory independently for each variant.

For example:

| Product | Variant | Stock |
|---|---|---:|
| Trailblazer Running Shoes | Size 8 | 42 |
| Trailblazer Running Shoes | Size 9 | 30 |
| Trailblazer Running Shoes | Size 10 | 0 |

Inventory is treated as database-authoritative.

The system checks the selected variant's current stock before allowing a purchase. This prevents the buyer from purchasing a quantity that is no longer available.

### 3. Agent Readiness Audit

AgentReady evaluates the merchant catalog using deterministic checks across five categories:

- Product Discoverability
- Transaction Readiness
- Fulfillment Clarity
- Policy Clarity
- AI Interpretability

The current demo catalog achieves a readiness score of:

**100 / 100**

The score is based on explicit validation rules rather than asking an LLM to generate an arbitrary score.

### 4. AI Buyer

The application includes a bounded shopping assistant that can:

- Search the catalog
- Match products to buyer requests
- Apply price constraints
- Select product variants
- Show current variant availability
- Validate cart quantities

For example, a buyer can search:

> shoes under 5000

The system can find the Trailblazer Running Shoes at ₹4,999 and allow the buyer to select an available size.

The shopping assistant is intentionally bounded. It is responsible for helping with product discovery and selection, but it does not have unrestricted access to payment operations.

### 5. Safe Purchase Flow

The payment flow is designed so that an AI recommendation does not directly result in a payment.

The flow is:

1. The buyer selects the exact product and variant.
2. The server validates the cart against the current inventory.
3. The customer explicitly approves the purchase.
4. A Razorpay Test Mode order is created using server-validated data.
5. The payment is verified on the server.
6. The transaction status is recorded.
7. Important events are stored in the audit trail.

This separates product recommendation from financial execution.

### 6. Payment Audit Trail

AgentReady records important events during the purchase flow, including:

- Purchase Review Created
- Customer Approved Purchase
- Razorpay Order Created
- Payment Verified
- Payment Cancelled / Failed

Razorpay is configured in Test Mode for the demonstration.

## AI and Safety Approach

A key design decision in AgentReady is that the AI buyer does not directly control money movement.

The flow is:

**AI Buyer → Product Selection → Server Validation → Customer Approval → Razorpay Order → Server-Side Verification**

The server remains responsible for validating inventory and creating the payment order.

This makes financial actions explainable, bounded, and gated by customer approval.

The AI layer is also intentionally constrained instead of being given unrestricted access to application operations.
