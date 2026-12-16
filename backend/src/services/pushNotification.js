let Expo;
try {
  Expo = require('expo-server-sdk').Expo;
} catch (_) {
  Expo = class MockExpo {
    constructor() {}
    sendPushNotificationsAsync() { return Promise.resolve([]); }
    chunkPushNotifications(chunks) { return chunks ? [chunks] : []; }
    chunkPushNotificationReceiptIds(ids) { return ids ? [ids] : []; }
    getPushNotificationReceiptsAsync() { return Promise.resolve({}); }
    static isExpoPushToken(token) {
      return typeof token === 'string' && (token.startsWith('ExponentPushToken[') || token.startsWith('ExpoPushToken['));
    }
  };
}
let admin = null;
try {
  admin = require('firebase-admin');
} catch (_) {
  // Optional dependency: fallback gracefully if firebase-admin is not installed
}
const prisma = require('../config/database');
const { logger } = require('../middleware/errorHandler');
const { getBooleanSetting } = require('./settingsHelper');

const expo = new Expo();

const fs = require('fs');
const path = require('path');

// ── Firebase Admin SDK Initialization (for Native FCM) ──────────────────────
let firebaseApp = null;
if (admin) {
  try {
    let serviceAccount = null;

    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
      let raw = process.env.FIREBASE_SERVICE_ACCOUNT.trim();
      if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
        raw = raw.slice(1, -1).trim();
      }

      if (fs.existsSync(raw)) {
        try {
          serviceAccount = JSON.parse(fs.readFileSync(raw, 'utf8'));
        } catch (readErr) {
          logger.error('Failed to read FIREBASE_SERVICE_ACCOUNT file path', { error: readErr.message });
        }
      }

      if (!serviceAccount) {
        try {
          serviceAccount = JSON.parse(raw);
        } catch (_) {
          try {
            const decoded = Buffer.from(raw, 'base64').toString('utf8');
            if (decoded.trim().startsWith('{')) {
              serviceAccount = JSON.parse(decoded);
            }
          } catch (_) {}
        }
      }

      if (!serviceAccount) {
        logger.error('Failed to parse FIREBASE_SERVICE_ACCOUNT: String is neither valid JSON, a valid file path, nor valid base64-encoded JSON.');
      }
    } else if (process.env.FIREBASE_SERVICE_ACCOUNT_PATH && fs.existsSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH)) {
      try {
        serviceAccount = JSON.parse(fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_PATH, 'utf8'));
      } catch (readErr) {
        logger.error('Failed to read FIREBASE_SERVICE_ACCOUNT_PATH file', { error: readErr.message });
      }
    } else {
      // Check common local locations for any Firebase adminsdk json file
      const candidateDirs = [
        path.resolve(__dirname, '../../..'),
        path.resolve(__dirname, '../..'),
        process.cwd(),
      ];
      for (const dir of candidateDirs) {
        if (!fs.existsSync(dir)) continue;
        try {
          const files = fs.readdirSync(dir);
          const sdkFile = files.find((f) => /firebase-adminsdk.*\.json$/i.test(f));
          if (sdkFile) {
            serviceAccount = JSON.parse(fs.readFileSync(path.join(dir, sdkFile), 'utf8'));
            break;
          }
        } catch (_) {}
      }
    }

    if (serviceAccount) {
      const certFn = admin.cert || (admin.credential && admin.credential.cert);
      if (certFn) {
        firebaseApp = admin.initializeApp({
          credential: certFn(serviceAccount),
        });
        logger.info(`🔥 Firebase Admin initialized successfully for FCM (project: ${serviceAccount.project_id || 'default'})`);
      }
    } else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      const appDefaultFn = admin.applicationDefault || (admin.credential && admin.credential.applicationDefault);
      if (appDefaultFn) {
        firebaseApp = admin.initializeApp({
          credential: appDefaultFn(),
        });
        logger.info('🔥 Firebase Admin initialized via GOOGLE_APPLICATION_CREDENTIALS');
      }
    }
  } catch (err) {
    logger.warn('Firebase Admin initialization skipped/failed:', { message: err.message });
  }
}

/**
 * Send FCM push notifications directly to native FCM registration tokens
 */
