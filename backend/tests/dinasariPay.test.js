/**
 * Unit Tests for Dinasari Pay (Backend Custom Payment Engine)
 * Uses mocked Prisma so tests run cleanly in offline/CI environments.
 */

const mockPrisma = {
  job: {
    findUnique: jest.fn(),
    updateMany: jest.fn(async () => ({ count: 1 })),
  },
  machineryBooking: {
    findUnique: jest.fn(),
  },
  jobApplication: {
    findFirst: jest.fn(),
  },
  payment: {
    findFirst: jest.fn(),
    findUnique: jest.fn(),
    create: jest.fn(async ({ data }) => ({ id: 'pay-din-1', ...data })),
    update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
  },
  paymentOrder: {
    findUnique: jest.fn(),
    findMany: jest.fn(),
    count: jest.fn(),
    create: jest.fn(async ({ data }) => ({ id: 'ord-1', ...data })),
    update: jest.fn(async ({ where, data }) => ({ id: where.id, ...data })),
  },
  settlement: {
    create: jest.fn(async ({ data }) => ({ id: 'set-1', ...data })),
  },
  refund: {
    create: jest.fn(async ({ data }) => ({ id: 'rfd-1', ...data })),
  },
  user: {
    findUnique: jest.fn(async () => ({ id: 'w-1', pushToken: null })),
  },
  notification: {
    create: jest.fn(async ({ data }) => ({ id: 'n-1', ...data })),
  },
  systemSetting: {
    findUnique: jest.fn(async () => null),
  },
  $transaction: jest.fn(async (arg) => (typeof arg === 'function' ? arg(mockPrisma) : Promise.all(arg))),
};

jest.mock('../src/config/database', () => mockPrisma);
jest.mock('../src/services/settingsHelper', () => ({
  getNumberSetting: jest.fn(async (k, def) => (k === 'app.platformCommission' ? 5 : def)),
  getBooleanSetting: jest.fn(async () => true),
  getSetting: jest.fn(async (_k, def) => def),
  invalidateSettingsCache: jest.fn(),
}));
jest.mock('../src/services/pushNotification', () => ({
  createNotification: jest.fn(async () => ({})),
  sendPush: jest.fn(async () => ({})),
}));

const {
  createOrder,
  initiateOrder,
  verifyOrder,
  handleWebhook,
} = require('../src/controllers/pay.controller');
const { refundPayment, syncPaymentOrder } = require('../src/controllers/admin.controller');
const adminRoutes = require('../src/routes/admin.routes');

