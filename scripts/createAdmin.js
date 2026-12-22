const readline = require('readline');
const bcrypt = require('bcrypt');
const db = require('../config/database');

async function prompt(question) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function createAdmin() {
  console.log('\n=======================================');
  console.log('   Avani Life Organics — Developer Admin Tool');
  console.log('=======================================\n');

  try {
    let email = process.argv[2];
    let password = process.argv[3];
    let name = process.argv[4];

    if (!email) {
      email = await prompt('Enter Admin Email: ');
    }
    if (!password) {
      password = await prompt('Enter Admin Password: ');
    }
    if (!name) {
      name = await prompt('Enter Admin Name (default: Store Admin): ') || 'Store Admin';
    }

    if (!email || !password) {
      console.error('Error: Email and password are required.');
      process.exit(1);
    }

    if (password.length < 6) {
      console.error('Error: Password must be at least 6 characters.');
      process.exit(1);
    }

    // Check if user already exists
    const existing = await db.query('SELECT id, email, role FROM users WHERE email = $1', [email]);

    const hashedPassword = await bcrypt.hash(password, 10);

    if (existing.rows.length > 0) {
      // Update existing user to admin with new password
      await db.query(
        'UPDATE users SET password = $1, role = $2, name = $3 WHERE email = $4',
        [hashedPassword, 'admin', name, email]
      );
      console.log(`\nSuccess! Existing user "${email}" updated to role: ADMIN with new credentials.`);
    } else {
      // Create new admin user
      await db.query(
        `INSERT INTO users (name, email, password, role)
         VALUES ($1, $2, $3, 'admin')`,
        [name, email, hashedPassword]
      );
      console.log(`\nSuccess! New Admin user "${email}" successfully created!`);
    }

    console.log(`Role: ADMIN`);
    console.log(`Email: ${email}`);
    console.log('You can now log in at http://localhost:3000\n');
  } catch (err) {
    console.error('Database Error:', err.message);
  } finally {
    await db.end();
    process.exit(0);
  }
}

createAdmin();

