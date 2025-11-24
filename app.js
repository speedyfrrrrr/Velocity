import { supabase } from './supabaseClient.js';
import { appState, updateState, resetRealtimeChannels } from './state.js';

const ui = {
  authPanel: document.getElementById('auth-panel'),
  chatPanel: document.getElementById('chat-panel'),
  authForm: document.getElementById('auth-form'),
  toggleAuthMode: document.getElementById('toggle-auth-mode'),
  profileCard: document.getElementById('profile-card'),
  miniDisplayName: document.getElementById('mini-display-name'),
  globalChannel: document.getElementById('global-channel'),
  friendsList: document.getElementById('friends-list'),
  groupsList: document.getElementById('group-list'),
  friendCount: document.getElementById('friend-count'),
  requestCount: document.getElementById('request-count'),
  requestsList: document.getElementById('requests-list'),
  friendRequestForm: document.getElementById('friend-request-form'),
  messageForm: document.getElementById('message-form'),
  messageList: document.getElementById('message-list'),
  channelTitle: document.getElementById('channel-title'),
  channelMeta: document.getElementById('channel-meta'),
  signOutButton: document.getElementById('sign-out'),
  groupModal: document.getElementById('group-modal'),
  openGroupModal: document.getElementById('open-group-modal'),
  cancelGroupButton: document.getElementById('cancel-group'),
  groupForm: document.getElementById('group-form'),
  settingsButton: document.getElementById('open-settings'),
  settingsModal: document.getElementById('settings-modal'),
  closeSettingsButton: document.getElementById('close-settings'),
  displayNameForm: document.getElementById('display-name-form'),
  displayNameInput: document.getElementById('display-name-input'),
  deleteConfirmInput: document.getElementById('delete-confirm-input'),
  deleteAccountButton: document.getElementById('delete-account'),
};

const AUTH_MODES = {
  SIGN_UP: 'signUp',
  SIGN_IN: 'signIn',
};

init();

async function init() {
  await hydrateSession();
  setupAuthListener();
  setupUiListeners();
  await bootstrapApp();
}

async function hydrateSession() {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error('Unable to fetch session', error);
  }
  updateState({ session: data?.session || null });
}

function setupAuthListener() {
  supabase.auth.onAuthStateChange(async (_event, session) => {
    updateState({ session });
    if (session?.user) {
      await bootstrapApp();
    } else {
      teardownAuthedView();
    }
  });
}

function setupUiListeners() {
  ui.toggleAuthMode?.addEventListener('click', () => {
    const nextMode =
      appState.authMode === AUTH_MODES.SIGN_UP ? AUTH_MODES.SIGN_IN : AUTH_MODES.SIGN_UP;
    updateState({ authMode: nextMode });
    renderAuthMode();
  });

  ui.authForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleAuthSubmit(new FormData(event.target));
  });

  ui.friendRequestForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);
    await sendFriendRequest(formData.get('displayName')?.trim());
    event.target.reset();
  });

  ui.messageForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    await handleMessageSubmit(new FormData(event.target));
  });

  ui.signOutButton?.addEventListener('click', async () => {
    await supabase.auth.signOut();
  });

  ui.openGroupModal?.addEventListener('click', () => {
    ui.groupModal?.showModal();
  });

  ui.cancelGroupButton?.addEventListener('click', () => {
    ui.groupModal?.close();
  });

  ui.groupForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const formData = new FormData(event.target);
    await createGroupChat({
      name: formData.get('groupName')?.trim(),
      friendNames: formData
        .get('friendNames')
        ?.split(',')
        .map((name) => name.trim())
        .filter(Boolean),
    });
    event.target.reset();
    ui.groupModal?.close();
  });

  ui.settingsButton?.addEventListener('click', () => openSettings());
  ui.closeSettingsButton?.addEventListener('click', () => ui.settingsModal?.close());
  ui.displayNameForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const value = ui.displayNameInput?.value?.trim();
    await handleDisplayNameUpdate(value);
  });
  ui.deleteConfirmInput?.addEventListener('input', () => {
    const enabled = ui.deleteConfirmInput.value.trim().toUpperCase() === 'DELETE';
    if (ui.deleteAccountButton) ui.deleteAccountButton.disabled = !enabled;
  });
  ui.deleteAccountButton?.addEventListener('click', async () => {
    if (ui.deleteAccountButton?.disabled) return;
    await handleDeleteAccount();
  });
}

