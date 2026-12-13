import React from 'react';
import {
    View,
    Text,
    TouchableOpacity,
    StyleSheet,
    StatusBar,
    Linking,
    Alert,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { colors } from '../../theme/colors';
import MapDashboard from '../../components/MapDashboard';

const GroupCallScreen = ({ navigation, route }) => {
    const { job, groupId } = route?.params || {};

    const farmLat = job?.farmLatitude ?? job?.latitude;
    const farmLng = job?.farmLongitude ?? job?.longitude;
    const hasCoords = farmLat != null && farmLng != null && !isNaN(farmLat) && !isNaN(farmLng);

    const mapMarkers = hasCoords
        ? [{
            id: job?.id || 'farm-location',
            latitude: Number(farmLat),
            longitude: Number(farmLng),
            title: job?.workType || 'Farm Location',
            subtitle: job?.farmer?.name || 'Farmer',
            type: 'job',
            active: true,
        }]
        : [];

    // M14: Dial the actual farmer phone from the job object, with a safe fallback
    const handleCall = () => {
        const phone = job?.farmer?.phone || job?.farmerPhone;
        if (!phone) {
            Alert.alert('Phone Unavailable', "The farmer's phone number is not available.");
            return;
        }
        // Normalize: strip leading +91 or 0 so tel: link is clean
        const normalized = phone.replace(/^(\+91|0)/, '');
        Linking.openURL(`tel:${normalized}`);
    };

    const handleArrival = () => {
        navigation.navigate('GroupQRAttendance', { job, groupId, type: 'IN' });
    };

    const handleEmergency = () => {
        Alert.alert(
            'Emergency & Safety',
            'Choose an immediate action:',
            [
                { text: 'Call Emergency (112)', style: 'destructive', onPress: () => Linking.openURL('tel:112') },
                ...(job?.id ? [{ text: 'Raise Dispute', onPress: () => navigation.navigate('Dispute', { job }) }] : []),
                { text: 'Cancel', style: 'cancel' },
            ]
        );
    };

    return (
        <View style={styles.container}>
            <StatusBar barStyle="dark-content" backgroundColor="#FFF" />

            <View style={styles.mapContainer}>
                <MapDashboard
                    markers={mapMarkers}
                    userLocation={hasCoords ? { latitude: Number(farmLat), longitude: Number(farmLng) } : null}
                    fullScreen={true}
                    role="leader"
                />
            </View>

            <View style={styles.footer}>
                <View style={styles.jobBrief}>
                    <View style={styles.workIcon}>
                        <MaterialIcons name="agriculture" size={32} color={colors.primary} />
                    </View>
                    <View>
                        <Text style={styles.jobType}>{job?.workType || 'Harvesting'}</Text>
                        <Text style={styles.farmerName}>
                            {job?.farmer?.name || job?.farmerName || 'Farmer'}
                        </Text>
                        {job?.farmAddress ? (
                            <Text style={styles.farmAddress}>{job.farmAddress}</Text>
                        ) : null}
                    </View>
                </View>

                <TouchableOpacity
                    style={styles.callButton}
                    onPress={handleCall}
                >
                    <MaterialIcons name="call" size={32} color="#FFF" />
                    <Text style={styles.callButtonText}>CALL FARMER</Text>
                </TouchableOpacity>

                <TouchableOpacity
                    style={styles.arriveAlert}
                    onPress={handleArrival}
                >
                    <Text style={styles.arriveAlertText}>I'VE ARRIVED (QR CHECK-IN)</Text>
                </TouchableOpacity>
            </View>

            <TouchableOpacity style={styles.emergency} onPress={handleEmergency}>
                <MaterialIcons name="warning" size={24} color="#FFF" />
            </TouchableOpacity>
        </View>
    );
};

const styles = StyleSheet.create({
    container: { flex: 1, backgroundColor: '#F3F4F6' },
    mapContainer: { flex: 1 },
    footer: { padding: 24, backgroundColor: '#FFF', borderTopLeftRadius: 30, borderTopRightRadius: 30, elevation: 12 },
    jobBrief: { flexDirection: 'row', alignItems: 'center', gap: 16, marginBottom: 24 },
    workIcon: { width: 56, height: 56, borderRadius: 28, backgroundColor: `${colors.primary}1A`, justifyContent: 'center', alignItems: 'center' },
    jobType: { fontSize: 18, fontWeight: 'bold', color: '#111827' },
    farmerName: { fontSize: 14, color: '#6B7280' },
    farmAddress: { fontSize: 12, color: '#9CA3AF', marginTop: 2 },
    callButton: { height: 70, backgroundColor: colors.primary, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12, elevation: 4 },
    callButtonText: { color: '#FFF', fontSize: 18, fontWeight: '900' },
    arriveAlert: { marginTop: 16, padding: 12, alignItems: 'center' },
    arriveAlertText: { color: colors.primary, fontWeight: 'bold' },
    emergency: { position: 'absolute', top: 60, right: 20, width: 48, height: 48, borderRadius: 24, backgroundColor: '#EF4444', justifyContent: 'center', alignItems: 'center', elevation: 4 }
});

export default GroupCallScreen;
