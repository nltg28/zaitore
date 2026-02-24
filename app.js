/**
 * Zaitore - Core Logic
 */

document.addEventListener('DOMContentLoaded', () => {
    initNavigation();
    initUploadZone();
    loadDashboardStats();
});

/**
 * 簡易的なSPAナビゲーション
 */
let analyticsInitialized = false;

function initNavigation() {
    const navItems = document.querySelectorAll('.nav-item');
    const sections = document.querySelectorAll('.content-section');

    navItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const targetId = item.getAttribute('href').substring(1);

            // Activeクラスの切り替え
            navItems.forEach(i => i.classList.remove('active'));
            item.classList.add('active');

            // セクションの表示切り替え
            sections.forEach(section => {
                if (section.id === `${targetId}-section`) {
                    section.classList.remove('hidden');
                } else {
                    section.classList.add('hidden');
                }
            });

            // 分析ページを初回開いたときにチャートを初期化
            if (targetId === 'analytics' && !analyticsInitialized) {
                analyticsInitialized = true;
                const tx = db.transaction(['items'], 'readonly');
                const store = tx.objectStore('items');
                const req = store.getAll();
                req.onsuccess = () => initAnalytics(req.result);
            }
        });
    });
}

/**
 * アップロードゾーンの制御
 */
function initUploadZone() {
    const dropZone = document.getElementById('drop-zone');
    const fileInput = document.getElementById('file-input');

    if (!dropZone) return;

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');
        const files = e.dataTransfer.files;
        handleFiles(files);
    });

    fileInput.addEventListener('change', () => {
        handleFiles(fileInput.files);
    });
}

/**
 * ファイル解析（シミュレーション）
 */
async function handleFiles(files) {
    if (files.length === 0) return;

    showNotification(`${files.length} 件のファイルを読み込みました。解析を開始します...`);

    for (const file of Array.from(files)) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const result = await simulateOCR(file);
        await saveItem(result);
        showNotification(`解析完了: ${result.itemName}`);
    }

    loadDashboardStats();
    // スキャン後は分析ページも再描画されるようリセット
    analyticsInitialized = false;
}

/**
 * OCR解析シミュレーション (Mock)
 */
async function simulateOCR(file) {
    console.log(`Analyzing file: ${file.name}`);

    // サンプルの商品名リスト
    const productNames = ["古着 Tシャツ", "文庫本セット", "ゲームソフト", "家電パーツ", "スニーカー"];
    const stores = ["ブックオフ", "セカンドストリート", "ハードオフ", "メルカリ仕入"];

    const randomName = productNames[Math.floor(Math.random() * productNames.length)];
    const randomStore = stores[Math.floor(Math.random() * stores.length)];
    const price = Math.floor(Math.random() * 5000) + 500;

    return {
        id: Date.now() + Math.random(),
        date: new Date().toISOString().split('T')[0],
        itemName: randomName,
        store: randomStore,
        purchasePrice: price,
        status: 'in_stock'
    };
}

/**
 * IndexedDBの初期化
 */
let db;
const request = indexedDB.open("ZaitoreDB", 1);

request.onupgradeneeded = (event) => {
    db = event.target.result;
    if (!db.objectStoreNames.contains("items")) {
        db.createObjectStore("items", { keyPath: "id" });
    }
};

request.onsuccess = (event) => {
    db = event.target.result;
    loadDashboardStats();
};

/**
 * データの保存
 */
function saveItem(item) {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(["items"], "readwrite");
        const store = transaction.objectStore("items");
        const request = store.add(item);
        request.onsuccess = () => resolve();
        request.onerror = (e) => reject(e);
    });
}

/**
 * ダッシュボード統計の読み込み
 */
async function loadDashboardStats() {
    if (!db) return;

    const transaction = db.transaction(['items'], 'readonly');
    const store = transaction.objectStore('items');
    const request = store.getAll();

    request.onsuccess = () => {
        const items = request.result;

        // 属性別にフィルタ
        const inStockItems = items.filter(i => i.status === 'in_stock');
        const soldItems = items.filter(i => i.status === 'sold');

        // 今月の利益
        const thisMonth = new Date().toISOString().slice(0, 7);
        const thisMonthSold = soldItems.filter(i => (i.soldDate || '').startsWith(thisMonth));
        const monthProfit = thisMonthSold.reduce((s, i) => s + ((i.salePrice || 0) - i.purchasePrice), 0);

        const stats = {
            profit: monthProfit,
            inventoryValue: inStockItems.reduce((s, i) => s + i.purchasePrice, 0),
            inventoryCount: inStockItems.length,
            totalItems: items.length,
            soldCount: soldItems.length,
        };
        updateUI(stats);
        renderInventoryTable(items);
        renderRecentActivity(items);
        updateTaxCalculation(stats.inventoryValue);
    };
}