function renderAuthMode() {
  const toggleText =
    appState.authMode === AUTH_MODES.SIGN_IN ? 'Switch to Sign Up' : 'Switch to Sign In';
  const button =
    appState.authMode === AUTH_MODES.SIGN_IN ? 'Sign In' : 'Create Account';

  if (ui.toggleAuthMode) ui.toggleAuthMode.textContent = toggleText;
  const submitButton = ui.authForm?.querySelector('button[type="submit"]');
  if (submitButton) submitButton.textContent = button;

  const displayNameField = document.getElementById('auth-display-name');
  if (displayNameField) displayNameField.required = appState.authMode === AUTH_MODES.SIGN_UP;
}

async function handleAuthSubmit(formData) {
  const email = formData.get('email')?.trim();
  const password = formData.get('password')?.trim();
  const displayName = formData.get('displayName')?.trim();

  if (!email || !password) return;

  if (appState.authMode === AUTH_MODES.SIGN_UP) {
    if (!displayName) {
      alert('Display name is required for sign up.');
      return;
    }
    const { error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { display_name: displayName },
      },
    });
    if (error) {
      alert(error.message);
    }
  } else {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      alert(error.message);
    }
  }
}

async function bootstrapApp() {
  if (!appState.session?.user) {
    renderUnauthedView();
    return;
  }
  ui.authPanel?.classList.add('hidden');
  ui.chatPanel?.classList.remove('hidden');

  try {
    await Promise.all([ensureProfile(), hydratePresence(), ensureGlobalChannel()]);
    await Promise.all([loadChannels(), loadFriends(), loadFriendRequests()]);
    await subscribeToRealtime();
    renderSidebar();

    if (!appState.currentChannel && appState.channels.length) {
      selectChannel(appState.channels[0].id);
    }
  } catch (error) {
    console.error(error);
    alert('Failed to load your workspace. Check console for details.');
  }
}

function renderUnauthedView() {
  ui.authPanel?.classList.remove('hidden');
  ui.chatPanel?.classList.add('hidden');
  renderAuthMode();
}

function teardownAuthedView() {
  resetRealtimeChannels((channel) => supabase.removeChannel(channel));
  updateState({
    profile: null,
    channels: [],
    currentChannel: null,
    channelMessages: [],
    friends: [],
    requests: [],
  });
  ui.messageList.innerHTML = '';
  renderUnauthedView();
}

async function ensureProfile() {
  const user = appState.session?.user;
  if (!user) return;

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .single();

  if (error && error.code !== 'PGRST116') {
    throw error;
  }

  if (!data) {
    const displayName =
      user.user_metadata?.display_name || user.email?.split('@')[0] || 'Velocity User';
    const { data: inserted, error: insertError } = await supabase
      .from('profiles')
      .insert({
        id: user.id,
        display_name: displayName,
        avatar_color: pickAvatarColor(displayName),
        last_seen: new Date().toISOString(),
      })
      .select('*')
      .single();
    if (insertError) throw insertError;
    updateState({ profile: inserted });
  } else {
    updateState({ profile: data });
  }

  renderProfile();
}

async function hydratePresence() {
  const user = appState.session?.user;
  if (!user) return;

  await supabase
    .from('profiles')
    .update({ last_seen: new Date().toISOString() })
    .eq('id', user.id);

  // Refresh presence every 30s
  setInterval(async () => {
    await supabase
      .from('profiles')
      .update({ last_seen: new Date().toISOString() })
      .eq('id', user.id);
  }, 30000);
}

async function ensureGlobalChannel() {
  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .eq('slug', 'global')
    .single();

  if (error && error.code !== 'PGRST116') throw error;

  let channel = data;
  if (!channel) {
    const { data: created, error: createError } = await supabase
      .from('channels')
      .insert({
        name: 'Global Lobby',
        slug: 'global',
        type: 'global',
        created_by: appState.session.user.id,
        metadata: { description: 'Public space for the entire workspace.' },
      })
      .select('*')
      .single();
    if (createError) throw createError;
    channel = created;
  }

  await supabase
    .from('channel_members')
    .insert({ channel_id: channel.id, user_id: appState.session.user.id })
    .eq('channel_id', channel.id)
    .eq('user_id', appState.session.user.id)
    .select('*');
}

