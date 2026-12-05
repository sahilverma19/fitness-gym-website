const session = requireAuth('member');
let currentMember = null;

(async function initMemberPage() {
  if (!session) return;

  startLiveClock('liveClock', () => {
    renderMemberDashboard();
  });

  try {
    const members = await dbGetAll('members');
    currentMember = members.find(m => m.id === session.memberId);
    if (!currentMember) {
      logout();
      return;
    }

    await renderMemberDashboard();
    if (window.lucide) {
      lucide.createIcons();
    }
  } catch (err) {
    console.error('Member page init error:', err);
  }
})();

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
  const btnIn = document.getElementById('btnCheckIn');
  const btnOut = document.getElementById('btnCheckOut');

  if (!todayRecord) {
    document.getElementById('mTodayIn').textContent = '--:--';
    document.getElementById('mTodayOut').textContent = '--:--';
    document.getElementById('mTodayDuration').textContent = 'Not Checked In';
    btnIn.disabled = false;
    btnOut.disabled = true;
  } else {
    document.getElementById('mTodayIn').textContent = todayRecord.inTime;
    document.getElementById('mTodayOut').textContent = todayRecord.outTime || 'In Gym...';
    document.getElementById('mTodayDuration').textContent = todayRecord.outTime
      ? calcDuration(todayRecord.inTimestamp, todayRecord.outTimestamp)
      : 'Active Session';
    btnIn.disabled = true;
    btnOut.disabled = Boolean(todayRecord.outTime);
  }

  const activeInGymLogs = attendanceLogs.filter(a => a.date === today && !a.outTime);
  document.getElementById('liveFloorCountBadge').textContent = `${activeInGymLogs.length} Still in Gym`;

  const liveGrid = document.getElementById('liveGymMembersGrid');
  if (activeInGymLogs.length === 0) {
    liveGrid.innerHTML = `<p class="text-xs text-slate-500 col-span-full py-2">Abhi gym floor par koi checked-in member nahi hai.</p>`;
  } else {
    liveGrid.innerHTML = activeInGymLogs.map(log => {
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
        </div>
      `;
    }).join('');
  }

  const myLogs = attendanceLogs
    .filter(a => a.memberId === currentMember.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const tbody = document.getElementById('memberHistoryTable');
  if (myLogs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Abhi tak koi attendance record nahi hai.</td></tr>`;
    return;
  }

  tbody.innerHTML = myLogs.map(log => `
    <tr class="hover:bg-slate-800/40">
      <td class="px-6 py-3.5 font-medium text-white">${log.date}</td>
      <td class="px-6 py-3.5 text-emerald-400 font-mono">${log.inTime}</td>
      <td class="px-6 py-3.5 text-amber-400 font-mono">${log.outTime || '--:--'}</td>
      <td class="px-6 py-3.5 text-slate-300">${calcDuration(log.inTimestamp, log.outTimestamp)}</td>
      <td class="px-6 py-3.5">
        ${log.outTime
          ? '<span class="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-1 rounded-full">Completed</span>'
          : '<span class="text-xs bg-amber-500/10 text-amber-400 border border-amber-500/20 px-2.5 py-1 rounded-full">Still in Gym</span>'}
      </td>
    </tr>
  `).join('');
}

async function markInTime() {
  const today = getTodayISO();
  const attendanceLogs = await dbGetAll('attendance');
  if (attendanceLogs.some(a => a.memberId === currentMember.id && a.date === today)) return;

  const now = new Date();
  const timeStr = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  await dbPut('attendance', {
    id: 'ATT' + Date.now(),
    memberId: currentMember.id,
    memberName: currentMember.name,
    date: today,
    inTime: timeStr,
    outTime: '',
    inTimestamp: now.getTime(),
    outTimestamp: null
  });

  await renderMemberDashboard();
}

async function markOutTime() {
  const today = getTodayISO();
  const attendanceLogs = await dbGetAll('attendance');
  const record = attendanceLogs.find(a => a.memberId === currentMember.id && a.date === today);
  if (!record || record.outTime) return;

  const now = new Date();
  record.outTime = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  record.outTimestamp = now.getTime();

  await dbPut('attendance', record);
  await renderMemberDashboard();
}