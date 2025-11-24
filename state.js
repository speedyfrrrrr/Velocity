export const appState = {
  session: null,
  profile: null,
  channels: [],
  currentChannel: null,
  channelMessages: [],
  friends: [],
  requests: [],
  realtimeChannels: [],
  messageChannel: null,
  loading: false,
  authMode: 'signUp',
};

export function updateState(partial) {
  Object.assign(appState, partial);
}

export function resetRealtimeChannels(removeFn) {
  appState.realtimeChannels.forEach((channel) => {
    try {
      removeFn(channel);
    } catch (err) {
      console.error('Failed to remove realtime channel', err);
    }
  });
  appState.realtimeChannels = [];

  if (appState.messageChannel) {
    try {
      removeFn(appState.messageChannel);
    } catch (err) {
      console.error('Failed to remove message channel', err);
    }
    appState.messageChannel = null;
  }
}

