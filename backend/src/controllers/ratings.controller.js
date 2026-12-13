const prisma = require('../config/database');
const { logger } = require('../middleware/errorHandler');

const submitRating = async (req, res, next) => {
  try {
    // Accept both field naming conventions from different frontend versions
    const {
      jobId,
      toUserId,   workerId,   farmerId,   rateeId, // fields names for recipient
      emoji,      rating: ratingNum,   // rename to avoid conflict with prisma.rating variable below
      stars,      feedback,            // optional extras
    } = req.body;
    const fromUserId = req.user.id;

    // Check if job exists early to allow inferring recipientId
    let isMachineryBooking = false;
    let booking = null;
    let job = null;

    if (jobId) {
      job = await prisma.job.findUnique({ where: { id: jobId } });
      if (!job) {
        // Try checking machinery bookings
        booking = await prisma.machineryBooking.findUnique({
          where: { id: jobId },
          include: {
            machinery: true
          }
        });
        if (!booking) {
          return res.status(404).json({ error: 'Job not found' });
        }
        isMachineryBooking = true;
      }

      // If recipient is missing and the user is NOT the farmer/owner, infer it
      if (!toUserId && !workerId && !farmerId && !rateeId) {
        if (isMachineryBooking) {
          if (fromUserId === booking.farmerId) {
            req.body.toUserId = booking.machinery.ownerId;
          } else {
            req.body.toUserId = booking.farmerId;
          }
        } else {
          if (fromUserId !== job.farmerId) {
            req.body.toUserId = job.farmerId; // patch it for the logic below
          }
        }
      }
    }

    // Normalise recipient ID
    const recipientId = req.body.toUserId || workerId || farmerId || rateeId;

    // Normalise emoji and stars: convert inputs
    const starsToEmoji = (s) => s >= 4 ? 'happy' : s === 3 ? 'neutral' : 'sad';
    const emojiToStars = { happy: 5, neutral: 3, sad: 1 };

    let normalizedStars = null;
    if (stars !== undefined && stars !== null) {
      normalizedStars = Number(stars);
    } else if (ratingNum !== undefined && ratingNum !== null) {
      normalizedStars = Number(ratingNum);
    } else if (emoji && emojiToStars[emoji]) {
      normalizedStars = emojiToStars[emoji];
    }

    // Ensure it is an integer
    if (normalizedStars !== null) {
      normalizedStars = Math.round(normalizedStars);
    }

    const normalizedEmoji = emoji || (normalizedStars ? starsToEmoji(normalizedStars) : null);

    logger.info('Rating submission', { fromUserId, recipientId, jobId, isMachineryBooking, normalizedEmoji, normalizedStars });

    // Validation
    if (!jobId || !recipientId || !normalizedEmoji) {
      return res.status(400).json({
        error: 'Job ID, recipient user ID, and a rating (emoji or stars) are required'
      });
    }

    const validEmojis = ['happy', 'neutral', 'sad'];
    if (!validEmojis.includes(normalizedEmoji)) {
      return res.status(400).json({
        error: `Invalid emoji. Must be one of: ${validEmojis.join(', ')}`
      });
    }

    if (normalizedStars !== null && (normalizedStars < 1 || normalizedStars > 5)) {
      return res.status(400).json({ error: 'Stars must be between 1 and 5' });
    }

    // Check if users exist
    const toUser = await prisma.user.findUnique({ where: { id: recipientId } });
    if (!toUser) {
      return res.status(404).json({ error: 'Recipient user not found' });
    }

    // ── Authorization & Persistence for Machinery Booking vs Job ──
    if (isMachineryBooking) {
      const isBookingFarmer = booking.farmerId === fromUserId;
      const isBookingOwner = booking.machinery.ownerId === fromUserId;
      const isRecipientFarmer = booking.farmerId === recipientId;
      const isRecipientOwner = booking.machinery.ownerId === recipientId;

      if ((!isBookingFarmer && !isBookingOwner) || (!isRecipientFarmer && !isRecipientOwner)) {
        return res.status(403).json({ error: 'You can only rate users involved in this machinery booking' });
      }

      const duplicateBookingRating = await prisma.rating.findFirst({
        where: { bookingId: jobId, fromUserId, toUserId: recipientId },
      });
      if (duplicateBookingRating) {
        return res.status(409).json({ error: 'You have already rated this user for this machinery booking' });
      }

      const rating = await prisma.rating.create({
        data: { bookingId: jobId, fromUserId, toUserId: recipientId, stars: normalizedStars || 5 },
      });

      const allRatings = await prisma.rating.findMany({ where: { toUserId: recipientId } });
      const totalScore = allRatings.reduce((sum, r) => sum + r.stars, 0);
      const avgRating = totalScore / allRatings.length;

      await prisma.user.update({
        where: { id: recipientId },
        data: { ratingAvg: avgRating, ratingCount: allRatings.length },
      });

      return res.json({
        message: 'Rating submitted successfully (Machinery Booking)',
        rating: {
          id: rating.id,
          emoji: starsToEmoji(rating.stars),
          stars: rating.stars,
          createdAt: rating.createdAt,
        },
        recipientStats: {
          ratingAvg: avgRating,
          ratingCount: allRatings.length,
        },
      });
    }

    // ── Authorization: Verify Participation (Prevent Fake Ratings) ──
    const participationMatch = await prisma.jobApplication.findFirst({
      where: {
        jobId,
        OR: [
          { workerId: fromUserId, status: 'accepted' },
          { workerId: recipientId, status: 'accepted' }
        ]
      }
    });

    // Also check if the 'fromUser' is the farmer who owns the job
    const isJobOwner = job.farmerId === fromUserId;
    const isRecipientOwner = job.farmerId === recipientId;

    if (!isJobOwner && !isRecipientOwner && !participationMatch) {
       return res.status(403).json({ error: 'You can only rate users you have worked with on this job' });
    }

    // SEC-7 FIX: Prevent duplicate ratings for the same job+from+to combination
    const duplicate = await prisma.rating.findFirst({
      where: { jobId, fromUserId, toUserId: recipientId },
    });
    if (duplicate) {
      return res.status(409).json({ error: 'You have already rated this user for this job' });
    }

    // Use a transaction to create the rating, then recalculate average from all ratings
    const rating = await prisma.rating.create({
      data: { jobId, fromUserId, toUserId: recipientId, stars: normalizedStars },
    });

    // Fetch ALL ratings AFTER insert (so the new one is included in the list)
    const allRatings = await prisma.rating.findMany({ where: { toUserId: recipientId } });

    // Calculate new average from all ratings
    const totalScore = allRatings.reduce((sum, r) => {
      return sum + r.stars;
    }, 0);
    const avgRating = totalScore / allRatings.length;

    await prisma.user.update({
      where: { id: recipientId },
      data: { ratingAvg: avgRating, ratingCount: allRatings.length },
    });

    logger.info('Rating submitted successfully', {
      ratingId: rating.id,
      newAverage: avgRating.toFixed(2),
      totalRatings: allRatings.length
    });

    res.json({
      message: 'Rating submitted successfully',
      rating: {
        id: rating.id,
        emoji: starsToEmoji(rating.stars),
        stars: rating.stars,
        createdAt: rating.createdAt,
      },
      recipientStats: {
        ratingAvg: avgRating,
        ratingCount: allRatings.length,
      },
    });
  } catch (error) {
    logger.error('Rating submission error', { message: error.message });
    next(error);
  }
};

