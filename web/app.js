(function () {
    'use strict';

    var STORAGE_KEY = 'daily-plan-items-v1';
    var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    var WEEK_DAY_LABELS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];
    var CALENDAR_WEEK_HEADERS = ['一', '二', '三', '四', '五', '六', '日'];
    var CALENDAR_CELL_TOTAL = 42;
    var DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
    var TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

    // ---------- DOM 引用 ----------

    var pageEl = document.getElementById('page');
    var segEl = document.getElementById('seg');
    var headEl = document.getElementById('modeHead');
    var bodyEl = document.getElementById('body');
    var addBarEl = document.getElementById('addBar');
    var editorMaskEl = document.getElementById('editorMask');
    var editorSheetEl = document.getElementById('editorSheet');
    var editorTitleEl = document.getElementById('editorTitle');
    var editorDateTextEl = document.getElementById('editorDateText');
    var sheetErrorEl = document.getElementById('sheetError');
    var formTitleEl = document.getElementById('formTitle');
    var formNoteEl = document.getElementById('formNote');
    var formStartEl = document.getElementById('formStart');
    var formEndEl = document.getElementById('formEnd');
    var timeGroupEl = document.getElementById('timeGroup');
    var clearTimeBtn = document.getElementById('clearTime');
    var deleteBtnEl = document.getElementById('deleteBtn');
    var saveBtnEl = document.getElementById('saveBtn');
    var toastEl = document.getElementById('toast');
    var toastTimer = null;

    // ---------- 状态 ----------

    var state = {
        viewState: 'loading',
        errorMessage: '加载失败，请稍后重试',
        mode: 'day',
        selectedDate: '',
        weekStart: '',
        calendarMonth: '',
        allItems: []
    };

    var editor = {
        open: false,
        mode: 'create',
        scope: 'day',
        editingId: ''
    };

    // ---------- 日期与文本工具 ----------

    function pad(value) {
        return value < 10 ? '0' + String(value) : String(value);
    }

    function formatDate(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate());
    }

    function parseDate(dateText) {
        var parts = String(dateText).split('-');
        return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    }

    function addDays(date, days) {
        var target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        target.setDate(target.getDate() + days);
        return target;
    }

    // 一周从周一开始
    function getWeekStart(date) {
        var target = new Date(date.getFullYear(), date.getMonth(), date.getDate());
        var offset = (target.getDay() + 6) % 7;
        target.setDate(target.getDate() - offset);
        return target;
    }

    function formatMonthKey(date) {
        return date.getFullYear() + '-' + pad(date.getMonth() + 1);
    }

    function formatWeekRange(start, end) {
        var sameYear = start.getFullYear() === end.getFullYear();
        var sameMonth = sameYear && start.getMonth() === end.getMonth();
        var startLabel = (sameYear ? '' : start.getFullYear() + '年')
            + (start.getMonth() + 1) + '月' + start.getDate() + '日';
        if (sameMonth) {
            return startLabel + ' - ' + end.getDate() + '日';
        }
        var endLabel = (sameYear ? '' : end.getFullYear() + '年')
            + (end.getMonth() + 1) + '月' + end.getDate() + '日';
        return startLabel + ' - ' + endLabel;
    }

    function formatWeekTitle(weekStartText) {
        var start = parseDate(weekStartText);
        return formatWeekRange(start, addDays(start, 6));
    }

    function formatDayTitle(dateText) {
        var date = parseDate(dateText);
        var yearPrefix = date.getFullYear() === new Date().getFullYear()
            ? ''
            : date.getFullYear() + '年';
        return yearPrefix + (date.getMonth() + 1) + '月' + date.getDate() + '日';
    }

    function formatDateLabel(dateText) {
        var date = parseDate(dateText);
        return formatDayTitle(dateText) + ' ' + WEEKDAYS[date.getDay()];
    }

    function formatDateTime(date) {
        var offset = -date.getTimezoneOffset();
        var sign = offset >= 0 ? '+' : '-';
        var abs = Math.abs(offset);
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate())
            + 'T' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds())
            + sign + pad(Math.floor(abs / 60)) + ':' + pad(abs % 60);
    }

    // 导出备份：与小程序版保持同一份 JSON 结构，包含全部每日计划与一周总计划
    function buildExportPayload(items) {
        var list = Array.isArray(items) ? items : [];
        return {
            app: '我有一计',
            format: 'wbyj-plan-backup',
            version: 1,
            exportedAt: formatDateTime(new Date()),
            count: list.length,
            items: list
        };
    }

    function buildExportFileName() {
        return '我有一计-备份-' + formatDate(new Date()) + '.json';
    }

    function formatTimeRange(startTime, endTime) {
        var start = typeof startTime === 'string' ? startTime : '';
        var end = typeof endTime === 'string' ? endTime : '';
        if (start !== '' && end !== '') {
            return start + ' - ' + end;
        }
        if (start !== '') {
            return start + ' 起';
        }
        if (end !== '') {
            return end + ' 前';
        }
        return '';
    }

    function getTimeSortKey(item) {
        if (typeof item.startTime === 'string' && item.startTime !== '') {
            return item.startTime;
        }
        if (typeof item.endTime === 'string' && item.endTime !== '') {
            return item.endTime;
        }
        return '';
    }

    // 未完成在前、已完成在后；同一状态内按时间段排序（有时间的按开始/结束时间升序在前，无时间的按创建顺序排后）
    function compareForDisplay(left, right) {
        if (left.done !== right.done) {
            return left.done ? 1 : -1;
        }
        var leftKey = getTimeSortKey(left);
        var rightKey = getTimeSortKey(right);
        if (leftKey !== '' && rightKey !== '') {
            if (leftKey !== rightKey) {
                return leftKey < rightKey ? -1 : 1;
            }
            return left.createdAt - right.createdAt;
        }
        if (leftKey !== '' || rightKey !== '') {
            return leftKey !== '' ? -1 : 1;
        }
        return left.createdAt - right.createdAt;
    }

    function escapeHtml(value) {
        return String(value)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    // ---------- 本地存储（与小程序版同一份数据结构，改存 localStorage） ----------

    var idCounter = 0;

    function normalizeText(value) {
        return typeof value === 'string' ? value.trim() : '';
    }

    function parseTimeField(raw) {
        if (raw === undefined || raw === null || raw === '') {
            return { value: '', valid: true };
        }
        if (typeof raw !== 'string') {
            return { value: '', valid: false };
        }
        var text = raw.trim();
        if (text === '') {
            return { value: '', valid: true };
        }
        if (!TIME_PATTERN.test(text)) {
            return { value: '', valid: false };
        }
        return { value: text, valid: true };
    }

    function normalizeTime(raw) {
        var parsed = parseTimeField(raw);
        return parsed.valid ? parsed.value : '';
    }

    function isStoredItem(item) {
        if (item === null || typeof item !== 'object') {
            return false;
        }
        if (typeof item.id !== 'string' && typeof item.id !== 'number') {
            return false;
        }
        if (typeof item.title !== 'string') {
            return false;
        }
        if (typeof item.createdAt !== 'number' || typeof item.updatedAt !== 'number') {
            return false;
        }
        if (item.scope === 'week') {
            return typeof item.weekStart === 'string' && DATE_PATTERN.test(item.weekStart);
        }
        // 旧数据没有 scope 字段，统一按每日计划处理
        return typeof item.date === 'string' && DATE_PATTERN.test(item.date);
    }

    function normalizeItem(item) {
        var scope = item.scope === 'week' ? 'week' : 'day';
        return {
            id: String(item.id),
            scope: scope,
            date: scope === 'week' ? '' : item.date,
            weekStart: scope === 'week' ? item.weekStart : '',
            title: item.title,
            note: typeof item.note === 'string' ? item.note : '',
            startTime: scope === 'week' ? '' : normalizeTime(item.startTime),
            endTime: scope === 'week' ? '' : normalizeTime(item.endTime),
            done: item.done === true,
            createdAt: item.createdAt,
            updatedAt: item.updatedAt
        };
    }

    function readStoredItems() {
        var raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) {
            return [];
        }
        var value;
        try {
            value = JSON.parse(raw);
        } catch (err) {
            return [];
        }
        if (!Array.isArray(value)) {
            return [];
        }
        return value.filter(isStoredItem).map(normalizeItem);
    }

    function writeStoredItems(items) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    }

    function createItemId(timestamp) {
        idCounter = (idCounter + 1) % 1000000;
        return String(timestamp) + '-' + String(idCounter);
    }

    function errorMessage(err) {
        if (err && typeof err === 'object' && typeof err.message === 'string' && err.message !== '') {
            return err.message;
        }
        return '存储读写失败';
    }

    function createItem(payload) {
        try {
            var source = payload || {};
            var title = normalizeText(source.title);
            if (title === '') {
                return { data: null, error: { message: '请填写计划内容' } };
            }
            var scope = source.scope === 'week' ? 'week' : 'day';
            var date = '';
            var weekStart = '';
            if (scope === 'week') {
                weekStart = normalizeText(source.weekStart);
                if (!DATE_PATTERN.test(weekStart)) {
                    return { data: null, error: { message: '缺少周起始日期' } };
                }
            } else {
                date = normalizeText(source.date);
                if (!DATE_PATTERN.test(date)) {
                    return { data: null, error: { message: '缺少计划日期' } };
                }
            }
            var startParsed = parseTimeField(source.startTime);
            var endParsed = parseTimeField(source.endTime);
            if (!startParsed.valid || !endParsed.valid) {
                return { data: null, error: { message: '时间段格式不正确' } };
            }

            var now = Date.now();
            var item = {
                id: createItemId(now),
                scope: scope,
                date: date,
                weekStart: weekStart,
                title: title,
                note: normalizeText(source.note),
                startTime: scope === 'week' ? '' : startParsed.value,
                endTime: scope === 'week' ? '' : endParsed.value,
                done: false,
                createdAt: now,
                updatedAt: now
            };
            var items = readStoredItems();
            items.push(item);
            writeStoredItems(items);
            return { data: item, error: null };
        } catch (err) {
            return { data: null, error: { message: errorMessage(err) } };
        }
    }

    function buildPatch(source) {
        var patch = {};
        if (Object.prototype.hasOwnProperty.call(source, 'title')) {
            var title = normalizeText(source.title);
            if (title !== '') {
                patch.title = title;
            }
        }
        if (Object.prototype.hasOwnProperty.call(source, 'note') && typeof source.note === 'string') {
            patch.note = normalizeText(source.note);
        }
        if (Object.prototype.hasOwnProperty.call(source, 'startTime')) {
            var startParsed = parseTimeField(source.startTime);
            if (!startParsed.valid) {
                return { patch: null, error: { message: '时间段格式不正确' } };
            }
            patch.startTime = startParsed.value;
        }
        if (Object.prototype.hasOwnProperty.call(source, 'endTime')) {
            var endParsed = parseTimeField(source.endTime);
            if (!endParsed.valid) {
                return { patch: null, error: { message: '时间段格式不正确' } };
            }
            patch.endTime = endParsed.value;
        }
        if (Object.prototype.hasOwnProperty.call(source, 'done') && typeof source.done === 'boolean') {
            patch.done = source.done;
        }
        return { patch: patch, error: null };
    }

    function updateItem(id, patch) {
        try {
            var built = buildPatch(patch || {});
            if (built.error) {
                return { data: null, error: built.error };
            }
            var writable = built.patch;
            if (Object.keys(writable).length === 0) {
                return { data: null, error: { message: '没有可提交的内容' } };
            }
            var items = readStoredItems();
            var index = -1;
            for (var i = 0; i < items.length; i += 1) {
                if (items[i].id === String(id)) {
                    index = i;
                    break;
                }
            }
            if (index === -1) {
                return { data: null, error: { message: '这条计划可能已被删除' } };
            }
            var current = items[index];
            var next = {
                id: current.id,
                scope: current.scope,
                date: current.date,
                weekStart: current.weekStart,
                title: writable.title === undefined ? current.title : writable.title,
                note: writable.note === undefined ? current.note : writable.note,
                startTime: writable.startTime === undefined ? current.startTime : writable.startTime,
                endTime: writable.endTime === undefined ? current.endTime : writable.endTime,
                done: writable.done === undefined ? current.done : writable.done,
                createdAt: current.createdAt,
                updatedAt: Date.now()
            };
            if (next.scope === 'week') {
                next.date = '';
                next.startTime = '';
                next.endTime = '';
            } else {
                next.weekStart = '';
            }
            items[index] = next;
            writeStoredItems(items);
            return { data: next, error: null };
        } catch (err) {
            return { data: null, error: { message: errorMessage(err) } };
        }
    }

    function removeItem(id) {
        try {
            var items = readStoredItems();
            var filtered = items.filter(function (item) {
                return item.id !== String(id);
            });
            if (filtered.length === items.length) {
                return { data: null, error: { message: '这条计划可能已被删除' } };
            }
            writeStoredItems(filtered);
            return { data: { removed: 1 }, error: null };
        } catch (err) {
            return { data: null, error: { message: errorMessage(err) } };
        }
    }

    // ---------- 视图数据计算 ----------

    function mapViewItem(item) {
        var timeText = formatTimeRange(item.startTime, item.endTime);
        return {
            id: String(item.id),
            scope: item.scope,
            title: item.title,
            note: item.note,
            done: item.done === true,
            hasNote: item.note !== '',
            timeText: timeText,
            hasTime: timeText !== ''
        };
    }

    function computeDay(items) {
        var selectedDate = state.selectedDate;
        var dayItems = items.filter(function (item) {
            return item.scope === 'day' && item.date === selectedDate;
        });
        var total = dayItems.length;
        var doneCount = dayItems.filter(function (item) {
            return item.done;
        }).length;
        var summaryText = '';
        if (total > 0) {
            summaryText = doneCount === total
                ? '共 ' + total + ' 项 · 已全部完成'
                : '共 ' + total + ' 项 · 已完成 ' + doneCount + ' 项';
        }
        var date = parseDate(selectedDate);
        return {
            selectedDate: selectedDate,
            dateTitle: (date.getMonth() + 1) + '月' + date.getDate() + '日',
            weekdayText: WEEKDAYS[date.getDay()],
            isToday: selectedDate === formatDate(new Date()),
            total: total,
            items: dayItems.slice().sort(compareForDisplay).map(mapViewItem),
            summaryText: summaryText
        };
    }

    function computeWeek(items) {
        var weekStartKey = state.weekStart;
        var start = parseDate(weekStartKey);
        var todayText = formatDate(new Date());

        var weekItems = items.filter(function (item) {
            return item.scope === 'week' && item.weekStart === weekStartKey;
        }).slice().sort(compareForDisplay);
        var weekDone = weekItems.filter(function (item) {
            return item.done;
        }).length;
        var weekTotalText = '';
        if (weekItems.length > 0) {
            weekTotalText = weekDone === weekItems.length
                ? '已全部完成'
                : '完成 ' + weekDone + ' / ' + weekItems.length;
        }

        var days = [];
        var total = weekItems.length;
        var doneCount = weekDone;
        for (var i = 0; i < 7; i += 1) {
            var date = addDays(start, i);
            var dateText = formatDate(date);
            var dayItems = items.filter(function (item) {
                return item.scope === 'day' && item.date === dateText;
            });
            var dayTotal = dayItems.length;
            var dayDone = dayItems.filter(function (item) {
                return item.done;
            }).length;
            total += dayTotal;
            doneCount += dayDone;
            var progressText = '';
            if (dayTotal > 0) {
                progressText = dayDone === dayTotal
                    ? '已全部完成'
                    : '完成 ' + dayDone + ' / ' + dayTotal;
            }
            days.push({
                date: dateText,
                weekdayLabel: WEEK_DAY_LABELS[i],
                dateLabel: (date.getMonth() + 1) + '月' + date.getDate() + '日',
                isToday: dateText === todayText,
                hasItems: dayTotal > 0,
                progressText: progressText,
                items: dayItems.slice().sort(compareForDisplay).map(mapViewItem)
            });
        }

        var summaryText = '这一周还没有计划';
        if (total > 0) {
            summaryText = doneCount === total
                ? '共 ' + total + ' 项 · 已全部完成'
                : '共 ' + total + ' 项 · 已完成 ' + doneCount + ' 项';
        }

        return {
            weekStart: weekStartKey,
            weekTitle: formatWeekTitle(weekStartKey),
            isCurrentWeek: weekStartKey === formatDate(getWeekStart(new Date())),
            summaryText: summaryText,
            weekTotals: weekItems.map(mapViewItem),
            hasWeekTotals: weekItems.length > 0,
            weekTotalText: weekTotalText,
            days: days
        };
    }

    function buildCalendarCells(monthKey, items) {
        var parts = monthKey.split('-');
        var year = Number(parts[0]);
        var month = Number(parts[1]);
        var firstDay = new Date(year, month - 1, 1);
        var daysInMonth = new Date(year, month, 0).getDate();
        var lead = (firstDay.getDay() + 6) % 7;
        var todayText = formatDate(new Date());

        var stats = {};
        items.forEach(function (item) {
            if (item.scope !== 'day' || item.date.slice(0, 7) !== monthKey) {
                return;
            }
            var stat = stats[item.date] || { total: 0, done: 0 };
            stat.total += 1;
            if (item.done) {
                stat.done += 1;
            }
            stats[item.date] = stat;
        });

        var cells = [];
        var i;
        for (i = 0; i < lead; i += 1) {
            cells.push({ blank: true });
        }
        for (var day = 1; day <= daysInMonth; day += 1) {
            var dateText = monthKey + '-' + pad(day);
            var stat = stats[dateText];
            var hasPlans = !!stat && stat.total > 0;
            var dotClass = 'cal-dot-hidden';
            if (hasPlans) {
                dotClass = stat.done === stat.total ? 'cal-dot-done' : '';
            }
            cells.push({
                blank: false,
                date: dateText,
                day: String(day),
                isToday: dateText === todayText,
                dotClass: dotClass
            });
        }
        while (cells.length < CALENDAR_CELL_TOTAL) {
            cells.push({ blank: true });
        }
        return cells;
    }

    function computeCalendar(items) {
        var monthKey = state.calendarMonth;
        var parts = monthKey.split('-');
        var year = Number(parts[0]);
        var month = Number(parts[1]);
        var total = 0;
        var doneCount = 0;
        items.forEach(function (item) {
            if (item.scope === 'day' && item.date.slice(0, 7) === monthKey) {
                total += 1;
                if (item.done) {
                    doneCount += 1;
                }
            }
        });
        var summaryText = '这个月还没有计划';
        if (total > 0) {
            summaryText = doneCount === total
                ? '共 ' + total + ' 项 · 已全部完成'
                : '共 ' + total + ' 项 · 已完成 ' + doneCount + ' 项';
        }
        return {
            monthKey: monthKey,
            title: year + '年' + month + '月',
            isCurrentMonth: monthKey === formatMonthKey(new Date()),
            summaryText: summaryText,
            cells: buildCalendarCells(monthKey, items)
        };
    }

    function computeHistory(items) {
        var now = new Date();
        var todayText = formatDate(now);
        var yesterdayText = formatDate(addDays(now, -1));

        var pastItems = items.filter(function (item) {
            return item.scope === 'day' && item.date < todayText;
        });
        var doneAll = pastItems.filter(function (item) {
            return item.done;
        }).length;

        var groupMap = {};
        var order = [];
        pastItems.forEach(function (item) {
            if (!groupMap[item.date]) {
                groupMap[item.date] = [];
                order.push(item.date);
            }
            groupMap[item.date].push(item);
        });
        order.sort(function (left, right) {
            return left < right ? 1 : -1;
        });

        var groups = order.map(function (dateText) {
            var date = parseDate(dateText);
            var list = groupMap[dateText];
            var total = list.length;
            var done = list.filter(function (item) {
                return item.done;
            }).length;
            return {
                date: dateText,
                dateTitle: formatDayTitle(dateText),
                weekdayText: WEEKDAYS[date.getDay()],
                tag: dateText === yesterdayText ? '昨天' : '',
                progressText: done === total ? '已全部完成' : '完成 ' + done + ' / ' + total,
                items: list.slice().sort(compareForDisplay).map(mapViewItem)
            };
        });

        var summaryText = '';
        if (pastItems.length > 0) {
            summaryText = doneAll === pastItems.length
                ? '共 ' + pastItems.length + ' 项 · 已全部完成'
                : '共 ' + pastItems.length + ' 项 · 已完成 ' + doneAll + ' 项';
        }
        return { total: pastItems.length, groups: groups, summaryText: summaryText };
    }

    // ---------- 渲染 ----------

    function planItemHtml(item, showNote) {
        var id = escapeHtml(item.id);
        var html = '<div class="plan-item' + (item.done ? ' plan-item-done' : '') + '" data-action="open-edit" data-id="' + id + '">'
            + '<div class="plan-body">'
            + (item.hasTime ? '<span class="plan-time">' + escapeHtml(item.timeText) + '</span>' : '')
            + '<span class="plan-title">' + escapeHtml(item.title) + '</span>'
            + (showNote && item.hasNote ? '<span class="plan-note">' + escapeHtml(item.note) + '</span>' : '')
            + '</div>'
            + '<div class="plan-check-area" data-action="toggle" data-id="' + id + '">'
            + '<div class="done-box' + (item.done ? ' done-box-checked' : '') + '">'
            + (item.done ? '<span class="done-box-mark">✓</span>' : '')
            + '</div>'
            + '</div>'
            + '</div>';
        return html;
    }

    function stateCardHtml(icon, title, desc) {
        return '<div class="state-card">'
            + '<span class="state-icon">' + icon + '</span>'
            + '<span class="state-title">' + title + '</span>'
            + '<span class="state-description">' + desc + '</span>'
            + '</div>';
    }

    function errorCardHtml() {
        return '<div class="state-card state-card-error">'
            + '<span class="state-icon">!</span>'
            + '<span class="state-title">加载失败</span>'
            + '<span class="state-description">' + escapeHtml(state.errorMessage || '加载失败，请稍后重试') + '</span>'
            + '<button type="button" class="primary-button" data-action="retry">重试</button>'
            + '</div>';
    }

    function loadingCardHtml() {
        return '<div class="state-card">'
            + '<span class="spinner"></span>'
            + '<span class="state-title">正在加载</span>'
            + '<span class="state-description">马上就好。</span>'
            + '</div>';
    }

    function dayHead(d) {
        return '<div class="date-bar">'
            + '<button type="button" class="date-arrow" data-action="prev-day"><span class="date-arrow-text">‹</span></button>'
            + '<label class="date-picker">'
            + '<span class="date-display">'
            + '<span class="date-title">' + d.dateTitle + '</span>'
            + '<span class="date-sub"><span class="date-week">' + d.weekdayText + '</span>'
            + (d.isToday ? '<span class="today-tag">今天</span>' : '') + '</span>'
            + '</span>'
            + '<input class="date-native" id="dateInput" type="date" value="' + d.selectedDate + '" min="2000-01-01" max="2099-12-31">'
            + '</label>'
            + '<button type="button" class="date-arrow" data-action="next-day"><span class="date-arrow-text">›</span></button>'
            + '</div>'
            + '<div class="sub-bar"><span class="summary">' + d.summaryText + '</span>'
            + (d.isToday ? '' : '<button type="button" class="link-btn" data-action="back-today">回到今天</button>')
            + '</div>';
    }

    function dayBody(d) {
        if (d.total === 0) {
            return stateCardHtml('＋', '这一天还没有计划', '点下方「添加计划」，记下第一件要做的事。');
        }
        var html = '<div class="plan-list">';
        d.items.forEach(function (item) {
            html += planItemHtml(item, true);
        });
        html += '</div>';
        return html;
    }

    function weekHead(w) {
        return '<div class="date-bar">'
            + '<button type="button" class="date-arrow" data-action="prev-week"><span class="date-arrow-text">‹</span></button>'
            + '<div class="range-display">'
            + '<span class="range-title">' + w.weekTitle + '</span>'
            + '<span class="date-sub"><span class="date-week">周一至周日</span>'
            + (w.isCurrentWeek ? '<span class="today-tag">本周</span>' : '') + '</span>'
            + '</div>'
            + '<button type="button" class="date-arrow" data-action="next-week"><span class="date-arrow-text">›</span></button>'
            + '</div>'
            + '<div class="sub-bar"><span class="summary">' + w.summaryText + '</span>'
            + (w.isCurrentWeek ? '' : '<button type="button" class="link-btn" data-action="back-this-week">回到本周</button>')
            + '</div>';
    }

    function weekBody(w) {
        var html = '<div class="day-card week-total-card">'
            + '<div class="group-header group-header-static">'
            + '<div class="group-date"><span class="group-weekday">一周总计划</span></div>'
            + '<div class="week-total-actions">'
            + (w.weekTotalText !== '' ? '<span class="group-progress">' + w.weekTotalText + '</span>' : '')
            + '<button type="button" class="week-add" data-action="open-create-week">＋ 添加</button>'
            + '</div>'
            + '</div>';
        if (w.hasWeekTotals) {
            w.weekTotals.forEach(function (item) {
                html += planItemHtml(item, false);
            });
        } else {
            html += '<div class="day-empty" data-action="open-create-week"><span class="day-empty-text">还没有一周总计划，点这里添加</span></div>';
        }
        html += '</div>';

        w.days.forEach(function (day) {
            html += '<div class="day-card' + (day.isToday ? ' day-card-today' : '') + '">'
                + '<div class="group-header" data-action="open-day" data-date="' + day.date + '">'
                + '<div class="group-date">'
                + '<span class="group-weekday' + (day.isToday ? ' group-weekday-today' : '') + '">' + day.weekdayLabel + '</span>'
                + '<span class="group-date-text">' + day.dateLabel + '</span>'
                + (day.isToday ? '<span class="today-tag">今天</span>' : '')
                + '</div>'
                + '<span class="group-progress">' + day.progressText + '</span>'
                + '</div>';
            if (day.hasItems) {
                day.items.forEach(function (item) {
                    html += planItemHtml(item, false);
                });
            } else {
                html += '<div class="day-empty" data-action="open-day" data-date="' + day.date + '"><span class="day-empty-text">暂无计划</span></div>';
            }
            html += '</div>';
        });
        return html;
    }

    function calendarHead(c) {
        return '<div class="date-bar">'
            + '<button type="button" class="date-arrow" data-action="prev-month"><span class="date-arrow-text">‹</span></button>'
            + '<div class="range-display">'
            + '<span class="date-title">' + c.title + '</span>'
            + '<span class="date-sub">' + (c.isCurrentMonth ? '<span class="today-tag">本月</span>' : '') + '</span>'
            + '</div>'
            + '<button type="button" class="date-arrow" data-action="next-month"><span class="date-arrow-text">›</span></button>'
            + '</div>'
            + '<div class="sub-bar"><span class="summary">' + c.summaryText + '</span>'
            + '<button type="button" class="link-btn" data-action="back-today">回到今天</button>'
            + '</div>';
    }

    function calendarBody(c) {
        var html = '<div class="calendar-card"><div class="cal-weekdays">';
        CALENDAR_WEEK_HEADERS.forEach(function (header) {
            html += '<span class="cal-weekday">' + header + '</span>';
        });
        html += '</div><div class="cal-grid">';
        c.cells.forEach(function (cell) {
            if (cell.blank) {
                html += '<div class="cal-cell cal-cell-blank"></div>';
                return;
            }
            html += '<div class="cal-cell" data-action="open-day" data-date="' + cell.date + '">'
                + '<div class="cal-day' + (cell.isToday ? ' cal-day-today' : '') + '"><span class="cal-day-text">' + cell.day + '</span></div>'
                + '<div class="cal-dot ' + cell.dotClass + '"></div>'
                + '</div>';
        });
        html += '</div><div class="cal-legend">'
            + '<span class="legend-item"><span class="legend-dot"></span><span class="legend-text">有待完成</span></span>'
            + '<span class="legend-item"><span class="legend-dot legend-dot-done"></span><span class="legend-text">已全部完成</span></span>'
            + '</div></div>';
        return html;
    }

    function historyHead(h) {
        return '<div class="history-head">'
            + '<span class="history-title">历史计划</span>'
            + '<span class="history-sub">今天之前的记录</span>'
            + '</div>'
            + '<div class="sub-bar"><span class="summary">' + h.summaryText + '</span>'
            + '<span class="sub-actions">'
            + '<button type="button" class="link-btn" data-action="export">导出</button>'
            + '<button type="button" class="link-btn" data-action="back-today">回到今天</button>'
            + '</span></div>';
    }

    function historyBody(h) {
        if (h.total === 0) {
            return stateCardHtml('○', '还没有历史计划', '今天之前记录的计划会出现在这里。');
        }
        var html = '<div class="history-list">';
        h.groups.forEach(function (group) {
            html += '<div class="history-group">'
                + '<div class="group-header" data-action="open-day" data-date="' + group.date + '">'
                + '<div class="group-date">'
                + '<span class="group-date-text">' + group.dateTitle + '</span>'
                + '<span class="group-week">' + group.weekdayText + '</span>'
                + (group.tag !== '' ? '<span class="today-tag">' + group.tag + '</span>' : '')
                + '</div>'
                + '<span class="group-progress">' + group.progressText + '</span>'
                + '</div>';
            group.items.forEach(function (item) {
                html += planItemHtml(item, true);
            });
            html += '</div>';
        });
        html += '</div>';
        return html;
    }

    function render() {
        var items = state.allItems || [];

        // 分段切换
        var segButtons = segEl.querySelectorAll('.seg-item');
        for (var i = 0; i < segButtons.length; i += 1) {
            var isActive = segButtons[i].getAttribute('data-mode') === state.mode;
            segButtons[i].classList.toggle('seg-item-active', isActive);
        }

        var withAdd = state.mode === 'day';
        pageEl.classList.toggle('page-with-add', withAdd);
        addBarEl.classList.toggle('hidden', !withAdd);

        if (state.viewState === 'loading' || state.viewState === 'error') {
            var headHtml = '';
            if (state.viewState === 'error') {
                if (state.mode === 'day') {
                    headHtml = dayHead(computeDay(items));
                } else if (state.mode === 'week') {
                    headHtml = weekHead(computeWeek(items));
                } else if (state.mode === 'calendar') {
                    headHtml = calendarHead(computeCalendar(items));
                } else {
                    headHtml = historyHead(computeHistory(items));
                }
            }
            headEl.innerHTML = headHtml;
            bodyEl.innerHTML = state.viewState === 'error' ? errorCardHtml() : loadingCardHtml();
            return;
        }

        var view;
        if (state.mode === 'week') {
            var w = computeWeek(items);
            view = { head: weekHead(w), body: weekBody(w) };
        } else if (state.mode === 'calendar') {
            var c = computeCalendar(items);
            view = { head: calendarHead(c), body: calendarBody(c) };
        } else if (state.mode === 'history') {
            var h = computeHistory(items);
            view = { head: historyHead(h), body: historyBody(h) };
        } else {
            var d = computeDay(items);
            view = { head: dayHead(d), body: dayBody(d) };
        }
        headEl.innerHTML = view.head;
        bodyEl.innerHTML = view.body;
    }

    function loadItems() {
        try {
            state.allItems = readStoredItems();
            state.viewState = 'ready';
        } catch (err) {
            state.viewState = 'error';
            state.errorMessage = errorMessage(err) || '加载失败，请稍后重试';
        }
        render();
    }

    function findItemById(itemId) {
        var items = state.allItems || [];
        for (var i = 0; i < items.length; i += 1) {
            if (items[i].id === itemId) {
                return items[i];
            }
        }
        return null;
    }

    // ---------- 视图切换与日期跳转 ----------

    function switchMode(nextMode) {
        if (!nextMode || nextMode === state.mode) {
            return;
        }
        closeEditor();
        state.mode = nextMode;
        if (state.mode === 'week') {
            state.weekStart = formatDate(getWeekStart(parseDate(state.selectedDate)));
        }
        if (state.mode === 'calendar') {
            state.calendarMonth = state.selectedDate.slice(0, 7);
        }
        render();
    }

    function openDay(dateText) {
        if (!dateText) {
            return;
        }
        closeEditor();
        state.selectedDate = dateText;
        state.mode = 'day';
        render();
    }

    function shiftDay(delta) {
        state.selectedDate = formatDate(addDays(parseDate(state.selectedDate), delta));
        render();
    }

    function shiftWeek(delta) {
        state.weekStart = formatDate(addDays(parseDate(state.weekStart), delta));
        render();
    }

    function shiftMonth(delta) {
        var parts = state.calendarMonth.split('-');
        var target = new Date(Number(parts[0]), Number(parts[1]) - 1 + delta, 1);
        state.calendarMonth = formatMonthKey(target);
        render();
    }

    // ---------- 完成状态 ----------

    function handleToggle(itemId) {
        var item = findItemById(itemId);
        if (!item) {
            return;
        }
        var result = updateItem(itemId, { done: !item.done });
        if (result.error) {
            window.alert(result.error.message || '操作失败，请重试');
            return;
        }
        loadItems();
    }

    // ---------- 新增 / 编辑面板 ----------

    function showError(message) {
        sheetErrorEl.textContent = message;
        sheetErrorEl.classList.add('show');
    }

    function hideError() {
        sheetErrorEl.textContent = '';
        sheetErrorEl.classList.remove('show');
    }

    function updateClearTimeVisibility() {
        var hasTime = formStartEl.value !== '' || formEndEl.value !== '';
        clearTimeBtn.classList.toggle('hidden', !hasTime);
    }

    function openEditor(config) {
        editor = {
            open: true,
            mode: config.mode,
            scope: config.scope,
            editingId: config.editingId || ''
        };
        editorTitleEl.textContent = config.title;
        editorDateTextEl.textContent = config.dateText;
        formTitleEl.value = config.formTitle || '';
        formNoteEl.value = config.formNote || '';
        formStartEl.value = config.start || '';
        formEndEl.value = config.end || '';
        timeGroupEl.classList.toggle('hidden', config.scope !== 'day');
        deleteBtnEl.classList.toggle('hidden', config.mode !== 'edit');
        hideError();
        updateClearTimeVisibility();
        editorMaskEl.classList.add('open');
        editorSheetEl.classList.add('open');
    }

    function closeEditor() {
        editor.open = false;
        editorMaskEl.classList.remove('open');
        editorSheetEl.classList.remove('open');
        hideError();
    }

    function openCreate() {
        var d = computeDay(state.allItems || []);
        openEditor({
            mode: 'create',
            scope: 'day',
            editingId: '',
            title: '新增计划',
            dateText: d.dateTitle + ' ' + d.weekdayText,
            formTitle: '',
            formNote: '',
            start: '',
            end: ''
        });
    }

    function openCreateWeek() {
        var w = computeWeek(state.allItems || []);
        openEditor({
            mode: 'create',
            scope: 'week',
            editingId: '',
            title: '新增周计划',
            dateText: w.weekTitle,
            formTitle: '',
            formNote: '',
            start: '',
            end: ''
        });
    }

    function openEditById(itemId) {
        var item = findItemById(itemId);
        if (!item) {
            return;
        }
        var isWeek = item.scope === 'week';
        openEditor({
            mode: 'edit',
            scope: isWeek ? 'week' : 'day',
            editingId: item.id,
            title: '编辑计划',
            dateText: isWeek ? formatWeekTitle(item.weekStart) : formatDateLabel(item.date),
            formTitle: item.title,
            formNote: item.note,
            start: item.startTime,
            end: item.endTime
        });
    }

    function handleSave() {
        var scope = editor.scope === 'week' ? 'week' : 'day';
        var title = typeof formTitleEl.value === 'string' ? formTitleEl.value.trim() : '';
        if (title === '') {
            showError('请填写计划内容');
            return;
        }

        var startTime = '';
        var endTime = '';
        if (scope === 'day') {
            startTime = formStartEl.value || '';
            endTime = formEndEl.value || '';
            if (startTime !== '' && endTime !== '' && endTime <= startTime) {
                showError('结束时间要晚于开始时间');
                return;
            }
        }

        var note = formNoteEl.value || '';
        var result;
        if (editor.mode === 'edit') {
            var patch = scope === 'day'
                ? { title: title, note: note, startTime: startTime, endTime: endTime }
                : { title: title, note: note };
            result = updateItem(editor.editingId, patch);
        } else if (scope === 'week') {
            result = createItem({
                scope: 'week',
                weekStart: state.weekStart,
                title: title,
                note: note
            });
        } else {
            result = createItem({
                scope: 'day',
                date: state.selectedDate,
                title: title,
                note: note,
                startTime: startTime,
                endTime: endTime
            });
        }

        if (result.error) {
            showError(result.error.message || '保存失败，请稍后重试');
            return;
        }
        closeEditor();
        loadItems();
    }

    function handleDelete() {
        if (!editor.editingId) {
            return;
        }
        if (!window.confirm('删除这项计划？删除后不可恢复。')) {
            return;
        }
        var result = removeItem(editor.editingId);
        if (result.error) {
            showError(result.error.message || '删除失败，请稍后重试');
            return;
        }
        closeEditor();
        loadItems();
    }

    function handleClearTime() {
        formStartEl.value = '';
        formEndEl.value = '';
        hideError();
        updateClearTimeVisibility();
    }

    // ---------- 导出 ----------

    function showToast(message) {
        if (!toastEl) {
            return;
        }
        toastEl.textContent = message;
        toastEl.classList.add('show');
        if (toastTimer) {
            window.clearTimeout(toastTimer);
        }
        toastTimer = window.setTimeout(function () {
            toastEl.classList.remove('show');
            toastTimer = null;
        }, 2600);
    }

    function downloadTextFile(fileName, text) {
        var blob = new Blob([text], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var link = document.createElement('a');
        link.href = url;
        link.download = fileName;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        window.setTimeout(function () {
            URL.revokeObjectURL(url);
        }, 1000);
    }

    function handleExport() {
        var items = state.allItems || [];
        if (items.length === 0) {
            showToast('还没有可导出的计划');
            return;
        }

        var text = JSON.stringify(buildExportPayload(items), null, 2);
        var fileName = buildExportFileName();
        var bridge = window.AndroidBridge;

        if (bridge && typeof bridge.saveExport === 'function') {
            var result = '';
            try {
                result = String(bridge.saveExport(fileName, text) || '');
            } catch (err) {
                result = 'ERR:' + errorMessage(err);
            }
            if (result.indexOf('OK:') === 0) {
                showToast('已导出到 ' + result.slice(3));
            } else if (result.indexOf('ERR:') === 0) {
                showToast('导出失败：' + result.slice(4));
            } else {
                showToast('导出失败，请重试');
            }
            return;
        }

        // 在普通浏览器中打开时：直接下载为 JSON 文件
        try {
            downloadTextFile(fileName, text);
            showToast('已导出 ' + fileName);
        } catch (err) {
            showToast('导出失败，请重试');
        }
    }

    // ---------- 事件绑定 ----------

    function onDocumentClick(event) {
        var target = event.target;
        var el = target && target.closest ? target.closest('[data-action]') : null;
        if (!el) {
            return;
        }
        var action = el.getAttribute('data-action');
        var date = el.getAttribute('data-date') || '';
        var id = el.getAttribute('data-id') || '';

        switch (action) {
            case 'switch-mode':
                switchMode(el.getAttribute('data-mode'));
                break;
            case 'prev-day':
                shiftDay(-1);
                break;
            case 'next-day':
                shiftDay(1);
                break;
            case 'back-today':
                openDay(formatDate(new Date()));
                break;
            case 'prev-week':
                shiftWeek(-7);
                break;
            case 'next-week':
                shiftWeek(7);
                break;
            case 'back-this-week':
                state.weekStart = formatDate(getWeekStart(new Date()));
                render();
                break;
            case 'prev-month':
                shiftMonth(-1);
                break;
            case 'next-month':
                shiftMonth(1);
                break;
            case 'open-day':
                openDay(date);
                break;
            case 'open-create':
                openCreate();
                break;
            case 'open-create-week':
                openCreateWeek();
                break;
            case 'open-edit':
                openEditById(id);
                break;
            case 'toggle':
                handleToggle(id);
                break;
            case 'retry':
                loadItems();
                break;
            case 'export':
                handleExport();
                break;
            case 'close-editor':
                closeEditor();
                break;
            default:
                break;
        }
    }

    function onDocumentChange(event) {
        var target = event.target;
        if (target && target.id === 'dateInput') {
            var value = target.value;
            if (value && value !== state.selectedDate) {
                state.selectedDate = value;
                render();
            }
        }
    }

    function bindEvents() {
        document.addEventListener('click', onDocumentClick);
        document.addEventListener('change', onDocumentChange);
        saveBtnEl.addEventListener('click', handleSave);
        deleteBtnEl.addEventListener('click', handleDelete);
        clearTimeBtn.addEventListener('click', handleClearTime);
        formStartEl.addEventListener('input', updateClearTimeVisibility);
        formEndEl.addEventListener('input', updateClearTimeVisibility);
        formTitleEl.addEventListener('input', hideError);
        formNoteEl.addEventListener('input', hideError);
    }

    // ---------- 启动 ----------

    function init() {
        var today = new Date();
        state.selectedDate = formatDate(today);
        state.weekStart = formatDate(getWeekStart(today));
        state.calendarMonth = formatMonthKey(today);
        bindEvents();
        render();
        loadItems();
    }

    init();
})();