const sendDirectFCMPush = async (fcmTokens, title, body, data = {}) => {
  if (!firebaseApp || !fcmTokens || fcmTokens.length === 0) return;
  try {
    const stringifiedData = {};
    for (const [key, value] of Object.entries(data)) {
      stringifiedData[key] = typeof value === 'object' ? JSON.stringify(value) : String(value);
    }

    const payload = {
      notification: {
        title,
        body,
      },
      data: stringifiedData,
      android: {
        priority: 'high',
        ttl: 3600 * 1000,
        notification: {
          channelId: 'default',
          sound: 'default',
          priority: 'max',
          icon: 'ic_stat_notification',
          color: '#1F8A3D',
        },
      },
      tokens: fcmTokens,
    };

    const response = await admin.messaging().sendEachForMulticast(payload);
    logger.info('🔥 FCM Multicast Sent', {
      successCount: response.successCount,
      failureCount: response.failureCount,
    });

    if (response.failureCount > 0) {
      const invalidTokens = [];
      response.responses.forEach((resp, idx) => {
        if (!resp.success) {
          const errCode = resp.error?.code;
          if (
            errCode === 'messaging/invalid-registration-token' ||
            errCode === 'messaging/registration-token-not-registered'
          ) {
            invalidTokens.push(fcmTokens[idx]);
          }
        }
      });
      if (invalidTokens.length > 0) {
        await prisma.user.updateMany({
          where: { pushToken: { in: invalidTokens } },
          data: { pushToken: null },
        });
        logger.info('Removed invalid FCM tokens from database', { count: invalidTokens.length });
      }
    }
  } catch (err) {
    logger.error('Direct FCM Push error', { message: err.message });
  }
};

/**
 * Clean up invalid/expired push tokens from the database.
 * Called after sending receipts — removes DeviceNotRegistered tokens
 * so we stop attempting to deliver to dead devices.
 */
const cleanupInvalidTokens = async (receiptIds) => {
  if (!receiptIds || receiptIds.length === 0) return;
  try {
    const receiptIdChunks = expo.chunkPushNotificationReceiptIds(receiptIds);
    for (const chunk of receiptIdChunks) {
      const receipts = await expo.getPushNotificationReceiptsAsync(chunk);
      for (const [, receipt] of Object.entries(receipts)) {
        if (receipt.status === 'error' && receipt.details?.error === 'DeviceNotRegistered') {
          // Null out the expired token so we never attempt it again
          if (receipt.to) {
            await prisma.user.updateMany({
              where: { pushToken: receipt.to },
              data: { pushToken: null },
            });
            logger.info('Removed expired push token', { token: receipt.to });
          }
        }
      }
    }
  } catch (err) {
    logger.error('Push receipt cleanup error', { message: err.message });
  }
};

/**
 * Send a push notification using Expo Push or Firebase Cloud Messaging (FCM)
 */
const sendPush = async (tokens, title, body, data = {}) => {
  try {
    const enabled = await getBooleanSetting('app.notificationsEnabled', true);
    if (!enabled) {
      logger.info('Push notifications disabled by admin setting');
      return;
    }
    const tokenList = Array.isArray(tokens) ? tokens : [tokens];
    const validStrings = tokenList.filter((t) => typeof t === 'string' && t.trim().length > 0);

    if (validStrings.length === 0) {
      logger.info('No push tokens provided — skipping push notification');
      return;
    }

    const expoTokens = validStrings.filter((t) => Expo.isExpoPushToken(t));
    const fcmTokens = validStrings.filter((t) => !Expo.isExpoPushToken(t));

    // 1. Send via Expo Push Gateway
    if (expoTokens.length > 0) {
      const messages = expoTokens.map((to) => ({
        to,
        sound: 'default',
        priority: 'high',
        channelId: 'default',
        title,
        body,
        data,
      }));

      const chunks = expo.chunkPushNotifications(messages);
      const receiptIds = [];

      for (let chunk of chunks) {
        try {
          const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
          logger.info('Expo Push chunk sent', { count: ticketChunk.length });
          ticketChunk.forEach((ticket) => {
            if (ticket.status === 'ok' && ticket.id) {
              receiptIds.push(ticket.id);
            } else if (ticket.status === 'error') {
              logger.warn('Expo Push ticket error', {
                message: ticket.message,
                details: ticket.details,
              });
            }
          });
        } catch (error) {
          logger.error('Error sending Expo push notification chunk', { message: error.message });
        }
      }

      if (receiptIds.length > 0) {
        setTimeout(() => cleanupInvalidTokens(receiptIds), 15 * 60 * 1000);
      }
    }

    // 2. Send via direct Firebase Cloud Messaging (FCM)
    if (fcmTokens.length > 0) {
      await sendDirectFCMPush(fcmTokens, title, body, data);
    }
  } catch (err) {
    logger.error('Push notification setup error', { message: err.message });
  }
};

/**
 * Send an array of personalized push messages (Expo + FCM)
 */
