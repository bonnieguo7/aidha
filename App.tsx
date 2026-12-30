import { Ionicons } from "@expo/vector-icons";
import { createNavigationContainerRef, DefaultTheme, NavigationContainer } from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { ActivityIndicator, AppState, StyleSheet, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AccomplishmentsProvider } from "./src/lib/AccomplishmentsContext";
import { AuthProvider, useAuth } from "./src/lib/AuthContext";
import { syncArrivals } from "./src/lib/arrivals";
import { syncFence } from "./src/lib/departureFence";
import SkyScreen from "./src/components/SkyScreen";
import { SkyProvider, useSky } from "./src/lib/SkyContext";
import { palettes } from "./src/lib/theme";
import { useNudgeTaps } from "./src/lib/useNudgeTaps";
import ArchiveScreen from "./src/screens/ArchiveScreen";
import AuthScreen from "./src/screens/AuthScreen";
import CompletedTasksScreen from "./src/screens/CompletedTasksScreen";
import DayScheduleScreen from "./src/screens/DayScheduleScreen";
import CalendarEventScreen from "./src/screens/CalendarEventScreen";
import EditTaskScreen from "./src/screens/EditTaskScreen";
import HabitDetailScreen from "./src/screens/HabitDetailScreen";
import HabitsScreen from "./src/screens/HabitsScreen";
import NewHabitScreen from "./src/screens/NewHabitScreen";
import NewTaskScreen from "./src/screens/NewTaskScreen";
import WelcomeScreen from "./src/screens/WelcomeScreen";
import HabitTimerSweep from "./src/components/HabitTimerSweep";
import { markWelcomed, needsWelcome } from "./src/lib/welcome";
import ProfileScreen from "./src/screens/ProfileScreen";
import PassportScreen from "./src/screens/PassportScreen";
import TaskListScreen from "./src/screens/TaskListScreen";
import TodayScreen from "./src/screens/TodayScreen";
import type { TasksStackParamList } from "./src/navigation/types";

// Without this, expo-notifications' default behavior suppresses the alert
// banner for a notification that fires while the app is in the foreground -
// every "leaving by" and "due" reminder still gets scheduled correctly, it
// just silently doesn't show anything if you happen to have the app open
// when it fires. Set once, at module scope, before anything renders.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

const TAB_ICONS: Record<string, keyof typeof Ionicons.glyphMap> = {
  Today: "home-outline",
  Tasks: "calendar-outline",
  "New Task": "add-circle-outline",
  Habits: "flame-outline",
  Profile: "person-outline",
};

// Headers take the top of the sky, so they run straight into the screen below.
function useScreenOptions() {
  const { sky } = useSky();
  return {
    headerStyle: { backgroundColor: sky.top },
    headerTintColor: sky.ink,
    headerShadowVisible: false,
    // Seen for a moment while one screen slides over another.
    contentStyle: { backgroundColor: sky.mid },
  };
}

// The tab bar takes the colour of the clouds that reach down to it.
function useTabScreenOptions() {
  const { sky } = useSky();
  const header = useScreenOptions();
  return ({ route }: { route: { name: string } }) => ({
    ...header,
    sceneStyle: { backgroundColor: sky.mid },
    tabBarActiveTintColor: sky.tabActive,
    tabBarInactiveTintColor: sky.tabInactive,
    tabBarStyle: { backgroundColor: sky.cloud, borderTopWidth: 0 },
    tabBarIcon: ({ color, size }: { color: string; size: number }) => (
      <Ionicons name={TAB_ICONS[route.name] ?? "ellipse-outline"} size={size} color={color} />
    ),
  });
}

const Tab = createBottomTabNavigator();
const TodayStack = createNativeStackNavigator<TasksStackParamList>();
const TaskListStack = createNativeStackNavigator<TasksStackParamList>();

function TodayStackNavigator() {
  const screenOptions = useScreenOptions();
  return (
    <TodayStack.Navigator screenOptions={screenOptions}>
      {/* TodayScreen renders its own header (avatar, name, calendar and profile buttons), so the
          native stack header is turned off just for this one screen. The title is what the
          Back button says on the screens it opens. */}
      <TodayStack.Screen name="TodayList" component={TodayScreen} options={{ title: "Today", headerShown: false }} />
      <TodayStack.Screen name="Passport" component={PassportScreen} />
      <TodayStack.Screen name="DaySchedule" component={DayScheduleScreen} options={{ title: "Day View" }} />
      <TodayStack.Screen name="EditTask" component={EditTaskScreen} />
      <TodayStack.Screen name="CalendarEvent" component={CalendarEventScreen} options={{ title: "Event" }} />
    </TodayStack.Navigator>
  );
}

function TaskListStackNavigator() {
  const screenOptions = useScreenOptions();
  return (
    <TaskListStack.Navigator screenOptions={screenOptions}>
      <TaskListStack.Screen name="TaskList" component={TaskListScreen} options={{ title: "Schedule" }} />
      <TaskListStack.Screen name="DaySchedule" component={DayScheduleScreen} options={{ title: "Day View" }} />
      <TaskListStack.Screen name="EditTask" component={EditTaskScreen} />
      <TaskListStack.Screen name="CalendarEvent" component={CalendarEventScreen} options={{ title: "Event" }} />
    </TaskListStack.Navigator>
  );
}

