# PizzaHub Backend

RESTful API backend for **PizzaHub**, a multi-restaurant food ordering platform built with Express 5, TypeScript, MongoDB, Better Auth, Zod, and Stripe.

## Tech Stack

- **Runtime & Framework**: Node.js, Express 5 (`express`)
- **Language**: TypeScript (strict mode, `NodeNext` module resolution)
- **Database**: MongoDB (`mongodb` native driver + `@better-auth/mongo-adapter`)
- **Authentication & RBAC**: Better Auth (`better-auth`) with `customer`, `restaurant`, and `admin` roles
- **Validation**: Zod v4 (`zod`) with strict input schemas for request bodies and query parameters
- **Payments**: Stripe Checkout, session verification, refunds, and webhook verification (`stripe`)
- **Security**: Helmet HTTP headers (`helmet`), CORS (`cors`) for `FRONTEND_URL` with credentials, rate limiting (`express-rate-limit`), and a `100kb` JSON body limit

## Project Structure

```text
pizzahub-backend/
├── api/
│   └── index.ts                          # Vercel serverless Express entrypoint
├── index.ts                              # Express app setup, security middleware, routes, graceful shutdown
├── package.json
├── tsconfig.json
├── vercel.json                           # Vercel install & catch-all rewrite configuration
├── .env.example
└── src/
    ├── config/
    │   ├── auth.ts                       # Better Auth instance, MongoDB adapter, signup validation hook
    │   ├── db.ts                         # MongoDB client, connection helper & transaction wrapper
    │   ├── env.ts                        # Centralized Zod startup environment validation
    │   ├── order-indexes.ts              # Startup indexes for orders, payments, and reviews
    │   └── stripe.ts                     # Stripe SDK client initialization
    ├── controllers/
    │   ├── address.controller.ts         # Customer & admin address CRUD + soft delete/restore
    │   ├── auth.controller.ts            # Current user profile retrieval & updates
    │   ├── cart.controller.ts            # Single-restaurant cart management & checkout validation
    │   ├── category.controller.ts        # Global cuisine/food categories
    │   ├── favorite.controller.ts        # Customer favorite restaurants
    │   ├── food.controller.ts            # Restaurant menu items + soft delete/restore & admin controls
    │   ├── menu-category.controller.ts   # Per-restaurant menu categories
    │   ├── order.controller.ts           # Order placement, status transitions, cancellation & COD sync
    │   ├── payment.controller.ts         # Stripe Checkout sessions, verification, refunds & webhooks
    │   ├── restaurant.controller.ts      # Restaurant registration, profile, open status & admin approval
    │   ├── review.controller.ts          # Order-verified restaurant reviews, ratings & moderation
    │   └── upload.controller.ts          # Role-scoped Cloudinary signed image upload signatures
    ├── middlewares/
    │   ├── auth.middleware.ts            # Session verification via Better Auth
    │   ├── error.middleware.ts           # 404 & centralized error mapping middleware
    │   └── role.middleware.ts            # Role-based access control (customer, restaurant, admin)
    ├── routes/
    │   ├── address.routes.ts             # /api/v1/addresses
    │   ├── auth.route.ts                 # /api/v1/auth
    │   ├── cart.route.ts                 # /api/v1/cart
    │   ├── category.routes.ts            # /api/v1/categories
    │   ├── favorite.routes.ts            # /api/v1/favorites
    │   ├── food.routes.ts                # /api/v1/foods
    │   ├── menu-category.routes.ts       # /api/v1/menu-categories
    │   ├── order.routes.ts               # /api/v1/orders
    │   ├── payment.routes.ts             # /api/v1/payments
    │   ├── restaurant.routes.ts          # /api/v1/restaurants
    │   ├── review.routes.ts              # /api/v1/reviews
    │   └── upload.routes.ts              # /api/v1/uploads
    ├── scripts/
    │   └── seed-admin.ts                 # CLI script to seed or promote an admin user
    ├── types/
    │   ├── address.types.ts
    │   ├── auth.type.ts                  # Express Request.user & Request.session augmentation
    │   ├── cart.types.ts
    │   ├── categories.types.ts
    │   ├── favorite.types.ts
    │   ├── food.types.ts
    │   ├── menu-category.types.ts
    │   ├── order.types.ts
    │   ├── payment.types.ts
    │   ├── restaurant.types.ts
    │   └── review.types.ts
    ├── utils/
    │   ├── email.ts                      # Transactional email helper (Resend + dev console preview)
    │   ├── errors.ts                     # Custom AppError class
    │   ├── request.ts                    # Auth, ObjectId, Zod body/query parsing & pagination helpers
    │   ├── restaurant.ts                 # Owner restaurant lookup helper
    │   └── stripe-payment.ts             # Idempotent Stripe/COD payment, cancellation & refund helpers
    └── validators/
        ├── address.validator.ts
        ├── auth.validators.ts
        ├── cart.validator.ts
        ├── category.validator.ts
        ├── common.validator.ts           # Shared ObjectId, phone, slug & image URL schemas
        ├── favorite.validator.ts
        ├── food.validator.ts
        ├── menu-category.validator.ts
        ├── order.validator.ts
        ├── payment.validator.ts
        ├── profile.validation.ts
        ├── restaurant.validator.ts
        ├── review.validator.ts
        └── upload.validator.ts
```

