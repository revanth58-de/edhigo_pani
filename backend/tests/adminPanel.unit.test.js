/**
 * Unit Tests for Admin Panel UI modules, Admin RBAC, Job Cleanup, Machinery Ratings, AI Chat & Settings
 * Uses mocked Prisma so it runs cleanly in offline/unit test environments.
 */

const mockPrisma = {
  user: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    groupBy: jest.fn(),
  },
  job: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    updateMany: jest.fn(),
  },
  jobApplication: {
    updateMany: jest.fn(),
  },
  machinery: {
    findMany: jest.fn(),
  },
  machineryBooking: {
    findUnique: jest.fn(),
  },
  rating: {
    findFirst: jest.fn(),
    findMany: jest.fn(),
    create: jest.fn(),
  },
  notification: {
    create: jest.fn(),
    createMany: jest.fn(),
  },
  auditLog: {
    create: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
  },
  systemSetting: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
  },
  $transaction: jest.fn((ops) => Promise.all(ops)),
};

jest.mock('../src/config/database', () => mockPrisma);

const { requireAdminRole } = require('../src/middleware/admin.middleware');
const adminRoutes = require('../src/routes/admin.routes');
const { resetStuckAcceptedJobs } = require('../src/services/jobCleanup');
const { submitRating } = require('../src/controllers/ratings.controller');
const { askAIAssistant } = require('../src/controllers/chat.controller');
const { subscribeNewsletter } = require('../src/controllers/notification.controller');
const { sendBroadcastNotification } = require('../src/controllers/admin.controller');
const { getBooleanSetting, invalidateSettingsCache } = require('../src/services/settingsHelper');

describe('1. Admin RBAC Enforcement', () => {
  test('requireAdminRole blocks unauthorized operational role with 403 and permits super_admin', () => {
    const financeGuard = requireAdminRole(['super_admin', 'finance_admin']);
    const next = jest.fn();
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn(),
    };

    // support_admin rejected on finance route
    financeGuard({ adminRole: 'support_admin' }, res, next);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    // finance_admin allowed
    next.mockClear();
    financeGuard({ adminRole: 'finance_admin' }, res, next);
    expect(next).toHaveBeenCalledTimes(1);

    // super_admin always allowed
    next.mockClear();
    financeGuard({ adminRole: 'super_admin' }, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('admin.routes.js attaches middleware (not single handler) to protected routes', () => {
    const routeLayers = adminRoutes.stack.filter((l) => l.route && l.route.path !== '/auth/login');
    expect(routeLayers.length).toBeGreaterThan(15);
    for (const layer of routeLayers) {
      // Every route should have at least 2 handlers: RBAC role guard + controller
      expect(layer.route.stack.length).toBeGreaterThanOrEqual(2);
    }
  });
});

describe('2. Admin Broadcast Push & Reach Overview', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateSettingsCache();
  });

  test('sendBroadcastNotification dispatches Expo/FCM push tokens and creates audit log', async () => {
    mockPrisma.systemSetting.findUnique.mockResolvedValue({ key: 'app.notificationsEnabled', value: 'true' });
    mockPrisma.user.findMany.mockResolvedValue([
      { id: 'u1', pushToken: 'ExponentPushToken[abc123]', name: 'Farmer A' },
      { id: 'u2', pushToken: null, name: 'Worker B' },
    ]);
    mockPrisma.notification.createMany.mockResolvedValue({ count: 2 });
    mockPrisma.auditLog.create.mockResolvedValue({ id: 'audit-1' });

    const req = {
      body: { title: 'Rain Alert', body: 'Heavy rain expected', targetRole: 'all', category: 'weather' },
      user: { id: 'admin-1' },
      app: { get: () => null },
    };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    const next = jest.fn();

    await sendBroadcastNotification(req, res, next);

    expect(mockPrisma.notification.createMany).toHaveBeenCalledTimes(1);
    expect(mockPrisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ recipientCount: 2 }));
  });
});

describe('3. Admin Panel Frontend Modules (notifications.js & api.js & stats.js)', () => {
  test('notifications.js loadNotifications populates Reach Overview from data.users.byRole', async () => {
    const elements = {};
    const makeEl = (id) => {
      if (!elements[id]) {
        elements[id] = {
          id,
          innerHTML: '',
          textContent: '',
          value: '',
          style: {},
          addEventListener: jest.fn(),
          querySelector: (sel) => makeEl(sel.replace('#', '')),
          querySelectorAll: () => [],
        };
      }
      return elements[id];
    };

    global.document = {
      getElementById: (id) => makeEl(id),
    };
    global.window = {
      showToast: jest.fn(),
    };
    global.sessionStorage = {
      getItem: () => '',
      setItem: jest.fn(),
      removeItem: jest.fn(),
    };
    global.fetch = jest.fn((url) => {
      if (url.includes('/stats')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: () => Promise.resolve({
            users: { total: 42, byRole: { farmer: 15, worker: 22, leader: 5 } },
          }),
        });
      }
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ logs: [] }),
      });
    });

    const { loadNotifications } = require('../../admin/pages/notifications.js');
    await loadNotifications();
    // Flush microtasks for async loadReachStats & loadHistory
    await new Promise((r) => setTimeout(r, 20));

    expect(elements.statFarmers.textContent).toBe(15);
    expect(elements.statWorkers.textContent).toBe(22);
    expect(elements.statLeaders.textContent).toBe(5);
    expect(elements.statTotal.textContent).toBe(42);
  });

  test('admin/api.js exports getUserById and getJobById', () => {
    const apiModule = require('../../admin/api.js');
    expect(typeof apiModule.api.getUserById).toBe('function');
    expect(typeof apiModule.api.getJobById).toBe('function');
  });
});

