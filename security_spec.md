# Shree Car Accessories ERP — Security Specification

## 1. Data Invariants
1. No unauthenticated user may read or write any business collection.
2. Only verified emails (`request.auth.token.email_verified == true`) may mutate data or hold privileged roles.
3. Users cannot self-assign `owner`, `manager`, or `accountant` roles; only the bootstrapped owner email (`sk80972872@gmail.com`) or an existing active `owner` may grant elevated roles.
4. `journal_entries` must satisfy double-entry balance (`totalDebit == totalCredit` and `totalDebit >= 0`).
5. `audit_logs` and `stock_movements` are strictly append-only (no client update or delete).
6. Cancelled `sales_invoices` and `purchase_invoices` are terminal and cannot be modified by non-owners.
7. Every write enforces server-side timestamp integrity (`request.time`) and strict string/array size limits.
8. Posted financial records (`sales_invoices`, `purchase_invoices`, `payments`, `journal_entries`) cannot be deleted by clients.

## 2. Dirty Dozen Test Payloads (Expected: PERMISSION_DENIED)
1. **Unauthenticated read on `/customers`**: `{ auth: null, op: "list", path: "/customers" }`
2. **Self-privilege escalation on `/users/{uid}`**: `{ auth: { uid: "u2", email_verified: true }, op: "create", data: { role: "owner", status: "active" } }`
3. **Spoofed admin email with `email_verified: false`**: `{ auth: { uid: "u3", email: "sk80972872@gmail.com", email_verified: false }, op: "write", path: "/settings/business" }`
4. **Shadow field injection on `/products`**: `{ op: "create", data: { name: "Cam", sku: "C1", itemType: "product", gstRate: 18, sellingPrice: 1000, stockQty: 5, status: "active", isAdminOverride: true } }`
5. **Unbalanced journal entry**: `{ op: "create", path: "/journal_entries/j1", data: { totalDebit: 5000, totalCredit: 4000 } }`
6. **Modifying immutable audit log**: `{ op: "update", path: "/audit_logs/a1", data: { summary: "tampered" } }`
7. **Deleting a posted tax invoice**: `{ op: "delete", path: "/sales_invoices/inv1" }`
8. **Forged client timestamp**: `{ op: "create", path: "/expenses/e1", data: { createdAt: "2020-01-01T00:00:00Z" } }`
9. **1.5KB junk document ID**: `{ op: "create", path: "/customers/" + "a".repeat(300) }`
10. **Non-owner approving high-value expense**: `{ auth: { role: "staff" }, op: "update", path: "/expenses/e1", data: { status: "approved" } }`
11. **Value poisoning on invoice status**: `{ op: "update", path: "/sales_invoices/inv1", data: { status: 12345 } }`
12. **Blanket read of another user's private profile**: `{ auth: { uid: "staff1" }, op: "get", path: "/users/owner1" }`