const sendPushMessages = async (messages) => {
  try {
    const enabled = await getBooleanSetting('app.notificationsEnabled', true);
    if (!enabled) {
      logger.info('Push notification batch disabled by admin setting');
      return;
    }
    if (!messages || messages.length === 0) return;

    const expoMessages = [];
    const fcmMessages = [];

    messages.forEach((msg) => {
      if (msg.to && typeof msg.to === 'string') {
        if (Expo.isExpoPushToken(msg.to)) {
          expoMessages.push(msg);
        } else {
          fcmMessages.push(msg);
        }
      }
    });

    // 1. Send Expo messages in chunks
    if (expoMessages.length > 0) {
      const enrichedExpoMessages = expoMessages.map((msg) => ({
        sound: 'default',
        priority: 'high',
        channelId: 'default',
        ...msg,
      }));
      const chunks = expo.chunkPushNotifications(enrichedExpoMessages);
      const receiptIds = [];
      for (let chunk of chunks) {
        try {
          const ticketChunk = await expo.sendPushNotificationsAsync(chunk);
          logger.info('Expo batch push chunk sent', { count: ticketChunk.length });
          ticketChunk.forEach((ticket) => {
            if (ticket.status === 'ok' && ticket.id) {
              receiptIds.push(ticket.id);
            } else if (ticket.status === 'error') {
              logger.warn('Expo batch push ticket error', {
                message: ticket.message,
                details: ticket.details,
              });
            }
          });
        } catch (err) {
          logger.error('Error sending custom Expo push chunk', { message: err.message });
        }
      }
      if (receiptIds.length > 0) {
        setTimeout(() => cleanupInvalidTokens(receiptIds), 15 * 60 * 1000);
      }
    }

    // 2. Send FCM messages
    for (const fcmMsg of fcmMessages) {
      await sendDirectFCMPush([fcmMsg.to], fcmMsg.title, fcmMsg.body, fcmMsg.data || {});
    }
  } catch (err) {
    logger.error('Push notification batch setup error', { message: err.message });
  }
};

/**
 * Helper to write a notification history record to the database
 */
const createNotification = async (userId, title, body, data = {}) => {
  try {
    const notification = await prisma.notification.create({
      data: {
        userId,
        title,
        body,
        data: data ? JSON.parse(JSON.stringify(data)) : null,
      },
    });

    try {
      const { getIO } = require('../config/socket');
      const io = getIO();
      if (io) {
        io.to(`user:${userId}`).emit('notification:new', notification);
        logger.info(`📡 Socket notification:new emitted to user:${userId}`);
      }
    } catch (socketErr) {
      logger.error('Socket emission error during notification creation', { message: socketErr.message });
    }

    return notification;
  } catch (err) {
    logger.error('Error creating database notification', { message: err.message });
    return null;
  }
};

/**
 * Notify workers about a new job offer (personalized with distance)
 */
const notifyWorkersNewJob = async (workers, job, options = {}) => {
  const messages = [];
  const targetScreen = job?.workerType === 'group' ? 'GroupJobOffer' : 'JobOffer';
  const isReOpened = Boolean(options?.reOpened || job?.reOpened);
  const title = isReOpened ? '🔄 Job Available Again!' : '🌾 New Job Available!';

  for (const worker of workers) {
    const payload = {
      jobId: job.id,
      screen: targetScreen,
      ...(job?.workerType ? { workerType: job.workerType } : {}),
      ...(worker.groupId ? { groupId: worker.groupId } : {}),
      ...(job?.workersNeeded ? { workersNeeded: job.workersNeeded } : {}),
    };

    if (worker.id) {
      await createNotification(
        worker.id,
        title,
        `${job.workType} work · ₹${job.payPerDay}/day`,
        payload
      );
    }

    if (worker.pushToken) {
      const distText = worker.distanceKm != null ? `${worker.distanceKm} km away` : 'Near you';
      messages.push({
        to: worker.pushToken,
        sound: 'default',
        priority: 'high',
        channelId: 'default',
        ttl: 3600,
        title,
        body: `${job.workType} work · ₹${job.payPerDay}/day · ${distText}`,
        data: payload,
      });
    }
  }

  await sendPushMessages(messages);
};

/**
 * Notify farmer that a worker accepted their job
 */
const notifyFarmerJobAccepted = async (farmerId, farmerToken, worker, job) => {
  if (farmerId) {
    await createNotification(
      farmerId,
      '✅ Worker Accepted Your Job!',
      `${worker.name || 'A worker'} accepted your ${job.workType} job. Tap to view.`,
      { jobId: job.id, screen: 'RequestAccepted' }
    );
  }
  if (farmerToken) {
    await sendPush(
      farmerToken,
      '✅ Worker Accepted Your Job!',
      `${worker.name || 'A worker'} accepted your ${job.workType} job. Tap to view.`,
      { jobId: job.id, screen: 'RequestAccepted' }
    );
  }
};

