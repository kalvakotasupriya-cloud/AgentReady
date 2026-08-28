# AgentReady

AgentReady is a merchant catalog and AI-buyer readiness platform that helps merchants make their product catalog understandable, recommendable, and safely purchasable by an AI shopping agent.

## What it does

AgentReady provides an end-to-end flow:

**Merchant CSV → Catalog Validation → Agent Readiness Audit → AI Buyer → Variant Inventory Validation → Customer Approval → Razorpay Test Payment → Server Verification**

## Key Features

### 1. Merchant Catalog Import

Merchants can upload a CSV catalog containing:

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

CSV data is validated on the server before being saved.

### 2. Variant-Level Inventory

Products with variants maintain inventory independently for each variant.

Example:

| Product | Variant | Stock |
|---|---|---:|
| Trailblazer Running Shoes | Size 8 | 42 |
| Trailblazer Running Shoes | Size 9 | 30 |
| Trailblazer Running Shoes | Size 10 | 0 |

Variant inventory is database-authoritative.

The system prevents purchasing more units than are actually available for the selected variant.

### 3. Agent Readiness Audit

The catalog is evaluated using deterministic checks across five categories:

- Product Discoverability
- Transaction Readiness
- Fulfillment Clarity
- Policy Clarity
- AI Interpretability

The demo catalog currently achieves:

**100 / 100**

### 4. AI Buyer

AgentReady includes a bounded deterministic shopping assistant that can:

- Search the catalog
- Match products to buyer requests
- Apply price constraints
- Select product variants
- Display real-time variant availability
- Validate cart quantities

Example query:

> shoes under 5000

The buyer can find the Trailblazer Running Shoes at ₹4,999 and select an available size.

### 5. Safe Purchase Flow

Before payment:

1. The buyer selects the exact product variant.
2. The cart is validated against server-side inventory.
3. The customer explicitly approves the purchase.
4. A Razorpay Test Mode order is created using server-validated data.
5. Razorpay payment is verified on the server.
6. The transaction status is recorded.
7. Payment events are stored in an audit trail.

### 6. Payment Audit Trail

The system records important purchase events including:

- Purchase Review Created
- Customer Approved Purchase
- Razorpay Order Created
- Payment Verified
- Payment Cancelled / Failed

Razorpay is configured in **Test Mode** for demonstration purposes.

## Tech Stack

- Next.js
- TypeScript
- Prisma
- PostgreSQL
- Razorpay
- CSV catalog processing
- Server-side validation

## Getting Started

Install dependencies:

```bash
npm install
