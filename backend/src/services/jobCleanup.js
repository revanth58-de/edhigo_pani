const prisma = require('../config/database');
const { logger } = require('../middleware/errorHandler');
const { JobStatus } = require('../config/enums');

const STUCK_JOB_THRESHOLD_MS = 3 * 60 * 60 * 1000; // 3 hours
const CLEANUP_INTERVAL_MS = 15 * 60 * 1000;       // 15 minutes

/**
 * Reverts jobs stuck in 'accepted' state for > 3 hours with no attendance check-in
 * back to 'pending' so other workers can accept them (FIND-02 remediation).
 *
 * @param {number} thresholdMs
 * @returns {Promise<{ resetCount: number, jobIds: string[] }>}
 */
async function resetStuckAcceptedJobs(thresholdMs = STUCK_JOB_THRESHOLD_MS) {
  const cutoff = new Date(Date.now() - thresholdMs);

  const stuckJobs = await prisma.job.findMany({
    where: {
      status: 'accepted',
      updatedAt: { lt: cutoff },
      attendances: { none: {} },
    },
    select: {
      id: true,
      workType: true,
      farmerId: true,
    },
    take: 100,
  });

  if (stuckJobs.length === 0) {
    return { resetCount: 0, jobIds: [] };
  }

  const jobIds = stuckJobs.map((j) => j.id);

  await prisma.$transaction([
    prisma.job.updateMany({
      where: { id: { in: jobIds }, status: 'accepted' },
      data: { status: JobStatus.PENDING },
    }),
    prisma.jobApplication.updateMany({
      where: { jobId: { in: jobIds }, status: 'accepted' },
      data: { status: 'withdrawn' },
    }),
  ]);

  logger.info(`🧹 Stuck job cleanup: reset ${jobIds.length} accepted job(s) back to pending`, { jobIds });

  return { resetCount: jobIds.length, jobIds };
}

function startJobCleanupScheduler() {
  const run = async () => {
    try {
      await resetStuckAcceptedJobs();
    } catch (err) {
      if (err.message?.includes("Can't reach database server")) {
        logger.warn('🧹 Stuck job cleanup: Database unreachable, skipping.');
      } else {
        logger.error('Stuck job cleanup failed', { message: err.message });
      }
    }
  };

  const timer = setInterval(run, CLEANUP_INTERVAL_MS);
  if (typeof timer.unref === 'function') timer.unref();
  return timer;
}

module.exports = {
  STUCK_JOB_THRESHOLD_MS,
  resetStuckAcceptedJobs,
  startJobCleanupScheduler,
};
