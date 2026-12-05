const session = requireAuth('admin');
let targetMemberIdForPhoto = null;

(async function initAdminPage() {
  if (!session) return;

  startLiveClock('liveClock', () => {
    renderAdminDashboard();
  });

  await renderAdminDashboard();
  lucide.createIcons();
})();

function getDaysUntilDue(dueDateStr) {
  const today = new Date(getTodayISO());
  const due = new Date(dueDateStr);
  return Math.ceil((due - today) / (1000 * 60 * 60 * 24));
}

async function renderAdminDashboard() {
  const today = getTodayISO();
  const members = await dbGetAll('members');
  const attendanceLogs = await dbGetAll('attendance');

  document.getElementById('exportDayInput').value = document.getElementById('exportDayInput').value || today;
  document.getElementById('exportMonthInput').value = document.getElementById('exportMonthInput').value || today.slice(0, 7);
  document.getElementById('adminLogDateFilter').value = document.getElementById('adminLogDateFilter').value || today;
  document.getElementById('newMemberDueDate').value = document.getElementById('newMemberDueDate').value || addDaysISO(today, 30);

  const sortedMembers = [...members].sort((a, b) => getDaysUntilDue(a.dueDate) - getDaysUntilDue(b.dueDate));
  const dueOrUpcoming = sortedMembers.filter(m => getDaysUntilDue(m.dueDate) <= 5);

  document.getElementById('statTotalMembers').textContent = members.length;
  document.getElementById('statPresentToday').textContent = attendanceLogs.filter(a => a.date === today).length;
  document.getElementById('statDueCount').textContent = dueOrUpcoming.length;
  const totalRev = members.reduce((sum, m) => sum + Number(m.feeAmount || 0), 0);
  document.getElementById('statTotalRevenue').textContent = `₹${totalRev.toLocaleString('en-IN')}`;

  const dueGrid = document.getElementById('dueAlertsGrid');
  if (dueOrUpcoming.length === 0) {
    dueGrid.innerHTML = `<p class="text-sm text-emerald-300 col-span-full">Abhi kisi member ki fees due nahi hai.</p>`;
  } else {
    dueGrid.innerHTML = dueOrUpcoming.map(m => {
      const days = getDaysUntilDue(m.dueDate);
      const badge = days < 0
        ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Overdue (${Math.abs(days)}d)</span>`
        : days === 0
          ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Due Today</span>`
          : `<span class="text-[11px] font-bold bg-amber-500 text-slate-950 px-2 py-0.5 rounded">Due in ${days}d</span>`;

      const photoSrc = m.photo || getDefaultAvatar(m.name);

      return `
        <div class="bg-slate-950/90 border border-rose-500/40 rounded-xl p-4 flex items-center justify-between gap-3">
          <div class="flex items-center gap-3 min-w-0">
            <img src="${photoSrc}" alt="${m.name}" class="w-12 h-12 rounded-xl object-cover border border-rose-500/40 shrink-0" />
            <div class="min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="font-bold text-white text-sm truncate">${m.name}</span>
                ${badge}
              </div>
              <p class="text-xs text-slate-400 mt-1">ID: <span class="font-mono text-slate-200">${m.id}</span> • <span class="text-emerald-400 font-semibold">₹${m.feeAmount}</span></p>
              <p class="text-[11px] text-rose-300 mt-0.5">Due: ${m.dueDate}</p>
            </div>
          </div>
          <button onclick="renewMemberFee('${m.id}')" class="shrink-0 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs px-3 py-2 rounded-lg transition">
            Mark Paid (+30d)
          </button>
        </div>
      `;
    }).join('');
  }

  const searchQ = (document.getElementById('memberSearchInput').value || '').toLowerCase();
  const filtered = sortedMembers.filter(m =>
    m.name.toLowerCase().includes(searchQ) || m.id.toLowerCase().includes(searchQ)
  );

  const tbody = document.getElementById('adminMembersTable');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="px-6 py-8 text-center text-slate-500">Abhi koi member add nahi kiya gaya hai. Upar form se naya member create karein.</td></tr>`;
  } else {
    tbody.innerHTML = filtered.map(m => {
      const days = getDaysUntilDue(m.dueDate);
      let statusHtml = `<span class="text-xs bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-2.5 py-1 rounded-full">Active (${days}d left)</span>`;
      let rowHighlight = 'hover:bg-slate-800/40';

      if (days < 0) {
        statusHtml = `<span class="text-xs bg-rose-500/20 text-rose-300 border border-rose-500/40 px-2.5 py-1 rounded-full font-semibold">Overdue (${Math.abs(days)}d)</span>`;
        rowHighlight = 'bg-rose-950/20 hover:bg-rose-950/30';
      } else if (days <= 5) {
        statusHtml = `<span class="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/40 px-2.5 py-1 rounded-full font-semibold">Due Soon (${days}d)</span>`;
        rowHighlight = 'bg-amber-950/15 hover:bg-amber-950/25';
      }

      const photoSrc = m.photo || getDefaultAvatar(m.name);

      return `
        <tr class="${rowHighlight}">
          <td class="px-5 py-3.5">
            <div class="flex items-center gap-3">
              <img src="${photoSrc}" alt="${m.name}" class="w-11 h-11 rounded-xl object-cover border border-slate-700 shrink-0" />
              <div>
                <p class="font-bold text-white">${m.name}</p>
                <p class="text-xs text-slate-400">${m.phone}</p>
              </div>
            </div>
          </td>
          <td class="px-5 py-3.5 font-mono text-xs">
            <span class="text-emerald-400 font-bold">${m.id}</span> / <span class="text-slate-300">${m.pass}</span>
          </td>
          <td class="px-5 py-3.5 font-semibold text-white">₹${m.feeAmount}</td>
          <td class="px-5 py-3.5 text-slate-300 font-mono text-xs">${m.dueDate}</td>
          <td class="px-5 py-3.5">${statusHtml}</td>
          <td class="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
            <button onclick="triggerMemberPhotoChange('${m.id}')" class="bg-sky-500/15 hover:bg-sky-500/25 text-sky-400 border border-sky-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold transition">
              Photo
            </button>
            <button onclick="renewMemberFee('${m.id}')" class="bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold transition">
              Renew
            </button>
            <button onclick="deleteMember('${m.id}')" class="bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold transition">
              Delete
            </button>
          </td>
        </tr>
      `;
    }).join('');
  }

  await renderAdminEquipmentList();
  await renderAdminGalleryList();
  await renderAdminAttendanceTable();
  lucide.createIcons();
}

async function renderAdminAttendanceTable() {
  const filterDate = document.getElementById('adminLogDateFilter').value || getTodayISO();
  const members = await dbGetAll('members');
  const logs = (await dbGetAll('attendance')).filter(a => a.date === filterDate);
  const tbody = document.getElementById('adminAttendanceTable');

  if (logs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Is date (${filterDate}) ka koi attendance record nahi mila.</td></tr>`;
    return;
  }

  tbody.innerHTML = logs.map(log => {
    const mInfo = members.find(m => m.id === log.memberId);
    const photoSrc = (mInfo && mInfo.photo) ? mInfo.photo : getDefaultAvatar(log.memberName);

    return `
      <tr class="hover:bg-slate-800/40">
        <td class="px-6 py-3.5 text-slate-300">${log.date}</td>
        <td class="px-6 py-3.5">
          <div class="flex items-center gap-3">
            <img src="${photoSrc}" alt="${log.memberName}" class="w-9 h-9 rounded-lg object-cover border border-slate-700" />
            <div>
              <p class="font-medium text-white">${log.memberName}</p>
              <p class="text-xs font-mono text-emerald-400">${log.memberId}</p>
            </div>
          </div>
        </td>
        <td class="px-6 py-3.5 font-mono text-emerald-400">${log.inTime}</td>
        <td class="px-6 py-3.5 font-mono text-amber-400">${log.outTime || '<span class="bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded text-xs">Still in Gym</span>'}</td>
        <td class="px-6 py-3.5 text-slate-300">${calcDuration(log.inTimestamp, log.outTimestamp)}</td>
      </tr>
    `;
  }).join('');
}

