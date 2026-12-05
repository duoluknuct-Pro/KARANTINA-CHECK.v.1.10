let parsedSheetsPayload = {};
let currentFileName = '';
let latestResults = [];
let statusChartInstance = null;
let sheetChartInstance = null;
let isUploadingProcess = false;
let isSavingReview = false;
let isInitializingDb = false;

function setStatus(msg) {
  const el = document.getElementById('statusInfo');
  if (el) el.textContent = msg;
}

document.querySelectorAll('.nav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    const dashEl = document.getElementById('tab-dashboard');
    const uploadEl = document.getElementById('tab-upload');
    if (dashEl) dashEl.style.display = tab === 'dashboard' ? 'block' : 'none';
    if (uploadEl) uploadEl.style.display = tab === 'upload' ? 'block' : 'none';
  });
});

function renderCharts(items) {
  const counts = { HIJAU: 0, MERAH: 0, KUNING: 0, 'ABU-ABU': 0 };
  const sheetCounts = { DOKEL: 0, DOMAS: 0, EKSPOR: 0, IMPOR: 0 };

  items.forEach(it => {
    counts[it.overall_status] = (counts[it.overall_status] || 0) + 1;
    if (it.worksheet_source) {
      sheetCounts[it.worksheet_source] = (sheetCounts[it.worksheet_source] || 0) + 1;
    }
  });

  const statusCtx = document.getElementById('statusChart');
  if (statusCtx && typeof Chart !== 'undefined') {
    if (statusChartInstance) statusChartInstance.destroy();
    statusChartInstance = new Chart(statusCtx, {
      type: 'doughnut',
      data: {
        labels: ['Hijau (Sesuai)', 'Merah (Tidak Sesuai)', 'Kuning (Perlu Review)', 'Abu-abu'],
        datasets: [{
          data: [counts.HIJAU, counts.MERAH, counts.KUNING, counts['ABU-ABU']],
          backgroundColor: ['#16A34A', '#DC2626', '#D97706', '#94A3B8']
        }]
      }
    });
  }

  const sheetCtx = document.getElementById('sheetChart');
  if (sheetCtx && typeof Chart !== 'undefined') {
    if (sheetChartInstance) sheetChartInstance.destroy();
    sheetChartInstance = new Chart(sheetCtx, {
      type: 'bar',
      data: {
        labels: Object.keys(sheetCounts),
        datasets: [{
          label: 'Jumlah Record',
          data: Object.values(sheetCounts),
          backgroundColor: '#2563EB'
        }]
      },
      options: { scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } }
    });
  }
}

