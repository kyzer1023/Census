import { ScrollView, StyleSheet, Text, View } from 'react-native';

export default function HomeScreen() {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <View style={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>
          Corporate crypto holdings
        </Text>
        <Text style={styles.description}>
          See what public companies hold and what changes in their crypto holdings mean for shareholders.
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    backgroundColor: '#F8FAF9',
    paddingHorizontal: 24,
    paddingTop: 40,
    paddingBottom: 24,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 560,
    width: '100%',
    gap: 12,
  },
  heading: {
    color: '#152822',
    fontSize: 32,
    fontWeight: '700',
  },
  description: {
    color: '#374B43',
    fontSize: 17,
    lineHeight: 26,
  },
});
