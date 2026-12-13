const express = require('express');
const router = express.Router();
const notificationController = require('../controllers/notification.controller');
const { authenticate } = require('../middleware/auth');

// GET /api/notifications - Get current user's notifications (paginated)
router.get('/', authenticate, notificationController.getNotifications);

// PATCH /api/notifications/:id/read - Mark specific notification as read
router.patch('/:id/read', authenticate, notificationController.markAsRead);

// POST /api/notifications/read-all - Mark all notifications as read
router.post('/read-all', authenticate, notificationController.markAllAsRead);

// POST /api/notifications/test-push - Send a test push notification to user
router.post('/test-push', authenticate, notificationController.testPush);

// POST /api/notifications/subscribe - Subscribe email to agricultural trends/alerts
router.post('/subscribe', authenticate, notificationController.subscribeNewsletter);

// DELETE /api/notifications - Clear all notifications for user
router.delete('/', authenticate, notificationController.clearNotifications);

module.exports = router;