/**
 * Notify worker that their application was rejected
 */
const notifyWorkerJobRejected = async (workerId, workerToken, job) => {
  if (workerId) {
    await createNotification(
      workerId,
      '❌ Job Application Rejected',
      `Your application for ${job.workType} was not selected this time.`,
      { jobId: job.id }
    );
  }
  if (workerToken) {
    await sendPush(
      workerToken,
      '❌ Job Application Rejected',
      `Your application for ${job.workType} was not selected this time.`,
      { jobId: job.id }
    );
  }
};

/**
 * Notify farmer that worker withdrew from accepted job
 */
const notifyFarmerJobWithdrawn = async (farmerId, farmerToken, job) => {
  if (farmerId) {
    await createNotification(
      farmerId,
      '⚠️ Worker Cancelled',
      `The worker cancelled your ${job.workType} job. It has been re-opened to others.`,
      { jobId: job.id }
    );
  }
  if (farmerToken) {
    await sendPush(
      farmerToken,
      '⚠️ Worker Cancelled',
      `The worker cancelled your ${job.workType} job. It has been re-opened to others.`,
      { jobId: job.id }
    );
  }
};

/**
 * Notify worker that job is cancelled by farmer
 */
const notifyWorkerJobCancelled = async (workerIds, workerTokens, job) => {
  const ids = Array.isArray(workerIds) ? workerIds : (workerIds ? [workerIds] : []);
  for (const workerId of ids) {
    await createNotification(
      workerId,
      '❌ Job Cancelled',
      `The farmer has cancelled the ${job.workType} job.`,
      { jobId: job.id }
    );
  }

  if (workerTokens) {
    await sendPush(
      workerTokens,
      '❌ Job Cancelled',
      `The farmer has cancelled the ${job.workType} job.`,
      { jobId: job.id }
    );
  }
};

/**
 * Notify farmer of attendance check-in
 */
const notifyFarmerAttendanceIn = async (farmerId, farmerToken, worker, job) => {
  if (farmerId) {
    await createNotification(
      farmerId,
      '📍 Worker Arrived',
      `${worker.name || 'A worker'} has scanned in and started working.`,
      { jobId: job.id, screen: 'WorkInProgress' }
    );
  }
  if (farmerToken) {
    await sendPush(
      farmerToken,
      '📍 Worker Arrived',
      `${worker.name || 'A worker'} has scanned in and started working.`,
      { jobId: job.id, screen: 'WorkInProgress' }
    );
  }
};

/**
 * Notify farmer of attendance check-out
 */
const notifyFarmerAttendanceOut = async (farmerId, farmerToken, worker, job, hours) => {
  if (farmerId) {
    await createNotification(
      farmerId,
      '✅ Worker Finished',
      `${worker.name || 'A worker'} has scanned out after ${hours.toFixed(1)} hours.`,
      { jobId: job.id, screen: 'Payment' }
    );
  }
  if (farmerToken) {
    await sendPush(
      farmerToken,
      '✅ Worker Finished',
      `${worker.name || 'A worker'} has scanned out after ${hours.toFixed(1)} hours.`,
      { jobId: job.id, screen: 'Payment' }
    );
  }
};

/**
 * Notify farmer of worker arrival at farm boundary
 */
const notifyFarmerWorkerArrived = async (farmerId, farmerToken, worker, job) => {
  if (farmerId) {
    await createNotification(
      farmerId,
      '🔔 Worker Arriving',
      `${worker?.name || 'A worker'} has arrived at your farm for the ${job.workType} job.`,
      { jobId: job.id, screen: 'ArrivalAlert' }
    );
  }
  if (farmerToken) {
    await sendPush(
      farmerToken,
      '🔔 Worker Arriving',
      `${worker?.name || 'A worker'} has arrived at your farm for the ${job.workType} job.`,
      { jobId: job.id, screen: 'ArrivalAlert' }
    );
  }
};

module.exports = {
  sendPush,
  sendPushMessages,
  createNotification,
  notifyWorkersNewJob,
  notifyFarmerJobAccepted,
  notifyWorkerJobRejected,
  notifyFarmerJobWithdrawn,
  notifyWorkerJobCancelled,
  notifyFarmerAttendanceIn,
  notifyFarmerAttendanceOut,
  notifyFarmerWorkerArrived,
};