## Getting Started

### 1. Install Dependencies

```bash
npm install
```

### 2. Configure Environment Variables

Copy `.env.example` to `.env` and fill in your values:

```bash
cp .env.example .env
```

| Variable | Description | Example |
| --- | --- | --- |
| `MONGODB_URI` | MongoDB connection string | `mongodb://127.0.0.1:27017` |
| `DB_NAME` | MongoDB database name | `pizzahub` |
| `PORT` | Server port (defaults to `5000`) | `5000` |
| `BETTER_AUTH_URL` | Base URL for Better Auth | `http://localhost:5000` |
| `BETTER_AUTH_SECRET` | Secret key (at least 32 characters) | `your-random-secret` |
| `FRONTEND_URL` | Allowed CORS & trusted origin URL | `http://localhost:3000` |
| `TRUSTED_ORIGINS` | Optional comma-separated extra CORS & Better Auth origins | `https://preview.vercel.app` |
| `STRIPE_SECRET_KEY` | Stripe secret API key | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret (optional on boot; required for `/api/v1/payments/stripe/webhook`) | `whsec_...` |
| `STRIPE_CURRENCY` | 3-letter ISO currency code for Stripe Checkout (defaults to `usd`) | `usd` |
| `DELIVERY_FEE` | Fallback delivery fee when restaurant fee is unset (defaults to `60`) | `60` |
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`; defaults to `development`) | `development` |
| `REQUIRE_EMAIL_VERIFICATION` | Enforce email verification before sign-in (`true` / `false`; defaults to `false`) | `false` |
| `RESEND_API_KEY` | Optional Resend API key for transactional auth emails | `re_...` |
| `EMAIL_FROM` | Optional sender address used when `RESEND_API_KEY` is set | `PizzaHub <no-reply@example.com>` |
| `CLOUDINARY_CLOUD_NAME` | Optional Cloudinary cloud name for signed uploads | `your-cloud-name` |
| `CLOUDINARY_API_KEY` | Optional Cloudinary API key for signed uploads | `your-api-key` |
| `CLOUDINARY_API_SECRET` | Optional Cloudinary API secret for signed uploads | `your-api-secret` |

### 3. Run the Server

```bash
# Development (watch mode)
npm run dev

# Typecheck
npm run typecheck

# Build for production
npm run build

# Run compiled output
npm start

