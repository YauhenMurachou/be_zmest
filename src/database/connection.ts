import { Pool } from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error('DATABASE_URL environment variable is not set');
}

const connectionString = (value: string): string => {
  if (process.env.NODE_ENV !== 'production') {
    return value;
  }

  // pg lets URL parameters override its ssl options. Enforce verified TLS in the URL itself.
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error('Invalid production DATABASE_URL');
  }
  url.searchParams.set('sslmode', 'verify-full');
  return url.href;
};

export const pool = new Pool({
  connectionString: connectionString(databaseUrl),
  connectionTimeoutMillis: 15_000,
});

// An idle connection can close while Neon suspends compute. pg removes it from the pool.
pool.on('error', () => {
  console.error('An idle PostgreSQL connection closed unexpectedly');
});

export const testConnection = async (): Promise<void> => {
  await pool.query('SELECT 1');
};
