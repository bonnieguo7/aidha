import { registerRootComponent } from 'expo';

// Here rather than in a screen: iOS can start the app in the background, with no
// screens, to run the task these handle.
import './src/lib/departureFence';
import './src/lib/arrivals';
import { listenForLeaveAction } from './src/lib/leaveAction';
import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
listenForLeaveAction();
registerRootComponent(App);
