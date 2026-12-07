const session = requireAuth('admin');
let targetMemberIdForPhoto = null;

(async function initAdminPage() {
  if (!session) return;
  startLiveClock('liveClock', () => renderAdminDashboard());
  renderGymReceptionQr();
  await renderAdminDashboard();
  if (window.lucide) lucide.createIcons();
})();

function renderGymReceptionQr() {
  const box = document.getElementById('gymQrBox');
  if (!box) return;
  box.innerHTML = '';

  if (window.QRCode) {
    new QRCode(box, {
      text: GYM_QR_SECRET,
      width: 170,
      height: 170,
      colorDark: '#020617',
      colorLight: '#ffffff',
      correctLevel: QRCode.CorrectLevel.H
    });
  } else {
    const img = document.createElement('img');
    img.crossOrigin = 'anonymous';
    img.src = `https://api.qrserver.com/v1/create-qr-code/?size=170x170&data=${encodeURIComponent(GYM_QR_SECRET)}`;
    img.alt = 'Gym QR Code';
    img.className = 'w-[170px] h-[170px]';
    box.appendChild(img);
  }
}

function downloadGymQrPoster() {
  const qrImg = document.querySelector('#gymQrBox img') || document.querySelector('#gymQrBox canvas');
  if (!qrImg) {
    alert('QR Code load ho raha hai, 2 second baad dobara try karein.');
    return;
  }

  const poster = document.createElement('canvas');
  poster.width = 500;
  poster.height = 620;
  const ctx = poster.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, poster.width, poster.height);
  ctx.fillStyle = '#10b981';
  ctx.font = 'bold 34px Arial';
  ctx.textAlign = 'center';
  ctx.fillText('FITNESS GYM', 250, 65);
  ctx.fillStyle = '#e2e8f0';
  ctx.font = '18px Arial';
  ctx.fillText('SCAN QR FOR IN-TIME & OUT-TIME', 250, 102);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(90, 135, 320, 320);
  ctx.drawImage(qrImg, 105, 150, 290, 290);
  ctx.fillStyle = '#fbbf24';
  ctx.font = 'bold 18px Arial';
  ctx.fillText('1st Scan = Mark In  |  2nd Scan = Mark Out', 250, 505);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '15px Arial';
  ctx.fillText('Backup Gym PIN: 2026', 250, 545);

  const link = document.createElement('a');
  link.download = 'Fitness_Gym_Attendance_QR_Poster.png';
  link.href = poster.toDataURL('image/png');
  link.click();
}

function getDaysUntilDue(dueDateStr) {
  const today = new Date(getTodayISO());
  const due = new Date(dueDateStr);
  return Math.ceil((due - today) / (1000 * 60 * 60 * 24));
}

