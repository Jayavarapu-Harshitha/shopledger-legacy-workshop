# Invoice billing mismatch

## Issue

The printable invoice could show a different GST amount and total from the order the customer was billed for. Order pricing resolves GST from each product's HSN, applies coupon discounts to taxable line values, and enforces coupon minimums and caps. The invoice recalculated those figures separately, defaulting to 18% GST when an order line had no `gstRate` and calculating coupons against a different amount.

## Fix

`lib/invoice.js` now uses `lib/pricing.js` to calculate invoice totals and line GST. The invoice therefore follows the same HSN slab, discount allocation, coupon rules, rounding, and CGST/SGST split as order placement.

## Tests

Run the characterization and regression tests with:

```sh
node --test
```

The tests use in-memory order data and do not read or write `data/db.json`.
