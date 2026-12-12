import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import { initializeSchema } from './db/schema.js';
import { seedDatabase } from './db/seed.js';
import { authRouter } from './routes/authRoutes.js';
import { chamaRouter } from './routes/chamaRoutes.js';
import { ledgerRouter } from './routes/ledgerRoutes.js';
import { loanRouter } from './routes/loanRoutes.js';
import { memberRouter } from './routes/memberRoutes.js';

initializeSchema();
seedDatabase();

export const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', service: 'chamavault-api', timestamp: new Date().toISOString() });
});

app.use('/api/auth', authRouter);
app.use('/api/chamas', chamaRouter);
app.use('/api/ledger', ledgerRouter);
app.use('/api/loans', loanRouter);
app.use('/api/members', memberRouter);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Unhandled Error]', err);
  res.status(500).json({ error: 'Internal server error.' });
});