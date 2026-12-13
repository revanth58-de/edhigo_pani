// WorkCategoriesScreen - Redesigned to match Home Screen card style
import React, { useRef, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ScrollView,
  Image,
  Animated,
  Dimensions,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { colors } from '../../theme/colors';
import TopBar from '../../components/TopBar';
import GlassCard from '../../components/GlassCard';

const { width } = Dimensions.get('window');

const ALL_WORK_CATEGORIES = [
  { id: 'harvesting', name: 'Harvesting', image: require('../../../assets/work_types/harvesting.jpg') },
  { id: 'sowing', name: 'Sowing', image: require('../../../assets/work_types/planting_saplings.jpg') },
  { id: 'irrigation', name: 'Irrigation', image: require('../../../assets/work_types/irrigation.jpg') },
  { id: 'tractor', name: 'Tractor Driving', image: require('../../../assets/work_types/land_prep.jpg') },
  { id: 'drone', name: 'Drone Service', image: require('../../../assets/work_types/drone.jpg') },
  { id: 'drivers', name: 'Drivers/Operators', image: require('../../../assets/work_types/harvester.jpg') },
  { id: 'masonry', name: 'Mason / Bricklayer', image: require('../../../assets/work_types/const_masonry.jpg') },
  { id: 'carpentry', name: 'Carpenter / Formwork', image: require('../../../assets/work_types/const_carpentry.jpg') },
  { id: 'plumbing', name: 'Plumber / Piping', image: require('../../../assets/work_types/const_plumbing.jpg') },
  { id: 'electrical', name: 'Electrician / Wiring', image: require('../../../assets/work_types/const_electrical.jpg') },
  { id: 'welding', name: 'Welder / Fabrication', image: require('../../../assets/work_types/const_welding.jpg') },
  { id: 'painting', name: 'Painter / Surface Coating', image: require('../../../assets/work_types/const_painting.jpg') },
  { id: 'earthwork', name: 'Earthwork & Excavation', image: require('../../../assets/work_types/pit_digging.jpg') },
  { id: 'concrete', name: 'Concrete & Formwork', image: require('../../../assets/work_types/const_concrete.jpg') },
  { id: 'scaffolding', name: 'Scaffolding & Support', image: require('../../../assets/work_types/const_scaffolding.jpg') },
  { id: 'machinery_operator', name: 'Heavy Machinery (JCB/Crane)', image: require('../../../assets/work_types/heavy_machinery.jpg') },
  { id: 'pruning', name: 'Pruning', image: require('../../../assets/work_types/pruning.jpg') },
  { id: 'fertilizing', name: 'Fertilizing', image: require('../../../assets/work_types/fertilizer.jpg') },
  { id: 'spraying', name: 'Pesticide Spray', image: require('../../../assets/work_types/spraying.jpg') },
  { id: 'cleaning', name: 'Site & Field Cleaning', image: require('../../../assets/work_types/weeding.jpg') },
];

const WorkTypeCard = ({ workType, onPress, index }) => {
  const animatedValue = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.spring(animatedValue, {
      toValue: 1,
      tension: 20,
      friction: 7,
      delay: index * 50,
      useNativeDriver: true,
    }).start();
  }, []);

  const animatedStyle = {
    opacity: animatedValue,
    transform: [{ translateY: animatedValue.interpolate({ inputRange: [0, 1], outputRange: [30, 0] }) }],
  };

  return (
    <Animated.View style={[styles.cardWrapper, animatedStyle]}>
      <TouchableOpacity activeOpacity={0.9} onPress={() => onPress(workType)}>
        <GlassCard intensity={40} style={styles.glassCard}>
          <View style={styles.imageBox}>
            <Image
              source={typeof workType.image === 'string' ? { uri: workType.image } : workType.image}
              style={styles.image}
            />
            <LinearGradient colors={['transparent', 'rgba(0,0,0,0.6)']} style={styles.overlay} />
          </View>
          <View style={styles.content}>
            <Text style={styles.name} numberOfLines={1}>{workType.name}</Text>
            <View style={styles.footer}>
              <View style={styles.dot} />
              <Text style={styles.subText}>Find Specialists</Text>
            </View>
          </View>
        </GlassCard>
      </TouchableOpacity>
    </Animated.View>
  );
};

const WorkCategoriesScreen = ({ navigation }) => {
  const handleSelect = (category) => {
    navigation.navigate('LiveMapDiscovery', { workType: category });
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor="#FFFFFF" />
      <TopBar title="All Work Categories" showBack navigation={navigation} />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.grid}>
          {ALL_WORK_CATEGORIES.map((cat, index) => (
            <WorkTypeCard 
              key={cat.id} 
              workType={cat} 
              index={index} 
              onPress={handleSelect} 
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F9FAFB' },
  scrollContent: { padding: 18, paddingBottom: 40 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  cardWrapper: {
    width: '48%',
    marginBottom: 16,
  },
  glassCard: {
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    elevation: 3,
  },
  imageBox: {
    width: '100%',
    height: 120,
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  overlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 60,
  },
  content: {
    padding: 12,
  },
  name: {
    fontSize: 17,
    fontWeight: '800',
    color: '#1E293B',
    marginBottom: 4,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.primary,
  },
  subText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
});

export default WorkCategoriesScreen;