async function openReviewModal(recordIdOrIndex) {
  const item = typeof recordIdOrIndex === 'number'
    ? latestResults[recordIdOrIndex]
    : latestResults.find(r => (r.record_id && r.record_id === recordIdOrIndex) || (r.validation_id && r.validation_id === recordIdOrIndex));
  if (!item) return;

  document.getElementById('revValidationId').value = item.validation_id || '';
  document.getElementById('revRecordId').value = item.record_id || '';
  document.getElementById('revFollowupStatus').value = item.followup_status || 'Under Review';
  document.getElementById('revOverrideMovement').value = '';
  document.getElementById('revCorrectedCommodity').value = item.commodity_name || '';
  document.getElementById('revCorrectedVolume').value = item.volume || '';
  document.getElementById('revCorrectedUnit').value = item.unit || 'KG';
  document.getElementById('revNotes').value = item.review_notes || '';

  document.getElementById('modalDetailSections').innerHTML = `
    <div><strong>A. Data Sumber:</strong> No. Aju <code>${item.application_number || '-'}</code> | Sheet: <strong>${item.worksheet_source || '-'}</strong> | Rute: ${item.origin_country || '-'} → ${item.destination_country || '-'} | Input: ${item.input_classification || '-'} | Vol: ${item.volume || 0} ${item.unit || ''}</div>
    <div style="margin-top:6px;"><strong>B. Hasil Analisis:</strong> Kategori Rekomendasi <strong>${item.movement_expected || '-'}</strong> | Klasifikasi: <strong>${item.classification_expected || '-'}</strong> | Status: <span class="badge badge-${item.overall_status}">${item.overall_status}</span></div>
    <div style="margin-top:6px;"><strong>C. Referensi PMK 27/2024:</strong> Tarif Referensi <strong>Rp${Number(item.tariff_reference || 0).toLocaleString('id-ID')}</strong> | Estimasi PNBP: <strong>Rp${Number(item.expected_pnbp || 0).toLocaleString('id-ID')}</strong></div>
    <div style="margin-top:6px;"><strong>D. Rekomendasi Koreksi:</strong> ${item.recommendation || '-'}</div>
  `;

  document.getElementById('modalHistoryList').innerHTML = 'Memuat riwayat...';
  document.getElementById('reviewModal').style.display = 'flex';

  try {
    const histRes = await ApiClient.call('get_review_history', { record_id: item.record_id }, 'GET');
    if (histRes && histRes.success && histRes.data) {
      const revs = histRes.data.reviews || [];
      const corrs = histRes.data.corrections || [];
      const revHtml = revs.length
        ? revs.map(r => `• [${r.followup_status}] oleh ${r.reviewed_by || '-'}: ${r.notes || '-'}`).join('<br/>')
        : 'Belum ada catatan review.';
      const corrHtml = corrs.length
        ? '<br/><strong>Log Koreksi Field:</strong><br/>' + corrs.map(c => `• ${c.field_name}: "${c.old_value}" → "${c.applied_value}" (${c.corrected_by})`).join('<br/>')
        : '';
      document.getElementById('modalHistoryList').innerHTML = revHtml + corrHtml;
    } else {
      document.getElementById('modalHistoryList').textContent = 'Belum ada riwayat.';
    }
  } catch (err) {
    document.getElementById('modalHistoryList').textContent = 'Gagal memuat riwayat.';
  }
}

function closeReviewModal() {
  const modal = document.getElementById('reviewModal');
  if (modal) modal.style.display = 'none';
}

const btnCloseModal = document.getElementById('btnCloseModal');
if (btnCloseModal) btnCloseModal.addEventListener('click', closeReviewModal);

const btnCancelModal = document.getElementById('btnCancelModal');
if (btnCancelModal) btnCancelModal.addEventListener('click', closeReviewModal);

const reviewForm = document.getElementById('reviewForm');
if (reviewForm) {
  reviewForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (isSavingReview) return;
    isSavingReview = true;
    const submitBtn = reviewForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
      setStatus('Menyimpan review & koreksi...');
      const res = await ApiClient.call('save_review', {
        validation_id: document.getElementById('revValidationId').value,
        record_id: document.getElementById('revRecordId').value,
        followup_status: document.getElementById('revFollowupStatus').value,
        override_movement: document.getElementById('revOverrideMovement').value,
        corrected_commodity: document.getElementById('revCorrectedCommodity').value.trim(),
        corrected_volume: document.getElementById('revCorrectedVolume').value,
        corrected_unit: document.getElementById('revCorrectedUnit').value.trim(),
        notes: document.getElementById('revNotes').value.trim(),
        user: { user_id: 'PETUGAS-01', email: 'supervisor@bbkhit-kaltim.go.id', role: 'Supervisor' }
      });
      if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menyimpan review');

      closeReviewModal();
      await loadResults();
      setStatus(`Tersimpan (${res.data.review_id} • ${res.data.followup_status}).`);
    } catch (err) {
      alert(err.message);
      setStatus('Gagal menyimpan review');
    } finally {
      isSavingReview = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });
}

