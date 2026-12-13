const prisma = require('../config/database');
const { logger } = require('../middleware/errorHandler');
const { getSetting } = require('../services/settingsHelper');

// GET /api/chats/:groupId/messages
// B2: Cursor-based pagination — avoids loading all 200+ messages on mount.
// Mobile client sends ?before=<messageId> to fetch the 50 messages preceding that ID.
// On first load (no cursor), returns the 50 most recent messages.
// Client prepends older pages as user scrolls up, keeping memory pressure low.
const PAGE_SIZE = 50;

const getGroupMessages = async (req, res, next) => {
  try {
    const { groupId } = req.params;
    const { before, after } = req.query; // cursor: load messages before or after this message ID
    const userId = req.user.id;

    // Authorization: user must be leader or member of this group
    const group = await prisma.group.findUnique({
      where: { id: groupId },
      include: { members: { select: { workerId: true } } },
    });

    if (!group) {
      return res.status(404).json({ success: false, error: 'Group not found' });
    }

    const isLeader = group.leaderId === userId;
    const isMember = group.members.some(m => m.workerId === userId);

    if (!isLeader && !isMember) {
      return res.status(403).json({ success: false, error: 'Not authorized to view this chat' });
    }

    // B2: Build cursor clause — if `before` is given, fetch messages with a
    // createdAt strictly earlier than the referenced message's timestamp.
    // If `after` is given, fetch messages with a createdAt strictly later.
    // This is more stable than offset-based pagination.
    let cursorFilter = {};
    if (before) {
      const pivot = await prisma.groupMessage.findUnique({
        where: { id: before },
        select: { createdAt: true },
      });
      if (pivot) {
        cursorFilter = { createdAt: { lt: pivot.createdAt } };
      }
    } else if (after) {
      const pivot = await prisma.groupMessage.findUnique({
        where: { id: after },
        select: { createdAt: true },
      });
      if (pivot) {
        cursorFilter = { createdAt: { gt: pivot.createdAt } };
      }
    }

    const messages = await prisma.groupMessage.findMany({
      where: { groupId, ...cursorFilter },
      include: {
        sender: {
          select: { id: true, name: true, photoUrl: true, role: true },
        },
      },
      orderBy: { createdAt: 'desc' }, // fetch newest first, reverse on client
      take: PAGE_SIZE,
    });

    // Return in chronological order (oldest → newest) for the client to render top→bottom
    const ordered = messages.reverse();

    // Provide a cursor the client can use to fetch the next older page
    const nextCursor = ordered.length === PAGE_SIZE ? ordered[0].id : null;

    res.json({
      success: true,
      data: ordered,
      meta: {
        count: ordered.length,
        nextCursor,   // pass as ?before=<nextCursor> to load older messages
        hasMore: nextCursor !== null,
      },
    });
  } catch (error) {
    logger.error('Get Chat Messages Error', { message: error.message });
    next(error);
  }
};

// POST /api/chats/ai
// Live database-grounded AI Assistant (uses GEMINI_API_KEY if configured, or live DB stats)
const askAIAssistant = async (req, res, next) => {
  try {
    const prompt = (req.body?.message || '').trim();
    if (!prompt) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }

    const [availableWorkers, openJobs, availableMachinery, minWage] = await Promise.all([
      prisma.user.count({ where: { role: 'worker', status: { in: ['available', 'online'] }, deletedAt: null } }),
      prisma.job.count({ where: { status: { in: ['pending', 'matched', 'in_progress'] } } }),
      prisma.machinery.findMany({
        where: { status: 'available' },
        select: { type: true, pricePerHour: true },
        orderBy: { pricePerHour: 'asc' },
        take: 10,
      }),
      getSetting('wages.minDailyWage', '400'),
    ]);

    const minTractorPrice = availableMachinery.find(m => m.type === 'Tractor')?.pricePerHour || 800;

    // Optional external LLM integration when GEMINI_API_KEY is configured
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        const context = `Platform live snapshot: ${availableWorkers} available workers, ${openJobs} active jobs, ${availableMachinery.length} available farm machines (tractors from ₹${minTractorPrice}/hr), minimum daily wage ₹${minWage}/day.`;
        const llmRes = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(geminiKey)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              contents: [{ parts: [{ text: `You are Dinasari AI Assistant for Indian farmers and farm workers. Keep replies concise and helpful. ${context}\n\nUser: ${prompt}` }] }],
            }),
          }
        );
        if (llmRes.ok) {
          const llmData = await llmRes.json();
          const text = llmData?.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) {
            return res.json({ success: true, reply: text.trim(), source: 'gemini' });
          }
        }
      } catch (llmErr) {
        logger.warn('Gemini AI fallback to live DB assistant', { message: llmErr.message });
      }
    }

    const input = prompt.toLowerCase();
    let reply;
    if (input.includes('labour') || input.includes('worker') || input.includes('hire')) {
      reply = `There are currently ${availableWorkers} available worker(s) on Dinasari (minimum platform daily wage is ₹${minWage}/day). You can post a job from your Farmer Home screen to match with nearby workers immediately.`;
    } else if (input.includes('tractor') || input.includes('machinery') || input.includes('harvester') || input.includes('rent')) {
      reply = availableMachinery.length > 0
        ? `There are ${availableMachinery.length} agricultural machine(s) available for rent right now, with tractors starting at ₹${minTractorPrice}/hour. Open Machinery Rentals to book a slot.`
        : 'No machinery listings are marked available at this moment. Check Machinery Rentals shortly for newly listed equipment.';
    } else if (input.includes('wage') || input.includes('rate') || input.includes('pay') || input.includes('salary')) {
      reply = `The configured platform minimum daily wage is ₹${minWage}/day. Crop-specific and skilled trade benchmark rates are automatically suggested when you select a work category.`;
    } else if (input.includes('job') || input.includes('work')) {
      reply = `There are currently ${openJobs} active/open job(s) on the platform. Workers can go Online on the Worker Home screen to receive instant offers.`;
    } else {
      reply = `Dinasari live status: ${availableWorkers} available workers, ${openJobs} active jobs, and ${availableMachinery.length} machines ready to book (minimum wage ₹${minWage}/day). Ask me about hiring workers, machinery rentals, or wage rates.`;
    }

    res.json({ success: true, reply, source: 'platform_db' });
  } catch (error) {
    logger.error('AI Assistant error', { message: error.message });
    next(error);
  }
};

module.exports = {
  getGroupMessages,
  askAIAssistant,
};
