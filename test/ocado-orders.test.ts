/**
 * Ocado order history from REST v6 — offline tests.
 *
 * Entries are trimmed to the fields the code reads, in the shape of
 * /api/order/v6/orders and /api/order/v6/orders/{id} as seen live in
 * December 2026. Ids and amounts are made up.
 *
 * No network, no credentials. Run: npx tsx test/ocado-orders.test.ts
 */

import assert from 'node:assert';
import { normaliseOrder, ocadoEditStatus } from '../src/providers/ocado';
import { describeEdit } from '../src/format';

let failures = 0;
async function check(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    console.log(`  ✓ ${name}`);
  } catch (err: any) {
    failures++;
    console.error(`  ✗ ${name}\n    ${err.message}`);
  }
}

const UPCOMING = {
  orderId: '1000000000001',
  status: 'FUTURE',
  editStatus: 'EDITABLE',
  totalItems: 97,
  slotId: 'slot-1',
  dates: {
    deliveryStartDate: '2026-12-22T18:30:00Z',
    deliveryEndDate: '2026-12-22T19:30:00Z',
    deliveryLatestUpdateTime: '2026-12-20T23:30:00Z',
    confirmOrderChangesBy: '2026-12-20T23:30:00Z',
  },
  orderTotals: {
    finalPrice: { amount: '492.20', currency: 'GBP' },
    totalPrice: { amount: '492.20', currency: 'GBP' },
  },
};

const DELIVERED = {
  orderId: '1000000000002',
  status: 'DELIVERED',
  editStatus: 'NOT_EDITABLE',
  totalItems: 17,
  dates: {
    deliveryStartDate: '2026-12-13T15:00:00Z',
    deliveryEndDate: '2026-12-13T16:00:00Z',
    deliveryLatestUpdateTime: '2026-12-12T17:25:00Z',
  },
  orderTotals: { totalPrice: { amount: '68.55', currency: 'GBP' } },
};

const DETAIL = {
  ...UPCOMING,
  groupedProducts: {
    products: [
      {
        productId: 'p-1',
        name: 'Lemons',
        quantity: 2,
        prices: { pricePerItem: { amount: '0.80' }, offered: { amount: '1.60' }, retail: { amount: '1.60' } },
      },
    ],
  },
};

async function main() {
  console.log('ocado: order history');

  await check('an upcoming order from the list alone keeps slot, total, count and edit state', () => {
    const o = normaliseOrder(UPCOMING.orderId, UPCOMING);
    assert.strictEqual(o.order_id, '1000000000001');
    assert.strictEqual(o.status, 'FUTURE');
    assert.strictEqual(o.total, 492.2);
    assert.strictEqual(o.item_count, 97);
    assert.strictEqual(o.edit_status, 'editable');
    assert.strictEqual(o.edit_until, '2026-12-20T23:30:00Z');
    assert.strictEqual(o.delivery_slot?.date, '2026-12-22');
    assert.strictEqual(o.delivery_slot?.slot_id, 'slot-1');
    assert.deepStrictEqual(o.items, []);
  });

  await check('the detail entry adds line items', () => {
    const o = normaliseOrder(UPCOMING.orderId, UPCOMING, DETAIL);
    assert.strictEqual(o.items.length, 1);
    assert.deepStrictEqual(o.items[0], {
      item_id: 'p-1', product_uid: 'p-1', name: 'Lemons', quantity: 2, unit_price: 0.8, total_price: 1.6,
    });
  });

  await check('a delivered order is not editable and carries no deadline', () => {
    const o = normaliseOrder(DELIVERED.orderId, DELIVERED);
    assert.strictEqual(o.edit_status, 'not_editable');
    assert.strictEqual(o.edit_until, undefined);
    assert.strictEqual(o.total, 68.55);
  });

  await check('edit states map, and an unseen value is never read as safe', () => {
    assert.strictEqual(ocadoEditStatus('EDITABLE'), 'editable');
    assert.strictEqual(ocadoEditStatus('EDIT_EXPIRED'), 'expired');
    assert.strictEqual(ocadoEditStatus('NOT_EDITABLE'), 'not_editable');
    assert.strictEqual(ocadoEditStatus('UNDER_EDIT'), 'editing');
    assert.strictEqual(ocadoEditStatus('IN_EDIT'), 'editing');
    assert.strictEqual(ocadoEditStatus('SOMETHING_NEW'), 'unknown');
    assert.strictEqual(ocadoEditStatus(undefined), undefined);
  });

  await check('an order missing from the list map still has its id', () => {
    const o = normaliseOrder('1000000000003', undefined);
    assert.strictEqual(o.order_id, '1000000000003');
    assert.strictEqual(o.total, 0);
    assert.strictEqual(o.edit_status, undefined);
  });

  await check('the edit line warns loudly while an order is being changed', () => {
    assert.strictEqual(describeEdit({ edit_status: 'editable', edit_until: 'X' }), 'can be changed until X');
    assert.match(describeEdit({ edit_status: 'editing' }), /BEING CHANGED NOW/);
    assert.strictEqual(describeEdit({ edit_status: 'expired' }), 'too late to change');
  });

  if (failures) {
    console.error(`\n${failures} failed`);
    process.exit(1);
  }
}

main();
