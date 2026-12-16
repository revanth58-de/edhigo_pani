/**
 * Unit Tests for Push Notification & Job Alert Delivery Flows
 * Uses mocked Prisma, Expo SDK, and Socket.IO so it runs without external network/DB.
 */

const mockExpoSend = jest.fn(async (chunk) =>
  chunk.map((_, idx) => ({ status: 'ok', id: `ticket-${idx}` }))
);

jest.mock('expo-server-sdk', () => {
  class MockExpo {
    static isExpoPushToken(token) {
      return typeof token === 'string' && token.startsWith('ExponentPushToken[');
    }
    chunkPushNotifications(messages) {
      return messages.length ? [messages] : [];
    }
    async sendPushNotificationsAsync(chunk) {
      return mockExpoSend(chunk);
    }
    chunkPushNotificationReceiptIds(ids) {
      return [ids];
    }
    async getPushNotificationReceiptsAsync() {
      return {};
    }
  }
  return { Expo: MockExpo };
});

const mockPrisma = {
  user: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    findMany: jest.fn(),
    updateMany: jest.fn(),
    upsert: jest.fn(),
  },
  machinery: {
    create: jest.fn(async ({ data }) => ({ id: 'mach-1', ...data })),
  },
  job: {
    create: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
  },
  jobApplication: {
    create: jest.fn(),
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    update: jest.fn(),
    updateMany: jest.fn(),
    delete: jest.fn(async () => ({})),
    count: jest.fn(),
  },
  group: {
    findUnique: jest.fn(),
  },
  systemSetting: {
    findUnique: jest.fn(async () => null),
  },
  notification: {
    create: jest.fn(async ({ data }) => ({
      id: 'notif-1',
      ...data,
      createdAt: new Date(),
      isRead: false,
    })),
  },
  auditLog: {
    create: jest.fn(),
  },
  $transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg))),
};

jest.mock('../src/config/database', () => mockPrisma);

const mockIO = {
  to: jest.fn().mockReturnThis(),
  emit: jest.fn(),
};
jest.mock('../src/config/socket', () => ({
  getIO: () => mockIO,
  setIO: jest.fn(),
}));

jest.mock('../src/services/settingsHelper', () => ({
  getBooleanSetting: jest.fn(async () => true),
  getSetting: jest.fn(async (_k, def) => def),
  getNumberSetting: jest.fn(async (_k, def) => def),
}));

const mockSendOTPSms = jest.fn(async () => true);
const mockSendOTPWhatsapp = jest.fn(async () => true);
jest.mock('../src/services/smsService', () => ({
  sendOTPSms: (...args) => mockSendOTPSms(...args),
  normalizePhone: (p) => String(p || '').replace(/\D/g, '').slice(-10),
}));
jest.mock('../src/services/whatsappService', () => ({
  sendOTPWhatsapp: (...args) => mockSendOTPWhatsapp(...args),
}));

const settingsHelper = require('../src/services/settingsHelper');
const { matchWorkers } = require('../src/services/matchWorkers');
const { notifyWorkersNewJob } = require('../src/services/pushNotification');
const { createJob } = require('../src/controllers/job.create');
const { acceptJob, withdrawJob } = require('../src/controllers/job.status');
const { acceptGroupJob } = require('../src/controllers/group.controller');
const { registerMachinery } = require('../src/controllers/machinery.controller');
const { sendOTP } = require('../src/controllers/auth.controller');

