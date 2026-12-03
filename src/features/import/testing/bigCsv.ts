/** Test data: a big Etsy Order Items CSV for the import speed tests. */
const HEADER =
  'Sale Date,Item Name,Buyer,Quantity,Price,Coupon Code,Coupon Details,Discount Amount,Shipping Discount,Order Shipping,Order Sales Tax,Item Total,Currency,Transaction ID,Listing ID,Date Paid,Date Shipped,Ship Name,Ship Address1,Ship Address2,Ship City,Ship State,Ship Zipcode,Ship Country,Order ID,Variations,Order Type,Listings Type,Payment Type,InPerson Discount,InPerson Location,VAT Paid by Buyer,SKU';

const ITEMS: [name: string, price: string, variation: string][] = [
  ['Lavender Soy Candle 8 oz', '24.00', ''],
  ['Cedar & Smoke Candle 12 oz', '34.00', ''],
  ['Wax Melt Sampler', '12.00', ''],
  ['Custom Name Candle', '52.00', 'Size:Large 16 oz'],
  ['Custom Name Candle', '39.00', 'Size:Small 8 oz'],
];

/** `orders` orders, the first `rows - orders` of them with a 2nd item → `rows` rows. */
export function bigOrderItemsCsv(orders: number, rows: number): string {
  const out = [HEADER];
  let txn = 7000000;
  for (let i = 0; i < orders; i++) {
    const date = `10/${String((i % 28) + 1).padStart(2, '0')}/2026`;
    for (let j = 0; j < (i < rows - orders ? 2 : 1); j++) {
      const [name, price, variation] = ITEMS[(i + j) % ITEMS.length];
      const cols = [date, `"${name}"`, 'Jane Buyer', '1', price, '', '', '0.00', '0.00', '4.99', '2.00', price, 'USD', String(txn++), '', date, date];
      out.push([...cols, 'Jane Buyer', '1 Main St', '', 'Portland', 'OR', '97201', 'United States', String(500000 + i), variation, 'online', 'listing', 'online_cc', '', '', '', ''].join(','));
    }
  }
  return out.join('\n');
}
