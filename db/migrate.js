const fs = require('fs');
const path = require('path');
const db = require('../config/database');

async function migrate() {
  try {
    const schemaSql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf-8');
    console.log('Running schema migration...');
    await db.query(schemaSql);
    console.log('Schema migration completed successfully!');
    const res = await db.query('SELECT count(*) FROM products');
    console.log(`Current products in DB: ${res.rows[0].count}`);
  } catch (err) {
    console.error('Migration failed:', err);
  } finally {
    await db.end();
  }
}

migrate();

