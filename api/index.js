import { app, ensureReady } from '../server/index.js';

export default async function handler(req, res) {
  try {
    await ensureReady();
  } catch (err) {
    console.error('Database initialization error:', err.message);
    return res.status(500).json({ error: 'Database connection failed. Check DATABASE_URL and Supabase schema.' });
  }
  return app(req, res);
}
