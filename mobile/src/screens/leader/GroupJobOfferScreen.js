import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import CustomLoader from '../../components/CustomLoader';
import { colors } from '../../theme/colors';
import { useTranslation } from '../../i18n';
import useAuthStore from '../../store/authStore';
import { LinearGradient } from 'expo-linear-gradient';
import { jobService } from '../../services/api/jobService';
import alertSoundService from '../../services/alertSoundService';

const GroupJobOfferScreen = ({ navigation, route }) => {
  const { groupId, jobData, workerCount } = route?.params || {};
  const user = useAuthStore((state) => state.user);
  const { t } = useTranslation();
  const [loading, setLoading] = useState(false);

  const handleBack = () => {
    if (navigation.canGoBack()) {
      navigation.goBack();
    } else {
      navigation.navigate('LeaderHome');
    }
  };

  // Normalise job data — socket offers use 'jobId', API uses 'id'
  const job = jobData
    ? { ...jobData, id: jobData.id || jobData.jobId }
    : { id: null, workType: 'Harvesting', distance: '1.2 km', workerCount: workerCount || 15, payPerDay: 500, farmAddress: 'Mylavaram Road' };

  useEffect(() => {
    playVoicePrompt();
  }, []);

  const playVoicePrompt = () => {
    alertSoundService.playJobOfferAlert(job.workType, job.payPerDay, job.id);
  };

  const handleAccept = async () => {
    const jobId = job?.id || job?.jobId;
    if (!jobId) {
      Alert.alert('Error', 'Job information is missing.');
      return;
    }
    setLoading(true);
    try {
      const result = await jobService.acceptJob(jobId, user?.id);
      if (result.success) {
        // Navigate leader to the navigation map
        navigation.navigate('GroupNavigation', {
          job: { ...job, id: jobId },
          groupId: result.data?.groupId || groupId,
        });
      } else if (result.alreadyTaken) {
        Alert.alert('Job Already Taken', 'Another leader accepted this job first.');
        handleBack();
      } else {
        Alert.alert('Error', result.message || 'Could not accept job.');
      }
    } catch (err) {
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleReject = () => {
    handleBack();
  };

  const getWorkIcon = (type) => {
    switch (type?.toLowerCase()) {
      case 'harvesting': return 'agriculture';
      case 'sowing': return 'grass';
      case 'irrigation': return 'water-drop';
      default: return 'work';
    }
  };

  const workerTotal = Number(job?.workersNeeded) || Number(job?.workerCount) || Number(workerCount) || 1;
  const dailyWage = Number(job?.payPerDay) || Number(job?.pay) || 500;
  const durationDays = Math.max(1, Number(job?.durationDays) || 1);
  const leaderCommission = 5 * workerTotal;
  const totalGroupEarnings = dailyWage * workerTotal * durationDays;

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" translucent />
      
      <View style={styles.header}>
        <LinearGradient
          colors={colors.primaryGradient}
          start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.headerContent}>
          <View style={styles.iconCircle}>
            <MaterialIcons name={getWorkIcon(job.workType)} size={42} color={colors.primary} />
          </View>
          <Text style={styles.headerTitle}>{job.workType?.toUpperCase()}</Text>
          <View style={styles.distanceBadge}>
            <MaterialIcons name="navigation" size={14} color="#FFFFFF" />
            <Text style={styles.distanceText}>{job.distance || '2.5 KM'} AWAY</Text>
          </View>
        </View>
      </View>

      <View style={styles.content}>
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Workers Required</Text>
            <View style={styles.statValueRow}>
              <MaterialIcons name="groups" size={24} color={colors.primary} />
              <Text style={styles.statValue}>{workerTotal}</Text>
            </View>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statLabel}>Wage Rate</Text>
            <Text style={styles.statValue}>₹{dailyWage}/day</Text>
          </View>
        </View>

        {/* Total Group Earnings Banner */}
        <View style={{ backgroundColor: '#ECFDF5', padding: 14, borderRadius: 16, marginTop: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderWidth: 1, borderColor: '#A7F3D0' }}>
          <View style={{ flex: 1, paddingRight: 8 }}>
            <Text style={{ fontSize: 12, color: '#065F46', fontWeight: 'bold' }}>TOTAL CREW PAYOUT (మొత్తం బృందం ఆదాయం)</Text>
            <Text style={{ fontSize: 11, color: '#047857' }}>{workerTotal} workers × ₹{dailyWage}/day {durationDays > 1 ? `× ${durationDays} days` : ''}</Text>
            <Text style={{ fontSize: 11, color: '#15803D', fontWeight: '700', marginTop: 2 }}>
              + ₹{leaderCommission} Group Leader Commission (₹5 × {workerTotal} workers)
            </Text>
          </View>
          <Text style={{ fontSize: 22, fontWeight: '900', color: '#059669' }}>₹{totalGroupEarnings + leaderCommission}</Text>
        </View>

        <View style={styles.locationCard}>
          <MaterialIcons name="location-on" size={24} color={colors.primary} />
          <Text style={styles.locationText}>{job.farmAddress}</Text>
        </View>

        <View style={styles.voiceIndicator}>
          <MaterialIcons name="volume-up" size={20} color={colors.primary} />
          <Text style={styles.voiceText}>"Pani request vachindi"</Text>
        </View>
      </View>

      <View style={styles.footer}>
        <TouchableOpacity
          style={styles.rejectButton}
          onPress={handleReject}
          activeOpacity={0.8}
        >
          <Text style={styles.rejectButtonText}>REJECT</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.acceptButtonTouchable, loading && { opacity: 0.6 }]}
          onPress={handleAccept}
          activeOpacity={0.9}
          disabled={loading}
        >
          <LinearGradient
            colors={colors.primaryGradient}
            start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
            style={styles.acceptButton}
          >
            {loading ? (
              <CustomLoader size={20} color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.acceptButtonText}>ACCEPT JOB</Text>
                <MaterialIcons name="arrow-forward" size={20} color="#FFFFFF" />
              </>
            )}
          </LinearGradient>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F9FAFB',
  },
  header: {
    height: 300,
    justifyContent: 'center',
    alignItems: 'center',
    borderBottomLeftRadius: 40,
    borderBottomRightRadius: 40,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 10,
  },
  headerContent: {
    alignItems: 'center',
    paddingTop: 40,
  },
  iconCircle: {
    width: 90,
    height: 90,
    borderRadius: 32,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.1,
    shadowRadius: 20,
    elevation: 8,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 1,
    marginBottom: 12,
  },
  distanceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    gap: 6,
  },
  distanceText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: 0.5,
  },
  content: {
    flex: 1,
    padding: 24,
    marginTop: -40,
  },
  statsRow: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    padding: 24,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 20 },
    shadowOpacity: 0.05,
    shadowRadius: 30,
    elevation: 6,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.03)',
  },
  statItem: {
    flex: 1,
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#9CA3AF',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  statValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statValue: {
    fontSize: 22,
    fontWeight: '900',
    color: '#131811',
  },
  statDivider: {
    width: 1.5,
    backgroundColor: '#F3F4F6',
    height: '60%',
    alignSelf: 'center',
  },
  locationCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    gap: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.03,
    shadowRadius: 15,
    elevation: 3,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.02)',
  },
  locationText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#4B5563',
    flex: 1,
    lineHeight: 22,
  },
  voiceIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 40,
    gap: 10,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 16,
    alignSelf: 'center',
  },
  voiceText: {
    color: colors.primary,
    fontWeight: '800',
    fontSize: 14,
  },
  footer: {
    flexDirection: 'row',
    padding: 20,
    paddingBottom: 40,
    gap: 16,
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#F3F4F6',
  },
  rejectButton: {
    width: 120,
    height: 64,
    backgroundColor: '#F9FAFB',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    borderColor: '#F3F4F6',
  },
  rejectButtonText: {
    color: '#9CA3AF',
    fontSize: 14,
    fontWeight: '900',
    letterSpacing: 1,
  },
  acceptButtonTouchable: {
    flex: 1,
  },
  acceptButton: {
    height: 64,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  acceptButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 1,
  },
});

export default GroupJobOfferScreen;
