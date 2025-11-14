// AI OCR Processor - Frontend Application

class App {
  constructor() {
    this.apiBase = '/api';
    this.userId = null;
    this.currentView = 'login';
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
          console.log('Service Worker update found');
        });
      } catch (error) {
        console.error('Service Worker registration failed:', error);
      }
    }

    // Setup event listeners
    this.setupNavigation();
    this.setupForms();

    // Check if user is logged in
    await this.checkAuth();

    // Load Gemini models
    await this.loadModels();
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
  }

  async checkAuth() {
    // Try to get user info from session storage
    const storedUserId = sessionStorage.getItem('userId');
    if (storedUserId) {
      this.userId = storedUserId;
      this.onAuthSuccess();
      return;
    }

    // Check if callback from OAuth
    const urlParams = new URLSearchParams(window.location.search);
    if (urlParams.has('userId')) {
      this.userId = urlParams.get('userId');
      sessionStorage.setItem('userId', this.userId);
      // Clean up URL
      window.history.replaceState({}, document.title, '/');
      this.onAuthSuccess();
    }
  }

  async login() {
    window.location.href = `${this.apiBase}/auth/google`;
  }

  onAuthSuccess() {
    // Enable navigation buttons
    document.querySelectorAll('.nav button').forEach((btn) => {
      btn.disabled = false;
    });

    // Show user info
    const userInfo = document.getElementById('userInfo');
    userInfo.innerHTML = `<span>ログイン済み (ID: ${this.userId})</span>`;
    userInfo.classList.remove('hidden');

    // Switch to jobs view
    this.switchView('jobs');

    // Request push notification permission
    this.requestNotificationPermission();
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

      // Subscribe to push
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
      select.innerHTML = '<option value="">デフォルト (gemini-2.0-flash-exp)</option>';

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
      const fileIdsInput = document.getElementById('fileIds').value;
      const driveFileIds = fileIdsInput.split(',').map((id) => id.trim());

      // Create job
      const createResponse = await fetch(`${this.apiBase}/jobs`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: this.userId,
          driveFileIds,
          folderId,
          model: model || undefined,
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
            処理が開始されました。進捗は通知で確認できます。
          </div>
        `;

        // Reset form
        document.getElementById('createJobForm').reset();

        // Switch to jobs view after 2 seconds
        setTimeout(() => {
          this.switchView('jobs');
        }, 2000);
      } else {
        throw new Error('Failed to start processing');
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

        item.innerHTML = `
          <div>
            <strong>Job ID:</strong> ${job.id}
            <span class="job-status ${job.status}">${job.status}</span>
          </div>
          <div>
            <strong>ファイル数:</strong> ${job.files.length}
            <strong>モデル:</strong> ${job.model || 'デフォルト'}
          </div>
          <div class="progress-bar">
            <div class="progress-fill" style="width: ${progress}%"></div>
          </div>
          <div>
            <strong>進捗:</strong> ${job.progress.processed} / ${job.progress.total}
            ${job.progress.current ? `(現在: ${job.progress.current})` : ''}
          </div>
          <div><strong>作成日時:</strong> ${new Date(job.createdAt).toLocaleString('ja-JP')}</div>
        `;

        listDiv.appendChild(item);
      });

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
}

// Initialize app when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    new App();
  });
} else {
  new App();
}
