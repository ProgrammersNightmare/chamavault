import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { initializeSchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { authRouter } from './routes/authRoutes.js';
import { ledgerRouter } from './routes/ledgerRoutes.js';
import { loanAndMemberRouter } from './routes/loanAndMemberRoutes.js';

dotenv.config();

initializeSchema();
seedDatabase();

const app = express();
const PORT = Number(process.env.PORT || 5000);
const CLIENT_URL = process.env.CLIENT_URL || 'http://localhost:5173';

app.use(helmet());
app.use(
  cors({
    origin: CLIENT_URL,
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'chamavault-api', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/ledger', ledgerRouter);
app.use('/api', loanAndMemberRouter);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

app.listen(PORT, () => {
  console.log(`ChamaVault API running on http://localhost:${PORT}`);
});