async function loadChannels() {
  const userId = appState.session?.user?.id;
  if (!userId) return;

  const { data, error } = await supabase
    .from('channel_members')
    .select(
      `
      channel_id,
      channels (
        id,
        name,
        slug,
        type,
        metadata,
        created_at,
        created_by
      )
    `
    )
    .eq('user_id', userId);

  if (error) throw error;

  const channels = (data || [])
    .map((entry) => entry.channels)
    .filter(Boolean)
    .sort((a, b) => (a.type === 'global' ? -1 : 0));

  updateState({ channels });
  renderSidebar();
}

async function loadFriends() {
  const userId = appState.session?.user?.id;
  if (!userId) return;

  const { data, error } = await supabase
    .from('friend_requests')
    .select(
      `
      id,
      sender_id,
      recipient_id,
      status,
      sender:profiles!friend_requests_sender_id_fkey ( id, display_name, last_seen ),
      recipient:profiles!friend_requests_recipient_id_fkey ( id, display_name, last_seen )
    `
    )
    .eq('status', 'accepted')
    .or(`sender_id.eq.${userId},recipient_id.eq.${userId}`);

  if (error) throw error;

  const friends = (data || []).map((row) => {
    const friendProfile = row.sender_id === userId ? row.recipient : row.sender;
    return {
      id: friendProfile?.id,
      display_name: friendProfile?.display_name,
      last_seen: friendProfile?.last_seen,
    };
  });

  updateState({ friends });
  renderFriends();
}

async function loadFriendRequests() {
  const userId = appState.session?.user?.id;
  if (!userId) return;

  const { data, error } = await supabase
    .from('friend_requests')
    .select(
      `
      id,
      sender_id,
      recipient_id,
      status,
      sender:profiles!friend_requests_sender_id_fkey ( id, display_name )
    `
    )
    .eq('recipient_id', userId)
    .eq('status', 'pending');

  if (error) throw error;

  updateState({ requests: data || [] });
  renderFriendRequests();
}

async function subscribeToRealtime() {
  resetRealtimeChannels((channel) => supabase.removeChannel(channel));
  const userId = appState.session?.user?.id;
  if (!userId) return;

  const friendChannel = supabase
    .channel('friends')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'friend_requests', filter: `recipient_id=eq.${userId}` },
      async () => {
        await Promise.all([loadFriendRequests(), loadFriends()]);
      }
    )
    .subscribe();

  const channelMembership = supabase
    .channel('channel-memberships')
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'channel_members', filter: `user_id=eq.${userId}` },
      async () => {
        await loadChannels();
      }
    )
    .subscribe();

  appState.realtimeChannels.push(friendChannel, channelMembership);
}

async function selectChannel(channelId) {
  const channel = appState.channels.find((ch) => ch.id === channelId);
  if (!channel) return;
  updateState({ currentChannel: channel });
  renderSidebar();
  renderChannelHeader(channel);
  await fetchMessages(channel.id);
  await subscribeToMessages(channel.id);
}

async function fetchMessages(channelId) {
  const { data, error } = await supabase
    .from('messages')
    .select(
      `
      id,
      content,
      inserted_at,
      sender_id,
      profiles ( id, display_name )
    `
    )
    .eq('channel_id', channelId)
    .order('inserted_at', { ascending: true });

  if (error) throw error;
  updateState({ channelMessages: data || [] });
  renderMessages();
}

async function subscribeToMessages(channelId) {
  if (appState.messageChannel) {
    supabase.removeChannel(appState.messageChannel);
  }

  const messageChannel = supabase
    .channel(`messages-${channelId}`)
    .on(
      'postgres_changes',
      {
        event: 'INSERT',
        schema: 'public',
        table: 'messages',
        filter: `channel_id=eq.${channelId}`,
      },
      (payload) => {
        updateState({
          channelMessages: [...appState.channelMessages, payload.new],
        });
        renderMessages();
      }
    )
    .subscribe();

  updateState({ messageChannel });
}

async function handleMessageSubmit(formData) {
  const content = formData.get('message')?.trim();
  if (!content || !appState.currentChannel) return;

  const { error } = await supabase.from('messages').insert({
    content,
    channel_id: appState.currentChannel.id,
    sender_id: appState.session.user.id,
  });

  if (error) {
    alert(error.message);
    return;
  }

  ui.messageForm.reset();
}

