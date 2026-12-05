// ==================== CONFIG & CONSTANTS ====================
const ADMIN_CREDS = { id: 'admin', pass: 'admin123' };
const MAX_PHOTO_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB Max
const AUTO_CHECKOUT_MS = 3 * 60 * 60 * 1000;   // 3 Hours Auto Out
const DB_NAME = 'FitnessGymDB_Production_V1';
const DB_VERSION = 1;

// ==================== DATE & AVATAR HELPERS ====================
function getTodayISO() {
  const now = new Date();
  const offset = now.getTimezoneOffset() * 60000;
  return new Date(now - offset).toISOString().split('T')[0];
}

function addDaysISO(baseDateStr, days) {
  const d = new Date(baseDateStr);
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

function getDefaultAvatar(name = 'Member') {
  const initials = name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="120" viewBox="0 0 120 120">
    <rect width="120" height="120" fill="#0f172a"/>
    <circle cx="60" cy="60" r="56" fill="none" stroke="#10b981" stroke-width="4"/>
    <text x="50%" y="54%" dominant-baseline="middle" text-anchor="middle" fill="#10b981" font-family="Arial, sans-serif" font-size="40" font-weight="bold">${initials || 'FG'}</text>
  </svg>`;

  return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
}

// Bulletproof Photo Processor
function processPhotoFile(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      resolve('');
      return;
    }

    const fileName = (file.name || '').toLowerCase();
    const isVideoExt = /\.(mp4|mov|avi|mkv|webm|3gp)$/.test(fileName);
    if ((file.type && file.type.startsWith('video/')) || isVideoExt) {
      reject(new Error('Video file allowed nahi hai! Sirf photo (JPG, PNG, WEBP) upload karein.'));
      return;
    }

    if (file.size > MAX_PHOTO_SIZE_BYTES) {
      const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
      reject(new Error(`Photo size ${sizeMB}MB hai. Maximum 15MB tak ka photo hi allowed hai.`));
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        try {
          const maxDim = 1400;
          let width = img.width;
          let height = img.height;

          if (width > maxDim || height > maxDim) {
            if (width >= height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);

          resolve(canvas.toDataURL('image/jpeg', 0.85));
        } catch (err) {
          reject(new Error('Photo optimize karne me dikkat aayi.'));
        }
      };
      img.onerror = () => {
        reject(new Error('Invalid image file! Kripya sirf JPG, PNG ya WEBP photo chunein.'));
      };
      img.src = event.target.result;
    };
    reader.onerror = () => reject(new Error('File read nahi ho payi.'));
    reader.readAsDataURL(file);
  });
}

// ==================== INDEXEDDB DATABASE ====================
let dbInstance = null;
let dbOpenPromise = null;

function openGymDB() {
  if (dbInstance) return Promise.resolve(dbInstance);
  if (dbOpenPromise) return dbOpenPromise;

  dbOpenPromise = new Promise((resolve, reject) => {
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        dbOpenPromise = null;
        reject(new Error('Database open timeout. Page refresh karein.'));
      }
    }, 3500);

    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onblocked = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          dbOpenPromise = null;
          reject(new Error('Purana tab database block kar raha hai. Saare purane tabs band karke refresh karein.'));
        }
      };

      request.onupgradeneeded = (e) => {
        const db = e.target.result;
        if (!db.objectStoreNames.contains('members')) db.createObjectStore('members', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('attendance')) db.createObjectStore('attendance', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('gallery')) db.createObjectStore('gallery', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('equipment')) db.createObjectStore('equipment', { keyPath: 'id' });
      };

      request.onsuccess = async (e) => {
        clearTimeout(timer);
        dbInstance = e.target.result;
        try {
          await enforceAutoCheckout();
        } catch (err) {
          console.warn('Auto checkout check:', err);
        }
        if (!settled) {
          settled = true;
          resolve(dbInstance);
        }
      };

      request.onerror = (e) => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          dbOpenPromise = null;
          reject(e.target.error || new Error('IndexedDB open error'));
        }
      };
    } catch (err) {
      clearTimeout(timer);
      if (!settled) {
        settled = true;
        dbOpenPromise = null;
        reject(err);
      }
    }
  });

  return dbOpenPromise;
}

function rawGetAll(storeName) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(storeName, 'readonly');
    const store = tx.objectStore(storeName);
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

function rawPut(storeName, item) {
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.put(item);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

// ==================== AUTO CHECKOUT (3 HOURS OR MIDNIGHT) ====================
async function enforceAutoCheckout() {
  if (!dbInstance) return;
  const logs = await rawGetAll('attendance');
  const now = Date.now();
  const todayStr = getTodayISO();

  for (const log of logs) {
    if (!log.outTime && log.inTimestamp) {
      const elapsed = now - log.inTimestamp;
      const isPastMidnight = log.date !== todayStr;

      if (elapsed >= AUTO_CHECKOUT_MS || isPastMidnight) {
        const autoOutTs = log.inTimestamp + AUTO_CHECKOUT_MS;
        const autoOutDate = new Date(autoOutTs);
        log.outTimestamp = autoOutTs;
        log.outTime = autoOutDate.toLocaleTimeString('en-US', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit'
        }) + ' (Auto 3h)';
        await rawPut('attendance', log);
      }
    }
  }
}

async function dbGetAll(storeName) {
  await openGymDB();
  if (storeName === 'attendance') {
    await enforceAutoCheckout();
  }
  return rawGetAll(storeName);
}

async function dbPut(storeName, item) {
  await openGymDB();
  return rawPut(storeName, item);
}

async function dbDelete(storeName, key) {
  await openGymDB();
  return new Promise((resolve, reject) => {
    const tx = dbInstance.transaction(storeName, 'readwrite');
    const store = tx.objectStore(storeName);
    const req = store.delete(key);
    req.onsuccess = () => resolve(true);
    req.onerror = () => reject(req.error);
  });
}

// ==================== SESSION, AUTH & NAVIGATION ====================
function getSession() {
  try {
    const s = localStorage.getItem('fitness_gym_session');
    return s ? JSON.parse(s) : null;
  } catch (err) {
    return null;
  }
}

function setSession(sessionObj) {
  localStorage.setItem('fitness_gym_session', JSON.stringify(sessionObj));
}

function logout() {
  localStorage.removeItem('fitness_gym_session');
  window.location.href = 'index.html';
}

function requireAuth(expectedRole) {
  const session = getSession();
  if (!session || session.role !== expectedRole) {
    window.location.href = 'index.html';
    return null;
  }
  return session;
}

function goBackSmart() {
  if (window.history.length > 1 && document.referrer && document.referrer.includes(window.location.host)) {
    window.history.back();
  } else {
    window.location.href = 'index.html';
  }
}

// ==================== DURATION & LIVE CLOCK ====================
function calcDuration(inTs, outTs) {
  if (!inTs || !outTs) return '--';
  const diffMins = Math.max(1, Math.round((outTs - inTs) / 60000));
  const hrs = Math.floor(diffMins / 60);
  const mins = diffMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins} mins`;
}

function startLiveClock(elementId = 'liveClock', onRefreshCallback = null) {
  const el = document.getElementById(elementId);
  let lastDateStr = getTodayISO();

  const updateClockText = () => {
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleString('en-IN', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  updateClockText();

  setInterval(async () => {
    updateClockText();

    const currentDateStr = getTodayISO();
    if (currentDateStr !== lastDateStr) {
      lastDateStr = currentDateStr;
      await enforceAutoCheckout();
      if (typeof onRefreshCallback === 'function') {
        onRefreshCallback();
      }
    }
  }, 1000);

  setInterval(async () => {
    await enforceAutoCheckout();
    if (typeof onRefreshCallback === 'function') {
      onRefreshCallback();
    }
  }, 30000);
}