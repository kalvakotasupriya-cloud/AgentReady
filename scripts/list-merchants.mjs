import 'dotenv/config';
import pkg from 'pg';
const { Client } = pkg;
const client = new Client({ connectionString: process.env.DATABASE_URL });
(async () => {
  await client.connect();
  const res = await client.query(`SELECT id, name FROM "Merchant" LIMIT 10`);
  console.log('Merchants:');
  for (const row of res.rows) console.log(row);
  const prod = await client.query(`SELECT id, name, category, price, stock FROM "Product" LIMIT 10`);
  console.log('\nProducts:');
  for (const row of prod.rows) console.log(row);
  await client.end();
})();
