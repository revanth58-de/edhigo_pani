const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const {
  getSupportedBanks,
  createOrder,
  initiateOrder,
  verifyOrder,
  getOrderStatus,
  handleWebhook,
} = require('../controllers/pay.controller');

// Provider webhook (verified in controller)
router.post('/webhook/:provider', handleWebhook);

// Authenticated Dinasari Pay endpoints
router.get('/banks', authenticate, getSupportedBanks);
router.post('/orders', authenticate, createOrder);
router.post('/orders/:orderId/initiate', authenticate, initiateOrder);
router.post('/orders/:orderId/verify', authenticate, verifyOrder);
router.get('/orders/:orderId/status', authenticate, getOrderStatus);

module.exports = router;
