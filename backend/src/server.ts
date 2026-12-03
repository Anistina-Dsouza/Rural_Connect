import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import dotenv from 'dotenv';
import { connectDB } from './db.js';
import apiRoutes from './routes/api.js';

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 5020;

// Middleware
app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
}));
app.use(express.json({ limit: '10mb' }));
app.use(morgan('dev'));

// Mount API Routes
app.use('/api', apiRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'RuralCare Connect Telemedicine API',
    version: '1.0.0',
    timestamp: new Date().toISOString()
  });
});

// Connect to Database & Start Server
connectDB().then(() => {
  const server = app.listen(PORT, () => {
    console.log(`=================================================`);
    console.log(`RuralCare Connect API Service Running`);
    console.log(`Port: ${PORT}`);
    console.log(`Endpoint: http://localhost:${PORT}/api`);
    console.log(`Healthcheck: http://localhost:${PORT}/health`);
    console.log(`=================================================`);
  });

  server.on('error', (err: any) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[Server Error] Port ${PORT} is already in use by another process.`);
      console.error(`Please terminate the existing process or set PORT in .env`);
    } else {
      console.error('[Server Error]', err);
    }
  });
}).catch((error: unknown) => {
  console.error('[Server] Startup aborted:', (error as Error).message);
  process.exitCode = 1;
});

export default app;