/**
 * ダッシュボードスタッツ値をアニメーション付きで更新
 */
function updateUI(stats) {
    animateCounter('monthly-profit', stats.profit, true);
    animateCounter('inventory-value', stats.inventoryValue, true);
    document.getElementById('inventory-count').textContent = `${stats.inventoryCount} 点`;

    const totalEl = document.getElementById('total-items');
    if (totalEl) animateCounter('total-items', stats.totalItems, false);

    // 利益コメント
    const sub = document.getElementById('monthly-profit-sub');
    if (sub) {
        if (stats.profit > 0) sub.textContent = `❤ 今月もプラスイン！`;
        else if (stats.profit < 0) sub.textContent = `目標のために込め中...`;
        else sub.textContent = `販売を登録すると示示されます`;
    }
}

/**
 * 数値アニメーションカウンター
 * @param {string} id     - 对象要素ID
 * @param {number} target - 目標数値
 * @param {boolean} isCurrency - 通貨フォーマットの有無
 */
function animateCounter(id, target, isCurrency) {
    const el = document.getElementById(id);
    if (!el) return;

    const duration = 700; // ms
    const start = Date.now();
    const from = 0;

    function step() {
        const elapsed = Date.now() - start;
        const progress = Math.min(elapsed / duration, 1);
        // ease-out cubic
        const ease = 1 - Math.pow(1 - progress, 3);
        const current = Math.round(from + (target - from) * ease);
        el.textContent = isCurrency ? `¥${current.toLocaleString()}` : `${current.toLocaleString()}`;
        if (progress < 1) requestAnimationFrame(step);
    }
    requestAnimationFrame(step);
}

/**
 * 最近の履歴フィードを表示（最新10件）
 */
function renderRecentActivity(items) {
    const list = document.getElementById('activity-list');
    const empty = document.getElementById('activity-empty');
    const badge = document.getElementById('activity-count');
    if (!list) return;

    // 日付降順にソートして最新10件
    const recent = [...items].sort((a, b) => b.id - a.id).slice(0, 10);

    if (recent.length === 0) {
        if (empty) empty.style.display = '';
        if (badge) badge.textContent = '';
        return;
    }
    if (empty) empty.style.display = 'none';
    if (badge) badge.textContent = `${items.length} 件`;

    // 存在する履歴日を除去（バッジとempty以外）
    list.querySelectorAll('.activity-item').forEach(n => n.remove());

    recent.forEach((item, idx) => {
        const isSold = item.status === 'sold';
        const profit = isSold ? (item.salePrice || 0) - item.purchasePrice : null;
        const profitTag = isSold
            ? `<span class="activity-profit ${profit >= 0 ? 'profit-positive' : 'profit-negative'}">${profit >= 0 ? '+' : ''}¥${profit.toLocaleString()}</span>`
            : `<span class="activity-tag">在庫中</span>`;

        const div = document.createElement('div');
        div.className = 'activity-item';
        div.style.animationDelay = `${idx * 40}ms`;
        div.innerHTML = `
            <div class="activity-icon">${isSold ? '💰' : '📦'}</div>
            <div class="activity-body">
                <p class="activity-name">${item.itemName}</p>
                <p class="activity-meta">${item.store} · ${item.date} · 仕入¥${item.purchasePrice.toLocaleString()}</p>
            </div>
            ${profitTag}
        `;
        list.appendChild(div);
    });
}

/**
 * 在庫一覧テーブルを描画（売却行動ボタン付き）
 */
function renderInventoryTable(items) {
    const tbody = document.getElementById('inventory-table-body');
    if (!tbody) return;

    tbody.innerHTML = items.map(item => {
        const isSold = item.status === 'sold';
        const profit = isSold ? (item.salePrice || 0) - item.purchasePrice : null;
        const profitHtml = isSold
            ? `<span class="${profit >= 0 ? 'profit-positive' : 'profit-negative'}">${profit >= 0 ? '+' : ''}¥${profit.toLocaleString()}</span>`
            : '<span class="text-muted">—</span>';

        return `
        <tr>
            <td>${item.date}</td>
            <td>${item.itemName}</td>
            <td>${item.store}</td>
            <td>¥${item.purchasePrice.toLocaleString()}</td>
            <td>${profitHtml}</td>
            <td>
                ${isSold
                ? `<span class="status-badge status-sold">売却済</span>`
                : `<button class="btn-sell" onclick="openSellDialog('${item.id}', '${item.itemName}', ${item.purchasePrice})">売却登録</button>`
            }
            </td>
        </tr>`;
    }).join('');
}

