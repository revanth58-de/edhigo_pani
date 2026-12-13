const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chat.controller');
const { authenticate } = require('../middleware/auth');

// POST /api/chats/ai - AI Agricultural Assistant
router.post('/ai', authenticate, chatController.askAIAssistant);

// GET /api/chats/:groupId/messages
router.get('/:groupId/messages', authenticate, chatController.getGroupMessages);

module.exports = router;