async function sendFriendRequest(displayName) {
  if (!displayName) return;
  if (displayName === appState.profile?.display_name) {
    alert('You cannot send a friend request to yourself.');
    return;
  }

  const { data: recipient, error: profileError } = await supabase
    .from('profiles')
    .select('id, display_name')
    .ilike('display_name', displayName)
    .single();

  if (profileError) {
    alert('User not found.');
    return;
  }

  const { error } = await supabase.from('friend_requests').insert({
    sender_id: appState.session.user.id,
    recipient_id: recipient.id,
    status: 'pending',
  });

  if (error) {
    alert(error.message);
  } else {
    alert(`Request sent to ${recipient.display_name}`);
  }
}

async function respondToRequest(requestId, accept = false) {
  const { error } = await supabase
    .from('friend_requests')
    .update({ status: accept ? 'accepted' : 'rejected' })
    .eq('id', requestId);

  if (error) {
    alert(error.message);
    return;
  }

  await Promise.all([loadFriendRequests(), loadFriends()]);
}

async function startDirectMessage(friend) {
  const userId = appState.session.user.id;
  const slug = `dm:${[userId, friend.id].sort().join(':')}`;

  const { data, error } = await supabase
    .from('channels')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') throw error;

  let channel = data;
  if (!channel) {
    const { data: created, error: createError } = await supabase
      .from('channels')
      .insert({
        name: `${appState.profile.display_name} ↔ ${friend.display_name}`,
        slug,
        type: 'dm',
        created_by: userId,
        metadata: {
          participants: [
            { id: userId, display_name: appState.profile.display_name },
            { id: friend.id, display_name: friend.display_name },
          ],
        },
      })
      .select('*')
      .single();
    if (createError) throw createError;
    channel = created;

    await supabase.from('channel_members').insert([
      { channel_id: channel.id, user_id: userId },
      { channel_id: channel.id, user_id: friend.id },
    ]);
  }

  await loadChannels();
  selectChannel(channel.id);
}

async function createGroupChat({ name, friendNames = [] }) {
  if (!name) {
    alert('Group name is required.');
    return;
  }
  const userId = appState.session?.user?.id;
  if (!userId) return;

  const slug = `group:${crypto.randomUUID?.() || Date.now()}`;

  let friends = [];
  if (friendNames.length) {
    const { data, error } = await supabase
      .from('profiles')
      .select('id, display_name')
      .in('display_name', friendNames);
    if (error) {
      alert('Unable to resolve friend names.');
      return;
    }
    friends = data || [];
  }

  const { data: channel, error } = await supabase
    .from('channels')
    .insert({
      name,
      slug,
      type: 'group',
      created_by: userId,
      metadata: { invited: friends.map((f) => f.id) },
    })
    .select('*')
    .single();

  if (error) {
    alert(error.message);
    return;
  }

  const memberRows = [
    { channel_id: channel.id, user_id: userId },
    ...friends.map((friend) => ({ channel_id: channel.id, user_id: friend.id })),
  ];

  await supabase.from('channel_members').insert(memberRows);
  await loadChannels();
  selectChannel(channel.id);
}

function renderProfile() {
  if (!appState.profile) {
    ui.profileCard.innerHTML = '';
    if (ui.miniDisplayName) ui.miniDisplayName.textContent = '';
    return;
  }

  const initials = getInitials(appState.profile.display_name);
  ui.profileCard.innerHTML = `
    <div class="flex items-center gap-3">
      <span class="avatar" style="background:${appState.profile.avatar_color || '#0f172a'}">
        ${initials}
      </span>
      <div>
        <p class="text-sm text-slate-400">Signed in as</p>
        <p class="text-base font-semibold">${appState.profile.display_name}</p>
      </div>
    </div>
  `;

  if (ui.miniDisplayName) ui.miniDisplayName.textContent = appState.profile.display_name;
}

function renderSidebar() {
  renderGlobalChannel();
  renderFriends();
  renderGroups();
  renderFriendRequests();
}

