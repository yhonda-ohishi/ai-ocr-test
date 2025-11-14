// AI OCR Processor - Frontend Application

class App {
  constructor() {
    this.apiBase = '/api';
    this.userId = null;
    this.accessToken = null;
    this.currentView = 'login';
    this.pickerApiLoaded = false;
    this.textCache = new Map(); // Cache for fetched text content
    this.deferredInstallPrompt = null; // PWA install prompt
    this.init();
  }

  async init() {
    // Register service worker
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.register('/sw.js');
        console.log('Service Worker registered:', registration);

        // Listen for updates
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing;
          console.log('Service Worker update found');

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              // New service worker is installed but waiting to activate
              // Show a notification to the user
              this.showUpdateNotification();
            }
          });
        });

        // Check for updates periodically (every 60 seconds)
        setInterval(() => {
          registration.update();
        }, 60000);
      } catch (error) {
        console.error('Service Worker registration failed:', error);
      }
    }

    // Setup PWA install prompt
    this.setupPWAInstall();

    // Listen for messages from Service Worker to play sounds
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        console.log('[App] Received message from SW:', event.data);
        if (event.data && event.data.type === 'PLAY_NOTIFICATION_SOUND') {
          console.log('[App] Playing notification sound');
          this.playNotificationSound();
        }
      });
    }

    // Setup event listeners
    this.setupNavigation();
    this.setupForms();

    // Check if user is logged in
    await this.checkAuth();

    // Load Gemini models
    await this.loadModels();
  }

  setupPWAInstall() {
    // Capture the install prompt event
    window.addEventListener('beforeinstallprompt', (e) => {
      console.log('PWA install prompt available');
      // Prevent the mini-infobar from appearing
      e.preventDefault();
      // Save the event so it can be triggered later
      this.deferredInstallPrompt = e;
      // Show install button
      this.showInstallButton();
    });

    // Check if already installed
    window.addEventListener('appinstalled', () => {
      console.log('PWA installed successfully');
      this.deferredInstallPrompt = null;
      this.hideInstallButton();
    });
  }

  showInstallButton() {
    const installBtn = document.createElement('button');
    installBtn.id = 'pwa-install-btn';
    installBtn.textContent = 'アプリをインストール';
    installBtn.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      background: #4285f4;
      color: white;
      border: none;
      padding: 12px 24px;
      border-radius: 24px;
      font-size: 14px;
      font-weight: bold;
      cursor: pointer;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      z-index: 9999;
      transition: transform 0.2s;
    `;
    installBtn.onmouseover = () => installBtn.style.transform = 'scale(1.05)';
    installBtn.onmouseout = () => installBtn.style.transform = 'scale(1)';
    installBtn.onclick = () => this.installPWA();
    document.body.appendChild(installBtn);
  }

  hideInstallButton() {
    const installBtn = document.getElementById('pwa-install-btn');
    if (installBtn) {
      installBtn.remove();
    }
  }

  async installPWA() {
    if (!this.deferredInstallPrompt) {
      return;
    }

    // Show the install prompt
    this.deferredInstallPrompt.prompt();

    // Wait for the user's response
    const { outcome } = await this.deferredInstallPrompt.userChoice;
    console.log(`PWA install outcome: ${outcome}`);

    // Clear the saved prompt
    this.deferredInstallPrompt = null;
    this.hideInstallButton();
  }

  showUpdateNotification() {
    // Check if notification already exists
    if (document.getElementById('update-notification')) {
      return;
    }

    const notification = document.createElement('div');
    notification.id = 'update-notification';
    notification.style.cssText = `
      position: fixed;
      top: 20px;
      right: 20px;
      background: #4CAF50;
      color: white;
      padding: 16px 24px;
      border-radius: 8px;
      box-shadow: 0 4px 6px rgba(0,0,0,0.1);
      z-index: 10000;
      display: flex;
      align-items: center;
      gap: 12px;
    `;
    notification.innerHTML = `
      <span>新しいバージョンが利用可能です</span>
      <button style="
        background: white;
        color: #4CAF50;
        border: none;
        padding: 6px 12px;
        border-radius: 4px;
        cursor: pointer;
        font-weight: bold;
      " onclick="location.reload()">更新</button>
      <button style="
        background: transparent;
        color: white;
        border: 1px solid white;
        padding: 6px 12px;
        border-radius: 4px;
        cursor: pointer;
      " onclick="this.parentElement.remove()">後で</button>
    `;
    document.body.appendChild(notification);
  }

  setupNavigation() {
    const navButtons = document.querySelectorAll('.nav button');
    navButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const view = button.getAttribute('data-view');
        this.switchView(view);
      });
    });
  }

  switchView(viewName) {
    // Update nav buttons
    document.querySelectorAll('.nav button').forEach((btn) => {
      btn.classList.remove('active');
      if (btn.getAttribute('data-view') === viewName) {
        btn.classList.add('active');
      }
    });

    // Update views
    document.querySelectorAll('.view').forEach((view) => {
      view.classList.remove('active');
    });
    document.getElementById(`${viewName}-view`).classList.add('active');

    this.currentView = viewName;

    // Load data for the view
    if (viewName === 'jobs') {
      this.loadJobs();
    } else if (viewName === 'notifications') {
      this.checkNotificationStatus();
    }
  }

  setupForms() {
    // Login button
    document.getElementById('loginBtn').addEventListener('click', () => {
      this.login();
    });

    // Create job form
    document.getElementById('createJobForm').addEventListener('submit', (e) => {
      e.preventDefault();
      this.createJob();
    });

    // Load logs button
    document.getElementById('loadLogsBtn').addEventListener('click', () => {
      this.loadLogs();
    });

    // Picker button
    document.getElementById('pickFolderBtn').addEventListener('click', () => {
      this.openPicker('folderId');
    });

    // Notification buttons
    document.getElementById('enableNotificationsBtn').addEventListener('click', () => {
      this.enableNotifications();
    });

    document.getElementById('testNotificationBtn').addEventListener('click', () => {
      this.sendTestNotification();
    });

    // Load saved folder on page load
    this.loadSavedFolder();

    // Load saved config on page load
    this.loadSavedConfig();

    // Save config on input change
    ['promptInput', 'temperatureInput', 'maxTokensInput', 'topPInput', 'topKInput'].forEach((id) => {
      const element = document.getElementById(id);
      if (element) {
        element.addEventListener('change', () => this.saveConfig());
        element.addEventListener('input', () => this.saveConfig());
      }
    });
  }

  loadSavedFolder() {
    const savedFolderId = localStorage.getItem('folderId');
    const savedFolderName = localStorage.getItem('folderName');

    if (savedFolderId && savedFolderName) {
      document.getElementById('folderId').value = savedFolderId;
      document.getElementById('folderName').textContent = `選択中: ${savedFolderName}`;
    }
  }

  loadSavedConfig() {
    const savedConfig = localStorage.getItem('geminiConfig');
    if (savedConfig) {
      try {
        const config = JSON.parse(savedConfig);
        if (config.prompt) document.getElementById('promptInput').value = config.prompt;
        if (config.temperature !== undefined) document.getElementById('temperatureInput').value = config.temperature;
        if (config.maxOutputTokens) document.getElementById('maxTokensInput').value = config.maxOutputTokens;
        if (config.topP !== undefined) document.getElementById('topPInput').value = config.topP;
        if (config.topK) document.getElementById('topKInput').value = config.topK;
      } catch (error) {
        console.error('Failed to load saved config:', error);
      }
    }
  }

  saveConfig() {
    const config = {};
    const prompt = document.getElementById('promptInput').value.trim();
    const temperature = parseFloat(document.getElementById('temperatureInput').value);
    const maxTokens = parseInt(document.getElementById('maxTokensInput').value);
    const topP = parseFloat(document.getElementById('topPInput').value);
    const topK = parseInt(document.getElementById('topKInput').value);

    if (prompt) config.prompt = prompt;
    if (!isNaN(temperature)) config.temperature = temperature;
    if (!isNaN(maxTokens)) config.maxOutputTokens = maxTokens;
    if (!isNaN(topP)) config.topP = topP;
    if (!isNaN(topK)) config.topK = topK;

    localStorage.setItem('geminiConfig', JSON.stringify(config));
  }

  async checkAuth() {
    // Try to get user info from local storage (userId only)
    const storedUserId = localStorage.getItem('userId');

    if (storedUserId) {
      // Verify session is still valid by checking with server
      try {
        const response = await fetch(`${this.apiBase}/auth/me`, {
          credentials: 'include',
        });
        if (response.ok) {
          this.userId = storedUserId;
          this.onAuthSuccess();
          return;
        } else {
          // Session expired, clear localStorage
          localStorage.removeItem('userId');
        }
      } catch (error) {
        console.error('Failed to verify session:', error);
        localStorage.removeItem('userId');
      }
    }

    // Check if callback from OAuth
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('userId')) {
      this.userId = urlParams.get('userId');
      localStorage.setItem('userId', this.userId);

      // Clean up URL
      window.history.replaceState({}, document.title, '/');
      this.onAuthSuccess();
    }
  }

  async login() {
    window.location.href = `${this.apiBase}/auth/google`;
  }

  async logout() {
    // Call logout endpoint to clear server-side session
    try {
      await fetch(`${this.apiBase}/auth/logout`, {
        method: 'POST',
        credentials: 'include',
      });
    } catch (error) {
      console.error('Failed to logout:', error);
    }

    // Clear local storage
    localStorage.removeItem('userId');
    this.userId = null;
    this.accessToken = null;

    // Reset UI
    document.querySelectorAll('.nav button').forEach((btn) => {
      btn.disabled = true;
    });
    document.querySelector('.nav button[data-view="login"]').disabled = false;

    const userInfo = document.getElementById('userInfo');
    userInfo.classList.add('hidden');

    this.switchView('login');
  }

  async onAuthSuccess() {
    // Enable navigation buttons
    document.querySelectorAll('.nav button').forEach((btn) => {
      btn.disabled = false;
    });

    // Show user info with logout button
    const userInfo = document.getElementById('userInfo');
    userInfo.innerHTML = `
      <span>ログイン済み (ID: ${this.userId})</span>
      <button class="btn-logout" onclick="window.app.logout()">ログアウト</button>
    `;
    userInfo.classList.remove('hidden');

    // Switch to jobs view
    this.switchView('jobs');

    // Load Google Picker API
    await this.loadPickerApi();

    // Request push notification permission
    this.requestNotificationPermission();
  }

  async loadPickerApi() {
    return new Promise((resolve) => {
      gapi.load('picker', () => {
        this.pickerApiLoaded = true;
        console.log('Google Picker API loaded');
        resolve();
      });
    });
  }

  async openPicker(targetInputId) {
    if (!this.pickerApiLoaded) {
      alert('Google Picker APIがまだ読み込まれていません');
      return;
    }

    try {
      // Get access token from server
      const tokenResponse = await fetch(`${this.apiBase}/drive/access-token`, {
        credentials: 'include',
      });

      if (!tokenResponse.ok) {
        throw new Error('Failed to get access token');
      }

      const { accessToken } = await tokenResponse.json();

      // Get client ID from server
      const configResponse = await fetch(`${this.apiBase}/drive/config`);
      const { clientId } = await configResponse.json();

      // Create and show picker
      const view = new google.picker.DocsView(google.picker.ViewId.FOLDERS)
        .setSelectFolderEnabled(true)
        .setIncludeFolders(true);

      const picker = new google.picker.PickerBuilder()
        .setOAuthToken(accessToken)
        .setCallback(async (data) => {
          if (data.action === google.picker.Action.PICKED) {
            const folderId = data.docs[0].id;
            const folderName = data.docs[0].name;
            document.getElementById(targetInputId).value = folderId;
            document.getElementById('folderName').textContent = `選択中: ${folderName}`;

            // Save to localStorage
            localStorage.setItem('folderId', folderId);
            localStorage.setItem('folderName', folderName);
          }
        })
        .addView(view)
        .setTitle('フォルダを選択')
        .build();

      picker.setVisible(true);
    } catch (error) {
      console.error('Failed to open picker:', error);
      alert('フォルダ選択に失敗しました。再度ログインしてください。');
    }
  }

  async requestNotificationPermission() {
    if (!('Notification' in window)) {
      console.log('Notifications not supported');
      return;
    }

    if (Notification.permission === 'granted') {
      await this.subscribeToPush();
      return;
    }

    if (Notification.permission !== 'denied') {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        await this.subscribeToPush();
      }
    }
  }

  async subscribeToPush() {
    try {
      const registration = await navigator.serviceWorker.ready;

      // Get VAPID public key
      const vapidResponse = await fetch(`${this.apiBase}/push/vapid-public-key`);
      const { publicKey } = await vapidResponse.json();

      // Check for existing subscription
      const existingSubscription = await registration.pushManager.getSubscription();
      if (existingSubscription) {
        console.log('Unsubscribing from old subscription');
        await existingSubscription.unsubscribe();
      }

      // Subscribe to push with new key
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: this.urlBase64ToUint8Array(publicKey),
      });

      // Send subscription to server
      await fetch(`${this.apiBase}/push/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.userId,
          subscription: subscription.toJSON(),
        }),
      });

      console.log('Push subscription successful');
    } catch (error) {
      console.error('Push subscription failed:', error);
    }
  }

  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
    const base64 = (base64String + padding).replace(/\-/g, '+').replace(/_/g, '/');

    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }

  async loadModels() {
    try {
      const response = await fetch(`${this.apiBase}/gemini/models`);
      const { models } = await response.json();

      const select = document.getElementById('modelSelect');
      select.innerHTML = '<option value="">デフォルト (gemini-2.5-pro)</option>';

      models.forEach((model) => {
        const option = document.createElement('option');
        option.value = model.name;
        option.textContent = `${model.displayName} - ${model.description}`;
        select.appendChild(option);
      });
    } catch (error) {
      console.error('Failed to load models:', error);
    }
  }

  async createJob() {
    const statusDiv = document.getElementById('createStatus');
    statusDiv.innerHTML = '<div class="loader"></div>';

    try {
      const model = document.getElementById('modelSelect').value;
      const folderId = document.getElementById('folderId').value;

      // Build config from form
      const config = {};
      const prompt = document.getElementById('promptInput').value.trim();
      const temperature = parseFloat(document.getElementById('temperatureInput').value);
      const maxTokens = parseInt(document.getElementById('maxTokensInput').value);
      const topP = parseFloat(document.getElementById('topPInput').value);
      const topK = parseInt(document.getElementById('topKInput').value);

      if (prompt) config.prompt = prompt;
      if (!isNaN(temperature)) config.temperature = temperature;
      if (!isNaN(maxTokens)) config.maxOutputTokens = maxTokens;
      if (!isNaN(topP)) config.topP = topP;
      if (!isNaN(topK)) config.topK = topK;

      // Get files from folder
      const filesResponse = await fetch(
        `${this.apiBase}/drive/files?folderId=${folderId}`,
        {
          credentials: 'include',
        }
      );

      if (!filesResponse.ok) {
        throw new Error('Failed to get files from folder');
      }

      const { files } = await filesResponse.json();
      const driveFileIds = files.map((f) => f.id);

      if (driveFileIds.length === 0) {
        throw new Error('フォルダ内にファイルが見つかりませんでした');
      }

      // Create job
      const createResponse = await fetch(`${this.apiBase}/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.userId,
          driveFileIds,
          folderId,
          model: model || undefined,
          config: Object.keys(config).length > 0 ? config : undefined,
        }),
      });

      const { jobId } = await createResponse.json();

      // Start processing
      const processResponse = await fetch(`${this.apiBase}/process/start/${jobId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.userId,
          folderId,
        }),
      });

      if (processResponse.ok) {
        statusDiv.innerHTML = `
          <div class="status success">
            ジョブを作成しました！ジョブID: ${jobId}<br>
            処理が開始されました。進捗は通知で確認できます。<br>
            処理ファイル数: ${driveFileIds.length}
          </div>
        `;

        // Reset form
        document.getElementById('createJobForm').reset();
        document.getElementById('folderName').textContent = '';

        // Switch to jobs view after 2 seconds
        setTimeout(() => {
          this.switchView('jobs');
        }, 2000);
      } else {
        const errorData = await processResponse.json();
        throw new Error(errorData.message || errorData.error || 'Failed to start processing');
      }
    } catch (error) {
      statusDiv.innerHTML = `
        <div class="status error">
          エラー: ${error.message}
        </div>
      `;
    }
  }

  async loadJobs() {
    const statusDiv = document.getElementById('jobsStatus');
    const listDiv = document.getElementById('jobsList');

    statusDiv.innerHTML = '<div class="loader"></div>';
    listDiv.innerHTML = '';

    try {
      const response = await fetch(`${this.apiBase}/jobs?userId=${this.userId}`);
      const { jobs } = await response.json();

      statusDiv.innerHTML = '';

      if (jobs.length === 0) {
        listDiv.innerHTML = '<p>ジョブがありません</p>';
        return;
      }

      jobs.forEach((job) => {
        const item = document.createElement('li');
        item.className = 'job-item';

        const progress = (job.progress.processed / job.progress.total) * 100;
        const canCancel = job.status === 'pending' || job.status === 'processing';

        // Format statistics
        const stats = job.statistics || {};
        const totalTokens = stats.totalTokens || 0;
        const totalDuration = stats.totalDuration || 0;
        const avgTime = stats.averageTimePerFile || 0;

        const durationSeconds = (totalDuration / 1000).toFixed(1);
        const avgTimeSeconds = (avgTime / 1000).toFixed(1);

        // Format config info
        let configInfo = '';
        if (job.config) {
          const configParts = [];
          if (job.config.temperature !== undefined) configParts.push(`Temp: ${job.config.temperature}`);
          if (job.config.maxOutputTokens) configParts.push(`MaxTokens: ${job.config.maxOutputTokens}`);
          if (configParts.length > 0) {
            configInfo = `<div><strong>設定:</strong> ${configParts.join(', ')}</div>`;
          }
        }

        item.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center;">
            <div>
              <strong>Job ID:</strong> ${job.id}
              <span class="job-status ${job.status}">${job.status}</span>
            </div>
            ${canCancel ? `<button class="btn btn-danger btn-small" onclick="window.app.cancelJob('${job.id}')">キャンセル</button>` : ''}
          </div>
          <div>
            <strong>ファイル数:</strong> ${job.files.length}
            <strong>モデル:</strong> ${job.model || 'デフォルト'}
          </div>
          ${configInfo}
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${progress}%"></div>
          </div>
          <div>
            <strong>進捗:</strong> ${job.progress.processed} / ${job.progress.total}
            ${job.progress.current ? `(現在: ${job.progress.current})` : ''}
          </div>
          ${totalTokens > 0 ? `
          <div>
            <strong>トークン数:</strong> ${totalTokens.toLocaleString()}
            <small>(入力: ${(stats.totalInputTokens || 0).toLocaleString()}, 出力: ${(stats.totalOutputTokens || 0).toLocaleString()})</small>
          </div>
          ` : ''}
          ${totalDuration > 0 ? `
          <div>
            <strong>処理時間:</strong> ${durationSeconds}秒
            <small>(平均: ${avgTimeSeconds}秒/ファイル)</small>
          </div>
          ` : ''}
          <div><strong>作成日時:</strong> ${new Date(job.createdAt).toLocaleString('ja-JP')}</div>
          ${job.results && job.results.length > 0 ? `
          <div style="margin-top: 10px;">
            <strong>結果ファイル:</strong>
            ${job.results.map((result, idx) => {
              if (result.status === 'success' && result.outputFileId) {
                return `<span class="result-file" data-file-id="${result.outputFileId}" data-file-name="${result.fileName}">📄 ${result.fileName}</span>`;
              }
              return '';
            }).join('')}
          </div>
          ` : ''}
        `;

        listDiv.appendChild(item);
      });

      // Setup hover tooltips for result files
      this.setupResultFileHovers();

      // Auto-refresh if there are processing jobs
      const hasProcessing = jobs.some((job) => job.status === 'processing');
      if (hasProcessing) {
        setTimeout(() => {
          if (this.currentView === 'jobs') {
            this.loadJobs();
          }
        }, 5000);
      }
    } catch (error) {
      statusDiv.innerHTML = `
        <div class="status error">
          エラー: ${error.message}
        </div>
      `;
    }
  }

  async cancelJob(jobId) {
    if (!confirm('このジョブをキャンセルしますか？')) {
      return;
    }

    try {
      const response = await fetch(`${this.apiBase}/jobs/${jobId}/cancel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: this.userId }),
      });

      if (response.ok) {
        alert('ジョブをキャンセルしました');
        this.loadJobs(); // Reload jobs list
      } else {
        const errorData = await response.json();
        alert(`キャンセル失敗: ${errorData.error}`);
      }
    } catch (error) {
      alert(`エラー: ${error.message}`);
    }
  }

  async loadLogs() {
    const statusDiv = document.getElementById('logsStatus');
    const listDiv = document.getElementById('logsList');
    const level = document.getElementById('logLevel').value;

    statusDiv.innerHTML = '<div class="loader"></div>';
    listDiv.innerHTML = '';

    try {
      let url = `${this.apiBase}/logs?userId=${this.userId}&limit=50`;
      if (level) {
        url += `&level=${level}`;
      }

      const response = await fetch(url);
      const { logs } = await response.json();

      statusDiv.innerHTML = '';

      if (logs.length === 0) {
        listDiv.innerHTML = '<p>ログがありません</p>';
        return;
      }

      const logsHtml = logs
        .map((log) => {
          const metadata = log.metadata ? JSON.stringify(log.metadata, null, 2) : '';
          return `
          <div class="status ${log.level}" style="margin-bottom: 10px;">
            <strong>[${log.level.toUpperCase()}]</strong> ${log.message}<br>
            <small>${new Date(log.createdAt).toLocaleString('ja-JP')}</small>
            ${log.jobId ? `<br><small>Job ID: ${log.jobId}</small>` : ''}
            ${metadata ? `<br><pre style="margin-top: 5px; font-size: 12px;">${metadata}</pre>` : ''}
          </div>
        `;
        })
        .join('');

      listDiv.innerHTML = logsHtml;
    } catch (error) {
      statusDiv.innerHTML = `
        <div class="status error">
          エラー: ${error.message}
        </div>
      `;
    }
  }

  setupResultFileHovers() {
    const modal = document.getElementById('textModal');
    const modalTitle = document.getElementById('modalTitle');
    const modalBody = document.getElementById('modalBody');
    const modalClose = document.getElementById('modalClose');
    const resultFiles = document.querySelectorAll('.result-file');

    // Close modal on close button click
    modalClose.addEventListener('click', () => {
      modal.classList.remove('visible');
    });

    // Close modal on overlay click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.classList.remove('visible');
      }
    });

    // Close modal on Escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && modal.classList.contains('visible')) {
        modal.classList.remove('visible');
      }
    });

    resultFiles.forEach((element) => {
      element.addEventListener('click', async (e) => {
        e.preventDefault();
        const fileId = element.getAttribute('data-file-id');
        const fileName = element.getAttribute('data-file-name');

        // Show modal with loading state
        modalTitle.textContent = fileName;
        modalBody.innerHTML = '<div class="modal-loading">読み込み中...</div>';
        modal.classList.add('visible');

        // Fetch text content
        try {
          let content;
          if (this.textCache.has(fileId)) {
            content = this.textCache.get(fileId);
          } else {
            const response = await fetch(
              `${this.apiBase}/drive/files/${fileId}/content`,
              { credentials: 'include' }
            );
            if (!response.ok) {
              throw new Error('Failed to fetch file content');
            }
            const data = await response.json();
            content = data.content;
            this.textCache.set(fileId, content);
          }

          // Show content (no truncation for modal)
          modalBody.innerHTML = `<div class="modal-content">${content}</div>`;
        } catch (error) {
          modalBody.innerHTML = `<div class="modal-error">読み込み失敗: ${error.message}</div>`;
        }
      });
    });
  }

  // ========== Notification Methods ==========

  async checkNotificationStatus() {
    const statusDiv = document.getElementById('notificationStatus');
    const enableBtn = document.getElementById('enableNotificationsBtn');
    const testBtn = document.getElementById('testNotificationBtn');

    if (!('Notification' in window)) {
      statusDiv.className = 'status error';
      statusDiv.textContent = 'このブラウザは通知をサポートしていません';
      enableBtn.disabled = true;
      testBtn.disabled = true;
      return;
    }

    if (!('serviceWorker' in navigator)) {
      statusDiv.className = 'status error';
      statusDiv.textContent = 'Service Workerがサポートされていません';
      enableBtn.disabled = true;
      testBtn.disabled = true;
      return;
    }

    const permission = Notification.permission;
    if (permission === 'granted') {
      statusDiv.className = 'status success';
      statusDiv.textContent = '通知が有効です。ジョブの開始・完了時に通知を受け取ります。';
      enableBtn.textContent = '通知は有効です';
      enableBtn.disabled = true;
      testBtn.disabled = false;
    } else if (permission === 'denied') {
      statusDiv.className = 'status error';
      statusDiv.textContent = '通知が拒否されています。ブラウザの設定から許可してください。';
      enableBtn.disabled = true;
      testBtn.disabled = true;
    } else {
      statusDiv.className = 'status warning';
      statusDiv.textContent = '通知を有効にして、ジョブの状態をリアルタイムで受け取りましょう。';
      enableBtn.disabled = false;
      testBtn.disabled = true;
    }
  }

  async enableNotifications() {
    const statusDiv = document.getElementById('notificationStatus');
    const enableBtn = document.getElementById('enableNotificationsBtn');
    const testBtn = document.getElementById('testNotificationBtn');

    try {
      // Request notification permission
      const permission = await Notification.requestPermission();

      if (permission === 'granted') {
        statusDiv.className = 'status info';
        statusDiv.textContent = 'Push通知を登録中...';

        // Get VAPID public key
        const vapidResponse = await fetch(`${this.apiBase}/push/vapid-public-key`, {
          credentials: 'include'
        });
        if (!vapidResponse.ok) {
          throw new Error('VAPID公開鍵の取得に失敗しました');
        }
        const { publicKey } = await vapidResponse.json();

        // Register push subscription
        const registration = await navigator.serviceWorker.ready;

        // Check for existing subscription and unsubscribe
        const existingSubscription = await registration.pushManager.getSubscription();
        if (existingSubscription) {
          console.log('Unsubscribing from old subscription');
          await existingSubscription.unsubscribe();
        }

        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: this.urlBase64ToUint8Array(publicKey)
        });

        // Send subscription to server
        const subscribeResponse = await fetch(`${this.apiBase}/push/subscribe`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            userId: this.userId,
            subscription: subscription.toJSON()
          })
        });

        if (!subscribeResponse.ok) {
          throw new Error('サーバーへの登録に失敗しました');
        }

        statusDiv.className = 'status success';
        statusDiv.textContent = '通知が有効になりました！ジョブの開始・完了時に通知を受け取ります。';
        enableBtn.textContent = '通知は有効です';
        enableBtn.disabled = true;
        testBtn.disabled = false;
      } else {
        statusDiv.className = 'status error';
        statusDiv.textContent = '通知が拒否されました';
      }
    } catch (error) {
      console.error('Failed to enable notifications:', error);
      statusDiv.className = 'status error';
      statusDiv.textContent = `通知の有効化に失敗しました: ${error.message}`;
    }
  }

  async sendTestNotification() {
    const statusDiv = document.getElementById('notificationStatus');
    const testBtn = document.getElementById('testNotificationBtn');

    try {
      testBtn.disabled = true;
      statusDiv.className = 'status info';
      statusDiv.textContent = 'サーバーからテスト通知を送信中...';

      // Send test push notification from server
      const response = await fetch(`${this.apiBase}/push/test`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          userId: this.userId,
          title: 'AI OCR Processor',
          message: 'これはサーバーから送信されたテスト通知です。通知音が3秒ごとに鳴り続けます。'
        })
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'テスト通知の送信に失敗しました');
      }

      statusDiv.className = 'status success';
      statusDiv.textContent = 'テスト通知を送信しました！数秒後に通知が表示され、音が3秒ごとに鳴り続けます。';
    } catch (error) {
      console.error('Failed to send test notification:', error);
      statusDiv.className = 'status error';
      statusDiv.textContent = `テスト通知の送信に失敗しました: ${error.message}`;
    } finally {
      setTimeout(() => {
        testBtn.disabled = false;
      }, 2000);
    }
  }

  playNotificationSound() {
    try {
      console.log('[App] playNotificationSound() called');
      // Create a simple notification beep using Web Audio API
      const audioContext = new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gainNode = audioContext.createGain();

      oscillator.connect(gainNode);
      gainNode.connect(audioContext.destination);

      oscillator.frequency.value = 800; // 800Hz tone
      oscillator.type = 'sine';

      gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);

      oscillator.start(audioContext.currentTime);
      oscillator.stop(audioContext.currentTime + 0.5);
      console.log('[App] Sound played successfully');
    } catch (error) {
      console.error('Failed to play notification sound:', error);
    }
  }

  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - base64String.length % 4) % 4);
    const base64 = (base64String + padding)
      .replace(/\-/g, '+')
      .replace(/_/g, '/');
    const rawData = window.atob(base64);
    const outputArray = new Uint8Array(rawData.length);
    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i);
    }
    return outputArray;
  }
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.app = new App();
  });
} else {
  window.app = new App();
}

// Debug helpers - accessible from browser console
window.testSound = () => {
  console.log('[Console] Testing notification sound...');
  if (window.app) {
    window.app.playNotificationSound();
  } else {
    console.error('[Console] App not initialized yet');
  }
};

window.testSoundLoop = (count = 5, interval = 3000) => {
  console.log(`[Console] Testing sound loop: ${count} times, ${interval}ms interval`);
  let played = 0;
  const play = () => {
    if (played >= count) {
      console.log('[Console] Sound loop completed');
      return;
    }
    console.log(`[Console] Playing sound ${played + 1}/${count}`);
    window.testSound();
    played++;
    setTimeout(play, interval);
  };
  play();
};

console.log('[App] Debug helpers loaded. Use testSound() or testSoundLoop() in console.');
