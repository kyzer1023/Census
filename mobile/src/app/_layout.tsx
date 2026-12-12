import { Inter_400Regular, Inter_500Medium, Inter_600SemiBold } from '@expo-google-fonts/inter';
import { SpaceGrotesk_600SemiBold } from '@expo-google-fonts/space-grotesk';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { T } from '../components/ui';
import { DEMO } from '../data/api';
import { WatchlistProvider } from '../state/watchlist';
import { ThemeProvider, useTheme } from '../theme/ThemeProvider';

export default function RootLayout() {
  const [loaded, error] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
  });

  // Fall back to system fonts rather than blocking the app if fonts fail to load.
  if (!loaded && !error) return null;

  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <WatchlistProvider>
          <AppStack />
        </WatchlistProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

function AppStack() {
  const { colors, scheme } = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 760, alignSelf: 'center' }}>
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        {DEMO ? (
          <T variant="caption" weight="semibold" color={colors.accentText}
            style={{ textAlign: 'center', paddingVertical: 6, backgroundColor: colors.surface2 }}>
            Demo · Recorded sources and sample market data
          </T>
        ) : null}
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="company/[id]" />
          <Stack.Screen name="activity" />
          <Stack.Screen name="market" />
          <Stack.Screen name="settings" />
          <Stack.Screen
            name="evidence/[id]"
            options={{ presentation: 'modal', contentStyle: { backgroundColor: colors.surface } }}
          />
        </Stack>
      </View>
    </View>
  );
}