describe('Dinasari Pay Backend Engine', () => {
  const mockIO = { to: jest.fn().mockReturnThis(), emit: jest.fn() };
  const baseOrder = () => ({
    id: 'ord-1',
    orderCode: 'DIN_ORD_ABC123',
    farmerId: 'f-1',
    jobId: 'job-1',
    bookingId: null,
    paymentId: null,
    amount: 1050,
    commissionAmount: 50,
    workerAmount: 1000,
    currency: 'INR',
    provider: 'dinasari_upi',
    method: null,
    status: 'created',
    expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    metadata: { recipientId: 'w-1', recipientName: 'Raju', recipientUpiId: '9876543210@upi' },
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('1. createOrder computes server-authoritative totals and supports idempotencyKey', async () => {
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(null);
    mockPrisma.payment.findFirst.mockResolvedValueOnce(null);
    mockPrisma.job.findUnique.mockResolvedValueOnce({
      id: 'job-1',
      farmerId: 'f-1',
      payPerDay: 500,
      workersNeeded: 2,
      durationDays: 1,
      applications: [
        { status: 'accepted', worker: { id: 'w-1', name: 'Raju', phone: '9876543210' } },
        { status: 'accepted', worker: { id: 'w-2', name: 'Ramu', phone: '9876543211' } },
      ],
    });

    const req = {
      user: { id: 'f-1' },
      body: { jobId: 'job-1', idempotencyKey: 'idem-1' },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };

    await createOrder(req, res, jest.fn((e) => { if (e) throw e; }));

    expect(res.status).toHaveBeenCalledWith(201);
    expect(mockPrisma.paymentOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 1050,
          commissionAmount: 50,
          workerAmount: 1000,
          idempotencyKey: 'idem-1',
        }),
      })
    );
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        serverSignature: expect.any(String),
        banks: expect.arrayContaining([expect.objectContaining({ code: 'SBIN' })]),
      })
    );
  });

  test('2. initiateOrder generates UPI QR/intent and verifyOrder rejects duplicate UTR with 409', async () => {
    const ord = baseOrder();
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(ord);

    const initReq = { params: { orderId: 'ord-1' }, user: { id: 'f-1' }, body: { method: 'gpay' } };
    const initRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await initiateOrder(initReq, initRes, jest.fn((e) => { if (e) throw e; }));

    expect(initRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        upi: expect.objectContaining({
          upiUri: expect.stringContaining('tez://upi/pay?'),
          qrPayload: expect.stringContaining('upi://pay?'),
        }),
      })
    );

    // Duplicate UTR check
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({ ...ord, method: 'upi', status: 'attempted' });
    mockPrisma.payment.findFirst.mockResolvedValueOnce({ id: 'existing-pay' });

    const verReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { utr: '432198765432', method: 'upi' },
      app: { get: () => mockIO },
    };
    const verRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await verifyOrder(verReq, verRes, jest.fn((e) => { if (e) throw e; }));

    expect(verRes.status).toHaveBeenCalledWith(409);
  });

  test('3. Card flow validates Luhn, generates custom 3DS challenge, and verifies OTP 1234 / rejects 0000', async () => {
    const ord = baseOrder();
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(ord);

    // Invalid Luhn card rejected
    const badReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { method: 'card', cardNumber: '4111111111111112', expiry: '12/29' },
    };
    const badRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await initiateOrder(badReq, badRes, jest.fn());
    expect(badRes.status).toHaveBeenCalledWith(400);

    // Valid Luhn card (4111111111111111) creates in-app OTP challenge without storing PAN
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(ord);
    const goodReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { method: 'card', cardNumber: '4111111111111111', expiry: '12/29', cardHolder: 'Ramesh' },
    };
    const goodRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await initiateOrder(goodReq, goodRes, jest.fn((e) => { if (e) throw e; }));

    expect(goodRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        challenge: expect.objectContaining({
          challengeType: 'in_app_otp',
          network: 'Visa',
          last4: '1111',
        }),
      })
    );

    // OTP 0000 declines
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({ ...ord, method: 'card', status: 'attempted' });
    const declineReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { otp: '0000', method: 'card' },
      app: { get: () => mockIO },
    };
    const declineRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await verifyOrder(declineReq, declineRes, jest.fn());
    expect(declineRes.status).toHaveBeenCalledWith(400);
    expect(mockIO.emit).toHaveBeenCalledWith('payment:failed', expect.objectContaining({ orderId: 'ord-1' }));

    // OTP 1234 succeeds & creates Payment + Settlement + Socket event
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({ ...ord, method: 'card', status: 'attempted' });
    const okReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { otp: '1234', method: 'card' },
      app: { get: () => mockIO },
    };
    const okRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await verifyOrder(okReq, okRes, jest.fn((e) => { if (e) throw e; }));

    expect(mockPrisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ method: 'card', status: 'completed', amount: 1050, workerAmount: 1000 }),
      })
    );
    expect(mockPrisma.settlement.create).toHaveBeenCalledTimes(1);
    expect(mockIO.emit).toHaveBeenCalledWith('payment:completed', expect.objectContaining({ orderCode: 'DIN_ORD_ABC123' }));
  });

  test('4. NetBanking challenge works and webhook + Admin refund + sync routes work', async () => {
    const ord = baseOrder();
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(ord);

    const nbReq = {
      params: { orderId: 'ord-1' },
      user: { id: 'f-1' },
      body: { method: 'netbanking', bankCode: 'SBIN' },
    };
    const nbRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await initiateOrder(nbReq, nbRes, jest.fn((e) => { if (e) throw e; }));
    expect(nbRes.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: true,
        challenge: expect.objectContaining({ bankCode: 'SBIN', bankName: 'State Bank of India' }),
      })
    );

    // Webhook reconciliation
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({ ...ord, status: 'attempted' });
    const whReq = { params: { provider: 'sandbox' }, body: { orderCode: 'DIN_ORD_ABC123', status: 'paid' } };
    const whRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await handleWebhook(whReq, whRes);
    expect(whRes.json).toHaveBeenCalledWith({ received: true });

    // Admin refund
    mockPrisma.payment.findUnique.mockResolvedValueOnce({
      id: 'pay-din-1',
      amount: 1050,
      status: 'completed',
      notes: 'Dinasari Pay',
      refunds: [],
    });
    const refReq = { params: { id: 'pay-din-1' }, body: { amount: 1050, reason: 'Cancelled' } };
    const refRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await refundPayment(refReq, refRes, jest.fn((e) => { if (e) throw e; }));
    expect(mockPrisma.refund.create).toHaveBeenCalled();
    expect(refRes.json).toHaveBeenCalledWith(expect.objectContaining({ success: true }));

    // Verify expired order sync & FINANCE_ADMIN route registration
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({
      ...ord,
      status: 'attempted',
      expiresAt: new Date(Date.now() - 1000),
    });
    const syncRes = { json: jest.fn(), status: jest.fn().mockReturnThis() };
    await syncPaymentOrder({ params: { id: 'ord-1' } }, syncRes, jest.fn());
    expect(mockPrisma.paymentOrder.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: 'expired' } })
    );

    const routePaths = adminRoutes.stack.filter((l) => l.route).map((l) => l.route.path);
    expect(routePaths).toContain('/payment-orders');
    expect(routePaths).toContain('/payments/:id/refund');
  });

  test('5. directPayment charges ₹10/worker commission, gives ₹5/worker to group leader, and settles direct UPI without pending escrow', async () => {
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(null);
    mockPrisma.payment.findFirst.mockResolvedValueOnce(null);
    mockPrisma.job.findUnique.mockResolvedValueOnce({
      id: 'job-grp',
      farmerId: 'f-1',
      workerType: 'group',
      payPerDay: 500,
      workersNeeded: 5,
      durationDays: 2,
      applications: [
        { status: 'accepted', worker: { id: 'leader-1', name: 'Venkat', phone: '9876543212' } },
      ],
    });

    const req = {
      user: { id: 'f-1' },
      body: { jobId: 'job-grp', idempotencyKey: 'idem-direct-1', directPayment: true },
    };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await createOrder(req, res, jest.fn((e) => { if (e) throw e; }));

    expect(res.status).toHaveBeenCalledWith(201);
    // 5 workers * 500 * 2 = 5000 wages; totalCommission = 10 * 5 = 50;
    // leaderCommission = 5 * 5 = 25; platform commissionAmount = 25;
    // workerAmount (wages + leaderCommission) = 5025; amount = 5050
    expect(mockPrisma.paymentOrder.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 5050,
          commissionAmount: 25,
          workerAmount: 5025,
          metadata: expect.objectContaining({
            totalCommission: 50,
            leaderCommission: 25,
            platformCommission: 25,
            workerWages: 5000,
          }),
        }),
      })
    );

    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce({
      ...baseOrder(),
      id: 'ord-direct',
      amount: 5050,
      commissionAmount: 25,
      workerAmount: 5025,
      method: 'upi',
      status: 'attempted',
      metadata: {
        recipientId: 'leader-1',
        directPayment: true,
        leaderCommission: 25,
      },
    });
    mockPrisma.payment.findFirst.mockResolvedValueOnce(null);

    const verReq = {
      params: { orderId: 'ord-direct' },
      user: { id: 'f-1' },
      body: { utr: '987654321012', method: 'upi' },
      app: { get: () => mockIO },
    };
    const verRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await verifyOrder(verReq, verRes, jest.fn((e) => { if (e) throw e; }));

    expect(mockPrisma.payment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          method: 'upi',
          amount: 5050,
          commissionAmount: 25,
          workerAmount: 5025,
          settlementStatus: 'settled',
        }),
      })
    );
    expect(mockPrisma.settlement.create).not.toHaveBeenCalled();

    // Individual job: ₹10/worker commission, ₹0 leader commission
    mockPrisma.paymentOrder.findUnique.mockResolvedValueOnce(null);
    mockPrisma.payment.findFirst.mockResolvedValueOnce(null);
    mockPrisma.job.findUnique.mockResolvedValueOnce({
      id: 'job-ind',
      farmerId: 'f-1',
      workerType: 'individual',
      payPerDay: 500,
      workersNeeded: 2,
      durationDays: 1,
      applications: [
        { status: 'accepted', worker: { id: 'w-1', name: 'Raju', phone: '9876543210' } },
        { status: 'accepted', worker: { id: 'w-2', name: 'Ramu', phone: '9876543211' } },
      ],
    });
    const indReq = {
      user: { id: 'f-1' },
      body: { jobId: 'job-ind', idempotencyKey: 'idem-direct-ind', directPayment: true },
    };
    const indRes = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    await createOrder(indReq, indRes, jest.fn((e) => { if (e) throw e; }));

    expect(mockPrisma.paymentOrder.create).toHaveBeenLastCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 1020,
          commissionAmount: 20,
          workerAmount: 1000,
          metadata: expect.objectContaining({
            totalCommission: 20,
            leaderCommission: 0,
            platformCommission: 20,
            workerWages: 1000,
          }),
        }),
      })
    );
  });
});
