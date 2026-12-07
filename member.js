const session = requireAuth('member');
let currentMember = null;
let html5QrCodeInstance = null;
let isScannerRunning = false;
let scanCooldown = false;

(async function initMemberPage() {
  if (!session) return;
  startLiveClock('liveClock', () => renderMemberDashboard());
  try {
    const members = await dbGetAll('members');
    currentMember = members.find(m => m.id === session.memberId);
    if (!currentMember) { logout(); return; }
    await renderMemberDashboard();
    if (window.lucide) lucide.createIcons();
  } catch (err) { console.error(err); }
})();

function showScanBanner(message, isSuccess = true) {
  const banner = document.getElementById('scanFeedbackBanner');
  banner.textContent = message;
  banner.className = isSuccess
    ? 'text-xs sm:text-sm font-semibold px-4 py-3.5 rounded-xl border bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
    : 'text-xs sm:text-sm font-semibold px-4 py-3.5 rounded-xl border bg-rose-500/15 text-rose-300 border-rose-500/40';
  banner.classList.remove('hidden');
}

async function renderMemberDashboard() {
  if (!currentMember) return;
  const today = getTodayISO();
  const allMembers = await dbGetAll('members');
  const attendanceLogs = await dbGetAll('attendance');

  document.getElementById('mProfilePhoto').src = currentMember.photo || getDefaultAvatar(currentMember.name);
  document.getElementById('mWelcomeName').textContent = `Welcome, ${currentMember.name}`;
  document.getElementById('mDisplayId').textContent = currentMember.id;
  document.getElementById('mTodayDate').textContent = today;

  const todayRecord = attendanceLogs.find(a => a.memberId === currentMember.id && a.date === today);
  const scanBtn = document.getElementById('btnOpenScanner');
  const scanBtnText = document.getElementById('scannerBtnText');

  if (!todayRecord) {
    document.getElementById('mTodayIn').textContent = '--:--';
    document.getElementById('mTodayOut').textContent = '--:--';
    document.getElementById('mTodayDuration').textContent = 'Ready for 1st Scan';
    scanBtn.disabled = false;
    scanBtn.className = 'flex items-center justify-center gap-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold px-6 py-3.5 rounded-xl text-sm shadow-lg';
    scanBtnText.textContent = 'Scan Gym QR (Mark In-Time)';
  } else if (!todayRecord.outTime) {
    document.getElementById('mTodayIn').textContent = todayRecord.inTime;
    document.getElementById('mTodayOut').textContent = 'In Gym...';
    document.getElementById('mTodayDuration').textContent = 'Active Session';
    scanBtn.disabled = false;
    scanBtn.className = 'flex items-center justify-center gap-2.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold px-6 py-3.5 rounded-xl text-sm shadow-lg';
    scanBtnText.textContent = 'Scan Gym QR (Mark Out-Time)';
  } else {
    document.getElementById('mTodayIn').textContent = todayRecord.inTime;
    document.getElementById('mTodayOut').textContent = todayRecord.outTime;
    document.getElementById('mTodayDuration').textContent = calcDuration(todayRecord.inTimestamp, todayRecord.outTimestamp);
    scanBtn.disabled = true;
    scanBtn.className = 'flex items-center justify-center gap-2.5 bg-slate-800 opacity-60 cursor-not-allowed text-slate-300 font-bold px-6 py-3.5 rounded-xl text-sm';
    scanBtnText.textContent = 'Today Attendance Completed';
  }

  const activeInGymLogs = attendanceLogs.filter(a => a.date === today && !a.outTime);
  document.getElementById('liveFloorCountBadge').textContent = `${activeInGymLogs.length} Still in Gym`;

  const liveGrid = document.getElementById('liveGymMembersGrid');
  liveGrid.innerHTML = activeInGymLogs.length === 0
    ? `<p class="text-xs text-slate-500 col-span-full py-2">Abhi gym floor par koi checked-in member nahi hai.</p>`
    : activeInGymLogs.map(log => {
      const mInfo = allMembers.find(m => m.id === log.memberId);
      const photoSrc = (mInfo && mInfo.photo) ? mInfo.photo : getDefaultAvatar(log.memberName);
      const isMe = log.memberId === currentMember.id;
      return `
        <div class="bg-slate-950 border ${isMe ? 'border-emerald-500/60' : 'border-slate-800'} rounded-xl p-3.5 flex items-center gap-3">
          <img src="${photoSrc}" alt="${log.memberName}" class="w-12 h-12 rounded-xl object-cover border border-slate-700 shrink-0" />
          <div class="min-w-0">
            <p class="font-bold text-white text-sm truncate">${log.memberName} ${isMe ? '<span class="text-[10px] text-emerald-400">(You)</span>' : ''}</p>
            <p class="text-[11px] text-emerald-400 font-mono mt-0.5">In: ${log.inTime}</p>
            <span class="inline-block mt-1 text-[10px] bg-emerald-500/10 text-emerald-300 px-2 py-0.5 rounded-full">Still in Gym</span>
          </div>
        </div>`;
    }).join('');

  const myLogs = attendanceLogs.filter(a => a.memberId === currentMember.id).sort((a, b) => b.date.localeCompare(a.date));
  const tbody = document.getElementById('memberHistoryTable');
  tbody.innerHTML = myLogs.length === 0
    ? `<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Abhi tak koi attendance record nahi hai.</td></tr>`
    : myLogs.map(log => `
      <tr class="hover:bg-slate-800/40">
        <td class="px-6 py-3.5 font-medium text-white">${log.date}</td>
        <td class="px-6 py-3.5 text-emerald-400 font-mono">${log.inTime}</td>
        <td class="px-6 py-3.5 text-amber-400 font-mono">${log.outTime || '--:--'}</td>
        <td class="px-6 py-3.5 text-slate-300">${calcDuration(log.inTimestamp, log.outTimestamp)}</td>
        <td class="px-6 py-3.5">${log.outTime ? '<span class="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded-full">Completed</span>' : '<span class="text-xs bg-amber-500/10 text-amber-400 px-2.5 py-1 rounded-full">Still in Gym</span>'}</td>
      </tr>`).join('');
}