// ==================== GYM MACHINES & EQUIPMENT HANDLERS ====================
function showEquipmentStatus(msg, isSuccess) {
  const banner = document.getElementById('eqStatusBanner');
  banner.textContent = msg;
  banner.className = isSuccess
    ? 'text-xs font-semibold px-4 py-3 rounded-xl border bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
    : 'text-xs font-semibold px-4 py-3 rounded-xl border bg-rose-500/15 text-rose-300 border-rose-500/40';
  banner.classList.remove('hidden');
}

function previewEquipmentPhoto(e) {
  const file = e.target.files[0];
  const thumb = document.getElementById('eqPreviewThumb');
  const icon = document.getElementById('eqPreviewIcon');
  const label = document.getElementById('eqFileNameLabel');

  if (!file) {
    thumb.classList.add('hidden');
    icon.classList.remove('hidden');
    label.textContent = 'JPG, PNG ya WEBP photo chunein';
    return;
  }

  label.textContent = `Selected: ${file.name} (${(file.size / (1024 * 1024)).toFixed(2)} MB)`;
  const reader = new FileReader();
  reader.onload = (ev) => {
    thumb.src = ev.target.result;
    thumb.classList.remove('hidden');
    icon.classList.add('hidden');
  };
  reader.readAsDataURL(file);
}