async function renderAdminDashboard() {
  const today = getTodayISO();
  const members = await dbGetAll('members');
  const attendanceLogs = await dbGetAll('attendance');

  const dayInput = document.getElementById('exportDayInput');
  const monthInput = document.getElementById('exportMonthInput');
  const logFilterInput = document.getElementById('adminLogDateFilter');
  const newDueInput = document.getElementById('newMemberDueDate');

  if (dayInput && !dayInput.value) dayInput.value = today;
  if (monthInput && !monthInput.value) monthInput.value = today.slice(0, 7);
  if (logFilterInput && !logFilterInput.value) logFilterInput.value = today;
  if (newDueInput && !newDueInput.value) newDueInput.value = addDaysISO(today, 30);

  const sortedMembers = [...members].sort((a, b) => getDaysUntilDue(a.dueDate) - getDaysUntilDue(b.dueDate));
  const dueOrUpcoming = sortedMembers.filter(m => getDaysUntilDue(m.dueDate) <= 5);

  const elTotal = document.getElementById('statTotalMembers');
  const elPresent = document.getElementById('statPresentToday');
  const elDue = document.getElementById('statDueCount');
  const elRev = document.getElementById('statTotalRevenue');

  if (elTotal) elTotal.textContent = members.length;
  if (elPresent) elPresent.textContent = attendanceLogs.filter(a => a.date === today).length;
  if (elDue) elDue.textContent = dueOrUpcoming.length;
  const totalRev = members.reduce((sum, m) => sum + Number(m.feeAmount || 0), 0);
  if (elRev) elRev.textContent = `₹${totalRev.toLocaleString('en-IN')}`;

  const dueGrid = document.getElementById('dueAlertsGrid');
  if (dueGrid) {
    dueGrid.innerHTML = dueOrUpcoming.length === 0
      ? `<p class="text-sm text-emerald-300 col-span-full">Abhi kisi member ki fees due nahi hai.</p>`
      : dueOrUpcoming.map(m => {
        const days = getDaysUntilDue(m.dueDate);
        const badge = days < 0
          ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Overdue (${Math.abs(days)}d)</span>`
          : days === 0
            ? `<span class="text-[11px] font-bold bg-rose-500 text-white px-2 py-0.5 rounded">Due Today</span>`
            : `<span class="text-[11px] font-bold bg-amber-500 text-slate-950 px-2 py-0.5 rounded">Due in ${days}d</span>`;
        return `
          <div class="bg-slate-950/90 border border-rose-500/40 rounded-xl p-4 flex items-center justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <img src="${m.photo || getDefaultAvatar(m.name)}" alt="${m.name}" class="w-12 h-12 rounded-xl object-cover border border-rose-500/40 shrink-0" />
              <div class="min-w-0">
                <div class="flex items-center gap-2 flex-wrap">
                  <span class="font-bold text-white text-sm truncate">${m.name}</span> ${badge}
                </div>
                <p class="text-xs text-slate-400 mt-1">ID: <span class="font-mono text-slate-200">${m.id}</span> • ₹${m.feeAmount}</p>
                <p class="text-[11px] text-rose-300 mt-0.5">Due: ${m.dueDate}</p>
              </div>
            </div>
            <button onclick="renewMemberFee('${m.id}')" class="shrink-0 bg-emerald-500 text-slate-950 font-bold text-xs px-3 py-2 rounded-lg">Mark Paid</button>
          </div>`;
      }).join('');
  }

  const searchInput = document.getElementById('memberSearchInput');
  const searchQ = searchInput ? (searchInput.value || '').toLowerCase() : '';
  const filtered = sortedMembers.filter(m => m.name.toLowerCase().includes(searchQ) || m.id.toLowerCase().includes(searchQ));

  const tbody = document.getElementById('adminMembersTable');
  if (tbody) {
    tbody.innerHTML = filtered.length === 0
      ? `<tr><td colspan="6" class="px-6 py-8 text-center text-slate-500">Abhi koi member add nahi kiya gaya hai.</td></tr>`
      : filtered.map(m => {
        const days = getDaysUntilDue(m.dueDate);
        let statusHtml = `<span class="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded-full">Active (${days}d)</span>`;
        if (days < 0) statusHtml = `<span class="text-xs bg-rose-500/20 text-rose-300 px-2.5 py-1 rounded-full font-semibold">Overdue (${Math.abs(days)}d)</span>`;
        else if (days <= 5) statusHtml = `<span class="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-full font-semibold">Due Soon (${days}d)</span>`;
        return `
          <tr class="hover:bg-slate-800/40">
            <td class="px-5 py-3.5"><div class="flex items-center gap-3"><img src="${m.photo || getDefaultAvatar(m.name)}" class="w-11 h-11 rounded-xl object-cover border border-slate-700" /><div><p class="font-bold text-white">${m.name}</p><p class="text-xs text-slate-400">${m.phone}</p></div></div></td>
            <td class="px-5 py-3.5 font-mono text-xs"><span class="text-emerald-400 font-bold">${m.id}</span> / ${m.pass}</td>
            <td class="px-5 py-3.5 font-semibold text-white">₹${m.feeAmount}</td>
            <td class="px-5 py-3.5 font-mono text-xs text-slate-300">${m.dueDate}</td>
            <td class="px-5 py-3.5">${statusHtml}</td>
            <td class="px-5 py-3.5 text-right space-x-1.5 whitespace-nowrap">
              <button onclick="triggerMemberPhotoChange('${m.id}')" class="bg-sky-500/15 text-sky-400 border border-sky-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold">Photo</button>
              <button onclick="renewMemberFee('${m.id}')" class="bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold">Renew</button>
              <button onclick="deleteMember('${m.id}')" class="bg-rose-500/15 text-rose-400 border border-rose-500/30 px-2.5 py-1 rounded-lg text-xs font-semibold">Delete</button>
            </td>
          </tr>`;
      }).join('');
  }

  await renderAdminEquipmentList();
  await renderAdminGalleryList();
  await renderAdminAttendanceTable();
  if (window.lucide) lucide.createIcons();
}
async function renderAdminAttendanceTable() {
  const filterInput = document.getElementById('adminLogDateFilter');
  const filterDate = filterInput && filterInput.value ? filterInput.value : getTodayISO();
  const members = await dbGetAll('members');
  const logs = (await dbGetAll('attendance')).filter(a => a.date === filterDate);
  const tbody = document.getElementById('adminAttendanceTable');
  if (!tbody) return;

  tbody.innerHTML = logs.length === 0
    ? `<tr><td colspan="5" class="px-6 py-8 text-center text-slate-500">Is date (${filterDate}) ka koi attendance record nahi mila.</td></tr>`
    : logs.map(log => {
      const mInfo = members.find(m => m.id === log.memberId);
      const photoSrc = (mInfo && mInfo.photo) ? mInfo.photo : getDefaultAvatar(log.memberName);
      return `
        <tr class="hover:bg-slate-800/40">
          <td class="px-6 py-3.5 text-slate-300">${log.date}</td>
          <td class="px-6 py-3.5"><div class="flex items-center gap-3"><img src="${photoSrc}" class="w-9 h-9 rounded-lg object-cover border border-slate-700" /><div><p class="font-medium text-white">${log.memberName}</p><p class="text-xs font-mono text-emerald-400">${log.memberId}</p></div></div></td>
          <td class="px-6 py-3.5 font-mono text-emerald-400">${log.inTime}</td>
          <td class="px-6 py-3.5 font-mono text-amber-400">${log.outTime || '<span class="bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded text-xs">Still in Gym</span>'}</td>
          <td class="px-6 py-3.5 text-slate-300">${calcDuration(log.inTimestamp, log.outTimestamp)}</td>
        </tr>`;
    }).join('');
}

function showEquipmentStatus(msg, isSuccess) {
  const banner = document.getElementById('eqStatusBanner');
  if (!banner) return;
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
  btn.textContent = 'Saving...';
  try {
    const name = document.getElementById('eqName').value.trim();
    const category = document.getElementById('eqCategory').value.trim();
    const description = document.getElementById('eqDesc').value.trim();
    const file = document.getElementById('eqPhotoInput').files[0];
    if (!file) {
      showEquipmentStatus('FAIL: Machine ka photo select karein.', false);
      return;
    }
    const imageData = await processPhotoFile(file);
    await dbPut('equipment', { id: 'EQ' + Date.now(), name, category, description, image: imageData });
    e.target.reset();
    document.getElementById('eqPreviewThumb').classList.add('hidden');
    document.getElementById('eqPreviewIcon').classList.remove('hidden');
    document.getElementById('eqFileNameLabel').textContent = 'JPG, PNG ya WEBP photo chunein';
    await renderAdminEquipmentList();
    showEquipmentStatus(`SUCCESS: Machine "${name}" save ho gayi!`, true);
  } catch (err) {
    showEquipmentStatus(`FAIL: ${err.message}`, false);
  } finally {
    btn.disabled = false;
    btn.textContent = '+ Machine Save Karein';
  }
}

async function renderAdminEquipmentList() {
  const items = await dbGetAll('equipment');
  const container = document.getElementById('adminEquipmentList');
  if (!container) return;
  container.innerHTML = items.length === 0
    ? `<p class="text-xs text-slate-500 col-span-full">Abhi koi machine add nahi ki gayi hai.</p>`
    : [...items].reverse().map(eq => `
      <div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        <img src="${eq.image}" class="w-full h-36 object-cover" />
        <div class="p-3 flex-1 flex flex-col justify-between gap-2">
          <div><span class="text-[10px] font-bold text-sky-400 uppercase">${eq.category}</span><p class="font-bold text-white text-xs truncate">${eq.name}</p></div>
          <button onclick="deleteEquipmentItem('${eq.id}')" class="w-full bg-rose-500/15 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold">Remove</button>
        </div>
      </div>`).join('');
}

async function deleteEquipmentItem(id) {
  if (!confirm('Is machine ko permanently hatayein?')) return;
  await dbDelete('equipment', id);
  await renderAdminEquipmentList();
}

async function addNewMember(e) {
  e.preventDefault();
  const btn = document.getElementById('addMemberBtn');
  btn.disabled = true;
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
      alert('Yeh Member ID pehle se maujood hai!');
      return;
    }
    const photoDataUrl = await processPhotoFile(photoFile);
    await dbPut('members', { id, pass, name, phone, feeAmount, dueDate, photo: photoDataUrl });
    e.target.reset();
    document.getElementById('newMemberFee').value = 1200;
    document.getElementById('newMemberDueDate').value = addDaysISO(getTodayISO(), 30);
    await renderAdminDashboard();
    alert(`Member ${name} (${id}) create ho gaya!`);
  } catch (err) {
    alert(err.message);
  } finally {
    btn.disabled = false;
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
      alert('Photo update ho gaya!');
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
  if (!confirm(`Member ${memberId} ko permanently delete karein?`)) return;
  await dbDelete('members', memberId);
  const logs = await dbGetAll('attendance');
  for (const log of logs) {
    if (log.memberId === memberId) await dbDelete('attendance', log.id);
  }
  await renderAdminDashboard();
}

async function addHomeGalleryPhoto(e) {
  e.preventDefault();
  try {
    const title = document.getElementById('galleryTitle').value.trim();
    const subtitle = document.getElementById('gallerySubtitle').value.trim();
    const file = document.getElementById('galleryPhotoInput').files[0];
    const imageData = await processPhotoFile(file);
    await dbPut('gallery', { id: 'GAL' + Date.now(), title, subtitle, image: imageData });
    e.target.reset();
    await renderAdminGalleryList();
    alert('Photo Wall of Fame me add ho gaya!');
  } catch (err) {
    alert(err.message);
  }
}

async function renderAdminGalleryList() {
  const items = await dbGetAll('gallery');
  const container = document.getElementById('adminGalleryList');
  if (!container) return;
  container.innerHTML = items.length === 0
    ? `<p class="text-xs text-slate-500 col-span-full">Wall of Fame me abhi koi photo nahi hai.</p>`
    : [...items].reverse().map(item => `
      <div class="bg-slate-950 border border-slate-800 rounded-xl overflow-hidden flex flex-col">
        <img src="${item.image}" class="w-full h-36 object-cover" />
        <div class="p-3 flex-1 flex flex-col justify-between gap-2">
          <div><p class="font-bold text-white text-xs truncate">${item.title}</p><p class="text-[11px] text-slate-400 truncate">${item.subtitle || ''}</p></div>
          <button onclick="deleteGalleryItem('${item.id}')" class="w-full bg-rose-500/15 text-rose-400 border border-rose-500/30 py-1.5 rounded-lg text-xs font-semibold">Remove</button>
        </div>
      </div>`).join('');
}

async function deleteGalleryItem(id) {
  if (!confirm('Is photo ko Wall of Fame se permanently hatayein?')) return;
  await dbDelete('gallery', id);
  await renderAdminGalleryList();
}

async function downloadDailyExcel() {
  const selectedDate = document.getElementById('exportDayInput').value;
  if (!selectedDate) return alert('Date select karein.');
  const dayLogs = (await dbGetAll('attendance')).filter(a => a.date === selectedDate);
  if (dayLogs.length === 0) return alert('Is date ka koi record nahi hai.');
  const rows = dayLogs.map((log, i) => ({
    'S.No': i + 1, 'Date': log.date, 'Member ID': log.memberId, 'Member Name': log.memberName,
    'In-Time': log.inTime, 'Out-Time': log.outTime || 'Not Marked', 'Total Duration': calcDuration(log.inTimestamp, log.outTimestamp)
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Daily_Attendance');
  XLSX.writeFile(wb, `Fitness_Gym_Attendance_${selectedDate}.xlsx`);
}

async function downloadMonthlyExcel() {
  const selectedMonth = document.getElementById('exportMonthInput').value;
  if (!selectedMonth) return alert('Month select karein.');
  const monthLogs = (await dbGetAll('attendance')).filter(a => a.date.startsWith(selectedMonth)).sort((a, b) => a.date.localeCompare(b.date));
  if (monthLogs.length === 0) return alert('Is mahine ka koi record nahi hai.');
  const rows = monthLogs.map((log, i) => ({
    'S.No': i + 1, 'Date': log.date, 'Member ID': log.memberId, 'Member Name': log.memberName,
    'In-Time': log.inTime, 'Out-Time': log.outTime || 'Not Marked', 'Total Duration': calcDuration(log.inTimestamp, log.outTimestamp)
  }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), `Month_${selectedMonth}`);
  XLSX.writeFile(wb, `Fitness_Gym_Monthly_Attendance_${selectedMonth}.xlsx`);
}