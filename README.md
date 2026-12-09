# React + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the ESLint configuration

If you are developing a production application, we recommend using TypeScript with type-aware lint rules enabled. Check out the [TS template](https://github.com/vitejs/vite/tree/main/packages/create-vite/template-react-ts) for information on how to integrate TypeScript and [`typescript-eslint`](https://typescript-eslint.io) in your project.

## WhatsApp orders

1. Copy `VITE_WHATSAPP_BUSINESS_NUMBER` from `.env.example` into the existing `.env` file and set it to the shop number with country code, digits only (no `+` or spaces). Do not replace the Supabase values already in `.env`. Restart `npm run dev` after changing environment variables.
2. In the Supabase SQL Editor, run `supabase/migrations/20261209180000_whatsapp_orders.sql`.
3. Give the admin account a server-managed `app_metadata` role by running the following SQL after replacing the email:

   ```sql
   update auth.users
   set raw_app_meta_data =
     coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where email = 'YOUR_ADMIN_EMAIL';
   ```

   Sign out and back in to refresh the admin session. Only users with this role can read or update orders; customer checkout can only create Pending orders.

Customer order requests are stored with Pending status before WhatsApp opens. The browser cannot verify whether a customer sent the pre-filled message, so only an admin can mark an order Confirmed or move it through Processing, Shipped, Delivered, or Cancelled.

## Product management and images

1. In the Supabase SQL Editor for this project, run `supabase/migrations/20261209190000_product_management.sql`. It adds the product fields while preserving existing `stock` values and auto-generated IDs, carries the original storefront sweets into Supabase, creates the public `product-images` bucket, and restricts product and image writes to users whose server-managed `app_metadata.role` is `admin`.
2. Sign out of `/admin` and sign back in after the migration so the session has the latest admin role.
3. Use **Products → Add Product** to create or edit a listing. Image uploads accept JPG, PNG, and WEBP files up to 10 MB; the browser resizes and compresses supported images before upload. Product images are public for storefront display, but only admins can upload, replace, or delete them.

The storefront reads its catalog, categories, availability, prices, discounts, and images from `public.products`. Existing product records are retained, and new or updated products appear after the storefront reloads. The imported legacy sweets start with zero recorded stock; set their real quantities and availability in the admin before relying on inventory figures.

## Live sales reports

Run `supabase/migrations/20261209200000_live_sales_reporting.sql` in the Supabase SQL Editor to enable order change events for the admin dashboard. Reports use saved orders and count Confirmed, Processing, Shipped, and Delivered orders as accepted order value; Pending and Cancelled orders are excluded. Reports can be filtered to today, the last 7 days, the last 30 days, or all time. These amounts are not verified payments because the store does not process payments.

## Customer management

The admin **Customers** page builds a searchable directory from saved orders, grouping customers by phone number. It shows order counts, accepted order value, the latest order status, and a shortcut to that customer's orders. It updates with the same Supabase Realtime order events as the Orders page and requires no separate customers table or migration. The directory is order-based; it does not represent registered customer accounts, and accepted order value is not verified payment history.
