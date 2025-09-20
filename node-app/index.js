const express = require('express');
const winston = require('winston');
const app = express();
const PORT = process.env.PORT || 3000;

// JSON logger for structured logs
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [new winston.transports.Console()]
});

// Middleware: log all HTTP requests
app.use((req, res, next) => {
  logger.info({ message: 'http_request', method: req.method, path: req.path, ip: req.ip });
  next();
});

// Root route
app.get('/node/', (req, res) => {
  logger.info({ message: 'node_root_accessed' });
  res.send('Hello from Node.js!');
});

// Health check
app.get('/node/health', (req, res) => {
  logger.info({ message: 'node_health_check' });
  res.json({ status: 'OK' });
});

// Generate structured test logs
app.get('/node/generate-logs', (req, res) => {
  for (let i = 0; i < 100; i++) {
    logger.info({ message: `node_test_log_${i+1}`, severity: i % 10 === 0 ? 'ERROR' : 'INFO' });
  }
  res.send('Generated 100 test logs');
});

// Simulated structured + unstructured error
app.get('/node/error', (req, res) => {
  try {
    throw new Error('Simulated structured error');
  } catch (err) {
    logger.error({ message: err.message, stack: err.stack, severity: 'ERROR' });
    console.error('This is a plain stderr error: Something went wrong!');
    res.status(500).send('Simulated error occurred');
  }
});

// Undefined variable access (ReferenceError)
app.get('/node/undefined-variable', (req, res) => {
  try {
    console.log(nonExistentVar); // triggers ReferenceError
  } catch (err) {
    logger.error({ message: err.message, stack: err.stack, severity: 'ERROR' });
    res.status(500).send('ReferenceError simulated');
  }
});

// Simulate unhandled promise rejection
app.get('/node/promise-error', async (req, res) => {
  Promise.reject(new Error('Simulated unhandled promise rejection'));
  res.send('Triggered unhandled promise rejection');
});

// Simulate app crash
app.get('/node/crash', (req, res) => {
  logger.error({ message: 'Simulated crash: Exiting process', severity: 'CRITICAL' });
  res.send('App will crash now');
  process.exit(1); // crash the Node.js process
});

// Global error handlers
process.on('uncaughtException', (err) => {
  logger.error({ message: 'Uncaught Exception', error: err.message, stack: err.stack, severity: 'CRITICAL' });
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  logger.error({ message: 'Unhandled Rejection', reason, severity: 'CRITICAL' });
  console.error('Unhandled Rejection:', reason);
});

// Start server
app.listen(PORT, () => {
  logger.info({ message: 'node_app_started', port: PORT });
});