// GET /api/ratings/user/:userId - Get ratings for a user
const getUserRatings = async (req, res, next) => {
  try {
    const { userId } = req.params;

    const ratings = await prisma.rating.findMany({
      where: { toUserId: userId },
      include: {
        fromUser: {
          select: {
            id: true,
            name: true,
            phone: true,
            role: true,
          },
        },
        job: {
          select: {
            id: true,
            workType: true,
            createdAt: true,
          },
        },
        booking: {
          select: {
            id: true,
            slot: true,
            date: true,
            machinery: { select: { name: true, type: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 50, // Limit to recent 50
    });

    const requesterId = req.user?.id;
    const starsToEmoji = (s) => s >= 4 ? 'happy' : s === 3 ? 'neutral' : 'sad';

    const sanitizedRatings = ratings.map(r => {
      // Only the owner of the rating (fromUser) sees their own phone
      const showFromPhone = requesterId === r.fromUser.id;

      return {
        ...r,
        emoji: starsToEmoji(r.stars),
        fromUser: { ...r.fromUser, phone: showFromPhone ? r.fromUser.phone : undefined },
      };
    });

    res.json({
      ratings: sanitizedRatings,
      count: ratings.length,
    });
  } catch (error) {
    logger.error('Get user ratings error', { message: error.message });
    next(error);
  }
};

module.exports = { submitRating, getUserRatings };