# Seed an initial admin user (set ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_PHONE)
npm run seed:admin
```

## Authentication & Roles

- **Better Auth Endpoints**: All Better Auth routes (sign-up, sign-in, sign-out, session) are mounted at `/api/auth/*`.
- **Sign-Up Fields**: `name`, `email`, `password` (8–128 chars), `phone` (international E.164 format, e.g. `+8801712345678`), and `role` (`"customer"` default, or `"restaurant"`).
- **Roles**: `customer`, `restaurant`, `admin`. Protected endpoints verify sessions via `authenticate` and enforce permissions via `authorize(...)`.

## Database Indexes

Created automatically on startup via [`ensureDatabaseIndexes`](src/config/order-indexes.ts):

- `orders`: `{ orderNumber: 1 }` (unique), `{ customerId: 1, createdAt: -1 }`, `{ restaurantId: 1, orderStatus: 1, createdAt: -1 }`, `{ orderStatus: 1, createdAt: -1 }`
- `payments`: `{ orderId: 1 }` (unique), `{ customerId: 1, createdAt: -1 }`, `{ gatewayPaymentId: 1 }`, `{ transactionId: 1 }`
- `reviews`: `{ orderId: 1 }` (unique), `{ restaurantId: 1, createdAt: -1 }`, `{ customerId: 1, createdAt: -1 }`
- `carts`: `{ customerId: 1 }` (unique)
- `restaurants`: `{ ownerId: 1 }` (unique), `{ slug: 1 }` (unique), `{ approvalStatus: 1, createdAt: -1 }`, `{ approvalStatus: 1, isOpen: 1, createdAt: -1 }`, `{ categoryIds: 1, approvalStatus: 1 }`, `{ "address.city": 1, approvalStatus: 1 }`
- `categories`: `{ slug: 1 }` (unique), `{ isActive: 1, name: 1 }`
- `menuCategories`: `{ restaurantId: 1, sortOrder: 1, createdAt: 1 }`, `{ restaurantId: 1, name: 1 }` (unique)
- `foods`: `{ restaurantId: 1, isDeleted: 1, isAvailable: 1, createdAt: -1 }`, `{ menuCategoryId: 1, isDeleted: 1, isAvailable: 1, createdAt: -1 }`
- `favorites`: `{ customerId: 1, restaurantId: 1 }` (unique), `{ customerId: 1, createdAt: -1 }`
- `addresses`: `{ customerId: 1, isDeleted: 1, isDefault: -1, createdAt: -1 }`

## API Endpoints

### Health
- `GET /` — Server status check

### Auth & Profile (`/api/v1/auth`)
- `GET /api/v1/auth/profile` — Get current authenticated user profile
- `PATCH /api/v1/auth/profile` — Update current user profile (`name`, `phone`, `image`)

### Uploads (`/api/v1/uploads`)
- `POST /api/v1/uploads/signature` — Generate a role-scoped Cloudinary signed upload signature (`profiles`, `restaurants`, `foods`, `categories`) (Authenticated)

### Restaurants (`/api/v1/restaurants`)
- `GET /api/v1/restaurants` — List approved restaurants with `page`, `limit`, `q`, `categoryId`, `city`, `isOpen` filters + hydrated `categories` and `ratingSummary` (Public)
- `GET /api/v1/restaurants/:id` — Get approved restaurant by ID with hydrated `categories` and `ratingSummary` (Public)
- `POST /api/v1/restaurants` — Register a restaurant (Restaurant, 1 per owner)
- `GET /api/v1/restaurants/my-restaurant` — Get owner's restaurant (Restaurant)
- `PATCH /api/v1/restaurants/my-restaurant` — Update owner's restaurant (Restaurant)
- `PATCH /api/v1/restaurants/my-restaurant/status` — Toggle `isOpen` status (Restaurant)
- `GET /api/v1/restaurants/admin/all` — List all restaurants with `page`, `limit`, `q`, `approvalStatus` filters (Admin)
- `GET /api/v1/restaurants/admin/:id` — Get any restaurant by ID (Admin)
- `PATCH /api/v1/restaurants/admin/:id/approval` — Update `approvalStatus` (`approved` | `rejected` | `suspended`) (Admin)
- `DELETE /api/v1/restaurants/admin/:id` — Permanently delete restaurant (Admin)

### Categories (`/api/v1/categories`)
- `GET /api/v1/categories` — List active categories (Public)
- `GET /api/v1/categories/admin/all` — List all categories including inactive (Admin)
- `GET /api/v1/categories/:id` — Get active category by ID (Public)
- `POST /api/v1/categories` — Create category (Admin)
- `PATCH /api/v1/categories/:id` — Update category (Admin)
- `PATCH /api/v1/categories/:id/status` — Activate/deactivate category (Admin)
- `DELETE /api/v1/categories/:id` — Deactivate category (Admin)
- `DELETE /api/v1/categories/:id/permanent` — Permanently delete category (Admin)

### Menu Categories (`/api/v1/menu-categories`)
- `GET /api/v1/menu-categories/restaurant/:restaurantId` — List active menu categories for a restaurant (Public)
- `POST /api/v1/menu-categories` — Create menu category (Restaurant)
- `GET /api/v1/menu-categories/my` — List owner's menu categories (Restaurant)
- `PATCH /api/v1/menu-categories/:id` — Update menu category (Restaurant)
- `PATCH /api/v1/menu-categories/:id/status` — Activate/deactivate menu category (Restaurant)
- `DELETE /api/v1/menu-categories/:id/permanent` — Permanently delete menu category (Restaurant)

### Foods (`/api/v1/foods`)
- `GET /api/v1/foods/restaurant/:restaurantId` — List available foods for a restaurant with `page`, `limit`, `q`, `menuCategoryId` (Public)
- `GET /api/v1/foods/menu-category/:menuCategoryId` — List available foods in a menu category with `page`, `limit`, `q` (Public)
- `GET /api/v1/foods/:id` — Get available food by ID (Public)
- `POST /api/v1/foods` — Create food item (Restaurant)
- `GET /api/v1/foods/my` — List owner's active foods with `page`, `limit`, `q`, `menuCategoryId`, `isAvailable` (Restaurant)
- `GET /api/v1/foods/my/deleted` — List owner's soft-deleted foods (Restaurant)
- `PATCH /api/v1/foods/:id` — Update food item (Restaurant)
- `PATCH /api/v1/foods/:id/availability` — Toggle food availability (Restaurant)
- `DELETE /api/v1/foods/:id` — Soft-delete food (Restaurant)
- `PATCH /api/v1/foods/:id/restore` — Restore soft-deleted food (Restaurant)
- `DELETE /api/v1/foods/:id/permanent` — Permanently delete food (Restaurant)
- `GET /api/v1/foods/admin/all` — List all foods with `page`, `limit`, `q`, `restaurantId`, `isAvailable`, `isDeleted` (Admin)
- `PATCH /api/v1/foods/admin/:id/status` — Update food availability (Admin)
- `DELETE /api/v1/foods/admin/:id` — Soft-delete food (Admin)
- `PATCH /api/v1/foods/admin/:id/restore` — Restore soft-deleted food (Admin)
- `DELETE /api/v1/foods/admin/:id/permanent` — Permanently delete food (Admin)

### Addresses (`/api/v1/addresses`)
- `POST /api/v1/addresses` — Create delivery address (Customer)
- `GET /api/v1/addresses/my` — List active addresses (Customer)
- `GET /api/v1/addresses/my/deleted` — List soft-deleted addresses (Customer)
- `GET /api/v1/addresses/:id` — Get address by ID (Customer)
- `PATCH /api/v1/addresses/:id` — Update address (Customer)
- `PATCH /api/v1/addresses/:id/default` — Set default address (Customer)
- `DELETE /api/v1/addresses/:id` — Soft-delete address (Customer)
- `PATCH /api/v1/addresses/:id/restore` — Restore soft-deleted address (Customer)
- `DELETE /api/v1/addresses/:id/permanent` — Permanently delete address (Customer)
- `GET /api/v1/addresses/admin/all` — List all addresses with `page`, `limit`, `customerId`, `isDeleted` (Admin)
- `DELETE /api/v1/addresses/admin/:id` — Soft-delete address (Admin)
- `PATCH /api/v1/addresses/admin/:id/restore` — Restore address (Admin)
- `DELETE /api/v1/addresses/admin/:id/permanent` — Permanently delete address (Admin)

### Favorites (`/api/v1/favorites`)
- `POST /api/v1/favorites` — Add restaurant to favorites (Customer)
- `GET /api/v1/favorites/my` — List favorite approved restaurants (Customer)
- `GET /api/v1/favorites/check/:restaurantId` — Check if restaurant is favorited (Customer)
- `DELETE /api/v1/favorites/:restaurantId` — Remove restaurant from favorites (Customer)

### Cart (`/api/v1/cart`)
- `POST /api/v1/cart` — Add item to single-restaurant cart (Customer)
- `GET /api/v1/cart/my` — Get cart with populated food details & subtotal (Customer)
- `GET /api/v1/cart/validate` — Validate item availability & current pricing before checkout (Customer)
- `PATCH /api/v1/cart/item/:foodId` — Update item quantity (Customer)
- `DELETE /api/v1/cart/item/:foodId` — Remove item from cart (Customer)
- `DELETE /api/v1/cart/clear` — Clear cart (Customer)

### Orders (`/api/v1/orders`)
- `POST /api/v1/orders` — Place `delivery` or `pickup` order from cart (`cod`, `stripe`) (Customer)
- `GET /api/v1/orders/my` — List customer orders with `page`, `limit`, `status` query params (Customer)
- `GET /api/v1/orders/:id` — Get customer order by ID (Customer)
- `PATCH /api/v1/orders/:id/cancel` — Cancel `pending` or `confirmed` order (Customer; expires/refunds Stripe payments)
- `GET /api/v1/orders/restaurant/my` — List restaurant orders with pagination & status filter (Restaurant)
- `GET /api/v1/orders/restaurant/:id` — Get restaurant order by ID (Restaurant)
- `PATCH /api/v1/orders/restaurant/:id/status` — Advance order status along valid transitions (Restaurant; refunds on `rejected`, marks COD paid on `delivered`)
- `GET /api/v1/orders/admin/all` — List all orders with pagination & status filter (Admin)
- `GET /api/v1/orders/admin/:id` — Get any order by ID (Admin)
- `PATCH /api/v1/orders/admin/:id/status` — Update order status (Admin; handles cancellation refunds & COD delivery payment sync)

### Payments (`/api/v1/payments`)
- `POST /api/v1/payments/stripe/create-checkout-session` — Create or resume a Stripe Checkout session for an unpaid Stripe order (Customer)
- `GET /api/v1/payments/stripe/verify-session/:sessionId` — Verify Stripe Checkout session and sync payment/order status (Customer)
- `GET /api/v1/payments/my` — List customer payment history with pagination & `status` filter (Customer)
- `GET /api/v1/payments/order/:orderId` — Get payment record for a customer's order (Customer)
- `GET /api/v1/payments/admin/all` — List all payments with pagination & `status` filter (Admin)
- `POST /api/v1/payments/admin/:orderId/refund` — Issue a Stripe refund for a paid order (Admin)
- `POST /api/v1/payments/stripe/webhook` — Stripe webhook handler (`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.expired`, `checkout.session.async_payment_failed`, `payment_intent.payment_failed`, `charge.refunded`)

### Reviews (`/api/v1/reviews`)
- `POST /api/v1/reviews` — Submit a review (`1–5` rating + optional comment) for a delivered order (Customer, 1 per order)
- `GET /api/v1/reviews/restaurant/:restaurantId` — List restaurant reviews with pagination, rating filter, and `ratingSummary` (`averageRating`, `totalReviews`) (Public)
- `GET /api/v1/reviews/my` — List customer's own reviews (Customer)
- `PATCH /api/v1/reviews/:id` — Update own review (Customer)
- `DELETE /api/v1/reviews/:id` — Delete own review (Customer)
- `GET /api/v1/reviews/admin/all` — List all reviews (Admin)
- `DELETE /api/v1/reviews/admin/:id` — Delete any review (Admin)

## Security & Error Handling

- **Security**: `helmet` security headers, `cors` restricted to `FRONTEND_URL` with credentials, API rate limiting (`200` req / 15 min on `/api`, excluding Stripe webhooks; `30` req / 15 min on `/api/auth` and Stripe checkout creation), `100kb` JSON payload cap, strict `.strict()` Zod schemas, RBAC ownership checks, and graceful `SIGINT`/`SIGTERM` shutdown.
- **Error Handling**: Centralized [`error.middleware.ts`](src/middlewares/error.middleware.ts) handling `AppError`, `ZodError` (`400`), malformed JSON (`400`), MongoDB duplicate-key `11000` (`409`), `BSONError` (`400`), Stripe SDK errors, Better Auth `APIError`, `404` routes, and safe `500` responses without leaking stack traces.

## Full-Stack Project Status

This repository currently contains **only the backend API (`pizzahub-backend`)**. To complete **PizzaHub** as a full-stack application, a frontend client (e.g., Next.js App Router at `FRONTEND_URL`) needs to be built and connected to these endpoints:

- **Public Storefront**: Restaurant discovery, category/search filtering, restaurant menu pages, and rating/review display.
- **Authentication & Profile**: Sign-up (`customer` / `restaurant`), sign-in, session cookies with `credentials: "include"`, and profile editing via `/api/auth/*` and `/api/v1/auth/profile`.
- **Customer Flow**: Single-restaurant cart management, delivery address book, checkout (COD & Stripe), Stripe callback pages (`/checkout/success?session_id=...` and `/checkout/cancel?order_id=...`), order tracking/cancellation, favorites, and order reviews.
- **Restaurant Dashboard**: Restaurant onboarding, approval status banner, open/closed toggle, menu category & food CRUD (including soft-delete/restore), and order status workflow.
- **Admin Dashboard**: Restaurant approval/suspension, global category management, order/payment oversight, Stripe refund triggers, and review moderation.

## Known Issues & Planned Improvements

### High Priority (Correctness & Data Integrity)
- [x] **Prevent confirming unpaid Stripe orders**: Guarded [`order.controller.ts`](src/controllers/order.controller.ts) (`updateRestaurantOrderStatus` and `updateOrderStatusForAdmin`) so `paymentMethod: "stripe"` orders cannot be confirmed or advanced before `paymentStatus === "paid"`.
- [x] **Atomic order creation with MongoDB transactions**: Wrapped `orders.insertOne`, `payments.insertOne`, and `carts.deleteOne` in `createOrder` via [`runInTransaction`](src/config/db.ts) (with graceful fallback + rollback on standalone MongoDB instances).
- [x] **Startup environment validation**: Added [`env.ts`](src/config/env.ts) with Zod validation for all required variables (`MONGODB_URI`, `DB_NAME`, `PORT`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `FRONTEND_URL`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `DELIVERY_FEE`).
- [x] **Admin seeding script**: Added [`seed-admin.ts`](src/scripts/seed-admin.ts) (`npm run seed:admin`) to provision or promote an initial `admin` user.
- [x] **Rate-limit skip check**: Updated `apiLimiter.skip` in [`index.ts`](index.ts) to match `${req.baseUrl}${req.path} === "/api/v1/payments/stripe/webhook"` so query strings do not bypass the exemption.

### Medium Priority (Database, API & Features)
- [x] **Expand database indexes**: Expanded [`order-indexes.ts`](src/config/order-indexes.ts) (`ensureDatabaseIndexes`) with unique and query indexes across `orders`, `payments`, `reviews`, `carts`, `restaurants`, `categories`, `menuCategories`, `foods`, `favorites`, and `addresses`.
- [x] **Pagination, search & filtering on catalog endpoints**: Added `page`/`limit`, search (`q`), and resource filters across `GET /api/v1/restaurants`, `GET /api/v1/restaurants/admin/all`, `GET /api/v1/foods/...`, and `GET /api/v1/addresses/admin/all`.
- [x] **Richer response hydration**: Hydrated `categories` and `ratingSummary` on restaurants, `restaurant` + `isAvailable` details in `GET /api/v1/cart/my`, and `customer` (`id`, `name`, `image`) in review listings.
- [x] **Image upload support**: Added role-scoped Cloudinary signed upload signature endpoint (`POST /api/v1/uploads/signature`) via [`upload.controller.ts`](src/controllers/upload.controller.ts).
- [x] **Auth lifecycle & cleanup**: Added password reset and email verification callbacks in [`auth.ts`](src/config/auth.ts) via [`email.ts`](src/utils/email.ts), and removed the sample profile-check routes from [`auth.route.ts`](src/routes/auth.route.ts).

### Low Priority (Testing, Tooling & DX)
- [ ] **Automated tests**: Replace the placeholder `test` script in [`package.json`](package.json) with unit and integration tests (cart validation, order status state machine, Stripe webhook idempotency, RBAC ownership checks).
- [ ] **Linting, formatting & API docs**: Add ESLint/Prettier configuration and generate OpenAPI/Swagger documentation for frontend integration.
- [ ] **Real-time order updates**: Consider SSE or WebSockets for live customer order tracking and restaurant incoming-order alerts.