/**
 * 売却登録ダイアログを開く
 */
function openSellDialog(itemId, itemName, purchasePrice) {
    // 既存ダイアログを除去
    const old = document.getElementById('sell-dialog');
    if (old) old.remove();

    const dialog = document.createElement('div');
    dialog.id = 'sell-dialog';
    dialog.className = 'modal-overlay';
    dialog.innerHTML = `
        <div class="modal-box">
            <h3>売却価格の登録</h3>
            <p class="modal-desc">「${itemName}」の下取り・販売価格を入力してください。</p>
            <p class="modal-hint">仕入れ価格: ¥${purchasePrice.toLocaleString()}</p>
            <div class="modal-field">
                <label>販売価格 / 買取金額 (円)</label>
                <input id="sell-price-input" type="number" min="0" placeholder="例: 3000" />
            </div>
            <div class="modal-actions">
                <button class="btn btn-primary" onclick="confirmSell('${itemId}', ${purchasePrice})">登録する</button>
                <button class="btn btn-secondary" onclick="document.getElementById('sell-dialog').remove()">キャンセル</button>
            </div>
        </div>
    `;
    document.body.appendChild(dialog);
    setTimeout(() => document.getElementById('sell-price-input').focus(), 50);
}

/**
 * 売却を確定してIndexedDBを更新
 */
async function confirmSell(itemId, purchasePrice) {
    const priceInput = document.getElementById('sell-price-input');
    const salePrice = parseInt(priceInput.value, 10);

    if (isNaN(salePrice) || salePrice < 0) {
        priceInput.classList.add('input-error');
        priceInput.placeholder = '正しい金額を入力してください';
        return;
    }

    // DBのアイテムを取得して採益情報を追加
    const transaction = db.transaction(['items'], 'readwrite');
    const store = transaction.objectStore('items');
    const getReq = store.get(parseFloat(itemId));

    getReq.onsuccess = () => {
        const item = getReq.result;
        if (!item) return;

        item.status = 'sold';
        item.salePrice = salePrice;
        item.soldDate = new Date().toISOString().split('T')[0];

        const putReq = store.put(item);
        putReq.onsuccess = () => {
            document.getElementById('sell-dialog').remove();
            const profit = salePrice - purchasePrice;
            showNotification(`売却登録完了 利益: ${profit >= 0 ? '+' : ''}¥${profit.toLocaleString()}`);
            loadDashboardStats();
        };
    };
}

/**
 * 税務計算を更新（売却和利益も準拡大）
 */
function updateTaxCalculation(inStockValue) {
    const el = document.getElementById('tax-inventory-value');
    if (el) el.textContent = `¥${inStockValue.toLocaleString()}`;
}

/**
 * CSVエクスポート（日本語Excel対応エンコード）
 */
