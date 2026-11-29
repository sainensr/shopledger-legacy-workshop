var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function mixedHsnItems() {
  return [
    { id: 1, name: 'Rice', sku: 'GRN-001', hsn: '1006', price: 300, qty: 1 },
    { id: 2, name: 'Tea', sku: 'BEV-001', hsn: '0902', price: 300, qty: 1 }
  ];
}

test('CURRENT BEHAVIOUR: invoice uses the billed HSN rates and matches ledger totals', function () {
  var items = mixedHsnItems();
  var billed = pricing.computeTotals(items, 'SAVE10');
  var invoiceFigures = invoice.computeInvoiceFigures({ items: items, coupon: 'SAVE10' });

  assert.deepEqual({
    subtotal: invoiceFigures.subtotal,
    discount: invoiceFigures.discount,
    tax: invoiceFigures.tax,
    cgst: invoiceFigures.cgst,
    sgst: invoiceFigures.sgst,
    total: invoiceFigures.total,
    lineGst: invoiceFigures.rows.map(function (row) {
      return { hsn: row.hsn, gstPercent: row.gstPercent, lineTax: row.lineTax };
    })
  }, {
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    cgst: billed.cgst,
    sgst: billed.sgst,
    total: billed.total,
    lineGst: billed.lines.map(function (line) {
      return { hsn: line.hsn, gstPercent: line.gstPercent, lineTax: line.tax };
    })
  });
});

test('CURRENT BEHAVIOUR: ledger pricing applies HSN GST after coupon discount', function () {
  var totals = pricing.computeTotals(mixedHsnItems(), 'SAVE10');

  assert.deepEqual({
    subtotal: totals.subtotal,
    discount: totals.discount,
    taxable: totals.taxable,
    tax: totals.tax,
    cgst: totals.cgst,
    sgst: totals.sgst,
    total: totals.total
  }, {
    subtotal: 600,
    discount: 60,
    taxable: 540,
    tax: 62.1,
    cgst: 31.05,
    sgst: 31.05,
    total: 602.1
  });
  assert.deepEqual(totals.lines.map(function (line) {
    return { hsn: line.hsn, gstPercent: line.gstPercent, taxable: line.taxable, tax: line.tax };
  }), [
    { hsn: '1006', gstPercent: 5, taxable: 270, tax: 13.5 },
    { hsn: '0902', gstPercent: 18, taxable: 270, tax: 48.6 }
  ]);
});

test('CURRENT BEHAVIOUR: invoice uses HSN rates for saved HSN-only lines', function () {
  var figures = invoice.computeInvoiceFigures({
    id: 1001,
    items: mixedHsnItems(),
    coupon: ''
  });

  assert.deepEqual({
    subtotal: figures.subtotal,
    tax: figures.tax,
    cgst: figures.cgst,
    sgst: figures.sgst,
    total: figures.total
  }, {
    subtotal: 600,
    tax: 69,
    cgst: 34.5,
    sgst: 34.5,
    total: 669
  });
  assert.deepEqual(figures.rows.map(function (row) {
    return { hsn: row.hsn, gstPercent: row.gstPercent, lineTax: row.lineTax };
  }), [
    { hsn: '1006', gstPercent: 5, lineTax: 15 },
    { hsn: '0902', gstPercent: 18, lineTax: 54 }
  ]);
});

test('CURRENT BEHAVIOUR: invoice applies the pricing coupon discount to subtotal', function () {
  var figures = invoice.computeInvoiceFigures({
    items: mixedHsnItems(),
    coupon: 'SAVE10'
  });

  assert.equal(figures.discount, 60);
  assert.equal(figures.tax, 62.1);
  assert.equal(figures.total, 602.1);
  assert.equal(pricing.computeTotals(mixedHsnItems(), 'SAVE10').discount, 60);
});

test('CURRENT BEHAVIOUR: invoice follows pricing interpretation of decimal gstRate', function () {
  var figures = invoice.computeInvoiceFigures({
    items: [{ name: 'Rice', hsn: '1006', price: 100, qty: 1, gstRate: 0.05 }],
    coupon: ''
  });

  assert.equal(figures.rows[0].gstPercent, 5);
  assert.equal(figures.tax, 5);
  assert.equal(pricing.computeTotals([{ hsn: '1006', price: 100, qty: 1, gstRate: 0.05 }], '').tax, 5);
});

test('CURRENT BEHAVIOUR: reconciliation matches the invoice and ledger figures', function () {
  var order = {
    id: 1001,
    date: '29/11/2026',
    customer: 'Walk-in',
    status: 'completed',
    items: mixedHsnItems(),
    coupon: 'SAVE10',
    subtotal: 600,
    discount: 60,
    tax: 62.1,
    total: 602.1
  };
  var result = reports.getGstReconciliation({ orders: [order] });

  assert.equal(result.totalChecked, 1);
  assert.equal(result.mismatchCount, 0);
  assert.equal(result.totalDelta, 0);
  assert.deepEqual({
    ledgerTax: result.rows[0].ledgerTax,
    invoiceTax: result.rows[0].invoiceTax,
    ledgerTotal: result.rows[0].ledgerTotal,
    invoiceTotal: result.rows[0].invoiceTotal,
    delta: result.rows[0].delta,
    matched: result.rows[0].matched
  }, {
    ledgerTax: 62.1,
    invoiceTax: 62.1,
    ledgerTotal: 602.1,
    invoiceTotal: 602.1,
    delta: 0,
    matched: true
  });
});
