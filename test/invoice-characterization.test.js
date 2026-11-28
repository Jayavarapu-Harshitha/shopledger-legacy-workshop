'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const pricing = require('../lib/pricing');
const invoice = require('../lib/invoice');
const reports = require('../lib/reports');

function billedOrder(items, coupon) {
  const totals = pricing.computeTotals(items, coupon || '');
  return {
    id: 1001,
    date: '2026-11-27',
    customer: 'In-memory customer',
    paymentMode: 'cash',
    status: 'completed',
    items: items,
    coupon: coupon || '',
    subtotal: totals.subtotal,
    discount: totals.discount,
    tax: totals.tax,
    total: totals.total
  };
}

test('Invoice reproduces the GST breakdown and total used to bill an HSN-priced order with a coupon', function () {
  const order = billedOrder([
    { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }
  ], 'WELCOME');

  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    {
      subtotal: invoiceFigures.subtotal,
      discount: invoiceFigures.discount,
      tax: invoiceFigures.tax,
      cgst: invoiceFigures.cgst,
      sgst: invoiceFigures.sgst,
      total: invoiceFigures.total,
      gstPercent: invoiceFigures.rows[0].gstPercent,
      lineTax: invoiceFigures.rows[0].lineTax
    },
    {
      subtotal: billed.subtotal,
      discount: billed.discount,
      tax: billed.tax,
      cgst: billed.cgst,
      sgst: billed.sgst,
      total: billed.total,
      gstPercent: billed.lines[0].gstPercent,
      lineTax: billed.lines[0].tax
    }
  );

  const html = invoice.render(order);
  assert.match(html, /<td class="r">5%<\/td>/);
  assert.match(html, /<td class="r">₹4\.75<\/td><td class="r"><strong>₹100\.00<\/strong><\/td>/);
  assert.match(html, /CGST \+ SGST \(Total GST\)<\/td><td class="r">₹4\.75<\/td>/);
  assert.match(html, /Invoice Total<\/td><td class="r">₹99\.75<\/td>/);
});

test('Invoice uses the order HSN slab when the stored line has no gstRate', function () {
  // This is the line shape saved by routes/orders.js: it has HSN but no gstRate.
  const order = billedOrder([
    { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }
  ]);

  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { subtotal: billed.subtotal, tax: billed.tax, cgst: billed.cgst, sgst: billed.sgst, total: billed.total },
    { subtotal: 100, tax: 5, cgst: 2.5, sgst: 2.5, total: 105 }
  );
  assert.deepEqual(
    {
      subtotal: invoiceFigures.subtotal,
      tax: invoiceFigures.tax,
      cgst: invoiceFigures.cgst,
      sgst: invoiceFigures.sgst,
      total: invoiceFigures.total,
      displayedGstPercent: invoiceFigures.rows[0].gstPercent
    },
    {
      subtotal: billed.subtotal,
      tax: billed.tax,
      cgst: billed.cgst,
      sgst: billed.sgst,
      total: billed.total,
      displayedGstPercent: billed.lines[0].gstPercent
    }
  );
});

test('Invoice applies the order coupon to taxable value before calculating GST', function () {
  const order = billedOrder([
    { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }
  ], 'WELCOME');

  const billed = pricing.computeTotals(order.items, order.coupon);
  const invoiceFigures = invoice.computeInvoiceFigures(order);

  assert.deepEqual(
    { discount: billed.discount, tax: billed.tax, total: billed.total },
    { discount: 5, tax: 4.75, total: 99.75 }
  );
  assert.deepEqual(
    { discount: invoiceFigures.discount, tax: invoiceFigures.tax, total: invoiceFigures.total },
    { discount: billed.discount, tax: billed.tax, total: billed.total }
  );
});

test('GST reconciliation finds no invoice delta when order and invoice figures match', function () {
  const order = billedOrder([
    { id: 1, sku: 'GRN-001', name: 'Rice', hsn: '1006', price: 100, qty: 1 }
  ], 'WELCOME');
  const result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.rows[0].ledgerTax, 4.75);
  assert.equal(result.rows[0].invoiceTax, 4.75);
  assert.equal(result.rows[0].ledgerTotal, 99.75);
  assert.equal(result.rows[0].invoiceTotal, 99.75);
  assert.equal(result.rows[0].delta, 0);
  assert.equal(result.rows[0].matched, true);
  assert.equal(result.totalDelta, 0);
});

test('Invoice uses the configured coupon minimum and maximum discount', function () {
  const lowOrder = {
    items: [{ name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 100, qty: 1 }],
    coupon: 'SAVE10'
  };
  const largeOrder = {
    items: [{ name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 2000, qty: 1 }],
    coupon: 'SAVE10'
  };

  const lowInvoice = invoice.computeInvoiceFigures(lowOrder);
  const largeInvoice = invoice.computeInvoiceFigures(largeOrder);
  const lowBilledDiscount = pricing.computeTotals(lowOrder.items, lowOrder.coupon).discount;
  const largeBilledDiscount = pricing.computeTotals(largeOrder.items, largeOrder.coupon).discount;

  // SAVE10 has a ₹500 minimum and a ₹150 maximum in config.js.
  assert.equal(lowBilledDiscount, 0);
  assert.equal(lowInvoice.discount, lowBilledDiscount);
  assert.equal(largeBilledDiscount, 150);
  assert.equal(largeInvoice.discount, largeBilledDiscount);
});