function exportCSV() {
    if (!db) {
        showNotification('データベースが初期化されていません');
        return;
    }

    const tx = db.transaction(['items'], 'readonly');
    const store = tx.objectStore('items');
    const req = store.getAll();

    req.onsuccess = () => {
        const items = req.result;
        if (items.length === 0) {
            showNotification('エクスポートするデータがありません');
            return;
        }

        // BOM付き UTF-8（Excelが文字化けしないように）
        const bom = '\uFEFF';
        const header = ['仕入日', '商品名', '仕入先', '仕入価格', '販売価格', '利益', '状態', '売却日'];
        const rows = items.map(item => {
            const profit = item.status === 'sold'
                ? (item.salePrice || 0) - item.purchasePrice
                : '';
            return [
                item.date,
                `"${item.itemName}"`,
                `"${item.store}"`,
                item.purchasePrice,
                item.salePrice ?? '',
                profit,
                item.status === 'sold' ? '売却済' : '在庫',
                item.soldDate ?? ''
            ].join(',');
        });

        const csv = bom + [header.join(','), ...rows].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `zaitore_${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);
        showNotification(`CSVを出力しました (${items.length}件)`);
    };
}

/**
 * 通知の表示
 */
function showNotification(message) {
    const container = document.getElementById('notification-container');
    const notification = document.createElement('div');
    notification.className = 'notification';
    notification.textContent = message;

    container.appendChild(notification);

    setTimeout(() => {
        notification.style.opacity = '1';
    }, 10);

    setTimeout(() => {
        notification.style.opacity = '0';
        setTimeout(() => {
            notification.remove();
        }, 300);
    }, 3000);
}

/* ========================================================
 * 分析レポートのチャート機能
 * ======================================================== */

// チャートインスタンスを保持（再描画防止）
const chartInstances = {};

// チャートグローバルデフォルト設定
Chart.defaults.color = '#94a3b8';
Chart.defaults.font.family = "'Inter', sans-serif";
Chart.defaults.font.size = 13;

/**
 * 分析ページ初期化
 */
function initAnalytics(items) {
    // タブ切り替え
    const tabs = document.querySelectorAll('.chart-tab');
    tabs.forEach(tab => {
        tab.addEventListener('click', () => {
            tabs.forEach(t => t.classList.remove('active'));
            tab.classList.add('active');

            // パネルの表示切り替え
            const target = tab.dataset.chart;
            document.querySelectorAll('.chart-card').forEach(card => {
                card.classList.add('hidden');
            });
            document.getElementById(`chart-${target}`).classList.remove('hidden');
        });
    });

    buildTrendChart(items);
    buildStoreChart(items);
    buildCategoryChart(items);
    buildWeeklyChart(items);
    updateAnalyticsSummary(items);
}

/**
 * 月別仕入れ推移チャート（折れ線グラフ）
 */
function buildTrendChart(items) {
    if (chartInstances.trend) chartInstances.trend.destroy();

    // 過去6ヶ月のラベルを生成
    const months = [];
    const today = new Date();
    for (let i = 5; i >= 0; i--) {
        const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
        months.push(`${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}`);
    }

    // 月別集計
    const totals = months.map(month => {
        return items
            .filter(item => item.date.startsWith(month))
            .reduce((sum, item) => sum + item.purchasePrice, 0);
    });

    // データが空の場合はデモデータを表示
    const hasData = totals.some(v => v > 0);
    const displayData = hasData ? totals : [12000, 28000, 19500, 34000, 22000, 41000];

    const ctx = document.getElementById('trendChart').getContext('2d');
    chartInstances.trend = new Chart(ctx, {
        type: 'line',
        data: {
            labels: months,
            datasets: [{
                label: '仕入れ総額 (¥)',
                data: displayData,
                borderColor: '#38bdf8',
                backgroundColor: 'rgba(56, 189, 248, 0.1)',
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#38bdf8',
                pointRadius: 5,
                pointHoverRadius: 8,
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => `¥${ctx.parsed.y.toLocaleString()}`
                    }
                }
            },
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.05)' } },
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: {
                        callback: val => `¥${val.toLocaleString()}`
                    }
                }
            }
        }
    });
}

/**
 * 仕入先別割合チャート（ドーナツグラフ）
 */
function buildStoreChart(items) {
    if (chartInstances.store) chartInstances.store.destroy();

    // 仕入先別に集計
    const storeMap = {};
    items.forEach(item => {
        storeMap[item.store] = (storeMap[item.store] || 0) + item.purchasePrice;
    });

    // データが空の場合はデモデータ
    const storeLabels = Object.keys(storeMap).length
        ? Object.keys(storeMap)
        : ['ブックオフ', 'セカンドストリート', 'ハードオフ', 'メルカリ仕入'];
    const storeValues = Object.values(storeMap).length
        ? Object.values(storeMap)
        : [45000, 30000, 20000, 15000];

    const ctx = document.getElementById('storeChart').getContext('2d');
    chartInstances.store = new Chart(ctx, {
        type: 'doughnut',
        data: {
            labels: storeLabels,
            datasets: [{
                data: storeValues,
                backgroundColor: ['#38bdf8', '#c084fc', '#4ade80', '#f97316'],
                borderColor: '#1e293b',
                borderWidth: 3,
                hoverOffset: 8,
            }]
        },
        options: {
            responsive: true,
            cutout: '65%',
            plugins: {
                legend: {
                    position: 'right',
                    labels: { padding: 20, boxWidth: 12, borderRadius: 4 }
                },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ¥${ctx.parsed.toLocaleString()}`
                    }
                }
            }
        }
    });
}

/**
 * カテゴリ別在庫額チャート（水平棒グラフ）
 */