const excelFileInput = document.getElementById('excelFileInput');
if (excelFileInput) {
  excelFileInput.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    currentFileName = file.name;

    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: 'array' });
    parsedSheetsPayload = {};
    const summaryText = [];

    const cfg = window.APP_CONFIG || {};
    const targetSheets = Array.isArray(cfg.sheets) ? cfg.sheets : ['DOKEL', 'DOMAS', 'EKSPOR', 'IMPOR'];
    const headerIdx = Number(cfg.headerRowIndex || 8) - 1;
    const dataStartIdx = Number(cfg.dataStartRowIndex || 9) - 1;

    targetSheets.forEach(sheetName => {
      const ws = workbook.Sheets[sheetName];
      if (!ws) return;
      const matrix = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
      const headers = matrix[headerIdx] || [];
      const dataRows = matrix.slice(dataStartIdx);

      const mapped = dataRows.map((row, i) => {
        const obj = { item_seq: i + 1 };
        headers.forEach((h, cIdx) => {
          if (h) obj[String(h).trim()] = row[cIdx];
        });
        obj.application_number = obj['No. Aju'] || obj['Nomor Pengajuan'] || obj['NO_AJU'] || row[1] || '';
        obj.application_date = obj['Tanggal'] || obj['Tgl Pengajuan'] || row[2] || '';
        obj.origin_country = obj['Negara Asal'] || row[5] || '';
        obj.origin_region = obj['Daerah Asal'] || row[6] || '';
        obj.destination_country = obj['Negara Tujuan'] || row[7] || '';
        obj.destination_region = obj['Daerah Tujuan'] || row[8] || '';
        obj.input_classification = obj['Klasifikasi'] || obj['Kategori'] || row[10] || '';
        obj.commodity_name = obj['Komoditas'] || obj['Nama Komoditas'] || row[11] || '';
        obj.hs_code = obj['Kode HS'] || obj['HS Code'] || row[12] || '';
        obj.net_weight = obj['Netto'] || obj['Berat Bersih'] || row[15] || 0;
        obj.volume = obj['Volume'] || row[16] || 0;
        obj.unit = obj['Satuan'] || row[17] || 'KG';
        obj.goods_value = obj['Harga Barang'] || obj['Nilai Barang'] || row[18] || 0;
        obj.actual_tariff = obj['Tarif Aktual'] || obj['PNBP Aktual'] || '';
        return obj;
      }).filter(r => r.application_number || r.commodity_name);

      parsedSheetsPayload[sheetName] = mapped;
      summaryText.push(`${sheetName}: ${mapped.length} baris (kolom header: ${headers.length})`);
    });

    const previewArea = document.getElementById('previewArea');
    if (previewArea) {
      previewArea.innerHTML = `<strong>File:</strong> ${file.name}<br/>${summaryText.join(' | ')}`;
    }
  });
}

const btnProcessUpload = document.getElementById('btnProcessUpload');
if (btnProcessUpload) {
  btnProcessUpload.addEventListener('click', async () => {
    if (isUploadingProcess) return;
    if (!Object.keys(parsedSheetsPayload).length) {
      alert('Pilih file .xlsx dengan sheet DOKEL, DOMAS, EKSPOR, atau IMPOR terlebih dahulu.');
      return;
    }

    isUploadingProcess = true;
    btnProcessUpload.disabled = true;

    try {
      setStatus('Mengunggah data dan menjalankan validasi...');
      const upRes = await ApiClient.call('upload_excel', {
        fileName: currentFileName,
        sheets: parsedSheetsPayload
      });
      if (!upRes || !upRes.success) throw new Error((upRes && upRes.message) || 'Gagal mengunggah data');

      const valRes = await ApiClient.call('run_validation', {
        batch_id: upRes.data.batch_id
      });
      if (!valRes || !valRes.success) throw new Error((valRes && valRes.message) || 'Gagal menjalankan validasi');

      await loadResults();
      const dashTab = document.querySelector('[data-tab="dashboard"]');
      if (dashTab) dashTab.click();
      setStatus(`Selesai validasi batch ${upRes.data.batch_id}`);
    } catch (err) {
      alert(err.message);
      setStatus('Gagal memproses');
    } finally {
      isUploadingProcess = false;
      btnProcessUpload.disabled = false;
    }
  });
}

const btnInitDb = document.getElementById('btnInitDb');
if (btnInitDb) {
  btnInitDb.addEventListener('click', async () => {
    if (isInitializingDb) return;
    isInitializingDb = true;
    btnInitDb.disabled = true;

    try {
      setStatus('Menginisialisasi 20 worksheet database...');
      const res = await ApiClient.call('init_db', {});
      if (!res || !res.success) throw new Error((res && res.message) || 'Gagal menginisialisasi database');
      setStatus(`Database siap (${res.data.initialized_sheets} worksheet).`);
    } catch (err) {
      alert(err.message);
      setStatus('Gagal inisialisasi database');
    } finally {
      isInitializingDb = false;
      btnInitDb.disabled = false;
    }
  });
}