describe('4. Stuck Accepted Job Cleanup (FIND-02)', () => {
  beforeEach(() => jest.clearAllMocks());

  test('reverts jobs stuck in accepted state > 3h without attendance back to pending', async () => {
    mockPrisma.job.findMany.mockResolvedValue([
      { id: 'stuck-job-1', workType: 'Harvesting', farmerId: 'f1' },
    ]);
    mockPrisma.job.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.jobApplication.updateMany.mockResolvedValue({ count: 1 });

    const res = await resetStuckAcceptedJobs();
    expect(res.resetCount).toBe(1);
    expect(res.jobIds).toEqual(['stuck-job-1']);
    expect(mockPrisma.$transaction).toHaveBeenCalledTimes(1);
  });

  test('returns resetCount 0 when no stuck jobs exist', async () => {
    mockPrisma.job.findMany.mockResolvedValue([]);
    const res = await resetStuckAcceptedJobs();
    expect(res.resetCount).toBe(0);
    expect(mockPrisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('5. Machinery Booking Rating Persistence', () => {
  beforeEach(() => jest.clearAllMocks());

  test('persists machinery booking rating in prisma.rating instead of mock ID', async () => {
    mockPrisma.job.findUnique.mockResolvedValue(null);
    mockPrisma.machineryBooking.findUnique.mockResolvedValue({
      id: 'booking-1',
      farmerId: 'farmer-1',
      machinery: { ownerId: 'owner-1' },
    });
    mockPrisma.user.findUnique.mockResolvedValue({ id: 'owner-1', ratingAvg: 0, ratingCount: 0 });
    mockPrisma.rating.findFirst.mockResolvedValue(null);
    mockPrisma.rating.create.mockResolvedValue({
      id: 'real-rating-uuid',
      stars: 5,
      createdAt: new Date('2026-12-08T00:00:00Z'),
    });
    mockPrisma.rating.findMany.mockResolvedValue([{ stars: 5 }, { stars: 4 }]);
    mockPrisma.user.update.mockResolvedValue({ id: 'owner-1', ratingAvg: 4.5, ratingCount: 2 });

    const req = {
      user: { id: 'farmer-1' },
      body: { jobId: 'booking-1', stars: 5 },
    };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    const next = jest.fn();

    await submitRating(req, res, next);

    expect(mockPrisma.rating.create).toHaveBeenCalledWith({
      data: { bookingId: 'booking-1', fromUserId: 'farmer-1', toUserId: 'owner-1', stars: 5 },
    });
    expect(mockPrisma.user.update).toHaveBeenCalledWith({
      where: { id: 'owner-1' },
      data: { ratingAvg: 4.5, ratingCount: 2 },
    });
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      rating: expect.objectContaining({ id: 'real-rating-uuid', stars: 5 }),
    }));
  });
});

describe('6. AI Chatbot Endpoint & Newsletter Subscription & Settings Helper', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateSettingsCache();
  });

  test('askAIAssistant returns DB-grounded reply with worker and wage info', async () => {
    mockPrisma.user.count.mockResolvedValue(14);
    mockPrisma.job.count.mockResolvedValue(3);
    mockPrisma.machinery.findMany.mockResolvedValue([{ type: 'Tractor', pricePerHour: 750 }]);
    mockPrisma.systemSetting.findUnique.mockResolvedValue({ key: 'wages.minDailyWage', value: '450' });

    const req = { body: { message: 'How many workers are available?' } };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    await askAIAssistant(req, res, jest.fn());

    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: true,
      source: 'platform_db',
      reply: expect.stringContaining('14 available worker'),
    }));
  });

  test('subscribeNewsletter validates email and stores notification record', async () => {
    mockPrisma.notification.create.mockResolvedValue({ id: 'notif-sub-1' });
    const req = { user: { id: 'u1' }, body: { email: 'farmer@example.com' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await subscribeNewsletter(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({
        userId: 'u1',
        data: { type: 'newsletter_subscription', email: 'farmer@example.com' },
      }),
    }));
  });

  test('getBooleanSetting reads and caches SystemSetting values', async () => {
    mockPrisma.systemSetting.findUnique.mockResolvedValue({ key: 'app.maintenanceMode', value: 'true' });
    const val1 = await getBooleanSetting('app.maintenanceMode', false);
    const val2 = await getBooleanSetting('app.maintenanceMode', false);
    expect(val1).toBe(true);
    expect(val2).toBe(true);
    expect(mockPrisma.systemSetting.findUnique).toHaveBeenCalledTimes(1);
  });
});