describe('Push Notification & Real-Time Job Alert Flows', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. matchWorkers selects pushToken so smart-matched workers receive push messages', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ matchingRadius: 10 });
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'w-1',
        name: 'Raju',
        pushToken: 'ExponentPushToken[worker-1]',
        skills: JSON.stringify(['harvesting']),
        location: { latitude: 17.39, longitude: 78.49 },
        status: 'available',
        ratingAvg: 4.5,
      },
    ]);

    const matched = await matchWorkers({
      farmerId: 'f-1',
      workType: 'Harvesting',
      workerType: 'individual',
      workersNeeded: 1,
      farmLatitude: 17.385,
      farmLongitude: 78.4867,
    });

    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({ pushToken: true }),
      })
    );
    expect(matched).toHaveLength(1);
    expect(matched[0].pushToken).toBe('ExponentPushToken[worker-1]');
  });

  test('2. notifyWorkersNewJob routes group jobs to GroupJobOffer and individual jobs to JobOffer', async () => {
    await notifyWorkersNewJob(
      [
        {
          id: 'leader-1',
          pushToken: 'ExponentPushToken[leader-1]',
          groupId: 'grp-1',
          distanceKm: 2.3,
        },
      ],
      {
        id: 'job-grp-1',
        workType: 'Sowing',
        workerType: 'group',
        workersNeeded: 5,
        payPerDay: 600,
      },
      { reOpened: true }
    );

    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'leader-1',
          title: '🔄 Job Available Again!',
          data: expect.objectContaining({
            jobId: 'job-grp-1',
            screen: 'GroupJobOffer',
            groupId: 'grp-1',
          }),
        }),
      })
    );

    expect(mockExpoSend).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[leader-1]',
          title: '🔄 Job Available Again!',
          data: expect.objectContaining({
            screen: 'GroupJobOffer',
            groupId: 'grp-1',
          }),
        }),
      ])
    );
  });

  test('3. createJob runs matching and push notifications even when Socket.IO is unavailable', async () => {
    mockPrisma.job.create.mockResolvedValue({
      id: 'job-1',
      farmerId: 'f-1',
      workType: 'Harvesting',
      workerType: 'individual',
      workersNeeded: 1,
      payPerDay: 500,
      radiusKm: 10,
      farmLatitude: 17.385,
      farmLongitude: 78.4867,
      farmAddress: 'Farm Road',
      farmer: { id: 'f-1', name: 'Farmer 1', phone: '9000000001' },
    });
    mockPrisma.user.findUnique.mockResolvedValue({ matchingRadius: 10 });
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'w-1',
        name: 'Raju',
        pushToken: 'ExponentPushToken[worker-1]',
        skills: JSON.stringify(['harvesting']),
        location: { latitude: 17.39, longitude: 78.49 },
        status: 'available',
        ratingAvg: 4.5,
      },
    ]);

    const req = {
      user: { id: 'f-1' },
      body: {
        workType: 'Harvesting',
        payPerDay: 500,
        farmAddress: 'Farm Road',
        farmLatitude: 17.385,
        farmLongitude: 78.4867,
      },
      app: { get: () => null }, // io is null
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn((err) => { if (err) throw err; });

    await createJob(req, res, next);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ userId: 'w-1' }),
      })
    );
    expect(mockExpoSend).toHaveBeenCalledTimes(1);
  });

  test('4. acceptJob creates DB/Socket notification even when farmer has no pushToken', async () => {
    mockPrisma.job.findUnique.mockResolvedValue({
      id: 'job-2',
      status: 'pending',
      workType: 'Weeding',
      workersNeeded: 1,
      farmerId: 'f-2',
      farmer: { id: 'f-2' },
    });
    mockPrisma.jobApplication.findFirst.mockResolvedValue(null);
    mockPrisma.jobApplication.count.mockResolvedValue(0);
    mockPrisma.jobApplication.create.mockResolvedValue({ id: 'app-1' });
    mockPrisma.job.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.user.findUnique
      .mockResolvedValueOnce({ id: 'w-2', name: 'Sita', phone: '9000000002' })
      .mockResolvedValueOnce({ id: 'f-2', pushToken: null });

    const req = {
      params: { id: 'job-2' },
      user: { id: 'w-2' },
      body: {},
      app: { get: () => mockIO },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await acceptJob(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'f-2',
          title: '✅ Worker Accepted Your Job!',
        }),
      })
    );
    expect(mockExpoSend).not.toHaveBeenCalled();
  });

  test('5. withdrawJob sends push + DB notification to re-matched workers (excluding withdrawing worker)', async () => {
    mockPrisma.jobApplication.findFirst.mockResolvedValue({ id: 'app-w1', jobId: 'job-3', workerId: 'w-withdraw' });
    mockPrisma.jobApplication.update.mockResolvedValue({});
    mockPrisma.job.update.mockResolvedValue({});
    mockPrisma.job.findUnique.mockResolvedValue({
      id: 'job-3',
      farmerId: 'f-3',
      workType: 'Harvesting',
      workerType: 'individual',
      workersNeeded: 1,
      payPerDay: 550,
      radiusKm: 10,
      farmLatitude: 17.385,
      farmLongitude: 78.4867,
      farmAddress: 'Village Farm',
      farmer: { id: 'f-3', pushToken: 'ExponentPushToken[farmer-3]' },
    });
    mockPrisma.user.findUnique.mockResolvedValue({ matchingRadius: 10 });
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'w-withdraw',
        name: 'Withdrawing Worker',
        pushToken: 'ExponentPushToken[withdraw]',
        skills: JSON.stringify(['harvesting']),
        location: { latitude: 17.39, longitude: 78.49 },
        status: 'available',
        ratingAvg: 4.1,
      },
      {
        id: 'w-other',
        name: 'Other Worker',
        pushToken: 'ExponentPushToken[other]',
        skills: JSON.stringify(['harvesting']),
        location: { latitude: 17.39, longitude: 78.49 },
        status: 'available',
        ratingAvg: 4.8,
      },
    ]);

    const req = {
      params: { id: 'job-3' },
      user: { id: 'w-withdraw' },
      body: {},
      app: { get: () => mockIO },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await withdrawJob(req, res, jest.fn());

    expect(res.status).toHaveBeenCalledWith(200);
    // Farmer withdrawal push + Re-opened push for w-other (not w-withdraw)
    expect(mockExpoSend).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[other]',
          title: '🔄 Job Available Again!',
        }),
      ])
    );
    const allTokensSent = mockExpoSend.mock.calls.flatMap((c) => c[0].map((m) => m.to));
    expect(allTokensSent).not.toContain('ExponentPushToken[withdraw]');
  });

  test('6. acceptGroupJob sends push + DB notification to farmer when group accepts', async () => {
    mockPrisma.group.findUnique.mockResolvedValue({
      id: 'grp-2',
      name: 'Green Team',
      leaderId: 'leader-2',
      members: [{ id: 'm1' }, { id: 'm2' }],
    });
    mockPrisma.job.findUnique.mockResolvedValue({
      id: 'job-4',
      status: 'pending',
      workersNeeded: 3,
      workerType: 'group',
      workType: 'Planting',
      payPerDay: 500,
      farmerId: 'f-4',
      farmer: { id: 'f-4', pushToken: 'ExponentPushToken[farmer-4]' },
    });
    mockPrisma.job.updateMany.mockResolvedValue({ count: 1 });
    mockPrisma.jobApplication.create.mockResolvedValue({ id: 'app-g1' });

    const req = {
      body: { groupId: 'grp-2', jobId: 'job-4' },
      user: { id: 'leader-2' },
    };
    const res = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    const next = jest.fn((err) => { if (err) throw err; });

    await acceptGroupJob(req, res, next);

    expect(mockPrisma.notification.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          userId: 'f-4',
          title: '✅ Worker Accepted Your Job!',
        }),
      })
    );
    expect(mockExpoSend).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[farmer-4]',
        }),
      ])
    );
  });

  test('7. registerMachinery falls back to admin-configured rents.machineryBaseRates when pricePerHour is omitted', async () => {
    settingsHelper.getSetting.mockResolvedValueOnce(JSON.stringify({ Tractor: 950, Harvester: 1800 }));

    const req = {
      user: { id: 'owner-1' },
      body: { type: 'Harvester', name: 'Class Dominator' },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn((err) => { if (err) throw err; });

    await registerMachinery(req, res, next);

    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockPrisma.machinery.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ pricePerHour: 1800 }),
      })
    );
  });

  test('8. sendOTP respects app.notificationsEnabled=false and skips external SMS/WhatsApp dispatch', async () => {
    settingsHelper.getBooleanSetting.mockResolvedValueOnce(false);
    mockPrisma.user.findUnique.mockResolvedValue(null);
    mockPrisma.user.findFirst.mockResolvedValue(null);
    mockPrisma.user.upsert.mockResolvedValue({ id: 'u-otp-1', phone: '9876543210' });

    const req = { body: { phone: '9876543210' } };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn((err) => { if (err) throw err; });

    await sendOTP(req, res, next);

    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'OTP sent successfully' })
    );
    expect(mockSendOTPSms).not.toHaveBeenCalled();
    expect(mockSendOTPWhatsapp).not.toHaveBeenCalled();
  });

  test('9. matchWorkers includes offline workers (app closed) and notifyWorkersNewJob sends high-priority default-channel push', async () => {
    mockPrisma.user.findUnique.mockResolvedValue({ matchingRadius: 10 });
    mockPrisma.user.findMany.mockResolvedValue([
      {
        id: 'w-closed',
        name: 'Closed App Worker',
        pushToken: 'ExponentPushToken[closed-worker]',
        skills: JSON.stringify(['harvesting']),
        location: { latitude: 17.39, longitude: 78.49 },
        status: 'offline',
        ratingAvg: 4.7,
      },
    ]);

    const matched = await matchWorkers({
      farmerId: 'f-1',
      workType: 'Harvesting',
      workerType: 'individual',
      workersNeeded: 1,
      farmLatitude: 17.385,
      farmLongitude: 78.4867,
    });

    expect(mockPrisma.user.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          status: { in: expect.arrayContaining(['available', 'online', 'offline']) },
        }),
      })
    );
    expect(matched).toHaveLength(1);

    await notifyWorkersNewJob(matched, {
      id: 'job-closed-1',
      workType: 'Harvesting',
      workerType: 'individual',
      workersNeeded: 1,
      payPerDay: 500,
    });

    expect(mockExpoSend).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          to: 'ExponentPushToken[closed-worker]',
          priority: 'high',
          channelId: 'default',
          sound: 'default',
        }),
      ])
    );
  });
});