function renderGlobalChannel() {
  const channel = appState.channels.find((ch) => ch.type === 'global');
  if (!channel) return;

  ui.globalChannel.innerHTML = `
    <li>
      <button
        class="sidebar-item ${appState.currentChannel?.id === channel.id ? 'active' : ''}"
        data-channel="${channel.id}"
      >
        <div>
          <p class="text-sm font-semibold">🌐 Global Channel</p>
          <p class="text-xs text-slate-400 line-clamp-1">
            ${channel.metadata?.description || 'Everyone is welcome'}
          </p>
        </div>
      </button>
    </li>
  `;

  ui.globalChannel.querySelector('button')?.addEventListener('click', () => {
    selectChannel(channel.id);
  });
}

function renderFriends() {
  if (!appState.friends?.length) {
    ui.friendsList.innerHTML =
      '<li class="text-sm text-slate-500">No friends added yet.</li>';
  } else {
    ui.friendsList.innerHTML = appState.friends
      .map(
        (friend) => `
      <li>
        <button class="sidebar-item ${isFriendChannelActive(friend.id) ? 'active' : ''}" data-friend="${friend.id}">
          <div class="flex items-center gap-3">
            ${renderStatusDot(friend)}
            <div>
              <p class="text-sm font-semibold">${friend.display_name}</p>
              <p class="text-[11px] text-slate-400">${presenceLabel(friend)}</p>
            </div>
          </div>
        </button>
      </li>
    `
      )
      .join('');
  }

  ui.friendCount.textContent = `${appState.friends.length}`;

  ui.friendsList.querySelectorAll('[data-friend]').forEach((node) => {
    node.addEventListener('click', () => {
      const friend = appState.friends.find((f) => f.id === node.dataset.friend);
      if (!friend) return;
      const dmChannel = getDmChannelForFriend(friend.id);
      if (dmChannel) {
        selectChannel(dmChannel.id);
      } else {
        startDirectMessage(friend);
      }
    });
  });
}

function renderGroups() {
  const groups = appState.channels.filter((ch) => ch.type === 'group');
  if (!groups.length) {
    ui.groupsList.innerHTML =
      '<li class="text-sm text-slate-500">No group chats yet.</li>';
  } else {
    ui.groupsList.innerHTML = groups
      .map(
        (group) => `
      <li>
        <button
          class="sidebar-item ${appState.currentChannel?.id === group.id ? 'active' : ''}"
          data-channel="${group.id}"
        >
          <div>
            <p class="text-sm font-semibold">${group.name}</p>
            <p class="text-[11px] text-slate-400">${group.metadata?.topic || 'Group chat'}</p>
          </div>
        </button>
      </li>
    `
      )
      .join('');
  }

  ui.groupsList.querySelectorAll('[data-channel]').forEach((node) =>
    node.addEventListener('click', () => selectChannel(node.dataset.channel))
  );
}

function renderFriendRequests() {
  if (!appState.requests?.length) {
    ui.requestsList.innerHTML =
      '<li class="text-sm text-slate-500">No pending requests.</li>';
  } else {
    ui.requestsList.innerHTML = appState.requests
      .map(
        (req) => `
      <li class="rounded-xl border border-slate-800 p-3 text-sm">
        <p class="font-semibold">${req.sender?.display_name || 'Unknown'}</p>
        <div class="mt-2 flex gap-2">
          <button
            data-request="${req.id}"
            data-action="accept"
            class="flex-1 rounded-xl bg-emerald-500/20 px-3 py-1 text-emerald-300"
          >
            Accept
          </button>
          <button
            data-request="${req.id}"
            data-action="reject"
            class="flex-1 rounded-xl bg-red-500/20 px-3 py-1 text-red-300"
          >
            Reject
          </button>
        </div>
      </li>
    `
      )
      .join('');
  }

  ui.requestCount.textContent = `${appState.requests.length}`;

  ui.requestsList.querySelectorAll('[data-request]').forEach((node) => {
    node.addEventListener('click', () =>
      respondToRequest(node.dataset.request, node.dataset.action === 'accept')
    );
  });
}

function renderChannelHeader(channel) {
  if (!channel) return;
  ui.channelTitle.textContent = channel.name;
  let meta = 'Channel';
  if (channel.type === 'global') meta = 'Everyone online';
  if (channel.type === 'dm') meta = 'Direct Message';
  if (channel.type === 'group') meta = 'Group conversation';
  ui.channelMeta.textContent = meta;
}

