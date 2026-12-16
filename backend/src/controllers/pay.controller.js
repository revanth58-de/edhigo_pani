const crypto = require('crypto');
const prisma = require('../config/database');
const { logger } = require('../middleware/errorHandler');
const { PaymentStatus, PaymentMethod, JobStatus } = require('../config/enums');
const { createNotification, sendPush } = require('../services/pushNotification');
const {
  ORDER_TTL_MS,
  signOrderPayload,
  verifyOrderSignature,
  computeAuthoritativeBreakdown,
  upiProvider,
  sandboxProvider,
} = require('../services/payments');

// GET /api/pay/banks — Supported banks for custom in-app NetBanking picker
const getSupportedBanks = (_req, res) => {
  res.json({ success: true, banks: sandboxProvider.SUPPORTED_BANKS });
};

// POST /api/pay/orders — Create authoritative Dinasari Pay order
const createOrder = async (req, res, next) => {
  try {
    const { jobId, bookingId, idempotencyKey, directPayment } = req.body;
    const farmerId = req.user.id;

    if (!jobId && !bookingId) {
      return res.status(400).json({ error: 'Either jobId or bookingId is required' });
    }

    // Idempotency return if client retries the same request
    if (idempotencyKey) {
      const existingOrder = await prisma.paymentOrder.findUnique({
        where: { idempotencyKey },
      });
      if (existingOrder && existingOrder.farmerId === farmerId) {
        return res.status(200).json({
          success: true,
          idempotent: true,
          order: existingOrder,
          serverSignature: signOrderPayload({
            orderCode: existingOrder.orderCode,
            amount: existingOrder.amount,
            farmerId,
          }),
          banks: sandboxProvider.SUPPORTED_BANKS,
        });
      }
    }

    // Guard against duplicate completed payment
    const existingCompleted = await prisma.payment.findFirst({
      where: {
        farmerId,
        status: PaymentStatus.COMPLETED,
        ...(bookingId ? { bookingId } : { jobId }),
      },
      select: { id: true },
    });
    if (existingCompleted) {
      return res.status(409).json({
        error: bookingId
          ? 'Payment already completed for this machinery booking.'
          : 'Payment already completed for this job.',
      });
    }

    let job = null;
    let booking = null;

    if (bookingId) {
      booking = await prisma.machineryBooking.findUnique({
        where: { id: bookingId },
        include: {
          machinery: {
            include: { owner: { select: { id: true, name: true, phone: true, pushToken: true } } },
          },
        },
      });
      if (!booking) return res.status(404).json({ error: 'Machinery booking not found' });
      if (booking.farmerId !== farmerId) return res.status(403).json({ error: 'Not authorized for this booking' });
    } else {
      job = await prisma.job.findUnique({
        where: { id: jobId },
        include: {
          applications: {
            where: { status: 'accepted' },
            include: { worker: { select: { id: true, name: true, phone: true, pushToken: true } } },
          },
        },
      });
      if (!job) return res.status(404).json({ error: 'Job not found' });
      if (job.farmerId !== farmerId) return res.status(403).json({ error: 'Not authorized for this job' });
    }

    const breakdown = await computeAuthoritativeBreakdown({
      job,
      booking,
      directPayment: Boolean(directPayment),
    });
    const orderCode = `DIN_ORD_${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const expiresAt = new Date(Date.now() + ORDER_TTL_MS);

    const cleanPhone = String(breakdown.recipientPhone || '').replace(/^\+91|^91/, '').trim();
    const recipientUpiId = cleanPhone ? `${cleanPhone}@upi` : 'dinasari@upi';

    const order = await prisma.paymentOrder.create({
      data: {
        orderCode,
        farmerId,
        jobId: job?.id || null,
        bookingId: booking?.id || null,
        amount: breakdown.amount,
        commissionAmount: breakdown.commissionAmount,
        workerAmount: breakdown.workerAmount,
        currency: 'INR',
        provider: 'dinasari_upi',
        status: 'created',
        idempotencyKey: idempotencyKey || null,
        expiresAt,
        metadata: {
          recipientId: breakdown.recipientId,
          recipientName: breakdown.recipientName,
          recipientUpiId,
          directPayment: Boolean(directPayment),
          totalCommission: breakdown.totalCommission ?? breakdown.commissionAmount,
          leaderCommission: breakdown.leaderCommission ?? 0,
          platformCommission: breakdown.commissionAmount,
          workerWages: breakdown.workerWages ?? breakdown.workerAmount,
          workerCount: breakdown.workerCount ?? 1,
          isGroupJob: Boolean(breakdown.isGroupJob),
        },
      },
    });

    const serverSignature = signOrderPayload({
      orderCode: order.orderCode,
      amount: order.amount,
      farmerId,
    });

    res.status(201).json({
      success: true,
      order,
      breakdown: {
        amount: breakdown.amount,
        commissionAmount: breakdown.commissionAmount,
        totalCommission: breakdown.totalCommission ?? breakdown.commissionAmount,
        leaderCommission: breakdown.leaderCommission ?? 0,
        workerWages: breakdown.workerWages ?? breakdown.workerAmount,
        workerAmount: breakdown.workerAmount,
        workerCount: breakdown.workerCount ?? 1,
        isGroupJob: Boolean(breakdown.isGroupJob),
        recipientName: breakdown.recipientName,
        recipientUpiId,
      },
      serverSignature,
      banks: sandboxProvider.SUPPORTED_BANKS,
    });
  } catch (error) {
    logger.error('Dinasari Pay createOrder error', { message: error.message });
    next(error);
  }
};

// POST /api/pay/orders/:orderId/initiate — Start method attempt inside custom UI
const initiateOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { method, cardNumber, expiry, cardHolder, bankCode, upiId } = req.body;
    const farmerId = req.user.id;

    const order = await prisma.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order) return res.status(404).json({ error: 'Payment order not found' });
    if (order.farmerId !== farmerId) return res.status(403).json({ error: 'Not authorized for this order' });
    if (order.status === 'paid') return res.status(409).json({ error: 'Order is already paid' });
    if (new Date() > new Date(order.expiresAt)) {
      await prisma.paymentOrder.update({ where: { id: order.id }, data: { status: 'expired' } });
      return res.status(410).json({ error: 'Payment order has expired. Please create a new order.' });
    }

    const normalizedMethod = String(method || '').toLowerCase();
    const meta = (order.metadata && typeof order.metadata === 'object') ? { ...order.metadata } : {};

    if (['upi', 'gpay', 'phonepe', 'paytm', 'upi_qr', 'upi_collect', 'upi_intent'].includes(normalizedMethod)) {
      const targetVpa = (normalizedMethod === 'upi_collect' && upiId) ? upiId.trim() : (meta.recipientUpiId || 'dinasari@upi');
      const { upiUri, genericUri, qrPayload } = upiProvider.buildUpiUri({
        pa: meta.recipientUpiId || targetVpa,
        pn: meta.recipientName || 'Dinasari',
        am: order.amount,
        tr: order.orderCode,
        appScheme: normalizedMethod,
      });

      const updated = await prisma.paymentOrder.update({
        where: { id: order.id },
        data: {
          provider: 'dinasari_upi',
          method: 'upi',
          status: 'attempted',
          upiUri,
          metadata: { ...meta, selectedSubMethod: normalizedMethod, payerUpiId: upiId || null },
        },
      });

      return res.json({
        success: true,
        order: updated,
        upi: {
          upiUri,
          genericUri,
          qrPayload,
          recipientUpiId: meta.recipientUpiId || 'dinasari@upi',
          recipientName: meta.recipientName || 'Dinasari',
          orderCode: order.orderCode,
        },
      });
    }

    if (normalizedMethod === 'card') {
      let challenge;
      try {
        challenge = sandboxProvider.initiateCardChallenge({
          cardNumber,
          expiry,
          cardHolder,
          orderCode: order.orderCode,
        });
      } catch (validationErr) {
        return res.status(400).json({ error: validationErr.message });
      }

      const updated = await prisma.paymentOrder.update({
        where: { id: order.id },
        data: {
          provider: 'sandbox',
          method: PaymentMethod.CARD,
          status: 'attempted',
          metadata: {
            ...meta,
            cardNetwork: challenge.network,
            cardLast4: challenge.last4,
            challengeId: challenge.challengeId,
          },
        },
      });

      return res.json({ success: true, order: updated, challenge });
    }

    if (normalizedMethod === 'netbanking') {
      let challenge;
      try {
        challenge = sandboxProvider.initiateNetBankingChallenge({
          bankCode,
          orderCode: order.orderCode,
        });
      } catch (validationErr) {
        return res.status(400).json({ error: validationErr.message });
      }

      const updated = await prisma.paymentOrder.update({
        where: { id: order.id },
        data: {
          provider: 'sandbox',
          method: PaymentMethod.NETBANKING,
          status: 'attempted',
          metadata: {
            ...meta,
            bankCode: challenge.bankCode,
            bankName: challenge.bankName,
            challengeId: challenge.challengeId,
          },
        },
      });

      return res.json({ success: true, order: updated, challenge });
    }

    if (normalizedMethod === 'cash') {
      const updated = await prisma.paymentOrder.update({
        where: { id: order.id },
        data: {
          provider: 'cash',
          method: PaymentMethod.CASH,
          status: 'attempted',
        },
      });
      return res.json({ success: true, order: updated, readyToConfirm: true });
    }

    return res.status(400).json({ error: `Unsupported payment method: ${method}` });
  } catch (error) {
    logger.error('Dinasari Pay initiateOrder error', { message: error.message });
    next(error);
  }
};

// POST /api/pay/orders/:orderId/verify — Server verify & complete payment atomically
const verifyOrder = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const { utr, otp, serverSignature, method, completeJob = true } = req.body;
    const farmerId = req.user.id;

    const order = await prisma.paymentOrder.findUnique({ where: { id: orderId } });
    if (!order) return res.status(404).json({ error: 'Payment order not found' });
    if (order.farmerId !== farmerId) return res.status(403).json({ error: 'Not authorized for this order' });

    if (order.status === 'paid' && order.paymentId) {
      const existingPayment = await prisma.payment.findUnique({ where: { id: order.paymentId } });
      return res.json({ success: true, alreadyPaid: true, order, payment: existingPayment });
    }

    if (serverSignature && !verifyOrderSignature({
      orderCode: order.orderCode,
      amount: order.amount,
      farmerId,
      signature: serverSignature,
    })) {
      return res.status(400).json({ error: 'Invalid order signature' });
    }

    const effectiveMethod = (order.method || method || 'upi').toLowerCase();
    const io = req.app?.get?.('io');

    let finalUtr = utr ? String(utr).trim() : null;
    let providerTxnId = `DIN_TXN_${Date.now()}`;

    if (effectiveMethod === 'upi') {
      if (!upiProvider.isValidUtr(finalUtr)) {
        return res.status(400).json({
          error: 'Please enter a valid 8-32 character UPI Reference / 12-digit UTR number.',
        });
      }
      const duplicatePayment = await prisma.payment.findFirst({
        where: { upiRef: finalUtr },
        select: { id: true },
      });
      if (duplicatePayment) {
        return res.status(409).json({ error: 'This UTR / UPI reference has already been used.' });
      }
      providerTxnId = finalUtr;
    } else if (effectiveMethod === 'card' || effectiveMethod === 'netbanking') {
      const result = sandboxProvider.verifySandboxOtp(otp);
      if (!result.valid) {
        await prisma.paymentOrder.update({
          where: { id: order.id },
          data: { status: 'failed' },
        });
        if (io) {
          io.to(`user:${farmerId}`).emit('payment:failed', {
            orderId: order.id,
            orderCode: order.orderCode,
            reason: result.reason,
          });
        }
        return res.status(400).json({ error: result.reason });
      }
      providerTxnId = result.providerPaymentId;
    }

    const meta = (order.metadata && typeof order.metadata === 'object') ? order.metadata : {};
    let recipientId = meta.recipientId || null;

    if (!recipientId && order.bookingId) {
      const b = await prisma.machineryBooking.findUnique({
        where: { id: order.bookingId },
        include: { machinery: { select: { ownerId: true } } },
      });
      recipientId = b?.machinery?.ownerId || null;
    } else if (!recipientId && order.jobId) {
      const app = await prisma.jobApplication.findFirst({
        where: { jobId: order.jobId, status: 'accepted' },
        select: { workerId: true },
      });
      recipientId = app?.workerId || null;
      if (!recipientId) {
        const att = await prisma.attendance.findFirst({
          where: { jobId: order.jobId },
          select: { workerId: true },
        });
        recipientId = att?.workerId || null;
      }
    }

    if (!recipientId) {
      return res.status(400).json({ error: 'No accepted worker or machinery owner found for this order.' });
    }

    const dbMethod = Object.values(PaymentMethod).includes(effectiveMethod)
      ? effectiveMethod
      : PaymentMethod.UPI;

    const isDirectNoEscrow = Boolean(meta.directPayment) || dbMethod === 'cash' || (dbMethod === 'upi' && Number(order.commissionAmount || 0) === 0);
    const leaderCommNote = Number(meta.leaderCommission) > 0
      ? ` • Leader Commission: ₹${meta.leaderCommission}`
      : '';

    const { payment, updatedOrder } = await prisma.$transaction(async (tx) => {
      const createdPayment = await tx.payment.create({
        data: {
          jobId: order.jobId,
          bookingId: order.bookingId,
          farmerId,
          workerId: recipientId,
          amount: order.amount,
          commissionAmount: order.commissionAmount,
          workerAmount: order.workerAmount,
          method: dbMethod,
          upiRef: dbMethod === 'upi' ? finalUtr : null,
          transactionId: providerTxnId,
          status: PaymentStatus.COMPLETED,
          settlementStatus: isDirectNoEscrow ? 'settled' : 'pending',
          paidAt: new Date(),
          notes: `Dinasari Pay (${order.orderCode})${leaderCommNote}`,
        },
      });

      if (!isDirectNoEscrow) {
        await tx.settlement.create({
          data: {
            workerId: recipientId,
            paymentId: createdPayment.id,
            amount: order.workerAmount,
            status: 'pending',
          },
        });
      }

      if (order.jobId && completeJob !== false) {
        await tx.job.updateMany({
          where: { id: order.jobId, status: { not: JobStatus.COMPLETED } },
          data: { status: JobStatus.COMPLETED },
        });
      }

      const paidOrder = await tx.paymentOrder.update({
        where: { id: order.id },
        data: {
          status: 'paid',
          paymentId: createdPayment.id,
          utr: finalUtr,
          providerOrderId: providerTxnId,
        },
      });

      return { payment: createdPayment, updatedOrder: paidOrder };
    });

    // Notify farmer, worker, and admin dashboard
    if (io) {
      const evt = {
        paymentId: payment.id,
        orderId: updatedOrder.id,
        orderCode: updatedOrder.orderCode || order.orderCode,
        jobId: order.jobId,
        bookingId: order.bookingId,
        amount: payment.amount,
        method: payment.method,
        transactionId: payment.transactionId,
      };
      io.to(`user:${farmerId}`).emit('payment:completed', evt);
      io.to(`user:${recipientId}`).emit('payment:completed', evt);
      io.to('admin:room').emit('payment:completed', evt);
    }

    try {
      const recipient = await prisma.user.findUnique({
        where: { id: recipientId },
        select: { id: true, pushToken: true },
      });
      await createNotification(
        recipientId,
        '💰 Payment Received!',
        `₹${order.workerAmount} payment confirmed via ${dbMethod.toUpperCase()} (${order.orderCode}).`,
        { paymentId: payment.id, jobId: order.jobId, bookingId: order.bookingId }
      );
      if (recipient?.pushToken) {
        await sendPush(
          recipient.pushToken,
          '💰 Payment Received!',
          `₹${order.workerAmount} payment confirmed via ${dbMethod.toUpperCase()}.`,
          { paymentId: payment.id }
        );
      }
    } catch (notifErr) {
      logger.warn('Payment notification dispatch warning', { message: notifErr.message });
    }

    res.json({ success: true, order: updatedOrder, payment });
  } catch (error) {
    logger.error('Dinasari Pay verifyOrder error', { message: error.message });
    next(error);
  }
};

// GET /api/pay/orders/:orderId/status
const getOrderStatus = async (req, res, next) => {
  try {
    const { orderId } = req.params;
    const order = await prisma.paymentOrder.findUnique({
      where: { id: orderId },
      include: { payment: true },
    });
    if (!order) return res.status(404).json({ error: 'Payment order not found' });
    if (order.farmerId !== req.user.id) return res.status(403).json({ error: 'Not authorized for this order' });

    if (['created', 'attempted'].includes(order.status) && new Date() > new Date(order.expiresAt)) {
      const expired = await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'expired' },
        include: { payment: true },
      });
      return res.json({ success: true, order: expired });
    }

    res.json({ success: true, order });
  } catch (error) {
    next(error);
  }
};

// POST /api/pay/webhook/:provider — Headless PG webhook reconciliation
const handleWebhook = async (req, res) => {
  try {
    const { provider } = req.params;
    const { orderCode, status, transactionId, utr } = req.body || {};
    if (!orderCode) return res.status(400).json({ error: 'orderCode is required' });

    const order = await prisma.paymentOrder.findUnique({ where: { orderCode } });
    if (!order) return res.status(404).json({ error: 'Order not found' });

    if (status === 'paid' && order.status !== 'paid') {
      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'paid', providerOrderId: transactionId || order.providerOrderId, utr: utr || order.utr },
      });
    } else if (status === 'failed' && order.status !== 'paid') {
      await prisma.paymentOrder.update({
        where: { id: order.id },
        data: { status: 'failed' },
      });
    }

    logger.info('Dinasari Pay webhook processed', { provider, orderCode, status });
    res.json({ received: true });
  } catch (err) {
    logger.error('Dinasari Pay webhook error', { message: err.message });
    res.status(500).json({ error: 'Webhook processing failed' });
  }
};

module.exports = {
  getSupportedBanks,
  createOrder,
  initiateOrder,
  verifyOrder,
  getOrderStatus,
  handleWebhook,
};