const HabitsStack = createNativeStackNavigator<TasksStackParamList>();

function HabitsStackNavigator() {
  const screenOptions = useScreenOptions();
  return (
    <HabitsStack.Navigator screenOptions={screenOptions}>
      <HabitsStack.Screen name="HabitsHome" component={HabitsScreen} options={{ title: "Habits" }} />
      <HabitsStack.Screen name="NewHabit" component={NewHabitScreen} options={{ title: "New habit" }} />
      <HabitsStack.Screen name="HabitDetail" component={HabitDetailScreen} />
    </HabitsStack.Navigator>
  );
}

const ProfileStack = createNativeStackNavigator<TasksStackParamList>();

function ProfileStackNavigator() {
  const screenOptions = useScreenOptions();
  return (
    <ProfileStack.Navigator screenOptions={screenOptions}>
      <ProfileStack.Screen name="ProfileHome" component={ProfileScreen} options={{ title: "Profile" }} />
      {/* The lists behind the completed counts, and what they open. */}
      <ProfileStack.Screen
        name="CompletedTasks"
        component={CompletedTasksScreen}
        options={({ route }) => ({ title: route.params.title })}
      />
      <ProfileStack.Screen name="Passport" component={PassportScreen} />
      <ProfileStack.Screen name="Archive" component={ArchiveScreen} />
      <ProfileStack.Screen name="EditTask" component={EditTaskScreen} />
      <ProfileStack.Screen name="CalendarEvent" component={CalendarEventScreen} options={{ title: "Event" }} />
      <ProfileStack.Screen name="HabitDetail" component={HabitDetailScreen} />
    </ProfileStack.Navigator>
  );
}

const ChatStack = createNativeStackNavigator<TasksStackParamList>();

// The chat has its own stack, so Back from what it just saved returns to it.
function ChatStackNavigator() {
  const screenOptions = useScreenOptions();
  return (
    <ChatStack.Navigator screenOptions={screenOptions}>
      <ChatStack.Screen name="Chat" component={NewTaskScreen} options={{ title: "Ask Aidha" }} />
      <ChatStack.Screen name="EditTask" component={EditTaskScreen} />
    </ChatStack.Navigator>
  );
}

const navigationRef = createNavigationContainerRef();

function AppNavigator() {
  const { session, isLoading } = useAuth();
  const { sky, period } = useSky();
  const tabScreenOptions = useTabScreenOptions();
  const [isNavigationReady, setNavigationReady] = useState(false);
  // The account that just finished the welcome, without waiting for it to save.
  const [welcomedId, setWelcomedId] = useState<string | null>(null);

  // A tapped check-in or morning debrief opens the chat.
  useNudgeTaps(isNavigationReady && Boolean(session), (open) => {
    (navigationRef.navigate as (name: string, params: object) => void)("New Task", {
      screen: "Chat",
      params: { open, at: Date.now() },
      pop: true,
    });
  });

  const userId = session?.user.id;
  useEffect(() => {
    if (!userId) return;
    syncFence();
    syncArrivals();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") syncFence();
      // On the way out too, to pick up what was just added, finished or deleted.
      syncArrivals();
    });
    return () => subscription.remove();
  }, [userId]);

  if (isLoading) {
    return (
      <SkyScreen style={styles.centered}>
        <ActivityIndicator color={sky.ink} />
      </SkyScreen>
    );
  }

  if (!session) {
    return <AuthScreen />;
  }

  if (needsWelcome(session.user) && welcomedId !== session.user.id) {
    return (
      <WelcomeScreen
        onDone={() => {
          setWelcomedId(session.user.id);
          markWelcomed();
        }}
      />
    );
  }

  return (
    <AccomplishmentsProvider>
    <HabitTimerSweep />
    <NavigationContainer
      ref={navigationRef}
      onReady={() => setNavigationReady(true)}
      // `dark` also turns the system's own header glass dark.
      theme={{
        ...DefaultTheme,
        dark: sky.isDark,
        colors: { ...DefaultTheme.colors, primary: palettes[period].accent, background: sky.mid, card: sky.top, text: sky.ink },
      }}
    >
      <Tab.Navigator initialRouteName="Today" screenOptions={tabScreenOptions}>
        <Tab.Screen name="Today" component={TodayStackNavigator} options={{ headerShown: false }} />
        {/* Holds tasks and events; the route keeps its old name. */}
        <Tab.Screen name="Tasks" component={TaskListStackNavigator} options={{ headerShown: false, tabBarLabel: "Schedule" }} />
        {/* Leaving the tab closes the edit page, so it always comes back to the chat. */}
        <Tab.Screen
          name="New Task"
          component={ChatStackNavigator}
          options={{ tabBarLabel: "New", headerShown: false, popToTopOnBlur: true }}
        />
        <Tab.Screen name="Habits" component={HabitsStackNavigator} options={{ headerShown: false }} />
        <Tab.Screen name="Profile" component={ProfileStackNavigator} options={{ headerShown: false }} />
      </Tab.Navigator>
    </NavigationContainer>
    </AccomplishmentsProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <SkyProvider>
          <AppNavigator />
        </SkyProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: "center",
    justifyContent: "center",
  },
});
