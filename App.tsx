import React, { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import * as NavigationBar from 'expo-navigation-bar';
import { StatusBar } from 'expo-status-bar';
import { VideoFeedProvider } from './src/context/VideoFeedContext';
import { CollectionsProvider } from './src/context/CollectionsContext';
import { SplashIntro } from './src/components/SplashIntro';
import { HomeScreen } from './src/screens/HomeScreen';
import { ReelsScreen } from './src/screens/ReelsScreen';
import { CollectionsScreen } from './src/screens/CollectionsScreen';
import { CollectionDetailScreen } from './src/screens/CollectionDetailScreen';
import { DuplicateDetectorScreen } from './src/screens/DuplicateDetectorScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { COLORS } from './src/theme/colors';
import type { RootStackParamList } from './src/types/video';

// Keep native splash visible until our custom animated intro mounts
void SplashScreen.preventAutoHideAsync().catch(() => {});

const Stack = createNativeStackNavigator<RootStackParamList>();

const ReelFlowDarkTheme = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.bg,
    card: COLORS.bg,
    text: COLORS.textPrimary,
    border: COLORS.border,
    primary: COLORS.violetBright,
  },
};

export default function App() {
  const [showIntro, setShowIntro] = useState(true);

  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(COLORS.bg).catch(() => {});
    if (Platform.OS === 'android') {
      try {
        NavigationBar.setStyle('light');
      } catch {
        // Ignore if not supported on older Android versions
      }
    }
  }, []);

  const handleIntroComplete = useCallback(() => {
    setShowIntro(false);
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <VideoFeedProvider>
          <CollectionsProvider>
            <View style={styles.root}>
              <StatusBar style="light" />
              <NavigationContainer theme={ReelFlowDarkTheme}>
                <Stack.Navigator
                  initialRouteName="Home"
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: COLORS.bg },
                    animation: 'fade',
                  }}
                >
                  <Stack.Screen name="Home" component={HomeScreen} />
                  <Stack.Screen
                    name="Reels"
                    component={ReelsScreen}
                    options={{
                      animation: 'fade',
                      contentStyle: { backgroundColor: COLORS.bg },
                    }}
                  />
                  <Stack.Screen
                    name="Collections"
                    component={CollectionsScreen}
                    options={{
                      animation: 'slide_from_right',
                    }}
                  />
                  <Stack.Screen
                    name="CollectionDetail"
                    component={CollectionDetailScreen}
                    options={{
                      animation: 'slide_from_right',
                    }}
                  />
                  <Stack.Screen
                    name="DuplicateDetector"
                    component={DuplicateDetectorScreen}
                    options={{
                      animation: 'slide_from_right',
                    }}
                  />
                  <Stack.Screen
                    name="Settings"
                    component={SettingsScreen}
                    options={{
                      animation: 'slide_from_right',
                    }}
                  />
                </Stack.Navigator>
              </NavigationContainer>

              {/* Played strictly once per cold app start */}
              {showIntro ? <SplashIntro onComplete={handleIntroComplete} /> : null}
            </View>
          </CollectionsProvider>
        </VideoFeedProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: COLORS.bg,
  },
});
