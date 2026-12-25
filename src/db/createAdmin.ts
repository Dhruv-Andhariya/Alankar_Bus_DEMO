import crypto from 'node:crypto';
import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { pool } from './index.ts';
import { hashAdminPassword } from '../server/adminAuth.ts';

async function askHidden(prompt: string): Promise<string> {
  if (!stdin.isTTY || !stdin.setRawMode) {
    throw new Error('Run this command in an interactive terminal to enter the password securely.');
  }

  stdout.write(`${prompt}[hidden; * shown] `);
  stdin.setRawMode(true);
  stdin.resume();

  return new Promise((resolve, reject) => {
    let value = '';
    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener('data', onData);
      stdout.write('\n');
    };
    const onData = (key: Buffer) => {
      for (const character of key.toString()) {
        if (character === '\u0003') {
          cleanup();
          reject(new Error('Admin creation cancelled.'));
          return;
        }
        if (character === '\r' || character === '\n') {
          cleanup();
          resolve(value);
          return;
        }
        if (character === '\u007f' || character === '\b') {
          value = Array.from(value).slice(0, -1).join('');
          stdout.write('\b \b');
        } else if (character >= ' ') {
          value += character;
          stdout.write('*');
        }
      }
    };
    stdin.on('data', onData);
  });
}

async function createAdmin(): Promise<void> {
  const prompt = readline.createInterface({ input: stdin, output: stdout });
  let loginId = '';
  let email = '';
  let fullName = '';
  try {
    loginId = (await prompt.question('Admin ID: ')).trim().toLowerCase();
    email = (await prompt.question('Admin email: ')).trim().toLowerCase();
    fullName = (await prompt.question('Admin full name: ')).trim();
  } finally {
    prompt.close();
  }

  if (!/^[a-z0-9._-]{3,80}$/.test(loginId)) {
    throw new Error('Admin ID must be 3-80 characters using letters, numbers, dot, underscore, or hyphen.');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid admin email address.');
  }
  if (fullName.length < 2 || fullName.length > 120) {
    throw new Error('Admin full name must be 2-120 characters.');
  }

  const password = await askHidden('Password (minimum 12 characters): ');
  const confirmation = await askHidden('Confirm password: ');
  if (password.length < 12 || password !== confirmation) {
    throw new Error('Passwords must match and be at least 12 characters long.');
  }

  const passwordHash = await hashAdminPassword(password);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const user = await client.query<{ id: string }>(
      `INSERT INTO users (uid, email, full_name)
       VALUES ($1, $2, $3)
       RETURNING id`,
      [`local-admin:${crypto.randomUUID()}`, email, fullName],
    );
    const userId = user.rows[0]?.id;
    if (!userId) throw new Error('Database did not return the new admin user ID.');

    await client.query(
      `INSERT INTO admin_credentials (user_id, login_id, password_hash)
       VALUES ($1, $2, $3)`,
      [userId, loginId, passwordHash],
    );

    const role = await client.query<{ id: string }>(
      `SELECT id FROM roles WHERE code = 'SUPER_ADMIN'`,
    );
    const roleId = role.rows[0]?.id;
    if (!roleId) throw new Error('SUPER_ADMIN role is missing. Run the database seed first.');

    await client.query(
      `INSERT INTO user_roles (user_id, role_id)
       VALUES ($1, $2)
       ON CONFLICT DO NOTHING`,
      [userId, roleId],
    );
    await client.query('COMMIT');
    stdout.write(`Created admin account "${loginId}".\n`);
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

createAdmin()
  .catch((error: unknown) => {
    console.error('Could not create admin account:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
