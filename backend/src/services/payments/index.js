/**
 * payments/index.js — Unified payment helper & authoritative server pricing
 */
const crypto = require('crypto');
const config = require('../../config/env');
const { getNumberSetting } = require('../settingsHelper');
const upiProvider = require('./upiProvider');
const sandboxProvider = require('./sandboxProvider');
const headlessGatewayProvider = require('./headlessGatewayProvider');

const ORDER_TTL_MS = 15 * 60 * 1000;

const signOrderPayload = ({ orderCode, amount, farmerId }) => {
  const secret = config.jwtSecret || 'dinasari-pay-secret';
  return crypto
    .createHmac('sha256', secret)
    .update(`${orderCode}|${Number(amount).toFixed(2)}|${farmerId}`)
    .digest('hex');
};

const verifyOrderSignature = ({ orderCode, amount, farmerId, signature }) => {
  if (!signature || typeof signature !== 'string') return false;
  const expected = signOrderPayload({ orderCode, amount, farmerId });
  if (signature.length !== expected.length) return false;
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
};

/**
 * Computes authoritative amount, commissionAmount, and workerAmount from DB records
 * and Admin SystemSettings so clients can never tamper with pricing.
 *
 * Direct Cash/UPI worker pricing:
 *   - Commission = ₹10 per worker (shown to farmer)
 *   - If group job: ₹5 per worker from that commission goes to the group leader,
 *     and ₹5 per worker goes to Dinasari platform.
 *   - If individual job: ₹10 per worker goes to Dinasari platform.
 */
const PLATFORM_FEE_PER_WORKER = 10;
const LEADER_COMMISSION_PER_WORKER = 5;

const computeAuthoritativeBreakdown = async ({ job, booking, directPayment = false }) => {
  if (booking) {
    const rentTotal = Number(booking.totalAmount ?? booking.totalPrice ?? booking.price) || 1000;
    const commPct = directPayment ? 0 : (await getNumberSetting('rents.machineryCommission', 10)) / 100;
    const commissionAmount = Math.round(rentTotal * commPct * 100) / 100;
    const workerAmount = Math.round((rentTotal - commissionAmount) * 100) / 100;
    return {
      amount: rentTotal,
      commissionAmount,
      totalCommission: commissionAmount,
      leaderCommission: 0,
      workerWages: workerAmount,
      workerAmount,
      workerCount: 1,
      isGroupJob: false,
      recipientId: booking.machinery?.ownerId || booking.machinery?.owner?.id,
      recipientName: booking.machinery?.owner?.name || 'Machinery Owner',
      recipientPhone: booking.machinery?.owner?.phone || '',
    };
  }

  if (job) {
    const acceptedApps = (job.applications || []).filter((a) => a.status === 'accepted');
    const isGroupJob = job.workerType === 'group';
    const workerCount = isGroupJob
      ? (Number(job.workersNeeded) || acceptedApps.length || 1)
      : (acceptedApps.length > 0 ? acceptedApps.length : (Number(job.workersNeeded) || 1));
    const durationDays = Math.max(1, Number(job.durationDays) || 1);
    const workerWages = Math.round((Number(job.payPerDay) || 500) * workerCount * durationDays * 100) / 100;

    let totalCommission = 0;
    let leaderCommission = 0;
    let platformCommission = 0;

    if (directPayment) {
      totalCommission = PLATFORM_FEE_PER_WORKER * workerCount;
      leaderCommission = isGroupJob ? LEADER_COMMISSION_PER_WORKER * workerCount : 0;
      platformCommission = totalCommission - leaderCommission;
    } else {
      const commPct = (await getNumberSetting('app.platformCommission', 5)) / 100;
      totalCommission = Math.round(workerWages * commPct * 100) / 100;
      platformCommission = totalCommission;
    }

    const totalAmount = Math.round((workerWages + totalCommission) * 100) / 100;
    const workerAmount = Math.round((workerWages + leaderCommission) * 100) / 100;
    const firstWorker = acceptedApps[0]?.worker || null;

    return {
      amount: totalAmount,
      commissionAmount: platformCommission,
      totalCommission,
      leaderCommission,
      workerWages,
      workerAmount,
      workerCount,
      isGroupJob,
      recipientId: firstWorker?.id || null,
      recipientName: firstWorker?.name || 'Worker',
      recipientPhone: firstWorker?.phone || '',
      acceptedWorkers: acceptedApps,
    };
  }

  throw new Error('Either job or booking must be provided');
};

module.exports = {
  ORDER_TTL_MS,
  signOrderPayload,
  verifyOrderSignature,
  computeAuthoritativeBreakdown,
  upiProvider,
  sandboxProvider,
  headlessGatewayProvider,
};