function buildCategoryChart(items) {
    if (chartInstances.category) chartInstances.category.destroy();

    // 商品名から疑似カテゴリを推定
    const categoryMap = {};
    items.forEach(item => {
        const name = item.itemName;
        let cat = '雑貨';
        if (name.includes('本') || name.includes('文庫')) cat = '書籍';
        else if (name.includes('ゲーム')) cat = 'ゲーム';
        else if (name.includes('着') || name.includes('スニーカー')) cat = 'アパレル';
        else if (name.includes('家電') || name.includes('パーツ')) cat = '家電';
        categoryMap[cat] = (categoryMap[cat] || 0) + item.purchasePrice;
    });

    const labels = Object.keys(categoryMap).length
        ? Object.keys(categoryMap)
        : ['書籍', 'ゲーム', 'アパレル', '家電', '雑貨'];
    const values = Object.values(categoryMap).length
        ? Object.values(categoryMap)
        : [18000, 24000, 35000, 12000, 8000];

    const ctx = document.getElementById('categoryChart').getContext('2d');
    chartInstances.category = new Chart(ctx, {
        type: 'bar',
        data: {
            labels,
            datasets: [{
                label: '在庫評価額 (¥)',
                data: values,
                backgroundColor: ['rgba(56,189,248,0.7)', 'rgba(192,132,252,0.7)', 'rgba(74,222,128,0.7)', 'rgba(249,115,22,0.7)', 'rgba(251,191,36,0.7)'],
                borderColor: ['#38bdf8', '#c084fc', '#4ade80', '#f97316', '#fbbf24'],
                borderWidth: 2,
                borderRadius: 6,
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ¥${ctx.parsed.x.toLocaleString()}`
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    ticks: { callback: val => `¥${val.toLocaleString()}` }
                },
                y: { grid: { display: false } }
            }
        }
    });
}

/**
 * 週別スキャン件数チャート（エリアグラフ）
 */
function buildWeeklyChart(items) {
    if (chartInstances.weekly) chartInstances.weekly.destroy();

    // 過去4週間のラベルを生成
    const weekLabels = ['4週間前', '3週間前', '2週間前', '1週間前'];
    const now = Date.now();
    const weekMs = 7 * 24 * 60 * 60 * 1000;

    // 週ごとの件数
    const weeklyCounts = weekLabels.map((_, i) => {
        const from = now - (4 - i) * weekMs;
        const to = now - (3 - i) * weekMs;
        return items.filter(item => {
            const t = new Date(item.date).getTime();
            return t >= from && t < to;
        }).length;
    });

    const hasData = weeklyCounts.some(v => v > 0);
    const displayData = hasData ? weeklyCounts : [3, 7, 5, 12];

    const ctx = document.getElementById('weeklyChart').getContext('2d');
    chartInstances.weekly = new Chart(ctx, {
        type: 'line',
        data: {
            labels: weekLabels,
            datasets: [{
                label: 'スキャン件数',
                data: displayData,
                borderColor: '#4ade80',
                backgroundColor: 'rgba(74, 222, 128, 0.12)',
                fill: true,
                tension: 0.4,
                pointBackgroundColor: '#4ade80',
                pointRadius: 6,
                pointHoverRadius: 9,
            }]
        },
        options: {
            responsive: true,
            plugins: {
                legend: { display: false },
                tooltip: {
                    callbacks: {
                        label: ctx => ` ${ctx.parsed.y} 件`
                    }
                }
            },
            scales: {
                x: { grid: { color: 'rgba(255,255,255,0.05)' } },
                y: {
                    grid: { color: 'rgba(255,255,255,0.05)' },
                    beginAtZero: true,
                    ticks: { stepSize: 1 }
                }
            }
        }
    });
}

/**
 * 分析サマリーカードを更新
 */
function updateAnalyticsSummary(items) {
    // 最多仕入先
    const storeCount = {};
    items.forEach(item => {
        storeCount[item.store] = (storeCount[item.store] || 0) + 1;
    });
    const topStore = Object.entries(storeCount).sort((a, b) => b[1] - a[1])[0];
    document.getElementById('top-store').textContent = topStore ? topStore[0] : 'データなし';

    // 平均仕入単価
    const avg = items.length
        ? Math.round(items.reduce((s, i) => s + i.purchasePrice, 0) / items.length)
        : 0;
    document.getElementById('avg-price').textContent = `¥${avg.toLocaleString()}`;

    // 総仕入件数
    document.getElementById('total-count').textContent = `${items.length} 件`;
}
