require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const path = require('path');

// Import routes
const authRoutes = require('./routes/auth');
const teacherRoutes = require('./routes/teachers');
const parentRoutes = require('./routes/parents');
const studentRoutes = require('./routes/students');
const classRoutes = require('./routes/classes');
const paymentRoutes = require('./routes/payments');
const uploadRoutes = require('./routes/uploads');
const adminRoutes = require('./routes/admin');
const searchRoutes = require('./routes/search');
const subscriptionRoutes = require('./routes/subscriptions');
const checkoutRoutes = require('./routes/checkout');
const webhookRoutes = require('./routes/webhooks');

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL || 'http://localhost:3001',
  credentials: true
}));

// Rate limiting
// A signed-in page makes several calls, so 100/15min is tight; generous outside production.
// RATE_LIMIT_MAX overrides. Email-sending auth routes keep their own stricter limiter.
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: Number(process.env.RATE_LIMIT_MAX) || (process.env.NODE_ENV === 'production' ? 300 : 5000),
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/', limiter);

// Payment provider webhooks need the raw body, so they're mounted before the JSON parser
app.use('/api/webhooks', webhookRoutes);

// Body parser middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Uploaded documents are served through the authenticated /api/uploads/file/:name route

// Routes
app.use('/api/checkout', checkoutRoutes);
app.use('/api/payment-methods', require('./routes/payment-methods'));
app.use('/api/auth', authRoutes);
app.use('/api/teachers', teacherRoutes);
app.use('/api/parents', parentRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/classes', classRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/uploads', uploadRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', require('./routes/admin-marketplace'));
app.use('/api/search', searchRoutes);
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api/subscriptions', subscriptionRoutes);

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ 
    error: 'Something went wrong!',
    message: process.env.NODE_ENV === 'development' ? err.message : undefined
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

const PORT = process.env.PORT || 3000;

// Only bind a port when run directly, so tests can import the app
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`TaalimX API server running on port ${PORT}`);
  });
  // Card holds before pay-after classes and retries of failed charges
  require('./services/billing').startScheduler();
  require('./services/notifications').startScheduler();
}

module.exports = app;
