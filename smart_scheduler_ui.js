/* ==========================================================================
   Ayron AI Smart Timetable Scheduler — Frontend Controller
   Integrates:
   - Gemini API (Free-Tier: gemini-4-hydrogen, gemini-3.8-flash, gemini-3.5-flash-lite)
   - Google OAuth 2.0 (Server-side PKCE Redirect + Firebase Google OAuth Popup)
   - Google Calendar API v3 (Conflict Checking, Multi-Task Sync, Completion Status)
   - Automatic & 1-Click Unfinished Task Rescheduler
   ========================================================================== */

(function initAyronSmartScheduler() {
    const el = selector => document.querySelector(selector);

    const openSmartSchedulerBtn = el("#openSmartSchedulerBtn");
    const sidebarSmartBadge = el("#sidebarSmartBadge");
    const topSmartScheduleBtn = el("#topSmartScheduleBtn");
    const topSmartCount = el("#topSmartCount");
    const launchpadSmartScheduleBtn = el("#launchpadSmartScheduleBtn");
    const smartBackToChatBtn = el("#smartBackToChatBtn");

    const geminiKeyStatusBtn = el("#geminiKeyStatusBtn");
    const geminiStatusDot = el("#geminiStatusDot");
    const geminiKeyStatusLabel = el("#geminiKeyStatusLabel");
    const geminiSetupDrawer = el("#geminiSetupDrawer");
    const closeGeminiDrawerBtn = el("#closeGeminiDrawerBtn");
    const smartGeminiKeyInput = el("#smartGeminiKeyInput");
    const smartGeminiModelSelect = el("#smartGeminiModelSelect");
    const saveGeminiKeyBtn = el("#saveGeminiKeyBtn");
    const clearGeminiKeyBtn = el("#clearGeminiKeyBtn");

    const gcalConnectBtn = el("#gcalConnectBtn");
    const gcalConnectLabel = el("#gcalConnectLabel");
    const gcalRefreshBtn = el("#gcalRefreshBtn");
    const gcalDisconnectBtn = el("#gcalDisconnectBtn");

    const smartStatCalendar = el("#smartStatCalendar");
    const smartStatConflictsChip = el("#smartStatConflictsChip");
    const smartStatBlocks = el("#smartStatBlocks");
    const smartStatHours = el("#smartStatHours");
    const smartStatUnfinished = el("#smartStatUnfinished");
    const rescheduleUnfinishedBtn = el("#rescheduleUnfinishedBtn");
    const autoRescheduleStateText = el("#autoRescheduleStateText");
    const autoRescheduleToggle = el("#autoRescheduleToggle");

    const smartSampleClearBtn = el("#smartSampleClearBtn");
    const smartPromptInput = el("#smartPromptInput");
    const smartHorizonGroup = el("#smartHorizonGroup");
    const smartStartDateInput = el("#smartStartDateInput");
    const smartMaxBlockSelect = el("#smartMaxBlockSelect");
    const smartWorkStartInput = el("#smartWorkStartInput");
    const smartWorkEndInput = el("#smartWorkEndInput");
    const smartBreakWindowSelect = el("#smartBreakWindowSelect");
    const smartBufferSelect = el("#smartBufferSelect");
    const smartAutoSyncCheck = el("#smartAutoSyncCheck");
    const generateSmartScheduleBtn = el("#generateSmartScheduleBtn");
    const generateSmartScheduleLabel = el("#generateSmartScheduleLabel");
    const extractTasksOnlyBtn = el("#extractTasksOnlyBtn");

    const smartBacklogCount = el("#smartBacklogCount");
    const toggleManualTaskFormBtn = el("#toggleManualTaskFormBtn");
    const manualTaskFormBox = el("#manualTaskFormBox");
    const manualTaskTitle = el("#manualTaskTitle");
    const manualTaskPriority = el("#manualTaskPriority");
    const manualTaskMinutes = el("#manualTaskMinutes");
    const manualTaskDeadline = el("#manualTaskDeadline");
    const manualTaskWindow = el("#manualTaskWindow");
    const addManualTaskBtn = el("#addManualTaskBtn");
    const smartBacklogList = el("#smartBacklogList");

    const smartTabWeeklyCount = el("#smartTabWeeklyCount");
    const smartTabDailyCount = el("#smartTabDailyCount");
    const smartTabGcalCount = el("#smartTabGcalCount");
    const syncToGcalBtn = el("#syncToGcalBtn");
    const rebalanceAllBtn = el("#rebalanceAllBtn");
    const exportSmartIcsBtn = el("#exportSmartIcsBtn");
    const clearSmartScheduleBtn = el("#clearSmartScheduleBtn");

    const smartStrategyBanner = el("#smartStrategyBanner");
    const smartModelUsedBadge = el("#smartModelUsedBadge");
    const smartUtilizationMeta = el("#smartUtilizationMeta");
    const smartStrategySummaryText = el("#smartStrategySummaryText");
    const smartWarningsList = el("#smartWarningsList");

    const smartPaneWeekly = el("#smartPaneWeekly");
    const weeklyTimetableGrid = el("#weeklyTimetableGrid");
    const smartEmptyState = el("#smartEmptyState");
    const smartPaneDaily = el("#smartPaneDaily");
    const dailyDayPicker = el("#dailyDayPicker");
    const smartDailyTimeline = el("#smartDailyTimeline");
    const smartPaneGcal = el("#smartPaneGcal");
    const gcalEventsHeaderLabel = el("#gcalEventsHeaderLabel");
    const gcalEventsList = el("#gcalEventsList");

    if (!el("#smartSchedulerSection")) return;

    const SAMPLE_PROMPTS = {
        exam: "Prepare for Operating Systems exam (4 hours total, critical priority, due in 3 days, mornings preferred), complete DBMS normalization lab report (2 hours, high priority, due tomorrow 6 PM), revise Computer Networks flashcards (60 mins, medium priority), and take a 45-min evening walk daily.",
        dev: "Implement Google OAuth & REST API integration (3 hours, critical priority, finish by tomorrow 5 PM), review 3 open pull requests (60 mins, high priority, morning), write unit & integration tests (90 mins, high priority), and update README documentation (45 mins, low priority).",
        balance: "Deep-work system architecture design (3 hours split into focused blocks, high priority, mornings), client sprint presentation deck (90 mins, urgent, due tomorrow afternoon), inbox & admin cleanup (30 mins, low priority, afternoon), and 45-minute strength workout in the evening."
    };

    let serverConfig = {
        geminiConfigured: false,
        geminiDefaultModel: "gemini-4-hydrogen",
        serverGoogleOAuthConfigured: false,
        calendarConnected: false,
        calendarEmail: null,
        canSaveLocalEnvKey: false
    };

    let selectedHorizon = "weekly";
    let activeSmartTab = "weekly";
    let selectedDailyDate = getLocalDateIso(new Date());
    let liveGcalEvents = [];
    let isBusyWorking = false;
    let autoRescheduledBlockMemory = new Set();

    function getLocalDateIso(dateObj) {
        const y = dateObj.getFullYear();
        const m = String(dateObj.getMonth() + 1).padStart(2, "0");
        const d = String(dateObj.getDate()).padStart(2, "0");
        return `${y}-${m}-${d}`;
    }

    function getClientTimezoneInfo() {
        const tzName = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        const utcOffsetMinutes = -new Date().getTimezoneOffset();
        return { timezone: tzName, utcOffsetMinutes };
    }

    function notify(msg) {
        if (typeof window.showToast === "function") {
            window.showToast(msg);
        } else {
            const toast = el("#toast");
            if (toast) {
                toast.textContent = msg;
                toast.classList.add("show");
                window.setTimeout(() => toast.classList.remove("show"), 3000);
            }
        }
    }

    function getUserStorageKey(suffix) {
        const uid = window.rushoAuth?.getUserId?.() || "local";
        return `ayronSmart_${suffix}:${uid}`;
    }

    function getSessionGeminiKey() {
        return (sessionStorage.getItem("ayronGeminiApiKey") || "").trim();
    }

    function getClientGcalToken() {
        const raw = sessionStorage.getItem("ayronGcalTokenData");
        if (!raw) return null;
        try {
            const parsed = JSON.parse(raw);
            if (parsed.expiresAt && Date.now() < parsed.expiresAt && parsed.accessToken) {
                return parsed;
            }
        } catch (_) {
            // ignore malformed cache
        }
        sessionStorage.removeItem("ayronGcalTokenData");
        return null;
    }

    function saveClientGcalToken(accessToken, email, ttlSeconds = 3300) {
        sessionStorage.setItem("ayronGcalTokenData", JSON.stringify({
            accessToken,
            email: email || null,
            expiresAt: Date.now() + ttlSeconds * 1000
        }));
    }

    function loadSmartState() {
        try {
            const raw = localStorage.getItem(getUserStorageKey("state"));
            if (raw) {
                const parsed = JSON.parse(raw);
                return {
                    tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
                    scheduledBlocks: Array.isArray(parsed.scheduledBlocks) ? parsed.scheduledBlocks : [],
                    strategySummary: parsed.strategySummary || "",
                    warnings: Array.isArray(parsed.warnings) ? parsed.warnings : [],
                    modelUsed: parsed.modelUsed || "",
                    utilizationPercent: parsed.utilizationPercent || 0,
                    conflictsAvoidedCount: parsed.conflictsAvoidedCount || 0,
                    horizon: parsed.horizon || "weekly",
                    startDate: parsed.startDate || getLocalDateIso(new Date())
                };
            }
        } catch (err) {
            console.error("Failed reading Smart Scheduler state:", err);
        }
        return {
            tasks: [],
            scheduledBlocks: [],
            strategySummary: "",
            warnings: [],
            modelUsed: "",
            utilizationPercent: 0,
            conflictsAvoidedCount: 0,
            horizon: "weekly",
            startDate: getLocalDateIso(new Date())
        };
    }

    function saveSmartState(nextState) {
        try {
            localStorage.setItem(getUserStorageKey("state"), JSON.stringify(nextState));
        } catch (err) {
            console.error("Failed saving Smart Scheduler state:", err);
        }
    }

    function isAutoRescheduleArmed() {
        const val = localStorage.getItem(getUserStorageKey("autoResched"));
        return val === null ? true : val === "true";
    }

    function setAutoRescheduleArmed(armed) {
        localStorage.setItem(getUserStorageKey("autoResched"), String(Boolean(armed)));
        syncAutoRescheduleSwitch();
    }

    async function smartFetch(url, options = {}) {
        if (!window.rushoAuth?.getIdToken) {
            throw new Error("Sign in first to use the AI Smart Scheduler.");
        }
        const idToken = await window.rushoAuth.getIdToken();
        const headers = new Headers(options.headers || {});
        headers.set("Authorization", `Bearer ${idToken}`);

        const sessionGeminiKey = getSessionGeminiKey();
        if (sessionGeminiKey) {
            headers.set("X-Gemini-Api-Key", sessionGeminiKey);
        }
        const gcalToken = getClientGcalToken();
        if (gcalToken?.accessToken) {
            headers.set("X-Google-Access-Token", gcalToken.accessToken);
        }
        return fetch(url, { ...options, headers });
    }

    /* ======================== SERVER CONFIG & OAUTH SYNC ======================== */
    async function refreshSmartConfig() {
        if (!window.rushoAuth?.getUserId?.()) return;
        try {
            const resp = await smartFetch("/api/smart-scheduler/config");
            if (!resp.ok) return;
            const cfg = await resp.json();
            serverConfig = { ...serverConfig, ...cfg };
            if (cfg.geminiDefaultModel && !smartGeminiModelSelect.dataset.userPicked) {
                smartGeminiModelSelect.value = cfg.geminiDefaultModel;
            }
            renderHeaderIntegrationStatus();
            if (isCalendarReady()) {
                await fetchLiveCalendarEvents(true);
            } else {
                renderAllSmartViews();
            }
        } catch (err) {
            console.debug("Smart scheduler config check deferred:", err);
        }
    }

    function isGeminiReady() {
        return Boolean(serverConfig.geminiConfigured || getSessionGeminiKey());
    }

    function isCalendarReady() {
        return Boolean(serverConfig.calendarConnected || getClientGcalToken()?.accessToken);
    }

    function renderHeaderIntegrationStatus() {
        const geminiOk = isGeminiReady();
        geminiStatusDot?.classList.toggle("ready", geminiOk);
        const modelLabel = (smartGeminiModelSelect.value || "gemini-4-hydrogen").replace("gemini-", "Gemini ");
        if (geminiKeyStatusLabel) {
            geminiKeyStatusLabel.textContent = geminiOk ? `${modelLabel} · Ready` : "API Key";
        }

        const clientTok = getClientGcalToken();
        const calOk = isCalendarReady();
        const email = clientTok?.email || serverConfig.calendarEmail;

        gcalConnectBtn?.classList.toggle("connected", calOk);
        if (gcalConnectLabel) {
            gcalConnectLabel.textContent = calOk
                ? `Calendar Linked${email ? ` (${email})` : ""}`
                : "Connect Calendar";
        }
        if (gcalRefreshBtn) gcalRefreshBtn.hidden = !calOk;
        if (gcalDisconnectBtn) gcalDisconnectBtn.hidden = !calOk;

        if (smartStatCalendar) smartStatCalendar.textContent = calOk ? "Connected" : "Offline";

        // Sync Home topbar, composer pill, and Attach menu status
        const topGcalBtn = el("#topGcalConnectBtn");
        const topGcalLabel = el("#topGcalConnectLabel");
        if (topGcalBtn && topGcalLabel) {
            topGcalBtn.classList.toggle("connected", calOk);
            topGcalLabel.textContent = calOk ? "Calendar Linked" : "Connect Calendar";
        }

        const compPill = el("#composerGcalPill");
        const compText = el("#composerGcalText");
        if (compPill && compText) {
            compPill.classList.toggle("connected", calOk);
            compText.textContent = calOk ? "Calendar Live" : "Link Calendar";
        }

        const menuSub = el("#menuGcalSubtext");
        const menuCta = el("#menuGcalCta");
        if (menuSub && menuCta) {
            menuSub.textContent = calOk
                ? `Connected${email ? ` as ${email}` : ""} — click to refresh`
                : "Link calendar for instant chat & image scheduling";
            menuCta.textContent = calOk ? "Synced ✓" : "Connect";
        }
    }

    async function handleConnectGoogleCalendar(force) {
        if (force !== true && isCalendarReady()) {
            await fetchLiveCalendarEvents(false);
            notify("Google Calendar synced.");
            return;
        }
        gcalConnectBtn.disabled = true;
        gcalConnectLabel.textContent = "Connecting…";
        try {
            const startResp = await smartFetch("/api/calendar/oauth/start", { method: "POST" });
            const startData = await startResp.json();
            if (!startResp.ok) throw new Error(startData.error || "Could not start Google OAuth.");

            if (startData.mode === "server_oauth" && startData.authUrl) {
                window.location.assign(startData.authUrl);
                return;
            }

            // Seamless Free-Tier Firebase Google OAuth Popup with Calendar Scopes
            if (!window.rushoAuth?.connectGoogleCalendarPopup) {
                throw new Error("Google Sign-In popup helper is unavailable.");
            }
            const { accessToken, email } = await window.rushoAuth.connectGoogleCalendarPopup();
            saveClientGcalToken(accessToken, email, 3300);

            await smartFetch("/api/calendar/token-sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accessToken, email, expiresIn: 3300 })
            });

            serverConfig.calendarConnected = true;
            serverConfig.calendarEmail = email;
            renderHeaderIntegrationStatus();
            await fetchLiveCalendarEvents(false);
            notify("Google Calendar connected! Existing events loaded for conflict avoidance.");
        } catch (err) {
            console.error("Google Calendar OAuth failed:", err);
            notify(err.message || "Google Calendar authorization was cancelled or failed.");
            renderHeaderIntegrationStatus();
        } finally {
            gcalConnectBtn.disabled = false;
        }
    }

    async function handleDisconnectGoogleCalendar() {
        sessionStorage.removeItem("ayronGcalTokenData");
        try {
            await smartFetch("/api/calendar/disconnect", { method: "POST" });
        } catch (_) {
            // ignore disconnect network error
        }
        serverConfig.calendarConnected = false;
        serverConfig.calendarEmail = null;
        liveGcalEvents = [];
        renderHeaderIntegrationStatus();
        renderAllSmartViews();
        notify("Disconnected Google Calendar.");
    }

    async function fetchLiveCalendarEvents(silent = true) {
        if (!isCalendarReady()) return;
        const { timezone } = getClientTimezoneInfo();
        const baseDateStr = smartStartDateInput.value || getLocalDateIso(new Date());
        const startDt = new Date(`${baseDateStr}T00:00:00`);
        const endDt = new Date(startDt.getTime() + 8 * 86400000);

        try {
            const url = `/api/calendar/events?start=${encodeURIComponent(startDt.toISOString())}&end=${encodeURIComponent(endDt.toISOString())}&tz=${encodeURIComponent(timezone)}`;
            const resp = await smartFetch(url);
            const data = await resp.json();
            if (!resp.ok) {
                if (data.needsAuth) {
                    sessionStorage.removeItem("ayronGcalTokenData");
                    serverConfig.calendarConnected = false;
                    renderHeaderIntegrationStatus();
                }
                if (!silent) notify(data.error || "Could not fetch Google Calendar events.");
                return;
            }
            liveGcalEvents = Array.isArray(data.events) ? data.events : [];
            renderAllSmartViews();
        } catch (err) {
            if (!silent) notify("Could not reach Google Calendar right now.");
        }
    }

    /* ======================== GEMINI OPTIMIZATION & TASK PARSING ======================== */
    function collectPreferences() {
        const breakVal = smartBreakWindowSelect.value || "13:00-14:00";
        const [breakStart, breakEnd] = breakVal === "none" ? [null, null] : breakVal.split("-");
        return {
            horizon: selectedHorizon,
            horizonDays: selectedHorizon === "daily" ? 1 : 7,
            startDate: smartStartDateInput.value || getLocalDateIso(new Date()),
            workStart: smartWorkStartInput.value || "09:00",
            workEnd: smartWorkEndInput.value || "21:00",
            breakStart,
            breakEnd,
            bufferMinutes: Number(smartBufferSelect.value) || 10,
            maxBlockMinutes: Number(smartMaxBlockSelect.value) || 90
        };
    }

    async function handleExtractTasksOnly() {
        if (isBusyWorking) return;
        const prompt = smartPromptInput.value.trim();
        if (!prompt) {
            notify("Describe your tasks in the prompt box first.");
            smartPromptInput.focus();
            return;
        }
        if (!isGeminiReady()) {
            geminiSetupDrawer.hidden = false;
            smartGeminiKeyInput.focus();
            notify("Paste your free Google AI Studio Gemini API key first.");
            return;
        }

        isBusyWorking = true;
        extractTasksOnlyBtn.disabled = true;
        extractTasksOnlyBtn.textContent = "Parsing…";
        try {
            const { timezone, utcOffsetMinutes } = getClientTimezoneInfo();
            const resp = await smartFetch("/api/smart-scheduler/parse", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt,
                    timezone,
                    utcOffsetMinutes,
                    model: smartGeminiModelSelect.value
                })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) {
                if (data.needsGeminiKey) geminiSetupDrawer.hidden = false;
                throw new Error(data.error || "Task extraction failed.");
            }

            const state = loadSmartState();
            const newTasks = Array.isArray(data.tasks) ? data.tasks : [];
            state.tasks = [...state.tasks, ...newTasks];
            if (data.inferredHorizon) setSmartHorizon(data.inferredHorizon);
            if (data.inferredWorkStart) smartWorkStartInput.value = data.inferredWorkStart;
            if (data.inferredWorkEnd) smartWorkEndInput.value = data.inferredWorkEnd;
            saveSmartState(state);
            renderAllSmartViews();
            notify(`Extracted ${newTasks.length} structured task(s) with ${data.modelUsed}.`);
        } catch (err) {
            notify(err.message || "Could not parse prompt.");
        } finally {
            isBusyWorking = false;
            extractTasksOnlyBtn.disabled = false;
            extractTasksOnlyBtn.textContent = "Parse";
        }
    }

    async function handleOptimizeTimetable() {
        if (isBusyWorking) return;
        const state = loadSmartState();
        const prompt = smartPromptInput.value.trim();
        const pendingTasks = state.tasks.filter(t => !t.completed);

        if (!prompt && pendingTasks.length === 0) {
            notify("Enter a prompt describing your tasks or add tasks to the queue first.");
            smartPromptInput.focus();
            return;
        }
        if (!isGeminiReady()) {
            geminiSetupDrawer.hidden = false;
            smartGeminiKeyInput.focus();
            notify("Paste your free Google AI Studio Gemini API key to generate your timetable.");
            return;
        }

        isBusyWorking = true;
        generateSmartScheduleBtn.disabled = true;
        generateSmartScheduleLabel.textContent = "Optimizing with Gemini…";
        try {
            const prefs = collectPreferences();
            const { timezone, utcOffsetMinutes } = getClientTimezoneInfo();
            const autoSync = Boolean(smartAutoSyncCheck.checked && isCalendarReady());

            const resp = await smartFetch("/api/smart-scheduler/optimize", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt,
                    tasks: state.tasks,
                    existingEvents: liveGcalEvents,
                    preferences: prefs,
                    timezone,
                    utcOffsetMinutes,
                    model: smartGeminiModelSelect.value,
                    autoSyncCalendar: autoSync
                })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) {
                if (data.needsGeminiKey) geminiSetupDrawer.hidden = false;
                throw new Error(data.error || "Timetable optimization failed.");
            }

            const completedTasks = state.tasks.filter(t => t.completed);
            const nextState = {
                tasks: [...(data.tasks || []), ...completedTasks],
                scheduledBlocks: data.scheduledBlocks || [],
                strategySummary: data.strategySummary || "",
                warnings: [
                    ...(data.warnings || []),
                    ...((data.unscheduledTasks || []).map(u => `${u.title} (${u.remainingMinutes}m unscheduled): ${u.reason}`))
                ],
                modelUsed: data.modelUsed || smartGeminiModelSelect.value,
                utilizationPercent: data.metrics?.utilizationPercent || 0,
                conflictsAvoidedCount: data.conflictsAvoidedCount || 0,
                horizon: prefs.horizon,
                startDate: data.startDate || prefs.startDate
            };
            if (Array.isArray(data.existingEvents) && data.existingEvents.length) {
                liveGcalEvents = data.existingEvents;
            }
            selectedDailyDate = nextState.startDate;
            saveSmartState(nextState);
            switchSmartTab(prefs.horizon === "daily" ? "daily" : "weekly");
            renderAllSmartViews();

            const syncMsg = data.calendarSync?.syncedCount
                ? ` & synced ${data.calendarSync.syncedCount} block(s) to Google Calendar!`
                : "!";
            notify(`Optimized ${nextState.scheduledBlocks.length} conflict-free session(s)${syncMsg}`);
        } catch (err) {
            console.error("Smart timetable error:", err);
            notify(err.message || "Could not optimize timetable.");
        } finally {
            isBusyWorking = false;
            generateSmartScheduleBtn.disabled = false;
            generateSmartScheduleLabel.textContent = "Build Timetable";
        }
    }

    /* ======================== GOOGLE CALENDAR PUSH & UNFINISHED RESCHEDULER ======================== */
    async function handlePushScheduleToGoogleCalendar() {
        const state = loadSmartState();
        if (!state.scheduledBlocks.length) {
            notify("Generate a timetable first before syncing to Google Calendar.");
            return;
        }
        if (!isCalendarReady()) {
            await handleConnectGoogleCalendar();
            if (!isCalendarReady()) return;
        }

        syncToGcalBtn.disabled = true;
        syncToGcalBtn.textContent = "Syncing…";
        try {
            const { timezone, utcOffsetMinutes } = getClientTimezoneInfo();
            const resp = await smartFetch("/api/calendar/sync-schedule", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    blocks: state.scheduledBlocks,
                    timezone,
                    utcOffsetMinutes
                })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) {
                if (data.needsAuth) {
                    sessionStorage.removeItem("ayronGcalTokenData");
                    serverConfig.calendarConnected = false;
                    renderHeaderIntegrationStatus();
                }
                throw new Error(data.error || "Could not sync schedule to Google Calendar.");
            }

            state.scheduledBlocks = data.syncedBlocks || state.scheduledBlocks;
            // Propagate googleEventId back onto matching tasks
            const eventByTask = new Map();
            state.scheduledBlocks.forEach(b => {
                if (b.taskId && b.googleEventId && !eventByTask.has(b.taskId)) {
                    eventByTask.set(b.taskId, b.googleEventId);
                }
            });
            state.tasks = state.tasks.map(t => (
                eventByTask.has(t.id) ? { ...t, googleEventId: eventByTask.get(t.id) } : t
            ));
            saveSmartState(state);
            await fetchLiveCalendarEvents(true);
            renderAllSmartViews();
            notify(`Synced ${data.syncedCount || state.scheduledBlocks.length} event(s) to Google Calendar!`);
        } catch (err) {
            notify(err.message || "Google Calendar sync failed.");
        } finally {
            syncToGcalBtn.disabled = false;
            syncToGcalBtn.textContent = "Sync Calendar";
        }
    }

    async function handleRescheduleUnfinished({ includeAllPending = false, singleBlockId = null, trigger = "manual" } = {}) {
        if (isBusyWorking) return;
        if (!isGeminiReady()) {
            if (trigger !== "auto") {
                geminiSetupDrawer.hidden = false;
                notify("Configure your Gemini API key to auto-reschedule unfinished tasks.");
            }
            return;
        }

        const state = loadSmartState();
        const blocksPayload = state.scheduledBlocks.map(b => (
            singleBlockId && b.blockId === singleBlockId ? { ...b, forceReschedule: true } : b
        ));

        isBusyWorking = true;
        rescheduleUnfinishedBtn.disabled = true;
        rebalanceAllBtn.disabled = true;
        if (trigger !== "auto") {
            notify("Analyzing unfinished tasks & live Google Calendar availability…");
        }

        try {
            const prefs = collectPreferences();
            const { timezone, utcOffsetMinutes } = getClientTimezoneInfo();
            const resp = await smartFetch("/api/smart-scheduler/reschedule-unfinished", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    blocks: blocksPayload,
                    tasks: state.tasks,
                    preferences: prefs,
                    timezone,
                    utcOffsetMinutes,
                    model: smartGeminiModelSelect.value,
                    includeAllPending,
                    autoSyncCalendar: isCalendarReady()
                })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) {
                throw new Error(data.error || "Could not reschedule unfinished tasks.");
            }

            if (data.rescheduledCount === 0) {
                if (trigger !== "auto") {
                    notify(data.message || "No overdue unfinished tasks found to reschedule!");
                }
                return;
            }

            const nowMs = Date.now();
            // Keep completed blocks + future blocks that weren't part of the rescheduled set
            const rescheduledTaskIds = new Set((data.scheduledBlocks || []).map(b => b.taskId));
            const preservedBlocks = state.scheduledBlocks.filter(b => {
                if (b.completed) return true;
                if (includeAllPending) return false;
                if (singleBlockId && b.blockId === singleBlockId) return false;
                const endMs = new Date(b.endIso).getTime();
                if (endMs <= nowMs) return false;
                return !rescheduledTaskIds.has(b.taskId);
            });

            state.scheduledBlocks = [...preservedBlocks, ...(data.scheduledBlocks || [])]
                .sort((a, b) => new Date(a.startIso) - new Date(b.startIso));
            state.strategySummary = data.strategySummary || state.strategySummary;
            state.warnings = data.warnings || [];
            state.modelUsed = data.modelUsed || state.modelUsed;
            if (Array.isArray(data.existingEvents)) {
                liveGcalEvents = data.existingEvents;
            }
            saveSmartState(state);
            renderAllSmartViews();

            const msg = `Auto-rescheduled ${data.rescheduledCount} unfinished task(s) into conflict-free slots${data.calendarSync?.syncedCount ? " & updated Google Calendar" : ""}.`;
            notify(msg);
            if (trigger === "auto" && "Notification" in window && Notification.permission === "granted") {
                new Notification("Ayron Smart Scheduler", { body: msg });
            }
        } catch (err) {
            if (trigger !== "auto") {
                notify(err.message || "Rescheduling failed.");
            }
        } finally {
            isBusyWorking = false;
            rescheduleUnfinishedBtn.disabled = false;
            rebalanceAllBtn.disabled = false;
        }
    }

    async function toggleBlockCompletion(blockId) {
        const state = loadSmartState();
        let targetBlock = null;
        state.scheduledBlocks = state.scheduledBlocks.map(b => {
            if (b.blockId !== blockId) return b;
            targetBlock = { ...b, completed: !b.completed };
            return targetBlock;
        });
        if (!targetBlock) return;

        // Check if all blocks of this task are now completed
        const siblingBlocks = state.scheduledBlocks.filter(b => b.taskId === targetBlock.taskId);
        const allDone = siblingBlocks.length > 0 && siblingBlocks.every(b => b.completed);
        state.tasks = state.tasks.map(t => (
            t.id === targetBlock.taskId ? { ...t, completed: allDone } : t
        ));

        saveSmartState(state);
        renderAllSmartViews();

        if (targetBlock.googleEventId && isCalendarReady()) {
            try {
                await smartFetch(`/api/calendar/tasks/${encodeURIComponent(targetBlock.googleEventId)}/status`, {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ completed: targetBlock.completed })
                });
            } catch (err) {
                console.warn("Could not sync completion flag to Google Calendar:", err);
            }
        }
        notify(targetBlock.completed ? `Completed "${targetBlock.title}" ✓` : `Marked "${targetBlock.title}" pending.`);
    }

    /* ======================== RENDERING: TELEMETRY, BACKLOG, WEEKLY GRID & DAILY AGENDA ======================== */
    function formatClockRange(startIso, endIso) {
        const s = new Date(startIso);
        const e = new Date(endIso);
        const fmt = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
        return `${fmt.format(s)} – ${fmt.format(e)}`;
    }

    function countOverdueBlocks(blocks) {
        const now = Date.now();
        return blocks.filter(b => !b.completed && new Date(b.endIso).getTime() <= now);
    }

    function syncAutoRescheduleSwitch() {
        const armed = isAutoRescheduleArmed();
        autoRescheduleToggle.classList.toggle("active", armed);
        autoRescheduleToggle.setAttribute("aria-checked", String(armed));
        autoRescheduleStateText.textContent = armed ? "Armed" : "Paused";
    }

    function renderTelemetryAndBadges(state) {
        const pendingBlocks = state.scheduledBlocks.filter(b => !b.completed);
        const totalMins = state.scheduledBlocks.reduce((acc, b) => acc + (Number(b.durationMinutes) || 0), 0);
        const overdue = countOverdueBlocks(state.scheduledBlocks);
        const busyMeetings = liveGcalEvents.filter(ev => !ev.allDay && !ev.isAyronTask);

        smartStatBlocks.textContent = String(state.scheduledBlocks.length);
        smartStatHours.textContent = `${(totalMins / 60).toFixed(1)}h scheduled`;
        smartStatUnfinished.textContent = String(overdue.length);
        smartStatConflictsChip.textContent = `${busyMeetings.length} busy`;

        if (sidebarSmartBadge) sidebarSmartBadge.textContent = pendingBlocks.length ? String(pendingBlocks.length) : "AI";
        if (topSmartCount) topSmartCount.textContent = String(pendingBlocks.length);
        smartTabDailyCount.textContent = String(state.scheduledBlocks.length);
        smartTabGcalCount.textContent = String(liveGcalEvents.length);
        smartTabWeeklyCount.textContent = state.horizon === "daily" ? "1d" : "7d";

        if (state.strategySummary) {
            smartStrategyBanner.hidden = false;
            smartModelUsedBadge.textContent = (state.modelUsed || "gemini-4-hydrogen").toUpperCase();
            smartUtilizationMeta.textContent = `${state.utilizationPercent || 0}% focus capacity · ${busyMeetings.length || state.conflictsAvoidedCount || 0} calendar event(s) avoided`;
            smartStrategySummaryText.textContent = state.strategySummary;

            smartWarningsList.replaceChildren();
            if (state.warnings && state.warnings.length > 0) {
                smartWarningsList.hidden = false;
                state.warnings.forEach(w => {
                    const li = document.createElement("li");
                    li.textContent = w;
                    smartWarningsList.appendChild(li);
                });
            } else {
                smartWarningsList.hidden = true;
            }
        } else {
            smartStrategyBanner.hidden = true;
        }
    }

    function renderBacklogList(state) {
        smartBacklogCount.textContent = String(state.tasks.length);
        smartBacklogList.replaceChildren();

        state.tasks.forEach(task => {
            const row = document.createElement("div");
            row.className = `backlog-item${task.completed ? " completed" : ""}`;

            const left = document.createElement("div");
            left.className = "backlog-left";

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = Boolean(task.completed);
            checkbox.title = "Mark task completed";
            checkbox.addEventListener("change", () => {
                const next = loadSmartState();
                next.tasks = next.tasks.map(t => t.id === task.id ? { ...t, completed: checkbox.checked } : t);
                next.scheduledBlocks = next.scheduledBlocks.map(b => b.taskId === task.id ? { ...b, completed: checkbox.checked } : b);
                saveSmartState(next);
                renderAllSmartViews();
            });

            const info = document.createElement("div");
            info.className = "backlog-info";
            const title = document.createElement("span");
            title.className = "backlog-title";
            title.textContent = task.title;

            const meta = document.createElement("div");
            meta.className = "backlog-meta";
            const prio = document.createElement("span");
            prio.className = `prio-tag ${task.priority || "medium"}`;
            prio.textContent = task.priority || "medium";
            const dur = document.createElement("span");
            dur.textContent = `${task.estimatedMinutes || 45}m`;
            meta.append(prio, dur);

            if (task.deadlineIso) {
                const dl = document.createElement("span");
                const dlDt = new Date(task.deadlineIso);
                if (!Number.isNaN(dlDt.getTime())) {
                    dl.textContent = `Due ${new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(dlDt)}`;
                    meta.appendChild(dl);
                }
            }

            info.append(title, meta);
            left.append(checkbox, info);

            const delBtn = document.createElement("button");
            delBtn.className = "backlog-remove-btn";
            delBtn.type = "button";
            delBtn.title = "Remove task";
            delBtn.textContent = "×";
            delBtn.addEventListener("click", () => {
                const next = loadSmartState();
                next.tasks = next.tasks.filter(t => t.id !== task.id);
                next.scheduledBlocks = next.scheduledBlocks.filter(b => b.taskId !== task.id);
                saveSmartState(next);
                renderAllSmartViews();
            });

            row.append(left, delBtn);
            smartBacklogList.appendChild(row);
        });
    }

    function getScheduleDaysArray(state) {
        const baseStr = state.startDate || smartStartDateInput.value || getLocalDateIso(new Date());
        const [y, m, d] = baseStr.split("-").map(Number);
        const start = new Date(y, (m || 1) - 1, d || 1);
        const count = state.horizon === "daily" ? 1 : 7;
        const days = [];
        for (let i = 0; i < count; i += 1) {
            const dt = new Date(start);
            dt.setDate(start.getDate() + i);
            days.push(dt);
        }
        return days;
    }

    function renderWeeklyGrid(state) {
        weeklyTimetableGrid.replaceChildren();
        const hasAnyItems = state.scheduledBlocks.length > 0 || liveGcalEvents.some(ev => !ev.allDay);
        smartEmptyState.hidden = hasAnyItems;
        weeklyTimetableGrid.parentElement.hidden = !hasAnyItems;
        if (!hasAnyItems) return;

        const days = getScheduleDaysArray(state);
        const todayIso = getLocalDateIso(new Date());
        const nowMs = Date.now();

        // Exclude Google Calendar events that are already represented in `state.scheduledBlocks`
        const localSyncedIds = new Set(state.scheduledBlocks.map(b => b.googleEventId).filter(Boolean));

        days.forEach(dayDt => {
            const dayIso = getLocalDateIso(dayDt);
            const col = document.createElement("div");
            col.className = `day-column${dayIso === todayIso ? " today" : ""}`;

            const head = document.createElement("div");
            head.className = "day-column-head";
            head.title = "Click to inspect detailed Daily Agenda for this day";
            const dayName = document.createElement("span");
            dayName.className = "day-name";
            dayName.textContent = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(dayDt);
            const dayDate = document.createElement("span");
            dayDate.className = "day-date";
            dayDate.textContent = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(dayDt);
            head.append(dayName, dayDate);
            head.addEventListener("click", () => {
                selectedDailyDate = dayIso;
                switchSmartTab("daily");
                renderDailyAgenda(loadSmartState());
            });

            const stack = document.createElement("div");
            stack.className = "day-events-stack";

            const dayItems = [];
            liveGcalEvents.forEach(ev => {
                if (ev.allDay || localSyncedIds.has(ev.id)) return;
                const evStart = new Date(ev.start);
                if (getLocalDateIso(evStart) === dayIso) {
                    dayItems.push({ kind: "gcal", sortMs: evStart.getTime(), ev });
                }
            });

            state.scheduledBlocks.forEach(blk => {
                const blkStart = new Date(blk.startIso);
                if (getLocalDateIso(blkStart) === dayIso) {
                    dayItems.push({ kind: "ai", sortMs: blkStart.getTime(), blk });
                }
            });

            dayItems.sort((a, b) => a.sortMs - b.sortMs);

            if (dayItems.length === 0) {
                const empty = document.createElement("div");
                empty.className = "day-empty-slot";
                empty.textContent = "Open day";
                stack.appendChild(empty);
            } else {
                dayItems.forEach(entry => {
                    if (entry.kind === "gcal") {
                        const ev = entry.ev;
                        const card = document.createElement("div");
                        card.className = "tt-slot-card gcal-busy";
                        const tRow = document.createElement("div");
                        tRow.className = "tt-time";
                        tRow.innerHTML = "";
                        tRow.append(
                            Object.assign(document.createElement("span"), { textContent: formatClockRange(ev.start, ev.end) }),
                            Object.assign(document.createElement("span"), { textContent: "GCAL" })
                        );
                        const title = document.createElement("div");
                        title.className = "tt-title";
                        title.textContent = ev.summary;
                        card.append(tRow, title);
                        stack.appendChild(card);
                    } else {
                        const blk = entry.blk;
                        const isOverdue = !blk.completed && new Date(blk.endIso).getTime() <= nowMs;
                        const card = document.createElement("div");
                        card.className = `tt-slot-card prio-${blk.priority || "medium"}${blk.completed ? " completed" : ""}${isOverdue ? " overdue" : ""}`;
                        if (blk.reasoning) card.title = blk.reasoning;

                        const tRow = document.createElement("div");
                        tRow.className = "tt-time";
                        tRow.append(
                            Object.assign(document.createElement("span"), { textContent: formatClockRange(blk.startIso, blk.endIso) }),
                            Object.assign(document.createElement("span"), { textContent: `${blk.durationMinutes}m` })
                        );

                        const title = document.createElement("div");
                        title.className = "tt-title";
                        title.textContent = `${blk.title}${blk.partLabel ? ` · ${blk.partLabel}` : ""}`;

                        const foot = document.createElement("div");
                        foot.className = "tt-foot";

                        const doneBtn = document.createElement("button");
                        doneBtn.className = "tt-mini-btn";
                        doneBtn.type = "button";
                        doneBtn.textContent = blk.completed ? "↺ Undo" : "✓ Done";
                        doneBtn.addEventListener("click", () => toggleBlockCompletion(blk.blockId));

                        foot.appendChild(doneBtn);

                        if (!blk.completed) {
                            const moveBtn = document.createElement("button");
                            moveBtn.className = "tt-mini-btn";
                            moveBtn.type = "button";
                            moveBtn.title = "Reschedule this unfinished block into a new conflict-free slot";
                            moveBtn.textContent = "↻ Move";
                            moveBtn.addEventListener("click", () => handleRescheduleUnfinished({ singleBlockId: blk.blockId }));
                            foot.appendChild(moveBtn);
                        } else if (blk.googleEventId) {
                            const syncSpan = document.createElement("span");
                            syncSpan.className = "tt-sync-dot";
                            syncSpan.textContent = "● GCal";
                            foot.appendChild(syncSpan);
                        }

                        card.append(tRow, title, foot);
                        stack.appendChild(card);
                    }
                });
            }

            col.append(head, stack);
            weeklyTimetableGrid.appendChild(col);
        });
    }

    function renderDailyAgenda(state) {
        dailyDayPicker.replaceChildren();
        smartDailyTimeline.replaceChildren();

        const days = getScheduleDaysArray(state);
        const dayIsos = days.map(d => getLocalDateIso(d));
        if (!dayIsos.includes(selectedDailyDate) && dayIsos.length) {
            selectedDailyDate = dayIsos[0];
        }

        days.forEach(dt => {
            const iso = getLocalDateIso(dt);
            const btn = document.createElement("button");
            btn.className = `daily-day-btn${iso === selectedDailyDate ? " active" : ""}`;
            btn.type = "button";
            btn.textContent = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(dt);
            btn.addEventListener("click", () => {
                selectedDailyDate = iso;
                renderDailyAgenda(loadSmartState());
            });
            dailyDayPicker.appendChild(btn);
        });

        const localSyncedIds = new Set(state.scheduledBlocks.map(b => b.googleEventId).filter(Boolean));
        const merged = [];

        liveGcalEvents.forEach(ev => {
            if (ev.allDay || localSyncedIds.has(ev.id)) return;
            if (getLocalDateIso(new Date(ev.start)) === selectedDailyDate) {
                merged.push({ kind: "gcal", sortMs: new Date(ev.start).getTime(), ev });
            }
        });
        state.scheduledBlocks.forEach(blk => {
            if (getLocalDateIso(new Date(blk.startIso)) === selectedDailyDate) {
                merged.push({ kind: "ai", sortMs: new Date(blk.startIso).getTime(), blk });
            }
        });
        merged.sort((a, b) => a.sortMs - b.sortMs);

        if (!merged.length) {
            const empty = document.createElement("p");
            empty.className = "modules-empty";
            empty.textContent = "No events or scheduled blocks on this day yet.";
            smartDailyTimeline.appendChild(empty);
            return;
        }

        merged.forEach(item => {
            const card = document.createElement("article");
            if (item.kind === "gcal") {
                card.className = "timeline-item";
                const badges = document.createElement("div");
                badges.className = "timeline-badges";
                badges.append(
                    Object.assign(document.createElement("span"), { className: "time-node-badge", textContent: formatClockRange(item.ev.start, item.ev.end) }),
                    Object.assign(document.createElement("span"), { className: "cadence-node-badge", textContent: "GOOGLE CALENDAR BUSY" })
                );
                const h3 = document.createElement("h3");
                h3.className = "timeline-title";
                h3.textContent = item.ev.summary;
                card.append(badges, h3);
            } else {
                const blk = item.blk;
                card.className = `timeline-item${blk.completed ? " paused" : ""}`;
                const topRow = document.createElement("div");
                topRow.className = "timeline-top-row";
                const badges = document.createElement("div");
                badges.className = "timeline-badges";
                badges.append(
                    Object.assign(document.createElement("span"), { className: "time-node-badge", textContent: formatClockRange(blk.startIso, blk.endIso) }),
                    Object.assign(document.createElement("span"), { className: `prio-tag ${blk.priority || "medium"}`, textContent: (blk.priority || "medium").toUpperCase() }),
                    Object.assign(document.createElement("span"), { className: "track-node-badge", textContent: `${blk.durationMinutes} MIN · ${blk.category || "DEEP_WORK"}` })
                );
                if (blk.googleEventId) {
                    badges.appendChild(Object.assign(document.createElement("span"), { className: "mode-node-badge", textContent: "SYNCED TO GCAL" }));
                }
                topRow.appendChild(badges);

                const h3 = document.createElement("h3");
                h3.className = "timeline-title";
                h3.textContent = `${blk.title}${blk.partLabel ? ` (${blk.partLabel})` : ""}`;

                const p = document.createElement("p");
                p.className = "timeline-prompt";
                p.textContent = blk.reasoning || "Optimized conflict-free session.";

                const foot = document.createElement("div");
                foot.className = "timeline-footer";
                const dlInfo = document.createElement("span");
                dlInfo.className = "timeline-next-meta";
                dlInfo.textContent = blk.deadlineIso
                    ? `Deadline: ${new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(blk.deadlineIso))}`
                    : (blk.rescheduleCount ? `Auto-rescheduled ${blk.rescheduleCount}x` : "Zero-conflict slot");

                const actions = document.createElement("div");
                actions.className = "timeline-actions";

                const doneBtn = document.createElement("button");
                doneBtn.className = "tl-btn run-now";
                doneBtn.type = "button";
                doneBtn.textContent = blk.completed ? "↺ Mark Pending" : "✓ Mark Completed";
                doneBtn.addEventListener("click", () => toggleBlockCompletion(blk.blockId));
                actions.appendChild(doneBtn);

                if (!blk.completed) {
                    const reschedBtn = document.createElement("button");
                    reschedBtn.className = "tl-btn";
                    reschedBtn.type = "button";
                    reschedBtn.textContent = "↻ Unfinished → Reschedule";
                    reschedBtn.addEventListener("click", () => handleRescheduleUnfinished({ singleBlockId: blk.blockId }));
                    actions.appendChild(reschedBtn);
                }

                foot.append(dlInfo, actions);
                card.append(topRow, h3, p, foot);
            }
            smartDailyTimeline.appendChild(card);
        });
    }

    function renderGoogleCalendarEventsPane() {
        gcalEventsList.replaceChildren();
        if (!isCalendarReady()) {
            gcalEventsHeaderLabel.textContent = "Google Calendar is not connected yet. Click 'Connect Google Calendar' above to check conflicts and sync tasks.";
            return;
        }
        gcalEventsHeaderLabel.textContent = `Showing ${liveGcalEvents.length} live event(s) from your primary Google Calendar across the next 7 days.`;

        liveGcalEvents.forEach(ev => {
            const card = document.createElement("article");
            card.className = "log-entry-card";
            const head = document.createElement("div");
            head.className = "log-entry-head";
            const titleWrap = document.createElement("div");
            titleWrap.className = "log-entry-title";
            titleWrap.append(
                Object.assign(document.createElement("strong"), { textContent: ev.summary }),
                Object.assign(document.createElement("span"), {
                    className: ev.isAyronTask ? "mode-node-badge" : "cadence-node-badge",
                    textContent: ev.isAyronTask ? "AYRON AI TASK" : "EXISTING BUSY EVENT"
                })
            );
            const timeEl = document.createElement("span");
            timeEl.className = "log-entry-time";
            timeEl.textContent = ev.allDay ? `All day · ${ev.start}` : `${new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(new Date(ev.start))} · ${formatClockRange(ev.start, ev.end)}`;
            head.append(titleWrap, timeEl);
            card.appendChild(head);

            if (ev.htmlLink) {
                const foot = document.createElement("div");
                foot.className = "log-entry-foot";
                const link = document.createElement("a");
                link.className = "tl-btn";
                link.href = ev.htmlLink;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                link.textContent = "Open in Google Calendar ↗";
                foot.appendChild(link);
                card.appendChild(foot);
            }
            gcalEventsList.appendChild(card);
        });
    }

    function renderAllSmartViews() {
        const state = loadSmartState();
        renderHeaderIntegrationStatus();
        syncAutoRescheduleSwitch();
        renderTelemetryAndBadges(state);
        renderBacklogList(state);
        renderWeeklyGrid(state);
        renderDailyAgenda(state);
        renderGoogleCalendarEventsPane();
    }

    function setSmartHorizon(horizon) {
        selectedHorizon = horizon === "daily" ? "daily" : "weekly";
        smartHorizonGroup.querySelectorAll(".seg-pill").forEach(btn => {
            const active = btn.dataset.horizon === selectedHorizon;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-pressed", String(active));
        });
    }

    function switchSmartTab(tabName) {
        activeSmartTab = tabName;
        document.querySelectorAll("[data-smart-tab]").forEach(btn => {
            const active = btn.dataset.smartTab === tabName;
            btn.classList.toggle("active", active);
            btn.setAttribute("aria-selected", String(active));
        });
        smartPaneWeekly.hidden = tabName !== "weekly";
        smartPaneDaily.hidden = tabName !== "daily";
        smartPaneGcal.hidden = tabName !== "gcal";
    }

    function exportSmartTimetableIcs() {
        const state = loadSmartState();
        if (!state.scheduledBlocks.length) {
            notify("Generate a timetable first to export .ICS.");
            return;
        }
        const toIcs = iso => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
        const lines = [
            "BEGIN:VCALENDAR",
            "VERSION:2.0",
            "PRODID:-//Ayron AI Smart Scheduler//EN",
            "CALSCALE:GREGORIAN"
        ];
        state.scheduledBlocks.forEach(blk => {
            lines.push(
                "BEGIN:VEVENT",
                `UID:${blk.blockId}@ayron.smartscheduler`,
                `DTSTAMP:${toIcs(new Date().toISOString())}`,
                `DTSTART:${toIcs(blk.startIso)}`,
                `DTEND:${toIcs(blk.endIso)}`,
                `SUMMARY:${(blk.completed ? "[Done] " : "") + blk.title.replace(/[\r\n,]/g, " ")}${blk.partLabel ? ` (${blk.partLabel})` : ""}`,
                `DESCRIPTION:Priority: ${(blk.priority || "medium").toUpperCase()}\\n${(blk.reasoning || "").replace(/[\r\n]/g, " ")}`,
                "END:VEVENT"
            );
        });
        lines.push("END:VCALENDAR");

        const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `ayron-smart-timetable-${state.startDate || "schedule"}.ics`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        notify("Exported full timetable as .ICS file.");
    }

    /* ======================== BACKGROUND UNFINISHED WATCHER ======================== */
    function runUnfinishedWatcherTick() {
        const state = loadSmartState();
        const overdue = countOverdueBlocks(state.scheduledBlocks);
        smartStatUnfinished.textContent = String(overdue.length);

        if (!isAutoRescheduleArmed() || isBusyWorking || !isGeminiReady()) return;
        if (!window.rushoAuth?.getUserId?.()) return;

        const newlyOverdue = overdue.filter(b => !autoRescheduledBlockMemory.has(b.blockId));
        if (newlyOverdue.length > 0) {
            newlyOverdue.forEach(b => autoRescheduledBlockMemory.add(b.blockId));
            handleRescheduleUnfinished({ trigger: "auto" });
        }
    }

    /* ======================== EVENT LISTENERS ======================== */
    smartStartDateInput.value = getLocalDateIso(new Date());

    openSmartSchedulerBtn?.addEventListener("click", () => {
        window.switchWorkspaceView("smart-scheduler");
    });
    topSmartScheduleBtn?.addEventListener("click", () => {
        window.switchWorkspaceView("smart-scheduler");
    });
    launchpadSmartScheduleBtn?.addEventListener("click", () => {
        window.switchWorkspaceView("smart-scheduler", { focusPrompt: true });
    });
    smartBackToChatBtn?.addEventListener("click", () => {
        window.switchWorkspaceView("chat");
    });

    geminiKeyStatusBtn.addEventListener("click", () => {
        geminiSetupDrawer.hidden = !geminiSetupDrawer.hidden;
        if (!geminiSetupDrawer.hidden) smartGeminiKeyInput.focus();
    });
    closeGeminiDrawerBtn.addEventListener("click", () => {
        geminiSetupDrawer.hidden = true;
    });
    smartGeminiModelSelect.addEventListener("change", () => {
        smartGeminiModelSelect.dataset.userPicked = "true";
        renderHeaderIntegrationStatus();
    });

    saveGeminiKeyBtn.addEventListener("click", async () => {
        const key = smartGeminiKeyInput.value.trim();
        if (!key || key.length < 20) {
            notify("Paste a valid Google AI Studio API key first.");
            smartGeminiKeyInput.focus();
            return;
        }
        sessionStorage.setItem("ayronGeminiApiKey", key);
        if (serverConfig.canSaveLocalEnvKey) {
            try {
                const resp = await smartFetch("/api/smart-scheduler/save-local-key", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ apiKey: key })
                });
                if (resp.ok) serverConfig.geminiConfigured = true;
            } catch (_) {
                // session key still active
            }
        }
        smartGeminiKeyInput.value = "";
        geminiSetupDrawer.hidden = true;
        renderHeaderIntegrationStatus();
        notify("Gemini API key activated! Ready to optimize timetables.");
    });

    clearGeminiKeyBtn.addEventListener("click", () => {
        sessionStorage.removeItem("ayronGeminiApiKey");
        smartGeminiKeyInput.value = "";
        renderHeaderIntegrationStatus();
        notify("Cleared session Gemini API key.");
    });

    gcalConnectBtn.addEventListener("click", handleConnectGoogleCalendar);
    gcalRefreshBtn.addEventListener("click", async () => {
        await fetchLiveCalendarEvents(false);
        notify("Refreshed live Google Calendar events.");
    });
    gcalDisconnectBtn.addEventListener("click", handleDisconnectGoogleCalendar);

    document.querySelectorAll(".smart-sample-btn").forEach(btn => {
        btn.addEventListener("click", () => {
            smartPromptInput.value = SAMPLE_PROMPTS[btn.dataset.sample] || "";
            smartPromptInput.focus();
        });
    });

    smartSampleClearBtn.addEventListener("click", () => {
        smartPromptInput.value = "";
        smartPromptInput.focus();
    });

    smartHorizonGroup.addEventListener("click", event => {
        const btn = event.target.closest("[data-horizon]");
        if (btn) setSmartHorizon(btn.dataset.horizon);
    });

    generateSmartScheduleBtn.addEventListener("click", handleOptimizeTimetable);
    extractTasksOnlyBtn.addEventListener("click", handleExtractTasksOnly);
    syncToGcalBtn.addEventListener("click", handlePushScheduleToGoogleCalendar);
    rescheduleUnfinishedBtn.addEventListener("click", () => handleRescheduleUnfinished({ includeAllPending: false }));
    rebalanceAllBtn.addEventListener("click", () => handleRescheduleUnfinished({ includeAllPending: true }));
    exportSmartIcsBtn.addEventListener("click", exportSmartTimetableIcs);

    clearSmartScheduleBtn.addEventListener("click", () => {
        saveSmartState({
            tasks: [],
            scheduledBlocks: [],
            strategySummary: "",
            warnings: [],
            modelUsed: "",
            utilizationPercent: 0,
            conflictsAvoidedCount: 0,
            horizon: selectedHorizon,
            startDate: smartStartDateInput.value || getLocalDateIso(new Date())
        });
        renderAllSmartViews();
        notify("Cleared local Smart Timetable.");
    });

    autoRescheduleToggle.addEventListener("click", () => {
        const next = !isAutoRescheduleArmed();
        setAutoRescheduleArmed(next);
        notify(next ? "Auto-Rescheduler armed for overdue tasks." : "Auto-Rescheduler paused.");
    });

    toggleManualTaskFormBtn.addEventListener("click", () => {
        manualTaskFormBox.hidden = !manualTaskFormBox.hidden;
        if (!manualTaskFormBox.hidden) manualTaskTitle.focus();
    });

    addManualTaskBtn.addEventListener("click", () => {
        const title = manualTaskTitle.value.trim();
        if (!title) {
            notify("Enter a task title first.");
            manualTaskTitle.focus();
            return;
        }
        const mins = Math.max(15, Math.min(480, Number(manualTaskMinutes.value) || 60));
        let deadlineIso = null;
        if (manualTaskDeadline.value) {
            const dt = new Date(manualTaskDeadline.value);
            if (!Number.isNaN(dt.getTime())) deadlineIso = dt.toISOString();
        }
        const state = loadSmartState();
        state.tasks.push({
            id: `task-${Date.now().toString(36)}`,
            title,
            priority: manualTaskPriority.value || "high",
            estimatedMinutes: mins,
            deadlineIso,
            category: "DEEP_WORK",
            preferredWindow: manualTaskWindow.value || "any",
            splittable: mins > 90,
            notes: "",
            completed: false
        });
        saveSmartState(state);
        manualTaskTitle.value = "";
        manualTaskDeadline.value = "";
        manualTaskFormBox.hidden = true;
        renderAllSmartViews();
        notify(`Added "${title}" to task queue.`);
    });

    document.querySelectorAll("[data-smart-tab]").forEach(btn => {
        btn.addEventListener("click", () => switchSmartTab(btn.dataset.smartTab));
    });

    window.addEventListener("ayron-open-smart-scheduler", event => {
        const opts = event.detail || {};
        if (opts.prefillPrompt) {
            smartPromptInput.value = opts.prefillPrompt;
        }
        renderAllSmartViews();
        refreshSmartConfig();
        if (opts.focusPrompt) {
            window.setTimeout(() => smartPromptInput.focus(), 40);
        }
        if (opts.autoOptimize && opts.prefillPrompt) {
            window.setTimeout(() => handleOptimizeTimetable(), 120);
        }
    });

    window.addEventListener("rusho-auth-state-changed", event => {
        if (event.detail?.userId) {
            refreshSmartConfig();
            renderAllSmartViews();

            // Handle redirect back from server-side Google Calendar OAuth callback
            const params = new URLSearchParams(window.location.search);
            const gcalParam = params.get("gcal");
            if (gcalParam) {
                window.history.replaceState({}, "", window.location.pathname);
                if (gcalParam === "connected") {
                    notify("Google Calendar OAuth connected! Type or upload a timetable right in Home & Build.");
                } else {
                    notify("Google Calendar authorization was not completed.");
                }
            }
        }
    });

    /* ======================== HOME & BUILD MULTIMODAL IMAGE + CONVERSATIONAL CALENDAR AGENT ======================== */
    const homeImageInput = el("#homeImageInput");
    const homeAttachmentStrip = el("#homeAttachmentStrip");
    const composerImageBtn = el("#composerImageBtn");
    const composerGcalPill = el("#composerGcalPill");
    const topGcalConnectBtn = el("#topGcalConnectBtn");
    const launchpadUploadTimetableBtn = el("#launchpadUploadTimetableBtn");
    const composerBox = el("#textInputContainer");
    const homeTextInput = el("#textInput");

    let homeAttachedImages = [];

    function renderHomeAttachments() {
        if (!homeAttachmentStrip) return;
        homeAttachmentStrip.replaceChildren();
        homeAttachmentStrip.hidden = homeAttachedImages.length === 0;

        homeAttachedImages.forEach(item => {
            const chip = document.createElement("div");
            chip.className = "attachment-thumb-chip";

            const img = document.createElement("img");
            img.src = item.previewUrl;
            img.alt = item.name;

            const nameSpan = document.createElement("span");
            nameSpan.className = "attachment-thumb-name";
            nameSpan.textContent = item.name;

            const rmBtn = document.createElement("button");
            rmBtn.className = "attachment-thumb-remove";
            rmBtn.type = "button";
            rmBtn.title = "Remove attached image";
            rmBtn.textContent = "×";
            rmBtn.addEventListener("click", () => {
                homeAttachedImages = homeAttachedImages.filter(x => x.id !== item.id);
                renderHomeAttachments();
            });

            chip.append(img, nameSpan, rmBtn);
            homeAttachmentStrip.appendChild(chip);
        });
    }

    function compressImageFileToBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onerror = () => reject(new Error("Could not read image file."));
            reader.onload = () => {
                const dataUrl = String(reader.result || "");
                const image = new Image();
                image.onerror = () => reject(new Error("Invalid image format."));
                image.onload = () => {
                    const maxDim = 1500;
                    let { width, height } = image;
                    if (width > maxDim || height > maxDim) {
                        const scale = Math.min(maxDim / width, maxDim / height);
                        width = Math.round(width * scale);
                        height = Math.round(height * scale);
                    }
                    const canvas = document.createElement("canvas");
                    canvas.width = width;
                    canvas.height = height;
                    const ctx = canvas.getContext("2d");
                    ctx.fillStyle = "#ffffff";
                    ctx.fillRect(0, 0, width, height);
                    ctx.drawImage(image, 0, 0, width, height);
                    let compressedUrl = canvas.toDataURL("image/jpeg", 0.85);
                    if (compressedUrl.length > 950000) {
                        compressedUrl = canvas.toDataURL("image/jpeg", 0.7);
                    }
                    const base64Body = compressedUrl.split(",", 2)[1] || "";
                    resolve({
                        id: `img-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                        name: file.name || "timetable.jpg",
                        mimeType: "image/jpeg",
                        data: base64Body,
                        previewUrl: compressedUrl
                    });
                };
                image.src = dataUrl;
            };
            reader.readAsDataURL(file);
        });
    }

    async function attachFilesFromList(fileList) {
        const files = [...(fileList || [])].filter(f => f.type && f.type.startsWith("image/"));
        if (!files.length) return;

        for (const file of files.slice(0, 4 - homeAttachedImages.length)) {
            try {
                const prepared = await compressImageFileToBase64(file);
                homeAttachedImages.push(prepared);
            } catch (err) {
                notify(err.message || "Could not attach image.");
            }
        }
        renderHomeAttachments();
        if (homeAttachedImages.length > 0 && homeTextInput && !homeTextInput.value.trim()) {
            homeTextInput.placeholder = "Image attached — press Send to sync with Google Calendar…";
            homeTextInput.focus();
        }
    }

    function openHomeImagePicker() {
        if (!homeImageInput) return;
        homeImageInput.value = "";
        homeImageInput.click();
    }

    homeImageInput?.addEventListener("change", event => {
        attachFilesFromList(event.target.files);
    });

    composerImageBtn?.addEventListener("click", openHomeImagePicker);
    launchpadUploadTimetableBtn?.addEventListener("click", () => {
        openHomeImagePicker();
    });
    topGcalConnectBtn?.addEventListener("click", handleConnectGoogleCalendar);
    composerGcalPill?.addEventListener("click", handleConnectGoogleCalendar);

    // Support Ctrl+V image paste right inside Home & Build composer!
    homeTextInput?.addEventListener("paste", event => {
        const items = event.clipboardData?.items;
        if (!items) return;
        const imageFiles = [];
        for (const item of items) {
            if (item.type && item.type.startsWith("image/")) {
                const f = item.getAsFile();
                if (f) imageFiles.push(f);
            }
        }
        if (imageFiles.length > 0) {
            attachFilesFromList(imageFiles);
            notify("Attached image from clipboard.");
        }
    });

    // Support Drag & Drop images onto Home & Build composer!
    if (composerBox) {
        composerBox.addEventListener("dragover", event => {
            if ([...(event.dataTransfer?.types || [])].includes("Files")) {
                event.preventDefault();
                composerBox.classList.add("drag-over");
            }
        });
        composerBox.addEventListener("dragleave", () => {
            composerBox.classList.remove("drag-over");
        });
        composerBox.addEventListener("drop", event => {
            composerBox.classList.remove("drag-over");
            if (event.dataTransfer?.files?.length) {
                const hasImages = [...event.dataTransfer.files].some(f => f.type.startsWith("image/"));
                if (hasImages) {
                    event.preventDefault();
                    attachFilesFromList(event.dataTransfer.files);
                }
            }
        });
    }

    function looksLikeCalendarOrSchedulePrompt(text) {
        const t = (text || "").trim().toLowerCase();
        if (!t) return false;

        // Avoid intercepting obvious software architecture / coding prompts that merely mention "schedule" in passing
        if (/\b(architect|database schema|write python|write javascript|explain distributed|sql query)\b/i.test(t) &&
            !/\b(google calendar|my calendar|add to calendar|add it)\b/i.test(t)) {
            return false;
        }

        const patterns = [
            /\b(google\s+cal(endar|ender)|my\s+cal(endar|ender)|to\s+(the\s+|my\s+)?cal(endar|ender))\b/i,
            /\b(timetable|college\s+routine|class\s+schedule|class\s+routine|exam\s+schedule)\b/i,
            /\b(add|put|save|book|create|schedule|sync|set|remind)\b.*\b(quiz|exam|test|class|lecture|lab|meeting|appointment|event|task|slot|timetable|cal(endar|ender))\b/i,
            /\b(having|have|got)\s+(a|an|my)\s+[\w\s]{1,35}\b(quiz|exam|test|class|lecture|lab|viva|interview|meeting|appointment)\b/i,
            /\bfrom\s+\d{1,2}(:\d{2})?\s*(am|pm)?\s*(to|-|–)\s*\d{1,2}(:\d{2})?\s*(am|pm)?\b/i,
            /\b(before\s+\d+\s*min|\d+\s*min(s|utes)?\s+before|remind\s+me)\b/i,
            /\b(what('s|\s+is)\s+on\s+my\s+(cal(endar|ender)|schedule)|upcoming\s+(events|classes)|reschedule\s+.*(unfinished|missed|overdue|tasks))\b/i
        ];
        return patterns.some(rx => rx.test(t));
    }

    function buildInteractiveChatCalendarCard(container, payload) {
        const events = Array.isArray(payload.events) ? payload.events : [];
        const queryEvents = Array.isArray(payload.upcomingCalendarEvents) ? payload.upcomingCalendarEvents : [];
        const needsAuth = Boolean(payload.needsCalendarAuth);
        const syncedCount = Number(payload.syncedCount) || 0;

        if (!events.length && !queryEvents.length && !needsAuth) return;

        const card = document.createElement("section");
        card.className = `chat-calendar-card${syncedCount > 0 ? " synced" : ""}`;

        const head = document.createElement("div");
        head.className = "chat-cal-head";

        const badge = document.createElement("span");
        badge.className = "chat-cal-badge";
        if (syncedCount > 0) {
            badge.textContent = `✓ ADDED ${syncedCount} EVENT${syncedCount === 1 ? "" : "S"} TO GOOGLE CALENDAR`;
        } else if (needsAuth && events.length > 0) {
            badge.textContent = `📅 ${events.length} EVENT${events.length === 1 ? "" : "S"} READY — CONNECT CALENDAR TO ADD`;
        } else if (payload.intent === "query_calendar") {
            badge.textContent = `📅 GOOGLE CALENDAR (${queryEvents.length} UPCOMING)`;
        } else {
            badge.textContent = `📅 SCHEDULE PREVIEW (${events.length})`;
        }

        const headActions = document.createElement("div");
        headActions.className = "chat-cal-head-actions";

        if (needsAuth) {
            const connectAndSyncBtn = document.createElement("button");
            connectAndSyncBtn.className = "chat-cal-cta";
            connectAndSyncBtn.type = "button";
            connectAndSyncBtn.textContent = events.length > 0
                ? `🔗 Connect Google Calendar & Add ${events.length} Event${events.length === 1 ? "" : "s"}`
                : "🔗 Connect Google Calendar";
            connectAndSyncBtn.addEventListener("click", async () => {
                connectAndSyncBtn.disabled = true;
                connectAndSyncBtn.textContent = "Connecting…";
                try {
                    await handleConnectGoogleCalendar();
                    if (!isCalendarReady()) {
                        connectAndSyncBtn.disabled = false;
                        connectAndSyncBtn.textContent = "🔗 Connect Google Calendar & Add Events";
                        return;
                    }
                    if (events.length > 0) {
                        connectAndSyncBtn.textContent = "Adding to Google Calendar…";
                        const { timezone } = getClientTimezoneInfo();
                        const resp = await smartFetch("/api/calendar/add-prepared-events", {
                            method: "POST",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ events, timezone })
                        });
                        const syncData = await resp.json();
                        if (!resp.ok || syncData.error) {
                            throw new Error(syncData.error || "Could not sync events.");
                        }
                        card.remove();
                        buildInteractiveChatCalendarCard(container, {
                            ...payload,
                            events: syncData.syncedEvents || events,
                            syncedCount: syncData.syncedCount || events.length,
                            needsCalendarAuth: false
                        });
                        await fetchLiveCalendarEvents(true);
                        notify(`Added ${syncData.syncedCount || events.length} event(s) to Google Calendar!`);
                    }
                } catch (err) {
                    connectAndSyncBtn.disabled = false;
                    connectAndSyncBtn.textContent = "🔗 Retry Google Calendar Sync";
                    notify(err.message || "Could not complete sync.");
                }
            });
            headActions.appendChild(connectAndSyncBtn);
        } else {
            const openGcalLink = document.createElement("a");
            openGcalLink.className = "chat-cal-cta secondary";
            openGcalLink.href = "https://calendar.google.com/calendar/r";
            openGcalLink.target = "_blank";
            openGcalLink.rel = "noopener noreferrer";
            openGcalLink.textContent = "Open Google Calendar ↗";
            headActions.appendChild(openGcalLink);
        }

        head.append(badge, headActions);
        card.appendChild(head);

        const listWrap = document.createElement("div");
        listWrap.className = "chat-cal-events";

        const itemsToRender = payload.intent === "query_calendar"
            ? queryEvents.map(ev => ({
                title: ev.summary,
                startIso: ev.start,
                endIso: ev.end,
                htmlLink: ev.htmlLink,
                priority: ev.isAyronTask ? "high" : "medium",
                isQueryItem: true
            }))
            : events;

        itemsToRender.forEach(ev => {
            const row = document.createElement("div");
            row.className = `chat-cal-row prio-${ev.priority || "medium"}`;

            const main = document.createElement("div");
            main.className = "chat-cal-row-main";

            const title = document.createElement("div");
            title.className = "chat-cal-row-title";
            title.textContent = `${ev.title}${ev.location ? ` · ${ev.location}` : ""}`;

            const meta = document.createElement("div");
            meta.className = "chat-cal-row-meta";

            const sDt = new Date(ev.startIso);
            const dateLabel = Number.isNaN(sDt.getTime())
                ? String(ev.startIso || "")
                : `${new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric" }).format(sDt)} · ${formatClockRange(ev.startIso, ev.endIso)}`;
            meta.appendChild(Object.assign(document.createElement("span"), { textContent: dateLabel }));

            if (ev.isRecurringWeekly && Array.isArray(ev.recurrenceByDay) && ev.recurrenceByDay.length) {
                const recPill = document.createElement("span");
                recPill.className = "chat-cal-pill";
                recPill.textContent = `🔁 WEEKLY (${ev.recurrenceByDay.join(", ")})`;
                meta.appendChild(recPill);
            }

            if (ev.reminderMinutes !== undefined && !ev.isQueryItem) {
                const remPill = document.createElement("span");
                remPill.className = "chat-cal-pill remind";
                remPill.textContent = `🔔 ${ev.reminderMinutes}m before`;
                meta.appendChild(remPill);
            }

            main.append(title, meta);

            const rowActions = document.createElement("div");
            rowActions.className = "chat-cal-row-actions";

            if (ev.htmlLink) {
                const viewLink = document.createElement("a");
                viewLink.href = ev.htmlLink;
                viewLink.target = "_blank";
                viewLink.rel = "noopener noreferrer";
                viewLink.textContent = "View ↗";
                rowActions.appendChild(viewLink);
            }

            if (ev.googleEventId && !ev.isQueryItem) {
                const undoBtn = document.createElement("button");
                undoBtn.type = "button";
                undoBtn.textContent = "Undo";
                undoBtn.addEventListener("click", async () => {
                    undoBtn.disabled = true;
                    try {
                        const delResp = await smartFetch(`/api/calendar/events/${encodeURIComponent(ev.googleEventId)}`, {
                            method: "DELETE"
                        });
                        if (delResp.ok) {
                            row.remove();
                            notify(`Removed "${ev.title}" from Google Calendar.`);
                            fetchLiveCalendarEvents(true);
                        }
                    } catch (_) {
                        undoBtn.disabled = false;
                    }
                });
                rowActions.appendChild(undoBtn);
            }

            row.append(main, rowActions);
            listWrap.appendChild(row);
        });

        card.appendChild(listWrap);
        container.appendChild(card);
    }

    window.ayronHomeCalendarAgent = Object.freeze({
        hasAttachments() {
            return homeAttachedImages.length > 0;
        },
        openImagePicker: openHomeImagePicker,
        connectCalendar: handleConnectGoogleCalendar,
        connectGoogle: () => handleConnectGoogleCalendar(true),
        disconnectGoogle: handleDisconnectGoogleCalendar,
        isConnected: isCalendarReady,
        shouldIntercept(rawMessage, activeMode) {
            if (homeAttachedImages.length > 0) return true;
            if (activeMode === "smart-schedule") return true;
            if (activeMode === "chat" && looksLikeCalendarOrSchedulePrompt(rawMessage)) return true;
            return false;
        },
        async handleHomePrompt({
            rawMessage,
            appendMessage,
            renderAssistantMarkdown,
            conversationHistory,
            responseText,
            chatThread
        }) {
            const imagesSnapshot = [...homeAttachedImages];
            homeAttachedImages = [];
            renderHomeAttachments();

            // Render user message bubble (including image thumbnails if uploaded!)
            const displayUserText = rawMessage || `Uploaded ${imagesSnapshot.length} timetable/schedule image${imagesSnapshot.length === 1 ? "" : "s"}`;
            const userMsgObj = appendMessage("user", displayUserText);
            if (imagesSnapshot.length > 0) {
                userMsgObj.content.textContent = "";
                const imgGrid = document.createElement("div");
                imgGrid.className = "chat-user-images";
                imagesSnapshot.forEach(imgItem => {
                    const thumb = document.createElement("img");
                    thumb.src = imgItem.previewUrl;
                    thumb.alt = imgItem.name;
                    imgGrid.appendChild(thumb);
                });
                userMsgObj.content.appendChild(imgGrid);
                if (rawMessage) {
                    const caption = document.createElement("div");
                    caption.textContent = rawMessage;
                    userMsgObj.content.appendChild(caption);
                }
            }

            const statusLabel = imagesSnapshot.length > 0
                ? "Analyzing image with Gemini Vision & syncing Google Calendar…"
                : "Analyzing schedule & syncing with Google Calendar…";
            const pending = appendMessage("assistant", statusLabel, true);

            try {
                const { timezone, utcOffsetMinutes } = getClientTimezoneInfo();
                const resp = await smartFetch("/api/home-agent", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        message: rawMessage,
                        images: imagesSnapshot.map(i => ({ data: i.data, mimeType: i.mimeType })),
                        timezone,
                        utcOffsetMinutes,
                        model: smartGeminiModelSelect?.value || "gemini-3.5-flash-lite",
                        autoAddToCalendar: true
                    })
                });
                const data = await resp.json();
                if (!resp.ok || data.error) {
                    throw new Error(data.error || "Could not process schedule request.");
                }

                pending.content.classList.remove("message-status");
                let replyMd = data.reply || "Done!";
                if (Array.isArray(data.warnings) && data.warnings.length > 0) {
                    replyMd += "\n\n**Heads up:**\n" + data.warnings.map(w => `- ${w}`).join("\n");
                }
                renderAssistantMarkdown(pending.content, replyMd);

                // Mirror synced one-time events into Smart Timetable local state so both views stay unified
                if (Array.isArray(data.events) && data.events.length > 0) {
                    const state = loadSmartState();
                    const nonRecurring = data.events.filter(e => !e.isRecurringWeekly);
                    if (nonRecurring.length > 0) {
                        state.scheduledBlocks = [...state.scheduledBlocks, ...nonRecurring]
                            .sort((a, b) => new Date(a.startIso) - new Date(b.startIso));
                        saveSmartState(state);
                    }
                    if (data.syncedCount > 0) {
                        fetchLiveCalendarEvents(true);
                    }
                    renderAllSmartViews();
                }

                if (data.intent !== "general_answer") {
                    buildInteractiveChatCalendarCard(pending.content, data);
                }

                responseText.textContent = data.reply || "";
                conversationHistory.push(
                    { role: "user", content: displayUserText },
                    { role: "assistant", content: replyMd }
                );
                window.ayronPersistChatTurn?.(displayUserText, replyMd, "calendar-agent");
                chatThread.scrollTop = chatThread.scrollHeight;
            } catch (err) {
                console.error("Home Calendar Agent error:", err);
                pending.content.classList.remove("message-status");
                pending.content.textContent = `Sorry, I couldn't complete that schedule request. ${err.message}`;
            }
        }
    });

    renderAllSmartViews();
    window.setInterval(runUnfinishedWatcherTick, 45000);
})();