async function toggleQrScanner() {
  if (isScannerRunning) await stopQrScanner();
  else await startQrScanner();
}

async function startQrScanner() {
  document.getElementById('scannerContainer').classList.remove('hidden');
  if (!window.Html5Qrcode) {
    showScanBanner('Camera library load nahi hui. Neeche Gym PIN (2026) dalein.', false);
    return;
  }
  try {
    html5QrCodeInstance = new Html5Qrcode('qrReaderBox');
    isScannerRunning = true;
    await html5QrCodeInstance.start(
      { facingMode: 'environment' },
      { fps: 10, qrbox: { width: 220, height: 220 } },
      async (decodedText) => {
        if (scanCooldown) return;
        scanCooldown = true;
        await handleScannedQrCode(decodedText);
        setTimeout(() => { scanCooldown = false; }, 2000);
      },
      () => {}
    );
  } catch (err) {
    isScannerRunning = false;
    showScanBanner('Camera access nahi mila. Neeche Gym PIN (2026) dalkar attendance mark karein.', false);
  }
}

async function stopQrScanner() {
  document.getElementById('scannerContainer').classList.add('hidden');
  if (html5QrCodeInstance && isScannerRunning) {
    try { await html5QrCodeInstance.stop(); html5QrCodeInstance.clear(); } catch (e) {}
  }
  isScannerRunning = false;
}

async function handleScannedQrCode(scannedValue) {
  if ((scannedValue || '').trim() !== GYM_QR_SECRET) {
    playScanBeep(false);
    showScanBanner('Invalid QR Code! Sirf Fitness Gym ka official QR Code scan karein.', false);
    return;
  }
  await stopQrScanner();
  await toggleMemberAttendanceByScan();
}

async function submitBackupPin(e) {
  e.preventDefault();
  const pin = document.getElementById('backupPinInput').value.trim();
  if (pin !== GYM_BACKUP_PIN) {
    playScanBeep(false);
    showScanBanner('Galat Gym PIN! Sahi 4-digit PIN dalein.', false);
    return;
  }
  document.getElementById('backupPinInput').value = '';
  await stopQrScanner();
  await toggleMemberAttendanceByScan();
}

async function toggleMemberAttendanceByScan() {
  const today = getTodayISO();
  const attendanceLogs = await dbGetAll('attendance');
  const existingRecord = attendanceLogs.find(a => a.memberId === currentMember.id && a.date === today);
  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  if (!existingRecord) {
    await dbPut('attendance', {
      id: 'ATT' + Date.now(), memberId: currentMember.id, memberName: currentMember.name,
      date: today, inTime: timeStr, outTime: '', inTimestamp: now.getTime(), outTimestamp: null
    });
    playScanBeep(true);
    showScanBanner(`1st Scan Successful: IN-TIME (${timeStr}) mark ho gaya!`, true);
  } else if (!existingRecord.outTime) {
    existingRecord.outTime = timeStr;
    existingRecord.outTimestamp = now.getTime();
    await dbPut('attendance', existingRecord);
    playScanBeep(true);
    showScanBanner(`2nd Scan Successful: OUT-TIME (${timeStr}) mark ho gaya!`, true);
  } else {
    playScanBeep(false);
    showScanBanner('Aaj ki attendance pehle hi complete ho chuki hai.', false);
  }
  await renderMemberDashboard();
}