async function addGymEquipment(e) {
  e.preventDefault();
  const btn = document.getElementById('addEqBtn');
  btn.disabled = true;
  btn.textContent = 'Saving Machine...';

  try {
    const name = document.getElementById('eqName').value.trim();
    const category = document.getElementById('eqCategory').value.trim();
    const description = document.getElementById('eqDesc').value.trim();
    const file = document.getElementById('eqPhotoInput').files[0];

    if (!file) {
      showEquipmentStatus('FAIL: Kripya pehle machine ka photo select karein.', false);
      return;
    }

    const imageData = await processPhotoFile(file);
    await dbPut('equipment', {
      id: 'EQ' + Date.now(),
      name,
      category,
      description,
      image: imageData
    });

    e.target.reset();
    document.getElementById('eqPreviewThumb').classList.add('hidden');
    document.getElementById('eqPreviewIcon').classList.remove('hidden');
    document.getElementById('eqFileNameLabel').textContent = 'JPG, PNG ya WEBP photo chunein';

    await renderAdminEquipmentList();
    showEquipmentStatus(`SUCCESS: Machine "${name}" save ho gayi hai! Ab Home Page par dikhegi.`, true);
  } catch (err) {
    showEquipmentStatus(`FAIL: ${err.message || 'Machine add karne me error aaya.'}`, false);
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Machine Save Karein';
  }
}

async function renderAdminEquipmentList() {
  const items = await dbGetAll('equipment');
  const container = document.getElementById('adminEquipmentList');
  if (items.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-500 col-span-full">Abhi koi machine add nahi ki gayi hai. Upar se machine upload karein.</p>`;
    return;
  }

  container.innerHTML = [...items].reverse().map(eq => `
    <div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
      <img src="${eq.image}" alt="${eq.name}" class="w-full h-36 object-cover" />
      <div class="p-3 flex-1 flex flex-col justify-between gap-2">
        <div>
          <span class="text-[10px] font-bold text-sky-400 uppercase">${eq.category}</span>
          <p class="font-bold text-white text-xs truncate mt-0.5">${eq.name}</p>
          <p class="text-[11px] text-slate-400 truncate">${eq.description || ''}</p>
        </div>
        <button onclick="deleteEquipmentItem('${eq.id}')" class="w-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold transition">
          Remove Machine
        </button>
      </div>
    </div>
  `).join('');
}

async function deleteEquipmentItem(id) {
  if (!confirm('Is machine ko permanently hatayein?')) return;
  await dbDelete('equipment', id);
  await renderAdminEquipmentList();
}

// ==================== MEMBER & GALLERY HANDLERS ====================
async function addNewMember(e) {
  e.preventDefault();
  const btn = document.getElementById('addMemberBtn');
  btn.disabled = true;
  btn.textContent = 'Saving...';

  try {
    const members = await dbGetAll('members');
    const id = document.getElementById('newMemberId').value.trim().toUpperCase();
    const pass = document.getElementById('newMemberPass').value.trim();
    const name = document.getElementById('newMemberName').value.trim();
    const phone = document.getElementById('newMemberPhone').value.trim();
    const feeAmount = Number(document.getElementById('newMemberFee').value);
    const dueDate = document.getElementById('newMemberDueDate').value;
    const photoFile = document.getElementById('newMemberPhoto').files[0];

    if (members.some(m => m.id.toUpperCase() === id)) {
      alert('Yeh Member ID pehle se maujood hai! Koi doosra ID chunein.');
      return;
    }

    const photoDataUrl = await processPhotoFile(photoFile);

    await dbPut('members', { id, pass, name, phone, feeAmount, dueDate, photo: photoDataUrl });
    e.target.reset();
    document.getElementById('newMemberFee').value = 1200;
    document.getElementById('newMemberDueDate').value = addDaysISO(getTodayISO(), 30);
    await renderAdminDashboard();
    alert(`Member ${name} (${id}) successfully create ho gaya!`);
  } catch (err) {
    alert(err.message || 'Member add karne me error aaya.');
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Member Create Karein';
  }
}

function triggerMemberPhotoChange(memberId) {
  targetMemberIdForPhoto = memberId;
  const input = document.getElementById('hiddenMemberPhotoInput');
  input.value = '';
  input.click();
}

async function handleMemberPhotoUpdate(e) {
  const file = e.target.files[0];
  if (!file || !targetMemberIdForPhoto) return;

  try {
    const photoDataUrl = await processPhotoFile(file);
    const members = await dbGetAll('members');
    const member = members.find(m => m.id === targetMemberIdForPhoto);
    if (member) {
      member.photo = photoDataUrl;
      await dbPut('members', member);
      await renderAdminDashboard();
      alert(`${member.name} ka photo update ho gaya!`);
    }
  } catch (err) {
    alert(err.message);
  } finally {
    targetMemberIdForPhoto = null;
  }
}

