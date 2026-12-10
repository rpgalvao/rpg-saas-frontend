# RPG SaaS Frontend

Multi-tenant SPA for technical assistance and equipment repair operations. Built by **@rpg Sistemas**, it gives workshops and field teams a single workspace to manage customers, CRM deals, commercial quotes, service orders, equipment assets, checklists, and parts inventory—while platform operators administer tenants and subscription status from a dedicated master console.

---

## Key Features

### Platform / Super Admin
- **Master tenant console (`/rpg-admin`)** — list, create, edit, and activate/deactivate subscriber companies with company registry and capacity settings.
- **Subscription & payment tracking** — register payment records per tenant, mark them as paid, and follow due dates for commercial control.
- **Tenant user visibility** — inspect users belonging to each tenant from the master detail view.
- **Blocked-tenant enforcement** — when a company subscription is inactive, non–super-admin sessions are locked behind a suspension screen.

### Tenant Admin
- **Team administration** — create and manage admins/technicians, toggle user status, and keep contact data up to date.
- **Company settings** — update tenant profile data and logo used across the branded workspace.
- **Checklist templates** — build reusable inspection questionnaires and manage individual questions for standardized field work.
- **Inventory control** — maintain parts catalog, suppliers, and stock movement history for procurement and traceability.
- **Operational dashboards** — monitor open/completed service orders, equipment totals, monthly throughput, charts, and technician performance.

### Operations (Admin & Technician)
- **Customers** — register clients/leads with address data, document fields, and lead-source tracking; CNPJ/CEP helpers speed up Brazilian company onboarding.
- **Equipment park** — manage equipment models (brand/name) and serial-tracked assets linked to customers.
- **Service orders (OS)** — open installation, preventive, or corrective orders; filter by status/technician; finish, cancel, or reopen with full detail screens.
- **OS execution toolkit** — complete checklists, attach replaced parts, upload before/during/after photos, capture client signatures, export PDF, generate labels, and share by email or WhatsApp.
- **Quotes workspace** — list and filter quotes, update status, download PDF, share via WhatsApp, and convert approved quotes into service orders (optionally linking or creating equipment).

### CRM & Commercial Flow
- **Kanban pipeline** — drag-and-drop deals across stages, create opportunities tied to customers, and record lost deals with reasons.
- **Deal-centric quoting** — create and edit quote line items (products/services) from the deal detail sheet, then move wins into operational execution.

### Account & Access
- **JWT session auth** with roles `SUPER_ADMIN`, `ADMIN`, and `TECHNICIAN`, plus route/nav guards per role.
- **Password recovery** — forgot-password and reset-password flows against the companion API.
- **Profile personalization** — avatar upload, digital signature pad, and light/dark theme preference.

---

## Architecture & Tech Stack

This repository is a **React SPA** (Vite) that talks to a separate **REST API** over Axios. The client stores the JWT and user session in `localStorage`, attaches `Authorization: Bearer` on every request, and handles `401` logout plus `TENANT_BLOCKED` suspension. UI composition uses **shadcn/ui** (New York style) on **Radix** primitives with **Tailwind CSS 4**. Forms are validated with **Zod** + **React Hook Form**. Charts use **Recharts**; CRM board interactions use **@hello-pangea/dnd**.

| Category | Technologies |
| --- | --- |
| Runtime & language | Node.js, TypeScript |
| SPA framework | React 19, Vite 8, React Router 7 |
| Styling & UI | Tailwind CSS 4, shadcn/ui, Radix UI, Lucide icons, `next-themes` |
| Forms & validation | React Hook Form, Zod, `@hookform/resolvers` |
| HTTP client | Axios (`baseURL` → companion API `/api`) |
| Charts & UX | Recharts, Sonner toasts, react-signature-canvas |
| External lookups | BrasilAPI (CNPJ/CEP), ViaCEP, WhatsApp deep links (`wa.me`) |
| Companion backend | Separate Node/Express + PostgreSQL API (expected at `http://localhost:3333/api`) |

---

## Project Structure

```text
rpg-saas-frontend/
├── public/                     # Static assets (favicon, icons)
├── src/
│   ├── assets/                 # Frontend media assets
│   ├── components/             # Shared components (incl. ui/ shadcn primitives)
│   ├── contexts/               # AuthProvider / session state
│   ├── hooks/                  # Shared hooks
│   ├── layouts/                # Dashboard shell (sidebar, header, nav)
│   ├── lib/                    # Utilities & formatters
│   ├── pages/                  # Route-level feature modules
│   │   ├── ChecklistTemplates/
│   │   ├── CRM/
│   │   ├── Customers/
│   │   ├── Dashboard/
│   │   ├── Equipments/
│   │   ├── Inventory/
│   │   ├── Login/ ForgotPassword/ ResetPassword/
│   │   ├── MasterPanel/        # Super-admin tenant console
│   │   ├── ServiceOrders/      # List + detail (checklist, parts, media)
│   │   ├── Settings/
│   │   ├── Users/
│   │   └── QuotesPage.tsx
│   ├── routes/                 # React Router route tree & role guards
│   ├── services/               # Axios API modules per domain
│   ├── styles/                 # Global CSS / design tokens
│   ├── App.tsx
│   └── main.tsx
├── components.json             # shadcn/ui configuration
├── index.html
├── package.json
└── vite.config.ts
```

---

## Prerequisites & Environment Variables

### Prerequisites
- **Node.js** 20+ (recommended; Vite 8 toolchain)
- **npm** (lockfile present: `package-lock.json`)
- A running instance of the **companion RPG SaaS API** exposing REST endpoints under `http://localhost:3333/api` (database, migrations, and seeds belong to that backend repository—not this SPA)

### Environment variables

This frontend repository does **not** ship a `.env` / `.env.example` file and does not read `import.meta.env` / `VITE_*` variables today. The API base URL is configured in source:

| Variable / setting | Source | Purpose |
| --- | --- | --- |
| _(none)_ | — | No Vite environment variables are defined in this project |
| API `baseURL` | `src/services/api.ts` (hardcoded) | Axios client target: `http://localhost:3333/api` |

To point the SPA at another API host, update `baseURL` in `src/services/api.ts` (or introduce a `VITE_` env var in a future change).

---

## Local Setup

1. **Install dependencies**

```bash
npm install
```

2. **Start the companion API** (separate repository)

Ensure PostgreSQL and the backend are running so the SPA can reach `http://localhost:3333/api`. Database migrations/seeds are executed in the backend project; this frontend does not run them.

3. **Launch the development server**

```bash
npm run dev
```

Vite serves the app locally (default `http://localhost:5173`). Sign in with credentials provisioned by the backend seed or your tenant admin.

4. **Optional quality / build commands**

```bash
npm run lint      # ESLint
npm run build     # Typecheck (`tsc -b`) + production bundle
npm run preview   # Serve the production build locally
```
