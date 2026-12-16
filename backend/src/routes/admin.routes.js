const express = require('express');
const router = express.Router();
const { adminAuth, adminRateLimiter, adminLogin, requireAdminRole } = require('../middleware/admin.middleware');
const {
  getStats, invalidateStats, getActivity,
  getUsers, getUserById, updateUser, deleteUser, suspendUser,
  getJobs, getJobById, updateJob,
  getPayments, updatePayment, getPaymentOrders, syncPaymentOrder, refundPayment,
  getAttendance, getRatings, getGroups,
  getAuditLogs, getSettlements, settlePayment,
  getDisputes, updateDisputeStatus,
  getSettings, updateSettings,
  getMachinery, updateMachinery, deleteMachinery, getMachineryBookings,
  getNotifications, sendBroadcastNotification,
  getAdminAlerts
} = require('../controllers/admin.controller');

// FIX #1: Public login endpoint — rate-limited but no auth guard.
// Returns a 2-hour JWT. All subsequent routes require that JWT.
router.post('/auth/login', adminRateLimiter, adminLogin);

// Rate-limit BEFORE auth check — stops brute-force before any comparison runs
router.use(adminRateLimiter);
// All routes protected by JWT (or legacy x-admin-secret header during transition)
router.use(adminAuth);

const ANY_ADMIN     = requireAdminRole(['super_admin', 'finance_admin', 'support_admin']);
const FINANCE_ADMIN = requireAdminRole(['super_admin', 'finance_admin']);
const SUPPORT_ADMIN = requireAdminRole(['super_admin', 'support_admin']);
const SUPER_ADMIN   = requireAdminRole(['super_admin']);

router.get('/stats', ANY_ADMIN, getStats);
router.post('/stats/invalidate', SUPER_ADMIN, invalidateStats);
router.get('/stats/activity', ANY_ADMIN, getActivity);
router.get('/audit', FINANCE_ADMIN, getAuditLogs);
router.get('/alerts', ANY_ADMIN, getAdminAlerts);

router.get('/users', SUPPORT_ADMIN, getUsers);
router.get('/users/:id', SUPPORT_ADMIN, getUserById);
router.patch('/users/:id', SUPPORT_ADMIN, updateUser);
router.patch('/users/:id/suspend', SUPPORT_ADMIN, suspendUser);  // A3: toggle suspend/reinstate
router.delete('/users/:id', SUPPORT_ADMIN, deleteUser);           // S4: now soft-deletes

router.get('/jobs', SUPPORT_ADMIN, getJobs);
router.get('/jobs/:id', SUPPORT_ADMIN, getJobById);
router.patch('/jobs/:id', SUPPORT_ADMIN, updateJob);

router.get('/payments', FINANCE_ADMIN, getPayments);
router.patch('/payments/:id', FINANCE_ADMIN, updatePayment);
router.post('/payments/:id/refund', FINANCE_ADMIN, refundPayment);
router.get('/payment-orders', FINANCE_ADMIN, getPaymentOrders);
router.post('/payment-orders/:id/sync', FINANCE_ADMIN, syncPaymentOrder);

router.get('/settlements', FINANCE_ADMIN, getSettlements);
router.post('/settlements/:id/settle', FINANCE_ADMIN, settlePayment);

router.get('/attendance', SUPPORT_ADMIN, getAttendance);
router.get('/ratings', SUPPORT_ADMIN, getRatings);
router.get('/groups', SUPER_ADMIN, getGroups);

// Disputes Admin endpoints
router.get('/disputes', SUPPORT_ADMIN, getDisputes);
router.patch('/disputes/:id', SUPPORT_ADMIN, updateDisputeStatus);

// Machinery Admin endpoints
router.get('/machinery', SUPPORT_ADMIN, getMachinery);
router.patch('/machinery/:id', SUPPORT_ADMIN, updateMachinery);
router.delete('/machinery/:id', SUPPORT_ADMIN, deleteMachinery);
router.get('/machinery-bookings', SUPPORT_ADMIN, getMachineryBookings);

// Broadcast & Notifications Admin endpoints
router.get('/notifications', SUPPORT_ADMIN, getNotifications);
router.post('/notifications/broadcast', SUPPORT_ADMIN, sendBroadcastNotification);

// System Settings Control endpoints
router.get('/settings', FINANCE_ADMIN, getSettings);
router.patch('/settings', FINANCE_ADMIN, updateSettings);

module.exports = router;