async function renewMemberFee(memberId) {
  const members = await dbGetAll('members');
  const m = members.find(item => item.id === memberId);
  if (!m) return;
  const base = getDaysUntilDue(m.dueDate) > 0 ? m.dueDate : getTodayISO();
  m.dueDate = addDaysISO(base, 30);
  await dbPut('members', m);
  await renderAdminDashboard();
}

async function deleteMember(memberId) {
  if (!confirm(`Kya aap sach me member ${memberId} ko permanently delete karna chahte hain?`)) return;
  await dbDelete('members', memberId);

  const logs = await dbGetAll('attendance');
  for (const log of logs) {
    if (log.memberId === memberId) {
      await dbDelete('attendance', log.id);
    }
  }

  await renderAdminDashboard();
}

async function addHomeGalleryPhoto(e) {
  e.preventDefault();
  const btn = document.getElementById('uploadGalleryBtn');
  btn.disabled = true;
  btn.textContent = 'Uploading...';

  try {
    const title = document.getElementById('galleryTitle').value.trim();
    const subtitle = document.getElementById('gallerySubtitle').value.trim();
    const file = document.getElementById('galleryPhotoInput').files[0];

    const imageData = await processPhotoFile(file);
    await dbPut('gallery', {
      id: 'GAL' + Date.now(),
      title,
      subtitle,
      image: imageData
    });

    e.target.reset();
    await renderAdminGalleryList();
    alert('Photo Home Page Wall of Fame me add ho gaya!');
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Home Page Me Add Karein';
  }
}

async function renderAdminGalleryList() {
  const items = await dbGetAll('gallery');
  const container = document.getElementById('adminGalleryList');
  if (items.length === 0) {
    container.innerHTML = `<p class="text-xs text-slate-500 col-span-full">Wall of Fame me abhi koi photo nahi hai. Upar se naya photo upload karein.</p>`;
    return;
  }

  container.innerHTML = [...items].reverse().map(item => `
    <div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
      <img src="${item.image}" alt="${item.title}" class="w-full h-36 object-cover" />
      <div class="p-3 flex-1 flex flex-col justify-between gap-2">
        <div>
          <p class="font-bold text-white text-xs truncate">${item.title}</p>
          <p class="text-[11px] text-slate-400 truncate">${item.subtitle || ''}</p>
        </div>
        <button onclick="deleteGalleryItem('${item.id}')" class="w-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold transition">
          Remove Photo
        </button>
      </div>
    </div>
  `).join('');
}

async function deleteGalleryItem(id) {
  if (!confirm('Is photo ko Home Page Wall of Fame se permanently hatayein?')) return;
  await dbDelete('gallery', id);
  await renderAdminGalleryList();
}

// ==================== EXCEL EXPORT (.XLSX) ====================
async function downloadDailyExcel() {
  const selectedDate = document.getElementById('exportDayInput').value;
  if (!selectedDate) {
    alert('Kripya pehle date select karein.');
    return;
  }

  const dayLogs = (await dbGetAll('attendance')).filter(a => a.date === selectedDate);
  if (dayLogs.length === 0) {
    alert(`${selectedDate} ke liye koi attendance record nahi hai.`);
    return;
  }

  const rows = dayLogs.map((log, index) => ({
    'S.No': index + 1,
    'Date': log.date,
    'Member ID': log.memberId,
    'Member Name': log.memberName,
    'In-Time': log.inTime,
    'Out-Time': log.outTime || 'Not Marked',
    'Total Duration': calcDuration(log.inTimestamp, log.outTimestamp)
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Daily_Attendance');
  XLSX.writeFile(workbook, `Fitness_Gym_Attendance_${selectedDate}.xlsx`);
}

async function downloadMonthlyExcel() {
  const selectedMonth = document.getElementById('exportMonthInput').value;
  if (!selectedMonth) {
    alert('Kripya pehle mahina (Month) select karein.');
    return;
  }

  const monthLogs = (await dbGetAll('attendance'))
    .filter(a => a.date.startsWith(selectedMonth))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (monthLogs.length === 0) {
    alert(`${selectedMonth} mahine ke liye koi attendance record nahi hai.`);
    return;
  }

  const rows = monthLogs.map((log, index) => ({
    'S.No': index + 1,
    'Date': log.date,
    'Member ID': log.memberId,
    'Member Name': log.memberName,
    'In-Time': log.inTime,
    'Out-Time': log.outTime || 'Not Marked',
    'Total Duration': calcDuration(log.inTimestamp, log.outTimestamp)
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, `Month_${selectedMonth}`);
  XLSX.writeFile(workbook, `Fitness_Gym_Monthly_Attendance_${selectedMonth}.xlsx`);
}