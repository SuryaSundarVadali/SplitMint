import dotenv from 'dotenv';
import { initializeDatabase } from './schema.js';

dotenv.config();

(async () => {
  try {
    await initializeDatabase();
    console.log('Database setup complete!');
    process.exit(0);
  } catch (error) {
    console.error('Database setup failed:', error);
    process.exit(1);
  }
})();