const btnExportXlsx = document.getElementById('btnExportXlsx');
if (btnExportXlsx) {
  btnExportXlsx.addEventListener('click', () => {
    if (!latestResults.length) return alert('Belum ada data untuk diekspor.');
    const ws = XLSX.utils.json_to_sheet(latestResults);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Hasil_Validasi');
    XLSX.writeFile(wb, 'KARANTINA_CHECK_Hasil_Validasi.xlsx');
  });
}

const btnExportPdf = document.getElementById('btnExportPdf');
if (btnExportPdf) {
  btnExportPdf.addEventListener('click', () => {
    if (!latestResults.length) return alert('Belum ada data untuk diekspor ke PDF.');
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ orientation: 'landscape' });

    doc.setFontSize(14);
    doc.text('LAPORAN VALIDASI KLASIFIKASI & TARIF PNBP — KARANTINA CHECK', 14, 15);
    doc.setFontSize(9);
    doc.text('BBKHIT Kalimantan Timur • Acuan: PMK No. 27 Tahun 2024', 14, 21);

    let y = 30;
    latestResults.forEach((it, idx) => {
      const line = `${idx + 1}. [${it.overall_status}] ${it.application_number || '-'} | ${it.worksheet_source || '-'} | ${it.commodity_name || '-'} | Rekom: ${it.movement_expected || '-'} | PNBP: Rp${Number(it.expected_pnbp || 0).toLocaleString('id-ID')} | Tindak Lanjut: ${it.followup_status || 'Open'}`;
      doc.text(line, 14, y);
      y += 6;
      if (y > 190) {
        doc.addPage();
        y = 20;
      }
    });

    doc.save('KARANTINA_CHECK_Laporan_Validasi.pdf');
  });
}

async function loadResults() {
  setStatus('Memuat hasil validasi...');
  try {
    const res = await ApiClient.call('get_results', {}, 'GET');
    if (!res || !res.success || !res.data) {
      setStatus('Siap');
      return;
    }
    latestResults = res.data.items || [];

    let hijau = 0;
    let merah = 0;
    let kuning = 0;
    const tbody = document.getElementById('resultsBody');
    if (tbody) {
      tbody.innerHTML = '';

      latestResults.forEach((item, idx) => {
        if (item.overall_status === 'HIJAU') hijau++;
        else if (item.overall_status === 'MERAH') merah++;
        else kuning++;

        const lookupKey = item.record_id || item.validation_id || idx;
        const safeKey = typeof lookupKey === 'number' ? lookupKey : `'${String(lookupKey).replace(/'/g, "\\'")}'`;

        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${item.application_number || '-'}</td>
          <td>${item.worksheet_source || '-'}</td>
          <td>${item.commodity_name || '-'}</td>
          <td>${item.movement_expected || '-'}</td>
          <td>Rp${Number(item.tariff_reference || 0).toLocaleString('id-ID')}</td>
          <td>Rp${Number(item.expected_pnbp || 0).toLocaleString('id-ID')}</td>
          <td><span class="badge badge-${item.overall_status}">${item.overall_status}</span></td>
          <td><strong>${item.followup_status || 'Open'}</strong></td>
          <td><button class="btn" style="padding:5px 10px; font-size:0.78rem;" onclick="openReviewModal(${safeKey})">Detail &amp; Review</button></td>
        `;
        tbody.appendChild(tr);
      });
    }

    const kpiTotal = document.getElementById('kpiTotal');
    const kpiHijau = document.getElementById('kpiHijau');
    const kpiMerah = document.getElementById('kpiMerah');
    const kpiKuning = document.getElementById('kpiKuning');

    if (kpiTotal) kpiTotal.textContent = latestResults.length;
    if (kpiHijau) kpiHijau.textContent = hijau;
    if (kpiMerah) kpiMerah.textContent = merah;
    if (kpiKuning) kpiKuning.textContent = kuning;

    renderCharts(latestResults);
    setStatus(`Siap (${latestResults.length} data dimuat).`);
  } catch (err) {
    setStatus('Gagal memuat data awal');
  }
}

loadResults().catch(() => {});