function renderMessages() {
  if (!appState.channelMessages?.length) {
    ui.messageList.innerHTML =
      '<p class="text-center text-sm text-slate-500">No messages yet.</p>';
    return;
  }

  ui.messageList.innerHTML = appState.channelMessages
    .map((message) => {
      const author = message.profiles?.display_name || 'User';
      const timestamp = new Date(message.inserted_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      });
      const isOwn = message.sender_id === appState.session?.user?.id;
      return `
      <article class="${isOwn ? 'ml-auto text-right' : 'mr-auto text-left'} max-w-2xl">
        <p class="text-xs uppercase tracking-widest text-slate-500">${author}</p>
        <div class="mt-2 rounded-2xl px-4 py-2 ${
          isOwn ? 'bg-emerald-500/20 text-emerald-100' : 'bg-slate-800/70'
        }">
          <p class="text-sm">${message.content}</p>
          <p class="mt-2 text-xs text-slate-400">${timestamp}</p>
        </div>
      </article>
    `;
    })
    .join('');

  ui.messageList.scrollTop = ui.messageList.scrollHeight;
}

function openSettings() {
  if (!ui.settingsModal) return;
  if (ui.displayNameInput && appState.profile?.display_name) {
    ui.displayNameInput.value = appState.profile.display_name;
  }
  if (ui.deleteConfirmInput) {
    ui.deleteConfirmInput.value = '';
  }
  if (ui.deleteAccountButton) {
    ui.deleteAccountButton.disabled = true;
  }
  ui.settingsModal.showModal();
}

async function handleDisplayNameUpdate(newName) {
  if (!newName) return;
  if (appState.profile?.display_name === newName) {
    alert('That is already your display name.');
    return;
  }

  const { data, error } = await supabase
    .from('profiles')
    .update({ display_name: newName })
    .eq('id', appState.profile.id)
    .select('*')
    .single();

  if (error) {
    alert(error.message);
    return;
  }

  const { error: authError } = await supabase.auth.updateUser({
    data: { display_name: newName },
  });
  if (authError) {
    alert(authError.message);
    return;
  }

  updateState({ profile: data });
  renderProfile();
  await Promise.all([loadFriends(), loadChannels()]);
  alert('Display name updated.');
}

async function handleDeleteAccount() {
  const confirmation = ui.deleteConfirmInput?.value?.trim().toUpperCase();
  if (confirmation !== 'DELETE') return;

  const { error } = await supabase.rpc('delete_account_data');
  if (error) {
    alert(error.message || 'Unable to delete account data.');
    return;
  }

  alert('Account data removed. Please contact an admin if you need the login removed completely.');
  ui.settingsModal?.close();
  await supabase.auth.signOut();
}

function renderStatusDot(friend) {
  const online = isOnline(friend.last_seen);
  const color = online ? 'bg-emerald-400' : 'bg-slate-600';
  return `<span class="h-2.5 w-2.5 rounded-full ${color}"></span>`;
}

function presenceLabel(friend) {
  if (isOnline(friend.last_seen)) return 'Online';
  if (!friend.last_seen) return 'Offline';
  return `Last seen ${new Date(friend.last_seen).toLocaleTimeString()}`;
}

function isOnline(lastSeen) {
  if (!lastSeen) return false;
  const diff = Date.now() - new Date(lastSeen).getTime();
  return diff < 1000 * 60 * 2; // 2 minutes
}

function getDmChannelForFriend(friendId) {
  return appState.channels.find(
    (channel) =>
      channel.type === 'dm' &&
      Array.isArray(channel.metadata?.participants) &&
      channel.metadata.participants.some((participant) => participant.id === friendId)
  );
}

function isFriendChannelActive(friendId) {
  const dmChannel = getDmChannelForFriend(friendId);
  if (!dmChannel) return false;
  return appState.currentChannel?.id === dmChannel.id;
}

function pickAvatarColor(seed) {
  const palette = ['#14b8a6', '#0ea5e9', '#f97316', '#a855f7', '#f43f5e'];
  const index = Math.abs(hashCode(seed)) % palette.length;
  return palette[index];
}

function getInitials(name = '') {
  return name
    .split(' ')
    .map((n) => n[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

function hashCode(input = '') {
  let hash = 0;
  for (let i = 0; i < input.length; i++) {
    hash = (hash << 5) - hash + input.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

