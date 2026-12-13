const mainPanel = document.querySelector("#mainPanel");
const chatWorkspaceView = document.querySelector("#chatWorkspaceView");
const schedulerSection = document.querySelector("#schedulerSection");
const workspaceViewLabel = document.querySelector("#workspaceViewLabel");

const textInput = document.querySelector("#textInput");
const sendBtn = document.querySelector("#sendBtn");
const sendBtnLabel = document.querySelector("#sendBtnLabel");
const voiceBtn = document.querySelector("#btn");
const historyList = document.querySelector("#historyList");
const emptyHistory = document.querySelector("#emptyHistory");
const responseText = document.querySelector("#responseText");
const chatThread = document.querySelector("#chatThread");
const welcomeScreen = document.querySelector("#welcomeScreen");
const specialDateName = document.querySelector("#specialDateName");
const specialDateDay = document.querySelector("#specialDateDay");

const toolsOverlay = document.querySelector("#toolsSection");
const toolModalOverlay = document.querySelector("#toolModalOverlay");
const toolModalTitle = document.querySelector("#toolModalTitle");
const toolModalBody = document.querySelector("#toolModalBody");
const toolModalClose = document.querySelector("#toolModalClose");
const toolsGrid = document.querySelector("#toolsGrid");
const moduleSearchInput = document.querySelector("#moduleSearchInput");
const moduleCount = document.querySelector("#moduleCount");
const modulesEmpty = document.querySelector("#modulesEmpty");

const composerAddBtn = document.querySelector("#composerAddBtn");
const composerToolsMenu = document.querySelector("#composerToolsMenu");
const thinkMenuOption = document.querySelector("#thinkMenuOption");
const inlineScheduleBar = document.querySelector("#inlineScheduleBar");
const inlineScheduleCadence = document.querySelector("#inlineScheduleCadence");
const inlineScheduleTime = document.querySelector("#inlineScheduleTime");

const moreNavBtn = document.querySelector("#moreNavBtn");
const moreNavMenu = document.querySelector("#moreNavMenu");
const openSchedulerBtn = document.querySelector("#openSchedulerBtn");
const newChatBtn = document.querySelector("#newChatBtn");
const openToolsBtn = document.querySelector("#openToolsBtn");

const sidebarTaskBadge = document.querySelector("#sidebarTaskBadge");
const topScheduleCount = document.querySelector("#topScheduleCount");
const homeRoutinesStrip = document.querySelector("#homeRoutinesStrip");
const homeNextRoutineText = document.querySelector("#homeNextRoutineText");

// Scheduler Studio DOM elements
const routineForm = document.querySelector("#routineForm");
const builderFormBadge = document.querySelector("#builderFormBadge");
const builderFormHeading = document.querySelector("#builderFormHeading");
const resetRoutineFormBtn = document.querySelector("#resetRoutineFormBtn");
const routineTitleInput = document.querySelector("#routineTitleInput");
const routineModeGroup = document.querySelector("#routineModeGroup");
const routineCadenceGroup = document.querySelector("#routineCadenceGroup");
const routineWeekdaysWrap = document.querySelector("#routineWeekdaysWrap");
const weekdaySelector = document.querySelector("#weekdaySelector");
const routineMonthDayWrap = document.querySelector("#routineMonthDayWrap");
const routineMonthDaySelect = document.querySelector("#routineMonthDaySelect");
const routineDateWrap = document.querySelector("#routineDateWrap");
const routineDateInput = document.querySelector("#routineDateInput");
const routineTimeInput = document.querySelector("#routineTimeInput");
const routineTagSelect = document.querySelector("#routineTagSelect");
const routinePromptInput = document.querySelector("#routinePromptInput");
const saveRoutineBtnText = document.querySelector("#saveRoutineBtnText");
const dryRunRoutineBtn = document.querySelector("#dryRunRoutineBtn");

const statActiveCount = document.querySelector("#statActiveCount");
const statNextRun = document.querySelector("#statNextRun");
const statCompletedRuns = document.querySelector("#statCompletedRuns");
const autoRunToggle = document.querySelector("#autoRunToggle");
const autoRunnerStateText = document.querySelector("#autoRunnerStateText");
const notifyPermBtn = document.querySelector("#notifyPermBtn");
const notifyPermLabel = document.querySelector("#notifyPermLabel");

const routineSearchInput = document.querySelector("#routineSearchInput");
const tabCountTimeline = document.querySelector("#tabCountTimeline");
const tabCountLogs = document.querySelector("#tabCountLogs");
const schedulerPaneTimeline = document.querySelector("#schedulerPaneTimeline");
const schedulerPaneLogs = document.querySelector("#schedulerPaneLogs");
const schedulerPaneBlueprints = document.querySelector("#schedulerPaneBlueprints");
const routineTimelineList = document.querySelector("#routineTimelineList");
const routineTimelineEmpty = document.querySelector("#routineTimelineEmpty");
const routineLogsList = document.querySelector("#routineLogsList");
const routineLogsEmpty = document.querySelector("#routineLogsEmpty");
const routineBlueprintsGrid = document.querySelector("#routineBlueprintsGrid");

let conversationHistory = [];
let chatSessions = [];
let activeSessionId = null;
let awaitingNewChat = false;
let userLocation = { lat: null, lon: null };
let isSending = false;
let toastTimeout;
let activeModuleCategory = "all";
let activeUserId = null;
let activeWorkspaceView = "chat";
let activeComposerMode = "chat";
let activeSchedulerTab = "timeline";
let toolModalReturnToModules = false;

// Routine Builder state
let editingRoutineId = null;
let selectedRoutineMode = "assistant";
let selectedRoutineCadence = "daily";
let selectedWeekdays = new Set([1, 3, 5]);
let runningRoutineIds = new Set();

const ROUTINE_BLUEPRINTS = [
    {
        id: "bp-gmail-watch",
        title: "Gmail Smart Inbox Watch",
        cronLabel: "MON–FRI · 09:00",
        cadence: "weekdays",
        time: "09:00",
        mode: "gmail",
        tag: "DIGEST",
        autoCalendar: true,
        summary: "Scan Gmail for interviews, deadlines, urgent mail and replies; auto-add dated events to Calendar.",
        prompt: "Scan my inbox for important emails and add dated interviews, meetings and deadlines to Google Calendar."
    },
    {
        id: "bp-eng-radar",
        title: "Engineering & AI Signal Pulse",
        cronLabel: "MON–FRI · 08:30",
        cadence: "weekdays",
        time: "08:30",
        mode: "web",
        tag: "DIGEST",
        summary: "Scan top developer releases, cloud updates, and AI launches into 5 linked takeaways.",
        prompt: "Search for today's most important software engineering, cloud infrastructure, and AI developer updates. Summarize the top 5 high-signal developments with links and why each matters."
    },
    {
        id: "bp-standup-spec",
        title: "Daily Standup & Ship Checklist",
        cronLabel: "MON–FRI · 09:15",
        cadence: "weekdays",
        time: "09:15",
        mode: "assistant",
        tag: "ENGINEERING",
        summary: "Generate a crisp daily engineering focus sheet, risk check, and PR review checklist.",
        prompt: "Build a concise morning engineering standup brief: 3 high-leverage execution priorities, a code-quality & edge-case checklist before opening PRs, and one focus tip to avoid context switching."
    },
    {
        id: "bp-dsa-drill",
        title: "Algorithmic & System Design Drill",
        cronLabel: "DAILY · 20:00",
        cadence: "daily",
        time: "20:00",
        mode: "think",
        tag: "STUDY",
        summary: "One interview-grade algorithmic or distributed systems problem with trade-off analysis.",
        prompt: "Give me one medium-to-hard technical interview challenge (alternating between data structures/algorithms and distributed system design). Include problem constraints, progressive hints, optimal approach, and time/space complexity."
    },
    {
        id: "bp-arch-deepdive",
        title: "Backend Architecture Pattern Brief",
        cronLabel: "MON, WED, FRI · 18:30",
        cadence: "weekly",
        weekdays: [1, 3, 5],
        time: "18:30",
        mode: "think",
        tag: "ENGINEERING",
        summary: "Break down real production patterns: queues, caching, sharding, and idempotency.",
        prompt: "Select a core production backend pattern (such as transactional outbox, consistent hashing, rate limiting, read replicas, or circuit breakers) and explain its architecture, failure modes, and when NOT to use it."
    },
    {
        id: "bp-sprint-retro",
        title: "Weekly Sprint Retro & Next-Week Plan",
        cronLabel: "FRI · 17:30",
        cadence: "weekly",
        weekdays: [5],
        time: "17:30",
        mode: "assistant",
        tag: "STRATEGY",
        summary: "Close out Friday with a structured 5-prompt reflection and Monday launch plan.",
        prompt: "Guide me through a crisp Friday sprint retrospective: 1) Shipped wins, 2) Bottlenecks hit, 3) Technical debt spotted, and 4) A sharp 3-item priority plan for Monday morning."
    },
    {
        id: "bp-research-digest",
        title: "Weekend Research & Paper Radar",
        cronLabel: "SUN · 10:30",
        cadence: "weekly",
        weekdays: [0],
        time: "10:30",
        mode: "web",
        tag: "STUDY",
        summary: "Curate notable new papers and deep-dive engineering blog posts from the week.",
        prompt: "Find notable recent computer science papers, AI agent benchmarks, or engineering blog deep-dives from leading tech teams. Summarize 3 standout pieces in plain, practical language."
    },
    {
        id: "bp-active-recall",
        title: "Active Recall Flashcard Pulse",
        cronLabel: "DAILY · 19:00",
        cadence: "daily",
        time: "19:00",
        mode: "think",
        tag: "STUDY",
        summary: "5 rapid-fire concept checks across SQL, OS, networking, and web security.",
        prompt: "Create a 5-question active-recall mini drill covering core CS fundamentals (SQL indexing, HTTP/TLS, OS concurrency, and API security). Put the concise answers in a separate section at the bottom."
    },
    {
        id: "bp-monthly-audit",
        title: "Monthly Career & Portfolio Audit",
        cronLabel: "MONTHLY (1ST) · 09:00",
        cadence: "monthly",
        monthDay: 1,
        time: "09:00",
        mode: "assistant",
        tag: "STRATEGY",
        summary: "First-of-month review for shipped projects, GitHub polish, and skill milestones.",
        prompt: "Generate a first-of-the-month engineering career & portfolio audit: project shipping review, GitHub/README polish items, resume metric updates, and 2 concrete skill targets for the new month."
    }
];

/* ======================== STORAGE KEYS & HELPERS ======================== */
function getScopedKey(prefix) {
    const userId = window.rushoAuth?.getUserId() || activeUserId || "local";
    return `${prefix}:${userId}`;
}

function getHistoryStorageKey() {
    const userId = window.rushoAuth?.getUserId() || activeUserId;
    return userId ? `rushoBotHistory:${userId}` : null;
}

function getPersistentChatStorageKey() {
    const userId = window.rushoAuth?.getUserId() || activeUserId;
    return userId ? `ayronPersistentSessions:${userId}` : null;
}

function makeClientSessionId() {
    return `chat-${Math.floor(Date.now() / 1000)}-${Math.random().toString(36).slice(2, 10)}`;
}

function deriveChatTitle(text) {
    const cleaned = String(text || "").replace(/\s+/g, " ").trim();
    if (!cleaned) return "Conversation";
    return cleaned.length <= 56 ? cleaned : `${cleaned.slice(0, 54).trim()}…`;
}

function loadLocalChatState() {
    const key = getPersistentChatStorageKey();
    if (!key) {
        return { activeSessionId: null, awaitingNewChat: false, sessions: [] };
    }
    try {
        const parsed = JSON.parse(localStorage.getItem(key) || "null");
        if (parsed && Array.isArray(parsed.sessions)) {
            return {
                activeSessionId: parsed.activeSessionId || null,
                awaitingNewChat: Boolean(parsed.awaitingNewChat),
                sessions: parsed.sessions.filter(s => s && typeof s.id === "string" && Array.isArray(s.messages))
            };
        }
    } catch (error) {
        console.error("Could not read persistent chat cache:", error);
    }
    return { activeSessionId: null, awaitingNewChat: false, sessions: [] };
}

function saveLocalChatState() {
    const key = getPersistentChatStorageKey();
    if (!key) return;
    try {
        localStorage.setItem(key, JSON.stringify({
            activeSessionId,
            awaitingNewChat,
            sessions: chatSessions.slice(0, 30),
            updatedAt: Date.now()
        }));
    } catch (error) {
        console.error("Could not save persistent chat cache:", error);
    }
}

function ensureActiveClientSession(initialPrompt = "") {
    if (activeSessionId) {
        const existing = chatSessions.find(s => s.id === activeSessionId);
        if (existing) {
            awaitingNewChat = false;
            return existing;
        }
    }
    const now = Date.now();
    const created = {
        id: makeClientSessionId(),
        title: deriveChatTitle(initialPrompt),
        createdAt: now,
        updatedAt: now,
        messages: []
    };
    chatSessions.unshift(created);
    activeSessionId = created.id;
    awaitingNewChat = false;
    saveLocalChatState();
    return created;
}

function recordLocalSessionTurn(userMsg, assistantMsg, serverSessionId = null, serverTitle = null) {
    const targetId = serverSessionId || activeSessionId || makeClientSessionId();
    let session = chatSessions.find(s => s.id === targetId);
    if (!session && activeSessionId && serverSessionId && activeSessionId !== serverSessionId) {
        session = chatSessions.find(s => s.id === activeSessionId);
        if (session) session.id = serverSessionId;
    }
    const now = Date.now();
    if (!session) {
        session = {
            id: targetId,
            title: serverTitle || deriveChatTitle(userMsg),
            createdAt: now,
            updatedAt: now,
            messages: []
        };
        chatSessions.unshift(session);
    }
    if (!session.messages.length || session.title === "Conversation" || session.title === "New Conversation") {
        session.title = serverTitle || deriveChatTitle(userMsg);
    }
    session.messages.push(
        { role: "user", content: userMsg, ts: now },
        { role: "assistant", content: assistantMsg, ts: now + 1 }
    );
    if (session.messages.length > 60) {
        session.messages = session.messages.slice(-60);
    }
    session.updatedAt = now + 1;
    activeSessionId = session.id;
    awaitingNewChat = false;
    chatSessions.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    chatSessions = chatSessions.slice(0, 30);
    saveLocalChatState();
    renderHistory(document.querySelector("#historySearchInput")?.value || "");
}

function renderSessionIntoChatView(session) {
    if (!session || !Array.isArray(session.messages) || session.messages.length === 0) {
        return false;
    }
    chatThread.replaceChildren();
    conversationHistory = [];
    welcomeScreen.classList.add("hidden");
    chatThread.classList.add("active");
    mainPanel.classList.add("chat-active");
    if (activeWorkspaceView === "chat") {
        workspaceViewLabel.textContent = "Active Chat";
    }

    session.messages.forEach(turn => {
        if (!turn || !turn.content) return;
        if (turn.role === "user") {
            appendMessage("user", turn.content, false);
            conversationHistory.push({ role: "user", content: turn.content });
        } else if (turn.role === "assistant") {
            const bubble = appendMessage("assistant", "", false);
            renderAssistantMarkdown(bubble.content, turn.content);
            conversationHistory.push({ role: "assistant", content: turn.content });
        }
    });
    if (conversationHistory.length > 24) {
        conversationHistory = conversationHistory.slice(-24);
    }
    chatThread.scrollTop = chatThread.scrollHeight;
    return true;
}

function openSavedSession(sessionId, notifyServer = true) {
    const session = chatSessions.find(s => s.id === sessionId);
    if (!session) return;
    activeSessionId = session.id;
    awaitingNewChat = false;
    saveLocalChatState();
    switchWorkspaceView("chat");
    renderSessionIntoChatView(session);
    renderHistory(document.querySelector("#historySearchInput")?.value || "");
    setMobileSidebarOpen(false);
    textInput.focus();

    if (notifyServer && window.rushoAuth?.getUserId?.()) {
        authenticatedFetch("/api/chat/session/select", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionId: session.id })
        }).catch(() => {});
    }
}

async function hydratePersistentChatForUser() {
    if (!window.rushoAuth?.getUserId?.()) return;

    // 1. Instant restore from local cache so there is zero blank flash
    const cached = loadLocalChatState();
    chatSessions = cached.sessions;
    activeSessionId = cached.activeSessionId;
    awaitingNewChat = cached.awaitingNewChat;

    const resumeCached = () => {
        if (!awaitingNewChat && chatSessions.length > 0) {
            const target = chatSessions.find(s => s.id === activeSessionId) || chatSessions[0];
            if (target && target.messages?.length > 0) {
                activeSessionId = target.id;
                renderSessionIntoChatView(target);
            }
        }
        renderHistory(document.querySelector("#historySearchInput")?.value || "");
    };
    resumeCached();

    // 2. Reconcile with server persistent store (Firestore + local server store)
    try {
        const resp = await authenticatedFetch("/api/chat/history");
        if (!resp.ok) return;
        const serverData = await resp.json();
        const serverSessions = Array.isArray(serverData.sessions) ? serverData.sessions : [];

        // Merge server sessions with any unsynced local sessions by ID
        const byId = new Map();
        chatSessions.forEach(s => byId.set(s.id, s));
        serverSessions.forEach(srv => {
            const loc = byId.get(srv.id);
            if (!loc || (srv.messages?.length || 0) >= (loc.messages?.length || 0)) {
                byId.set(srv.id, srv);
            }
        });
        chatSessions = [...byId.values()]
            .filter(s => Array.isArray(s.messages) && s.messages.length > 0)
            .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))
            .slice(0, 30);

        if (!isSending) {
            awaitingNewChat = Boolean(serverData.awaitingNewChat) && !mainPanel.classList.contains("chat-active");
            if (!awaitingNewChat && chatSessions.length > 0) {
                const targetId = serverData.activeSessionId || activeSessionId || chatSessions[0].id;
                const target = chatSessions.find(s => s.id === targetId) || chatSessions[0];
                if (target && target.messages?.length > 0) {
                    activeSessionId = target.id;
                    renderSessionIntoChatView(target);
                }
            }
            saveLocalChatState();
            renderHistory(document.querySelector("#historySearchInput")?.value || "");
        }
    } catch (err) {
        console.debug("Persistent chat server sync deferred:", err);
    }
}

window.ayronPersistChatTurn = async function persistExternalAgentTurn(userMessage, assistantReply, provider = "ayron-agent") {
    if (!userMessage || !assistantReply) return;
    const session = ensureActiveClientSession(userMessage);
    recordLocalSessionTurn(userMessage, assistantReply, session.id, session.title);
    try {
        const resp = await authenticatedFetch("/api/chat/session/append", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                sessionId: session.id,
                userMessage,
                assistantReply,
                provider
            })
        });
        if (resp.ok) {
            const data = await resp.json();
            if (data.sessionId) activeSessionId = data.sessionId;
            saveLocalChatState();
        }
    } catch (_) {
        // Already persisted in local session cache
    }
};

function getRoutines() {
    try {
        const parsed = JSON.parse(localStorage.getItem(getScopedKey("ayronRoutines")) || "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        console.error("Could not read scheduled routines:", error);
        return [];
    }
}

function saveRoutines(items) {
    try {
        localStorage.setItem(getScopedKey("ayronRoutines"), JSON.stringify(items));
    } catch (error) {
        console.error("Could not save scheduled routines:", error);
        showToast("Storage limit reached while saving routine.");
    }
}

function getRoutineLogs() {
    try {
        const parsed = JSON.parse(localStorage.getItem(getScopedKey("ayronRoutineLogs")) || "[]");
        return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
        return [];
    }
}

function saveRoutineLogs(logs) {
    try {
        localStorage.setItem(getScopedKey("ayronRoutineLogs"), JSON.stringify(logs.slice(0, 25)));
    } catch (error) {
        console.error("Could not save routine logs:", error);
    }
}

function isAutoRunnerEnabled() {
    const raw = localStorage.getItem(getScopedKey("ayronAutoRunner"));
    return raw === null ? true : raw === "true";
}

function setAutoRunnerEnabled(enabled) {
    localStorage.setItem(getScopedKey("ayronAutoRunner"), String(Boolean(enabled)));
    syncAutoRunnerUI();
}

/* ======================== NAVIGATION & WORKSPACE VIEWS ======================== */
function closeMoreMenu() {
    if (!moreNavMenu || !moreNavBtn) return;
    moreNavMenu.hidden = true;
    moreNavBtn.setAttribute("aria-expanded", "false");
}

function setMobileSidebarOpen(open) {
    const sidebar = document.querySelector(".sidebar");
    const backdrop = document.querySelector("#sidebarBackdrop");
    const isOpen = Boolean(open);
    sidebar?.classList.toggle("mobile-open", isOpen);
    if (backdrop) backdrop.hidden = !isOpen;
}

function switchWorkspaceView(view, options = {}) {
    activeWorkspaceView = view;
    closeMoreMenu();
    closeComposerTools();
    setMobileSidebarOpen(false);
    const smartSection = document.querySelector("#smartSchedulerSection");
    const openSmartBtn = document.querySelector("#openSmartSchedulerBtn");
    const gmailSection = document.querySelector("#gmailStudioSection");
    const openGmailBtn = document.querySelector("#openGmailStudioBtn");

    if (view === "gmail") {
        chatWorkspaceView.hidden = true;
        schedulerSection.hidden = true;
        if (smartSection) smartSection.hidden = true;
        if (gmailSection) gmailSection.hidden = false;
        newChatBtn.classList.remove("active");
        openSchedulerBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.remove("active");
        if (openGmailBtn) openGmailBtn.classList.add("active");
        workspaceViewLabel.textContent = "Gmail";
        window.dispatchEvent(new CustomEvent("ayron-open-gmail-studio", { detail: options }));
    } else if (view === "smart-scheduler") {
        chatWorkspaceView.hidden = true;
        schedulerSection.hidden = true;
        if (gmailSection) gmailSection.hidden = true;
        if (smartSection) smartSection.hidden = false;
        newChatBtn.classList.remove("active");
        openSchedulerBtn.classList.remove("active");
        if (openGmailBtn) openGmailBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.add("active");
        workspaceViewLabel.textContent = "Timetable";
        window.dispatchEvent(new CustomEvent("ayron-open-smart-scheduler", { detail: options }));
    } else if (view === "scheduler") {
        chatWorkspaceView.hidden = true;
        if (smartSection) smartSection.hidden = true;
        if (gmailSection) gmailSection.hidden = true;
        schedulerSection.hidden = false;
        newChatBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.remove("active");
        if (openGmailBtn) openGmailBtn.classList.remove("active");
        openSchedulerBtn.classList.add("active");
        workspaceViewLabel.textContent = "Automations";
        if (options.tab) switchSchedulerTab(options.tab);
        if (options.prefillPrompt) {
            routinePromptInput.value = options.prefillPrompt;
            if (!routineTitleInput.value.trim()) {
                routineTitleInput.value = deriveRoutineTitle(options.prefillPrompt);
            }
        }
        renderSchedulerStudio();
        if (options.focusTitle) {
            window.setTimeout(() => routineTitleInput.focus(), 40);
        }
    } else {
        schedulerSection.hidden = true;
        if (smartSection) smartSection.hidden = true;
        if (gmailSection) gmailSection.hidden = true;
        chatWorkspaceView.hidden = false;
        openSchedulerBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.remove("active");
        if (openGmailBtn) openGmailBtn.classList.remove("active");
        newChatBtn.classList.add("active");
        const hasMessages = chatThread.classList.contains("active");
        workspaceViewLabel.textContent = hasMessages ? "Active Chat" : "Chat";
    }
}
window.switchWorkspaceView = switchWorkspaceView;

function renderHistory(filter = "") {
    const q = (filter || "").trim().toLowerCase();
    const visibleSessions = chatSessions.filter(sess => {
        if (!sess || !Array.isArray(sess.messages) || sess.messages.length === 0) return false;
        if (!q) return true;
        const titleMatch = (sess.title || "").toLowerCase().includes(q);
        const msgMatch = sess.messages.some(m => (m.content || "").toLowerCase().includes(q));
        return titleMatch || msgMatch;
    });

    historyList.replaceChildren();
    emptyHistory.hidden = visibleSessions.length > 0;
    emptyHistory.textContent = q ? "No matching chats." : "No recent chats yet.";

    visibleSessions.forEach(sess => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        const isCurrent = !awaitingNewChat && sess.id === activeSessionId && mainPanel.classList.contains("chat-active");
        button.className = `history-item${isCurrent ? " active" : ""}`;
        button.type = "button";
        button.title = sess.title || "Conversation";
        const label = document.createElement("span");
        label.textContent = sess.title || "Conversation";
        button.appendChild(label);
        button.addEventListener("click", () => {
            openSavedSession(sess.id, true);
        });
        li.appendChild(button);
        historyList.appendChild(li);
    });
}

function addToHistory(_message) {
    renderHistory(document.querySelector("#historySearchInput")?.value || "");
}

function showToast(message) {
    const toast = document.querySelector("#toast");
    toast.textContent = message;
    toast.classList.add("show");
    window.clearTimeout(toastTimeout);
    toastTimeout = window.setTimeout(() => toast.classList.remove("show"), 2900);
}

/* ======================== SPECIAL DATE PULSE ======================== */
async function loadSpecialDate() {
    try {
        const response = await fetch("/api/special-date");
        const data = await response.json();
        if (!response.ok || data.error) {
            throw new Error(data.error || "Could not load special dates.");
        }

        if (!data.holiday) {
            specialDateName.textContent = "Workspace ready for autonomous builds";
            specialDateDay.textContent = "";
            return;
        }

        const holidayNames = data.holiday.names;
        if (!Array.isArray(holidayNames) || holidayNames.length === 0) {
            throw new Error("The special-date response did not include a holiday name.");
        }

        const diwali = holidayNames.find(name => /diwali|deepavali/i.test(name));
        const christmas = holidayNames.find(name => /christmas/i.test(name));
        const newYear = holidayNames.find(name => /new year's day/i.test(name));
        const holidayName = diwali
            ? "Diwali"
            : christmas
                ? "Christmas"
                : newYear
                    ? "New Year"
                    : holidayNames[0].split(/[/(]/, 1)[0].trim();
        specialDateName.textContent = christmas && !diwali
            ? "Merry Christmas!"
            : `Upcoming: ${holidayName}`;

        const holidayDate = new Date(`${data.holiday.date}T00:00:00`);
        specialDateDay.dateTime = data.holiday.date;
        specialDateDay.textContent = new Intl.DateTimeFormat(undefined, {
            weekday: "short",
            month: "short",
            day: "numeric"
        }).format(holidayDate);
    } catch (error) {
        specialDateName.textContent = "Agentic workspace ready";
        specialDateDay.textContent = "";
    }
}

/* ======================== MARKDOWN RENDERER ======================== */
function appendInlineMarkdown(parent, text) {
    const breakParts = text.split(/<br\s*\/?>/i);
    if (breakParts.length > 1) {
        breakParts.forEach((part, index) => {
            if (index > 0) parent.appendChild(document.createElement("br"));
            appendInlineMarkdown(parent, part);
        });
        return;
    }

    const tokenPattern = /\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|\*([^*\n]+)\*|_([^_\n]+)_|(https?:\/\/[^\s<]+)/g;
    let lastIndex = 0;
    let match;

    while ((match = tokenPattern.exec(text)) !== null) {
        if (match.index > lastIndex) {
            parent.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
        }

        if (match[1]) {
            const link = createMarkdownLink(match[1], match[2]);
            if (link) parent.appendChild(link);
            else parent.appendChild(document.createTextNode(match[0]));
        } else if (match[3]) {
            const code = document.createElement("code");
            code.textContent = match[3];
            parent.appendChild(code);
        } else if (match[4] || match[5]) {
            const strong = document.createElement("strong");
            appendInlineMarkdown(strong, match[4] || match[5]);
            parent.appendChild(strong);
        } else if (match[6] || match[7]) {
            const emphasis = document.createElement("em");
            appendInlineMarkdown(emphasis, match[6] || match[7]);
            parent.appendChild(emphasis);
        } else {
            const rawUrl = match[8];
            const url = rawUrl.replace(/[.,!?;:]+$/, "");
            const link = createMarkdownLink(url, url);
            if (link) {
                parent.appendChild(link);
                parent.appendChild(document.createTextNode(rawUrl.slice(url.length)));
            } else {
                parent.appendChild(document.createTextNode(rawUrl));
            }
        }

        lastIndex = tokenPattern.lastIndex;
    }

    if (lastIndex < text.length) {
        parent.appendChild(document.createTextNode(text.slice(lastIndex)));
    }
}

function createMarkdownLink(label, href) {
    let url;
    try {
        url = new URL(href);
    } catch (error) {
        return null;
    }
    if (!["http:", "https:", "mailto:"].includes(url.protocol)) return null;

    const link = document.createElement("a");
    link.href = url.href;
    link.textContent = label;
    if (url.protocol !== "mailto:") {
        link.target = "_blank";
        link.rel = "noopener noreferrer";
    }
    return link;
}

function splitMarkdownTableRow(line) {
    const trimmed = line.trim();
    if (!trimmed.includes("|")) return null;
    const row = trimmed.replace(/^\|/, "").replace(/\|$/, "");
    return row.split("|").map(cell => cell.trim());
}

function isMarkdownTableSeparator(cells) {
    return cells.length >= 2 && cells.every(cell => /^:?-{3,}:?$/.test(cell));
}

function renderAssistantMarkdown(container, text) {
    container.replaceChildren();
    const lines = text.split(/\r?\n/);
    let paragraphLines = [];
    let list = null;
    let listType = null;

    const flushParagraph = () => {
        if (!paragraphLines.length) return;
        const paragraph = document.createElement("p");
        appendInlineMarkdown(paragraph, paragraphLines.join(" "));
        container.appendChild(paragraph);
        paragraphLines = [];
    };
    const flushList = () => {
        if (!list) return;
        container.appendChild(list);
        list = null;
        listType = null;
    };

    const appendTable = (headerCells, rows) => {
        const wrapper = document.createElement("div");
        wrapper.className = "message-table-wrap";
        const table = document.createElement("table");
        const head = document.createElement("thead");
        const headerRow = document.createElement("tr");
        headerCells.forEach(cellText => {
            const cell = document.createElement("th");
            appendInlineMarkdown(cell, cellText);
            headerRow.appendChild(cell);
        });
        head.appendChild(headerRow);
        table.appendChild(head);

        const body = document.createElement("tbody");
        rows.forEach(rowCells => {
            const row = document.createElement("tr");
            rowCells.forEach(cellText => {
                const cell = document.createElement("td");
                appendInlineMarkdown(cell, cellText);
                row.appendChild(cell);
            });
            body.appendChild(row);
        });
        table.appendChild(body);
        wrapper.appendChild(table);
        container.appendChild(wrapper);
    };

    for (let index = 0; index < lines.length; index += 1) {
        const line = lines[index];
        const tableHeader = splitMarkdownTableRow(line);
        const tableSeparator = lines[index + 1] ? splitMarkdownTableRow(lines[index + 1]) : null;
        if (tableHeader && tableSeparator
            && tableHeader.length === tableSeparator.length
            && isMarkdownTableSeparator(tableSeparator)) {
            flushParagraph();
            flushList();
            const rows = [];
            index += 2;
            while (index < lines.length) {
                const row = splitMarkdownTableRow(lines[index]);
                if (!row || row.length !== tableHeader.length) break;
                rows.push(row);
                index += 1;
            }
            appendTable(tableHeader, rows);
            index -= 1;
            continue;
        }

        const heading = line.match(/^\s{0,3}(#{1,4})\s+(.+?)\s*#*\s*$/);
        const bullet = line.match(/^\s*[-*+]\s+(.+)$/);
        const numbered = line.match(/^\s*(\d+)[.)]\s+(.+)$/);

        if (!line.trim()) {
            flushParagraph();
            flushList();
        } else if (heading) {
            flushParagraph();
            flushList();
            const headingElement = document.createElement(`h${heading[1].length}`);
            appendInlineMarkdown(headingElement, heading[2]);
            container.appendChild(headingElement);
        } else if (bullet || numbered) {
            flushParagraph();
            const nextListType = bullet ? "ul" : "ol";
            if (listType !== nextListType) flushList();
            if (!list) {
                list = document.createElement(nextListType);
                listType = nextListType;
                if (numbered && Number(numbered[1]) !== 1) {
                    list.start = Number(numbered[1]);
                }
            }
            const item = document.createElement("li");
            appendInlineMarkdown(item, (bullet || numbered)[bullet ? 1 : 2]);
            list.appendChild(item);
        } else {
            flushList();
            paragraphLines.push(line.trim());
        }
    }

    flushParagraph();
    flushList();
}

/* ======================== CONVERSATION & COMPOSER MODES ======================== */
const DEFAULT_CHAT_PLACEHOLDER = "Ask anything, schedule an event, or paste a timetable image…";

function setComposerMode(mode) {
    activeComposerMode = mode;
    document.querySelectorAll(".composer-mode-tab").forEach(tab => {
        const isActive = tab.dataset.composerMode === mode;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
    });

    if (inlineScheduleBar) inlineScheduleBar.hidden = mode !== "schedule";
    const placeholders = {
        chat: DEFAULT_CHAT_PLACEHOLDER,
        "smart-schedule": "Describe your tasks and deadlines to build a conflict-free timetable…",
        plan: "Describe what you want to build for a step-by-step plan…",
        schedule: "Describe what Ayron should run automatically…",
        "research-quick": "Enter a question or topic for live research…"
    };
    const buttonLabels = {
        chat: "Send",
        "smart-schedule": "Build",
        plan: "Plan",
        schedule: "Save",
        "research-quick": "Search"
    };
    textInput.placeholder = placeholders[mode] || placeholders.chat;
    if (sendBtnLabel) sendBtnLabel.textContent = buttonLabels[mode] || "Send";
}

function replayWelcomeHandwriting() {
    if (!welcomeScreen) return;
    welcomeScreen.querySelectorAll(".hw-line, .hw-underline, .handwrite-sub").forEach(node => {
        node.getAnimations?.().forEach(anim => {
            anim.cancel();
            anim.play();
        });
    });
}

function animateAssistantHandwrite(container, fullText) {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (prefersReduced || !fullText) {
        renderAssistantMarkdown(container, fullText);
        return Promise.resolve();
    }

    return new Promise(resolve => {
        container.replaceChildren();
        const streamP = document.createElement("p");
        const textNode = document.createTextNode("");
        const penCaret = document.createElement("span");
        penCaret.className = "hw-pen-cursor";
        penCaret.setAttribute("aria-hidden", "true");
        streamP.append(textNode, penCaret);
        container.appendChild(streamP);

        const totalLen = fullText.length;
        const stepSize = Math.max(2, Math.ceil(totalLen / 55));
        let cursor = 0;

        const tick = () => {
            cursor = Math.min(totalLen, cursor + stepSize);
            textNode.nodeValue = fullText.slice(0, cursor);
            chatThread.scrollTop = chatThread.scrollHeight;
            if (cursor < totalLen) {
                window.setTimeout(tick, 16);
            } else {
                renderAssistantMarkdown(container, fullText);
                chatThread.scrollTop = chatThread.scrollHeight;
                resolve();
            }
        };
        tick();
    });
}

function appendMessage(role, text, pending = false) {
    welcomeScreen.classList.add("hidden");
    chatThread.classList.add("active");
    mainPanel.classList.add("chat-active");
    if (activeWorkspaceView === "chat") {
        workspaceViewLabel.textContent = "Active Chat";
    }

    const message = document.createElement("article");
    message.className = `message ${role}`;
    if (role === "assistant") {
        const mark = document.createElement("span");
        mark.className = "assistant-mark";
        mark.textContent = "A";
        mark.setAttribute("aria-hidden", "true");
        message.appendChild(mark);
    }

    const content = document.createElement("div");
    content.className = "message-bubble";
    if (pending) {
        content.classList.add("message-status");
        content.textContent = text;
    } else {
        content.textContent = text;
    }
    message.appendChild(content);
    chatThread.appendChild(message);
    chatThread.scrollTop = chatThread.scrollHeight;
    return { message, content };
}

function startNewChat(options = {}) {
    const notifyServer = options.notifyServer !== false;
    conversationHistory = [];
    lastGeneratedImageContext = { dataUrl: null, prompt: "" };
    activeSessionId = null;
    awaitingNewChat = true;
    chatThread.replaceChildren();
    chatThread.classList.remove("active");
    mainPanel.classList.remove("chat-active");
    welcomeScreen.classList.remove("hidden");
    replayWelcomeHandwriting();
    responseText.textContent = "";
    textInput.value = "";
    saveLocalChatState();
    switchWorkspaceView("chat");
    renderHistory(document.querySelector("#historySearchInput")?.value || "");
    resizeInput();

    if (notifyServer && window.rushoAuth?.getUserId?.()) {
        authenticatedFetch("/api/chat/session/new", { method: "POST" }).catch(() => {});
    }
}

function resizeInput() {
    textInput.style.height = "auto";
    textInput.style.height = `${Math.min(textInput.scrollHeight, 180)}px`;
}

async function authenticatedFetch(url, options = {}) {
    if (!window.rushoAuth?.getIdToken) {
        throw new Error("Secure sign-in is still loading. Please try again.");
    }
    const token = await window.rushoAuth.getIdToken();
    const headers = new Headers(options.headers || {});
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...options, headers });
}

async function getLocation() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
        position => {
            userLocation = {
                lat: position.coords.latitude,
                lon: position.coords.longitude
            };
        },
        () => {},
        { timeout: 5000 }
    );
}

async function requestAssistant(message, forceThink = false, sessionId = null) {
    const isCricketRequest = /\b(cricket score|match score|live score|score update|current score)\b/i.test(message);
    const endpoint = isCricketRequest ? "/cricket-score" : "/chat";
    const thinkEnabled = forceThink || document.querySelector("#thinkBtn").getAttribute("aria-pressed") === "true";
    const payload = isCricketRequest
        ? { message }
        : {
            message,
            sessionId,
            history: conversationHistory.slice(0, -1),
            lat: userLocation.lat,
            lon: userLocation.lon,
            think: thinkEnabled
        };
    const response = await authenticatedFetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
    });
    const data = await response.json();

    if (!response.ok || data.error) {
        throw new Error(data.error || "The assistant could not answer right now.");
    }
    return {
        reply: data.reply,
        sessionId: data.sessionId || sessionId,
        sessionTitle: data.sessionTitle || null,
        isCricketRequest
    };
}

function deriveRoutineTitle(promptText) {
    const cleaned = promptText.replace(/\s+/g, " ").trim();
    if (cleaned.length <= 46) return cleaned;
    return `${cleaned.slice(0, 44).trim()}…`;
}

let lastGeneratedImageContext = { dataUrl: null, prompt: "" };

function shouldInterceptImagePrompt(rawText) {
    const text = (rawText || "").trim();
    if (!text) return false;

    // Never hijack scheduling, Gmail, code, or explanation questions
    if (/\b(explain|how does|what is|why does|code|python|javascript|sql|schedule|timetable|calendar|gmail|email|quiz)\b/i.test(text) &&
        !/\b(create|generate|make|draw|render|edit)\b.*\b(image|picture|photo|logo|wallpaper|illustration|artwork|poster)\b/i.test(text)) {
        return false;
    }

    const createPattern = /\b(create|generate|make|draw|render|design|produce|show me)\b\s+(?:a|an|the|me\s+a|me\s+an)?\s*(?:[a-z0-9-]+\s+){0,3}(image|picture|photo|photograph|illustration|artwork|wallpaper|logo|poster|icon|portrait|avatar|painting|sketch)\b/i;
    const directPrefix = /^(generate|create|draw|render|make)\s+(image|picture|photo)\b/i;
    const editWithExisting = Boolean(lastGeneratedImageContext.dataUrl) &&
        /\b(edit|modify|change|update|make|turn|convert|add|remove|replace|adjust|darken|brighten)\b.*\b(image|picture|photo|it|this|background|color|lighting|sky|desk|style)\b/i.test(text);

    return createPattern.test(text) || directPrefix.test(text) || editWithExisting;
}

function renderInteractiveGeneratedImage(container, imageUrl, promptText, { inChat = true } = {}) {
    container.replaceChildren();
    lastGeneratedImageContext = { dataUrl: imageUrl, prompt: promptText };

    const card = document.createElement("div");
    card.className = "chat-image-studio-card";

    if (inChat) {
        const cap = document.createElement("p");
        cap.className = "chat-image-caption";
        cap.textContent = `Generated image for: "${promptText}"`;
        card.appendChild(cap);
    }

    const stage = document.createElement("div");
    stage.className = "chat-image-stage";
    const imgEl = document.createElement("img");
    imgEl.src = imageUrl;
    imgEl.alt = promptText || "Generated image";
    stage.appendChild(imgEl);
    card.appendChild(stage);

    const actions = document.createElement("div");
    actions.className = "chat-image-actions";

    const downloadBtn = document.createElement("button");
    downloadBtn.className = "tl-btn run-now";
    downloadBtn.type = "button";
    downloadBtn.textContent = "⬇ Download";

    const aiEditToggleBtn = document.createElement("button");
    aiEditToggleBtn.className = "tl-btn";
    aiEditToggleBtn.type = "button";
    aiEditToggleBtn.textContent = "✦ AI Edit";

    const adjustToggleBtn = document.createElement("button");
    adjustToggleBtn.className = "tl-btn";
    adjustToggleBtn.type = "button";
    adjustToggleBtn.textContent = "🎛 Adjust & Crop/Filter";

    const regenBtn = document.createElement("button");
    regenBtn.className = "tl-btn";
    regenBtn.type = "button";
    regenBtn.textContent = "↻ Regenerate";

    actions.append(downloadBtn, aiEditToggleBtn, adjustToggleBtn, regenBtn);
    card.appendChild(actions);

    // Inline AI Edit Drawer
    const aiEditBox = document.createElement("div");
    aiEditBox.className = "chat-image-ai-edit";
    aiEditBox.hidden = true;
    const aiEditInput = document.createElement("input");
    aiEditInput.type = "text";
    aiEditInput.maxLength = 800;
    aiEditInput.placeholder = "Describe changes (e.g. 'Make the laptop silver, add warm sunset lighting')…";
    const aiEditApplyBtn = document.createElement("button");
    aiEditApplyBtn.className = "deploy-routine-btn";
    aiEditApplyBtn.type = "button";
    aiEditApplyBtn.textContent = "Apply AI Edit";
    aiEditBox.append(aiEditInput, aiEditApplyBtn);
    card.appendChild(aiEditBox);

    // Inline Visual Filter & Transform Editor
    const adjustBox = document.createElement("div");
    adjustBox.className = "chat-image-adjust-box";
    adjustBox.hidden = true;

    const editState = {
        brightness: 100,
        contrast: 100,
        saturate: 100,
        grayscale: 0,
        sepia: 0,
        rotateDeg: 0,
        flipX: 1
    };

    const applyCssPreview = () => {
        imgEl.style.filter = `brightness(${editState.brightness}%) contrast(${editState.contrast}%) saturate(${editState.saturate}%) grayscale(${editState.grayscale}%) sepia(${editState.sepia}%)`;
        imgEl.style.transform = `rotate(${editState.rotateDeg}deg) scaleX(${editState.flipX})`;
    };

    const exportEditedDataUrl = () => new Promise(resolve => {
        const loader = new Image();
        loader.onload = () => {
            const rad = (editState.rotateDeg * Math.PI) / 180;
            const swap = editState.rotateDeg % 180 !== 0;
            const w = swap ? loader.naturalHeight : loader.naturalWidth;
            const h = swap ? loader.naturalWidth : loader.naturalHeight;
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            ctx.filter = `brightness(${editState.brightness}%) contrast(${editState.contrast}%) saturate(${editState.saturate}%) grayscale(${editState.grayscale}%) sepia(${editState.sepia}%)`;
            ctx.translate(w / 2, h / 2);
            ctx.rotate(rad);
            ctx.scale(editState.flipX, 1);
            ctx.drawImage(loader, -loader.naturalWidth / 2, -loader.naturalHeight / 2);
            resolve(canvas.toDataURL("image/png"));
        };
        loader.src = imageUrl;
    });

    const presetRow = document.createElement("div");
    presetRow.className = "adjust-presets-row";
    const presets = [
        { label: "Original", vals: { brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0 } },
        { label: "Vivid", vals: { brightness: 105, contrast: 118, saturate: 138, grayscale: 0, sepia: 0 } },
        { label: "Crisp", vals: { brightness: 103, contrast: 125, saturate: 110, grayscale: 0, sepia: 0 } },
        { label: "B&W", vals: { brightness: 105, contrast: 120, saturate: 0, grayscale: 100, sepia: 0 } },
        { label: "Warm", vals: { brightness: 104, contrast: 108, saturate: 115, grayscale: 0, sepia: 32 } }
    ];

    const sliders = {};
    const makeSlider = (labelText, key, min, max) => {
        const wrap = document.createElement("label");
        wrap.className = "adjust-slider-item";
        const span = document.createElement("span");
        span.textContent = `${labelText}: ${editState[key]}%`;
        const range = document.createElement("input");
        range.type = "range";
        range.min = String(min);
        range.max = String(max);
        range.value = String(editState[key]);
        range.addEventListener("input", () => {
            editState[key] = Number(range.value);
            span.textContent = `${labelText}: ${editState[key]}%`;
            applyCssPreview();
        });
        sliders[key] = { range, span, labelText };
        wrap.append(span, range);
        return wrap;
    };

    const syncSliderInputs = () => {
        Object.values(sliders).forEach(({ range, span, labelText }, idx) => {
            const key = ["brightness", "contrast", "saturate"][idx];
            range.value = String(editState[key]);
            span.textContent = `${labelText}: ${editState[key]}%`;
        });
    };

    presets.forEach(p => {
        const b = document.createElement("button");
        b.className = "tt-mini-btn";
        b.type = "button";
        b.textContent = p.label;
        b.addEventListener("click", () => {
            Object.assign(editState, p.vals);
            syncSliderInputs();
            applyCssPreview();
        });
        presetRow.appendChild(b);
    });

    const sliderGrid = document.createElement("div");
    sliderGrid.className = "adjust-sliders-grid";
    sliderGrid.append(
        makeSlider("Brightness", "brightness", 50, 160),
        makeSlider("Contrast", "contrast", 50, 170),
        makeSlider("Saturation", "saturate", 0, 200)
    );

    const transformRow = document.createElement("div");
    transformRow.className = "adjust-transform-row";
    const rotBtn = document.createElement("button");
    rotBtn.className = "tt-mini-btn";
    rotBtn.type = "button";
    rotBtn.textContent = "↻ Rotate 90°";
    rotBtn.addEventListener("click", () => {
        editState.rotateDeg = (editState.rotateDeg + 90) % 360;
        applyCssPreview();
    });

    const flipBtn = document.createElement("button");
    flipBtn.className = "tt-mini-btn";
    flipBtn.type = "button";
    flipBtn.textContent = "⇄ Flip";
    flipBtn.addEventListener("click", () => {
        editState.flipX *= -1;
        applyCssPreview();
    });

    const resetBtn = document.createElement("button");
    resetBtn.className = "tt-mini-btn";
    resetBtn.type = "button";
    resetBtn.textContent = "↺ Reset";
    resetBtn.addEventListener("click", () => {
        Object.assign(editState, { brightness: 100, contrast: 100, saturate: 100, grayscale: 0, sepia: 0, rotateDeg: 0, flipX: 1 });
        syncSliderInputs();
        applyCssPreview();
    });

    transformRow.append(rotBtn, flipBtn, resetBtn);
    adjustBox.append(presetRow, sliderGrid, transformRow);
    card.appendChild(adjustBox);

    downloadBtn.addEventListener("click", async () => {
        const hasEdits = editState.brightness !== 100 || editState.contrast !== 100 || editState.saturate !== 100 ||
            editState.grayscale !== 0 || editState.sepia !== 0 || editState.rotateDeg !== 0 || editState.flipX !== 1;
        const href = hasEdits ? await exportEditedDataUrl() : imageUrl;
        const link = document.createElement("a");
        link.href = href;
        link.download = `ayron-image-${Date.now().toString(36)}.png`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        showToast(hasEdits ? "Downloaded edited image!" : "Image downloaded!");
    });

    aiEditToggleBtn.addEventListener("click", () => {
        aiEditBox.hidden = !aiEditBox.hidden;
        if (!aiEditBox.hidden) aiEditInput.focus();
    });

    adjustToggleBtn.addEventListener("click", () => {
        adjustBox.hidden = !adjustBox.hidden;
    });

    const runAiEdit = async () => {
        const editPrompt = aiEditInput.value.trim();
        if (!editPrompt) {
            showToast("Describe what to change in the image.");
            aiEditInput.focus();
            return;
        }
        aiEditApplyBtn.disabled = true;
        aiEditApplyBtn.textContent = "Editing…";
        try {
            const currentImg = await exportEditedDataUrl();
            const resp = await authenticatedFetch("/api/edit-image", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    prompt: editPrompt,
                    originalPrompt: promptText,
                    image: currentImg
                })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Image edit failed.");
            if (inChat) {
                const nextBubble = appendMessage("assistant", "", false);
                renderInteractiveGeneratedImage(nextBubble.content, data.image, `${promptText} (${editPrompt})`, { inChat: true });
                chatThread.scrollTop = chatThread.scrollHeight;
            } else {
                renderInteractiveGeneratedImage(container, data.image, data.promptUsed || editPrompt, { inChat: false });
            }
            aiEditBox.hidden = true;
            aiEditInput.value = "";
            showToast("Image updated!");
        } catch (err) {
            showToast(err.message || "Could not edit image.");
        } finally {
            aiEditApplyBtn.disabled = false;
            aiEditApplyBtn.textContent = "Apply AI Edit";
        }
    };

    aiEditApplyBtn.addEventListener("click", runAiEdit);
    aiEditInput.addEventListener("keydown", e => {
        if (e.key === "Enter") {
            e.preventDefault();
            runAiEdit();
        }
    });

    regenBtn.addEventListener("click", async () => {
        regenBtn.disabled = true;
        regenBtn.textContent = "Generating…";
        try {
            const resp = await authenticatedFetch("/api/generate-image", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ prompt: promptText })
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Regeneration failed.");
            renderInteractiveGeneratedImage(container, data.image, promptText, { inChat });
            showToast("Generated a new variation!");
        } catch (err) {
            showToast(err.message || "Could not regenerate image.");
            regenBtn.disabled = false;
            regenBtn.textContent = "↻ Regenerate";
        }
    });

    container.appendChild(card);
}

async function handleChatImagePrompt(rawMessage) {
    isSending = true;
    sendBtn.disabled = true;
    textInput.value = "";
    resizeInput();

    const isEdit = Boolean(lastGeneratedImageContext.dataUrl) &&
        /\b(edit|modify|change|update|make|turn|convert|add|remove|replace|adjust|darken|brighten)\b/i.test(rawMessage) &&
        !/^(create|generate|draw)\s+(an?\s+)?(new\s+)?(hd\s+)?(image|picture|photo)/i.test(rawMessage);

    ensureActiveClientSession(rawMessage);
    appendMessage("user", rawMessage);
    const pending = appendMessage("assistant", isEdit ? "Editing image…" : "Generating HD image…", true);

    try {
        const endpoint = isEdit ? "/api/edit-image" : "/api/generate-image";
        const body = isEdit
            ? { prompt: rawMessage, originalPrompt: lastGeneratedImageContext.prompt, image: lastGeneratedImageContext.dataUrl }
            : { prompt: rawMessage };

        const response = await authenticatedFetch(endpoint, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body)
        });
        const data = await response.json();
        if (!response.ok || data.error) throw new Error(data.error || "Image generation failed.");

        pending.content.classList.remove("message-status");
        const usedPrompt = data.promptUsed || rawMessage;
        renderInteractiveGeneratedImage(pending.content, data.image, usedPrompt, { inChat: true });

        const summaryText = isEdit
            ? `Edited image: "${rawMessage}"`
            : `Generated image for: "${rawMessage}"`;
        responseText.textContent = summaryText;
        conversationHistory.push(
            { role: "user", content: rawMessage },
            { role: "assistant", content: summaryText }
        );
        window.ayronPersistChatTurn?.(rawMessage, summaryText, "image-studio");
    } catch (error) {
        pending.content.classList.remove("message-status");
        pending.content.textContent = `Sorry, I couldn't generate that image. ${error.message}`;
    } finally {
        isSending = false;
        sendBtn.disabled = false;
        textInput.focus();
        chatThread.scrollTop = chatThread.scrollHeight;
    }
}

async function sendMessage(messageOverride, sendOptions = {}) {
    const rawMessage = (messageOverride || textInput.value).trim();
    const isFromVoice = Boolean(sendOptions.fromVoice);
    const allowAgentRouting = !messageOverride || isFromVoice;
    const hasAttachedImages = Boolean(allowAgentRouting && window.ayronHomeCalendarAgent?.hasAttachments?.());
    if ((!rawMessage && !hasAttachedImages) || isSending) return;

    // Conversational Gmail Controller inside Home & Build (Inbox actions, approval-gated direct send/reply, auto-Calendar)
    if (
        allowAgentRouting &&
        !hasAttachedImages &&
        activeComposerMode === "chat" &&
        window.ayronGmail?.shouldInterceptChat?.(rawMessage)
    ) {
        isSending = true;
        sendBtn.disabled = true;
        textInput.value = "";
        resizeInput();
        addToHistory(rawMessage);
        try {
            await window.ayronGmail.handleChatPrompt({
                rawMessage,
                appendMessage,
                renderAssistantMarkdown,
                conversationHistory,
                responseText,
                chatThread
            });
            if (isFromVoice) speakAssistantText(responseText.textContent);
        } finally {
            isSending = false;
            sendBtn.disabled = false;
            textInput.focus();
            chatThread.scrollTop = chatThread.scrollHeight;
        }
        return;
    }

    // Unified Home & Build Calendar, Timetable & Multimodal Vision Agent (stays directly inside Home & Build!)
    if (
        allowAgentRouting &&
        window.ayronHomeCalendarAgent &&
        window.ayronHomeCalendarAgent.shouldIntercept(rawMessage, activeComposerMode)
    ) {
        isSending = true;
        sendBtn.disabled = true;
        textInput.value = "";
        resizeInput();
        if (activeComposerMode === "smart-schedule") {
            setComposerMode("chat");
        }
        if (rawMessage) addToHistory(rawMessage);
        try {
            await window.ayronHomeCalendarAgent.handleHomePrompt({
                rawMessage,
                appendMessage,
                renderAssistantMarkdown,
                conversationHistory,
                responseText,
                chatThread
            });
            if (isFromVoice) speakAssistantText(responseText.textContent);
        } finally {
            isSending = false;
            sendBtn.disabled = false;
            textInput.focus();
            chatThread.scrollTop = chatThread.scrollHeight;
        }
        return;
    }

    // Inline Image Generation & Editing directly inside Home & Build Chat!
    if (
        allowAgentRouting &&
        !hasAttachedImages &&
        activeComposerMode === "chat" &&
        shouldInterceptImagePrompt(rawMessage)
    ) {
        await handleChatImagePrompt(rawMessage);
        if (isFromVoice) speakAssistantText(responseText.textContent);
        return;
    }

    // Handle Inline Quick-Schedule mode directly from Home composer
    if (!messageOverride && activeComposerMode === "schedule" && !mainPanel.classList.contains("chat-active")) {
        const cadence = inlineScheduleCadence.value || "daily";
        const time = inlineScheduleTime.value || "09:00";
        const todayIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
        const created = createAndStoreRoutine({
            title: deriveRoutineTitle(rawMessage),
            prompt: rawMessage,
            mode: document.querySelector("#thinkBtn").getAttribute("aria-pressed") === "true" ? "think" : "assistant",
            cadence,
            weekdays: [1, 3, 5],
            monthDay: 1,
            onceDate: todayIso,
            time,
            tag: "STRATEGY"
        });
        textInput.value = "";
        resizeInput();
        setComposerMode("chat");
        showToast(`Scheduled "${created.title}" (${formatCadenceSpec(created)}).`);
        switchWorkspaceView("scheduler", { tab: "timeline" });
        return;
    }

    // Handle Quick Deep Research mode from Home composer
    if (!messageOverride && activeComposerMode === "research-quick" && !mainPanel.classList.contains("chat-active")) {
        textInput.value = "";
        resizeInput();
        setComposerMode("chat");
        openToolModal("research", false, rawMessage);
        return;
    }

    const isPlanMode = !messageOverride && activeComposerMode === "plan" && !mainPanel.classList.contains("chat-active");
    const effectivePrompt = isPlanMode
        ? `Create a structured architectural & execution plan before implementation details for the following request. Break it into Goals, Architecture/Approach, Milestones, and Edge Cases:\n\n${rawMessage}`
        : rawMessage;

    isSending = true;
    sendBtn.disabled = true;
    textInput.value = "";
    resizeInput();
    const currentSession = ensureActiveClientSession(rawMessage);
    appendMessage("user", rawMessage);
    conversationHistory.push({ role: "user", content: effectivePrompt });
    const pending = appendMessage("assistant", isPlanMode ? "Mapping execution plan…" : "Thinking…", true);
    if (isVoiceModeOpen) setVoiceOrbPhase("thinking");

    try {
        const result = await requestAssistant(effectivePrompt, isPlanMode, currentSession.id);
        const reply = result.reply;
        pending.content.classList.remove("message-status");
        const formattedReply = reply || "I couldn't generate a response. Please try again.";
        await animateAssistantHandwrite(pending.content, formattedReply);
        responseText.textContent = reply || "";
        const shouldSpeak = Boolean(isFromVoice || (isVoiceModeOpen && isSpeechRepliesEnabled));
        if (shouldSpeak && isSpeechRepliesEnabled) {
            playVoiceFx("reply");
            speakAssistantText(reply || "");
        } else if (isVoiceModeOpen) {
            setVoiceOrbPhase("idle");
        }
        conversationHistory.push({ role: "assistant", content: reply || "" });
        if (conversationHistory.length > 24) conversationHistory = conversationHistory.slice(-24);

        if (result.isCricketRequest) {
            await window.ayronPersistChatTurn?.(rawMessage, formattedReply, "cricket-guard");
        } else {
            recordLocalSessionTurn(rawMessage, formattedReply, result.sessionId, result.sessionTitle);
        }
    } catch (error) {
        console.error("Assistant request failed:", error);
        pending.content.classList.remove("message-status");
        pending.content.textContent = `Sorry, I couldn't get a response. ${error.message}`;
        responseText.textContent = pending.content.textContent;
        if (isVoiceModeOpen) {
            playVoiceFx("error");
            setVoiceOrbPhase("idle");
        }
    } finally {
        isSending = false;
        sendBtn.disabled = false;
        textInput.focus();
        chatThread.scrollTop = chatThread.scrollHeight;
    }
}

/* ======================== VOICE INPUT & VOICE CHAT ======================== */
const voiceOrbHud = document.querySelector("#voiceOrbHud");
const voiceOrbBtn = document.querySelector("#voiceOrbBtn");
const voiceOrbState = document.querySelector("#voiceOrbState");
const voiceOrbHint = document.querySelector("#voiceOrbHint");
const voiceSpeechToggleBtn = document.querySelector("#voiceSpeechToggleBtn");
const voiceCloseBtn = document.querySelector("#voiceCloseBtn");

const SpeechRecognitionCtor = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let isVoiceListening = false;
let isMediaRecording = false;
let isVoiceModeOpen = false;
let isSpeechRepliesEnabled = true;
let mediaRecorderInstance = null;
let mediaAudioChunks = [];
let activeMicStream = null;
let voiceFinalTranscript = "";
let useServerAudioFallback = Boolean(navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined") || !SpeechRecognitionCtor;
let voiceAudioCtx = null;
let orbAnalyser = null;
let orbMicSource = null;
let orbVolumeRaf = 0;
let speechPauseTimer = 0;

function ensureVoiceAudioCtx() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!voiceAudioCtx) {
        voiceAudioCtx = new AudioCtx();
    }
    if (voiceAudioCtx.state === "suspended") {
        voiceAudioCtx.resume().catch(() => {});
    }
    return voiceAudioCtx;
}

function unlockAudioAndSpeech() {
    ensureVoiceAudioCtx();
    if ("speechSynthesis" in window) {
        try {
            window.speechSynthesis.resume();
            if (!window.speechSynthesis.speaking) {
                const warm = new SpeechSynthesisUtterance(" ");
                warm.volume = 0;
                warm.rate = 10;
                window.speechSynthesis.speak(warm);
            }
        } catch (_) {
            // ignore unlock restriction
        }
    }
}

function playVoiceFx(kind = "start") {
    const ctx = ensureVoiceAudioCtx();
    if (!ctx) return;
    try {
        const now = ctx.currentTime;
        const notes = {
            start: [523.25, 659.25],
            stop: [587.33, 440.0],
            reply: [659.25, 880.0],
            error: [260.0, 210.0]
        }[kind] || [523.25];

        notes.forEach((freq, idx) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = kind === "error" ? "triangle" : "sine";
            const t0 = now + idx * 0.065;
            osc.frequency.setValueAtTime(freq, t0);
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(kind === "reply" ? 0.045 : 0.065, t0 + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.17);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start(t0);
            osc.stop(t0 + 0.18);
        });
    } catch (_) {
        // ignore audio fx errors
    }
}

function setVoiceOrbPhase(phase = "idle", customState = "", customHint = "") {
    if (!voiceOrbHud) return;
    voiceOrbHud.classList.remove("is-listening", "is-thinking", "is-speaking", "is-muted");
    let stateLabel = isSpeechRepliesEnabled ? "Voice Mode Ready" : "Voice Mode (Text Only)";
    let hintLabel = "Click the orb or mic to speak, or type below";

    if (phase === "listening") {
        voiceOrbHud.classList.add("is-listening");
        stateLabel = "Listening…";
        hintLabel = "Speak naturally or type below — click orb to send";
    } else if (phase === "thinking") {
        voiceOrbHud.classList.add("is-thinking");
        stateLabel = "Thinking…";
        hintLabel = "Crafting your response…";
    } else if (phase === "speaking") {
        voiceOrbHud.classList.add("is-speaking");
        stateLabel = "Speaking…";
        hintLabel = "Click orb to interrupt or type anytime";
    } else if (!isSpeechRepliesEnabled) {
        voiceOrbHud.classList.add("is-muted");
    }

    if (voiceOrbState) voiceOrbState.textContent = customState || stateLabel;
    if (voiceOrbHint) voiceOrbHint.textContent = customHint || hintLabel;
}

function openVoiceMode() {
    isVoiceModeOpen = true;
    if (voiceOrbHud) voiceOrbHud.hidden = false;
    if (voiceCloseBtn) voiceCloseBtn.hidden = false;
    document.body.classList.add("voice-mode-active");
    setVoiceOrbPhase(isVoiceListening ? "listening" : "idle");
}

function stopOrbVolumeMeter() {
    if (orbVolumeRaf) {
        cancelAnimationFrame(orbVolumeRaf);
        orbVolumeRaf = 0;
    }
    if (orbMicSource) {
        try { orbMicSource.disconnect(); } catch (_) {}
        orbMicSource = null;
    }
    orbAnalyser = null;
    if (voiceOrbHud) voiceOrbHud.style.setProperty("--orb-scale", "1");
}

function startOrbVolumeMeter(stream, { onSilence } = {}) {
    stopOrbVolumeMeter();
    const ctx = ensureVoiceAudioCtx();
    if (!ctx || !stream || !voiceOrbHud) return;
    try {
        orbAnalyser = ctx.createAnalyser();
        orbAnalyser.fftSize = 256;
        orbMicSource = ctx.createMediaStreamSource(stream);
        orbMicSource.connect(orbAnalyser);
        const samples = new Uint8Array(orbAnalyser.fftSize);
        const startedAt = performance.now();
        let lastSpeechAt = startedAt;
        let speechFrames = 0;
        let hasHeardSpeech = false;
        let autoStopped = false;

        const tick = () => {
            if (!orbAnalyser || !isVoiceListening) {
                stopOrbVolumeMeter();
                return;
            }
            orbAnalyser.getByteTimeDomainData(samples);
            let sum = 0;
            for (let i = 0; i < samples.length; i += 1) {
                const v = (samples[i] - 128) / 128;
                sum += v * v;
            }
            const rms = Math.sqrt(sum / samples.length);
            const scale = (1 + Math.min(0.28, rms * 2.1)).toFixed(3);
            voiceOrbHud.style.setProperty("--orb-scale", scale);

            const now = performance.now();
            if (rms > 0.018) {
                speechFrames += 1;
                if (speechFrames >= 4) hasHeardSpeech = true;
                lastSpeechAt = now;
            }
            if (onSilence && !autoStopped && isMediaRecording) {
                const elapsed = now - startedAt;
                const silentFor = now - lastSpeechAt;
                if ((hasHeardSpeech && elapsed > 900 && silentFor > 1350) || elapsed > 25000) {
                    autoStopped = true;
                    onSilence();
                    return;
                }
            }
            orbVolumeRaf = requestAnimationFrame(tick);
        };
        orbVolumeRaf = requestAnimationFrame(tick);
    } catch (_) {
        // ignore analyser errors
    }
}

function closeVoiceMode() {
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    if (isMediaRecording) {
        stopServerAudioRecording();
    } else if (isVoiceListening && recognition) {
        try { recognition.stop(); } catch (_) {}
    }
    stopOrbVolumeMeter();
    isVoiceModeOpen = false;
    if (voiceOrbHud) voiceOrbHud.hidden = true;
    if (voiceCloseBtn) voiceCloseBtn.hidden = true;
    document.body.classList.remove("voice-mode-active");
}

function pickPreferredVoice() {
    if (!("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    return voices.find(v => /en/i.test(v.lang) && /natural|neural|google|aria|samantha|jenny/i.test(v.name))
        || voices.find(v => /^en/i.test(v.lang))
        || voices[0]
        || null;
}

function speakAssistantText(text) {
    if (!("speechSynthesis" in window) || !text || !isSpeechRepliesEnabled) return;
    try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const plain = String(text)
            .replace(/```[\s\S]*?```/g, "")
            .replace(/[#*_`>|]/g, " ")
            .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
            .replace(/\s+/g, " ")
            .trim()
            .slice(0, 750);
        if (!plain) return;
        const utterance = new SpeechSynthesisUtterance(plain);
        const preferred = pickPreferredVoice();
        if (preferred) utterance.voice = preferred;
        utterance.rate = 1.02;
        utterance.pitch = 1.0;
        if (isVoiceModeOpen) setVoiceOrbPhase("speaking");
        utterance.onstart = () => {
            if (isVoiceModeOpen) setVoiceOrbPhase("speaking");
        };
        const finishSpeak = () => {
            if (voiceOrbHud) voiceOrbHud.style.setProperty("--orb-scale", "1");
            if (isVoiceModeOpen && !isVoiceListening && !isSending) {
                setVoiceOrbPhase("idle");
            }
        };
        utterance.onend = finishSpeak;
        utterance.onerror = finishSpeak;
        window.speechSynthesis.speak(utterance);
    } catch (_) {
        // ignore speechSynthesis restrictions
    }
}

function setVoiceUiActive(active, statusText = "") {
    isVoiceListening = active;
    voiceBtn.classList.toggle("listening", active);
    voiceBtn.setAttribute("aria-pressed", String(active));
    voiceBtn.title = active ? "Listening… Click to stop & send" : "Start voice chat";
    if (active) {
        openVoiceMode();
        setVoiceOrbPhase("listening");
    } else {
        stopOrbVolumeMeter();
        if (isVoiceModeOpen && !isSending) {
            setVoiceOrbPhase("idle");
        }
    }
    if (statusText) showToast(statusText);
}

async function startServerAudioRecording() {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
        showToast("Microphone recording is not supported in this browser. Check HTTPS or permissions.");
        return;
    }
    try {
        activeMicStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        mediaAudioChunks = [];
        const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
            ? "audio/webm;codecs=opus"
            : (MediaRecorder.isTypeSupported("audio/webm") ? "audio/webm" : "");
        mediaRecorderInstance = mimeType
            ? new MediaRecorder(activeMicStream, { mimeType })
            : new MediaRecorder(activeMicStream);

        mediaRecorderInstance.ondataavailable = event => {
            if (event.data && event.data.size > 0) mediaAudioChunks.push(event.data);
        };
        mediaRecorderInstance.onstop = async () => {
            isMediaRecording = false;
            setVoiceUiActive(false);
            if (activeMicStream) {
                activeMicStream.getTracks().forEach(t => t.stop());
                activeMicStream = null;
            }
            if (!mediaAudioChunks.length) return;
            const blob = new Blob(mediaAudioChunks, { type: mediaRecorderInstance?.mimeType || "audio/webm" });
            mediaAudioChunks = [];
            if (blob.size < 400) {
                playVoiceFx("error");
                showToast("Didn't catch any audio. Speak clearly and try again.");
                return;
            }
            if (isVoiceModeOpen) setVoiceOrbPhase("thinking", "Transcribing…", "Processing your voice input…");
            showToast("Transcribing voice…");
            try {
                const fd = new FormData();
                fd.append("audio", blob, "voice.webm");
                const resp = await authenticatedFetch("/api/transcribe-audio", { method: "POST", body: fd });
                const data = await resp.json();
                const transcript = String(data.text || "").trim();
                if (!resp.ok || !transcript || /^[.,!?\s-]+$/.test(transcript)) {
                    throw new Error(data.error || "Didn't catch clear words. Speak a bit closer and try again.");
                }
                textInput.value = transcript;
                resizeInput();
                sendMessage(transcript, { fromVoice: true });
            } catch (err) {
                playVoiceFx("error");
                if (isVoiceModeOpen) setVoiceOrbPhase("idle");
                showToast(err.message || "Voice transcription failed.");
            }
        };

        mediaRecorderInstance.start();
        isMediaRecording = true;
        playVoiceFx("start");
        setVoiceUiActive(true, "🎙 Listening… Speak now (auto-sends when you pause)");
        startOrbVolumeMeter(activeMicStream, {
            onSilence: () => {
                if (isMediaRecording) stopServerAudioRecording();
            }
        });
    } catch (err) {
        console.error("Microphone capture failed:", err);
        playVoiceFx("error");
        setVoiceUiActive(false);
        showToast(err?.name === "NotAllowedError"
            ? "Allow microphone access in your browser site settings."
            : "Could not access your microphone.");
    }
}

function stopServerAudioRecording() {
    playVoiceFx("stop");
    if (mediaRecorderInstance && mediaRecorderInstance.state !== "inactive") {
        mediaRecorderInstance.stop();
    } else {
        isMediaRecording = false;
        setVoiceUiActive(false);
    }
}

if (SpeechRecognitionCtor) {
    recognition = new SpeechRecognitionCtor();
    recognition.lang = navigator.language || "en-US";
    recognition.interimResults = true;
    recognition.continuous = false;

    recognition.onstart = () => {
        voiceFinalTranscript = "";
        playVoiceFx("start");
        setVoiceUiActive(true, "🎙 Listening… Speak now");
    };

    recognition.onresult = event => {
        let interim = "";
        let finalized = "";
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
            const chunk = event.results[i][0].transcript;
            if (event.results[i].isFinal) finalized += `${chunk} `;
            else interim += chunk;
        }
        if (finalized) voiceFinalTranscript += finalized;
        const preview = `${voiceFinalTranscript}${interim}`.trim();
        if (preview) {
            textInput.value = preview;
            resizeInput();
            if (isVoiceModeOpen && voiceOrbHint) {
                voiceOrbHint.textContent = `“${preview.slice(-90)}”`;
            }
            window.clearTimeout(speechPauseTimer);
            speechPauseTimer = window.setTimeout(() => {
                if (isVoiceListening && recognition) {
                    try { recognition.stop(); } catch (_) {}
                }
            }, 1400);
        }
    };

    recognition.onerror = event => {
        console.warn("SpeechRecognition error:", event.error);
        setVoiceUiActive(false);
        if (event.error === "not-allowed" || event.error === "permission-denied") {
            playVoiceFx("error");
            showToast("Allow microphone access in your browser to use voice chat.");
            return;
        }
        if (event.error === "no-speech") {
            playVoiceFx("error");
            showToast("No speech detected. Try speaking closer to the mic.");
            return;
        }
        // Automatically switch to MediaRecorder + Whisper/Gemini server transcription if browser speech service fails!
        if (["network", "service-not-allowed", "audio-capture", "language-not-supported"].includes(event.error)) {
            useServerAudioFallback = true;
            startServerAudioRecording();
        }
    };

    recognition.onend = () => {
        const spoken = (voiceFinalTranscript || textInput.value || "").trim();
        const wasListening = isVoiceListening;
        setVoiceUiActive(false);
        if (wasListening && spoken) {
            playVoiceFx("stop");
            voiceFinalTranscript = "";
            sendMessage(spoken, { fromVoice: true });
        }
    };
}

function toggleVoiceCapture() {
    unlockAudioAndSpeech();
    if ("speechSynthesis" in window && window.speechSynthesis.speaking) {
        window.speechSynthesis.cancel();
        if (isVoiceModeOpen) setVoiceOrbPhase("idle");
    }
    if (isMediaRecording) {
        stopServerAudioRecording();
        return;
    }
    if (isVoiceListening && recognition) {
        playVoiceFx("stop");
        recognition.stop();
        return;
    }
    openVoiceMode();
    if (useServerAudioFallback || !recognition) {
        startServerAudioRecording();
        return;
    }
    try {
        recognition.start();
    } catch (error) {
        console.warn("SpeechRecognition start fallback:", error);
        useServerAudioFallback = true;
        startServerAudioRecording();
    }
}

// Keep voice button enabled across ALL browsers (uses MediaRecorder + /api/transcribe-audio when SpeechRecognition is unavailable)
voiceBtn.disabled = false;
voiceBtn.title = "Start voice chat";
voiceBtn.setAttribute("aria-label", "Start voice chat");

/* ======================== SCHEDULER ENGINE & TIMELINE STUDIO ======================== */
function parseTimeParts(timeStr) {
    const [h, m] = String(timeStr || "08:30").split(":").map(Number);
    return {
        hours: Number.isFinite(h) ? h : 8,
        minutes: Number.isFinite(m) ? m : 30
    };
}

function computeNextRunAt(spec, fromEpoch = Date.now()) {
    const { hours, minutes } = parseTimeParts(spec.time);
    const base = new Date(fromEpoch);

    if (spec.cadence === "once") {
        if (spec.onceDate) {
            const [y, mo, d] = spec.onceDate.split("-").map(Number);
            const target = new Date(y, (mo || 1) - 1, d || 1, hours, minutes, 0, 0);
            if (target.getTime() > fromEpoch) return target.getTime();
        }
        const fallback = new Date(base);
        fallback.setHours(hours, minutes, 0, 0);
        if (fallback.getTime() <= fromEpoch) fallback.setDate(fallback.getDate() + 1);
        return fallback.getTime();
    }

    if (spec.cadence === "monthly") {
        const dayOfMonth = Math.min(28, Math.max(1, Number(spec.monthDay) || 1));
        const candidate = new Date(base.getFullYear(), base.getMonth(), dayOfMonth, hours, minutes, 0, 0);
        if (candidate.getTime() > fromEpoch) return candidate.getTime();
        return new Date(base.getFullYear(), base.getMonth() + 1, dayOfMonth, hours, minutes, 0, 0).getTime();
    }

    const allowedDays = spec.cadence === "weekdays"
        ? new Set([1, 2, 3, 4, 5])
        : spec.cadence === "weekly"
            ? new Set(Array.isArray(spec.weekdays) && spec.weekdays.length ? spec.weekdays.map(Number) : [1])
            : null;

    for (let offset = 0; offset <= 8; offset += 1) {
        const candidate = new Date(base);
        candidate.setDate(base.getDate() + offset);
        candidate.setHours(hours, minutes, 0, 0);
        if (candidate.getTime() <= fromEpoch) continue;
        if (!allowedDays || allowedDays.has(candidate.getDay())) {
            return candidate.getTime();
        }
    }

    return fromEpoch + 86400000;
}

function formatCadenceSpec(routine) {
    const dayLabels = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
    const time = routine.time || "08:30";
    if (routine.cadence === "daily") return `DAILY · ${time}`;
    if (routine.cadence === "weekdays") return `MON–FRI · ${time}`;
    if (routine.cadence === "weekly") {
        const days = (routine.weekdays || [1]).map(d => dayLabels[d] || "MON").join(", ");
        return `${days} · ${time}`;
    }
    if (routine.cadence === "monthly") {
        return `DAY ${routine.monthDay || 1} MONTHLY · ${time}`;
    }
    return `ONCE (${routine.onceDate || "SOON"}) · ${time}`;
}

function formatRelativeNextRun(epochMs) {
    if (!epochMs) return "Paused";
    const diffMs = epochMs - Date.now();
    const target = new Date(epochMs);
    const timeFormatted = new Intl.DateTimeFormat(undefined, {
        hour: "numeric",
        minute: "2-digit"
    }).format(target);
    const dateFormatted = new Intl.DateTimeFormat(undefined, {
        weekday: "short",
        month: "short",
        day: "numeric"
    }).format(target);

    if (diffMs <= 0) return "Due now";
    const mins = Math.round(diffMs / 60000);
    if (mins < 60) return `in ${mins}m (${timeFormatted})`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `in ${hours}h ${mins % 60}m · ${timeFormatted}`;
    return `${dateFormatted} · ${timeFormatted}`;
}

function createAndStoreRoutine(spec) {
    const routines = getRoutines();
    const nextRunAt = computeNextRunAt(spec);
    const routine = {
        id: (window.crypto?.randomUUID && window.crypto.randomUUID()) || `rt-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        title: spec.title.trim(),
        prompt: spec.prompt.trim(),
        mode: spec.mode || "assistant",
        cadence: spec.cadence || "daily",
        weekdays: Array.isArray(spec.weekdays) && spec.weekdays.length ? spec.weekdays : [1, 3, 5],
        monthDay: Number(spec.monthDay) || 1,
        onceDate: spec.onceDate || "",
        time: spec.time || "08:30",
        tag: spec.tag || "ENGINEERING",
        autoCalendar: spec.autoCalendar !== false,
        enabled: true,
        nextRunAt,
        lastRunAt: null,
        runCount: 0,
        createdAt: Date.now()
    };
    routines.push(routine);
    routines.sort((a, b) => (a.nextRunAt || Infinity) - (b.nextRunAt || Infinity));
    saveRoutines(routines);
    renderSchedulerStudio();
    return routine;
}

function resetBuilderForm() {
    editingRoutineId = null;
    builderFormBadge.textContent = "NEW TASK";
    builderFormHeading.textContent = "Create Automation";
    saveRoutineBtnText.textContent = "Save Task";
    resetRoutineFormBtn.hidden = true;
    routineTitleInput.value = "";
    routinePromptInput.value = "";
    routineTimeInput.value = "08:30";
    routineTagSelect.value = "ENGINEERING";
    const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    routineDateInput.value = tomorrowIso;
    routineMonthDaySelect.value = "1";
    const autoCalBox = document.querySelector("#routineAutoCalendar");
    if (autoCalBox) autoCalBox.checked = true;
    setBuilderMode("assistant");
    setBuilderCadence("daily");
    selectedWeekdays = new Set([1, 3, 5]);
    syncWeekdayPills();
}

function setBuilderMode(mode) {
    selectedRoutineMode = mode;
    routineModeGroup.querySelectorAll(".seg-pill").forEach(button => {
        const active = button.dataset.mode === mode;
        button.classList.toggle("active", active);
        button.setAttribute("aria-pressed", String(active));
    });
}

function setBuilderCadence(cadence) {
    selectedRoutineCadence = cadence;
    routineCadenceGroup.querySelectorAll(".cadence-chip").forEach(chip => {
        chip.classList.toggle("active", chip.dataset.cadence === cadence);
    });
    routineWeekdaysWrap.hidden = cadence !== "weekly";
    routineMonthDayWrap.hidden = cadence !== "monthly";
    routineDateWrap.hidden = cadence !== "once";
}

function syncWeekdayPills() {
    weekdaySelector.querySelectorAll(".day-pill").forEach(pill => {
        pill.classList.toggle("active", selectedWeekdays.has(Number(pill.dataset.day)));
    });
}

function populateBuilderWithSpec(spec, isEditingExisting = false) {
    editingRoutineId = isEditingExisting ? spec.id : null;
    builderFormBadge.textContent = isEditingExisting ? "EDITING SPEC" : "BLUEPRINT LOADED";
    builderFormHeading.textContent = isEditingExisting ? "Update Routine" : "Customize Blueprint";
    saveRoutineBtnText.textContent = isEditingExisting ? "Save Changes" : "Deploy Routine";
    resetRoutineFormBtn.hidden = false;

    routineTitleInput.value = spec.title || "";
    routinePromptInput.value = spec.prompt || "";
    routineTimeInput.value = spec.time || "08:30";
    routineTagSelect.value = spec.tag || "ENGINEERING";
    const autoCalBoxEdit = document.querySelector("#routineAutoCalendar");
    if (autoCalBoxEdit) autoCalBoxEdit.checked = spec.autoCalendar !== false;
    if (spec.onceDate) routineDateInput.value = spec.onceDate;
    if (spec.monthDay) routineMonthDaySelect.value = String(spec.monthDay);

    setBuilderMode(spec.mode || "assistant");
    setBuilderCadence(spec.cadence || "daily");
    selectedWeekdays = new Set(Array.isArray(spec.weekdays) && spec.weekdays.length ? spec.weekdays : [1, 3, 5]);
    syncWeekdayPills();
    routineTitleInput.focus();
}

function switchSchedulerTab(tabName) {
    activeSchedulerTab = tabName;
    document.querySelectorAll("[data-scheduler-tab]").forEach(tab => {
        const active = tab.dataset.schedulerTab === tabName;
        tab.classList.toggle("active", active);
        tab.setAttribute("aria-selected", String(active));
    });
    schedulerPaneTimeline.hidden = tabName !== "timeline";
    schedulerPaneLogs.hidden = tabName !== "logs";
    schedulerPaneBlueprints.hidden = tabName !== "blueprints";
}

function syncGlobalRoutineBadges() {
    const routines = getRoutines();
    const activeRoutines = routines
        .filter(item => item.enabled)
        .sort((a, b) => (a.nextRunAt || Infinity) - (b.nextRunAt || Infinity));

    const activeCount = activeRoutines.length;
    if (sidebarTaskBadge) sidebarTaskBadge.textContent = String(activeCount);
    if (topScheduleCount) topScheduleCount.textContent = String(activeCount);
    statActiveCount.textContent = String(activeCount);

    const logs = getRoutineLogs();
    const totalRuns = routines.reduce((sum, item) => sum + (Number(item.runCount) || 0), 0) || logs.length;
    statCompletedRuns.textContent = String(totalRuns);
    tabCountTimeline.textContent = String(routines.length);
    tabCountLogs.textContent = String(logs.length);

    if (activeCount > 0) {
        const nextRoutine = activeRoutines[0];
        const nextLabel = formatRelativeNextRun(nextRoutine.nextRunAt);
        statNextRun.textContent = nextLabel;
        homeRoutinesStrip.hidden = false;
        homeNextRoutineText.textContent = `${nextRoutine.title} · ${nextLabel}`;
    } else {
        statNextRun.textContent = "Standby";
        homeRoutinesStrip.hidden = true;
        homeNextRoutineText.textContent = "No active routines";
    }
}

function syncAutoRunnerUI() {
    const enabled = isAutoRunnerEnabled();
    autoRunToggle.classList.toggle("active", enabled);
    autoRunToggle.setAttribute("aria-checked", String(enabled));
    autoRunnerStateText.textContent = enabled ? "Armed" : "Paused";
}

function syncNotificationButton() {
    if (!("Notification" in window)) {
        notifyPermBtn.hidden = true;
        return;
    }
    if (Notification.permission === "granted") {
        notifyPermLabel.textContent = "Alerts Active";
        notifyPermBtn.disabled = true;
    } else if (Notification.permission === "denied") {
        notifyPermLabel.textContent = "Alerts Blocked";
    } else {
        notifyPermLabel.textContent = "Enable Alerts";
    }
}

function exportRoutineIcs(routine) {
    const start = new Date(routine.nextRunAt || computeNextRunAt(routine));
    const end = new Date(start.getTime() + 15 * 60000);
    const toIcsDate = date => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

    let rrule = "";
    if (routine.cadence === "daily") rrule = "RRULE:FREQ=DAILY";
    else if (routine.cadence === "weekdays") rrule = "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
    else if (routine.cadence === "weekly") {
        const map = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
        const byDay = (routine.weekdays || [1]).map(d => map[d] || "MO").join(",");
        rrule = `RRULE:FREQ=WEEKLY;BYDAY=${byDay}`;
    } else if (routine.cadence === "monthly") {
        rrule = `RRULE:FREQ=MONTHLY;BYMONTHDAY=${routine.monthDay || 1}`;
    }

    const lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Ayron Autonomous Studio//EN",
        "BEGIN:VEVENT",
        `UID:${routine.id}@ayron.workspace`,
        `DTSTAMP:${toIcsDate(new Date())}`,
        `DTSTART:${toIcsDate(start)}`,
        `DTEND:${toIcsDate(end)}`,
        rrule,
        `SUMMARY:Ayron Routine: ${routine.title.replace(/[\r\n,]/g, " ")}`,
        `DESCRIPTION:${routine.prompt.replace(/[\r\n]/g, "\\n").slice(0, 400)}`,
        "END:VEVENT",
        "END:VCALENDAR"
    ].filter(Boolean).join("\r\n");

    const blob = new Blob([lines], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${routine.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 36) || "ayron-routine"}.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast("Exported .ICS calendar schedule.");
}

async function executeRoutine(routine, trigger = "manual") {
    if (runningRoutineIds.has(routine.id)) return;
    runningRoutineIds.add(routine.id);
    renderTimelineList();

    if (trigger !== "auto") {
        showToast(`Dispatching "${routine.title}"…`);
    }

    try {
        let response;
        if (routine.mode === "gmail") {
            response = await authenticatedFetch("/api/gmail/scan", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    autoAddCalendar: routine.autoCalendar !== false && trigger !== "dry-run",
                    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                    utcOffsetMinutes: -new Date().getTimezoneOffset()
                })
            });
        } else {
            response = await authenticatedFetch("/api/scheduled-task/run", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    title: routine.title,
                    prompt: routine.prompt,
                    mode: routine.mode,
                    cadenceLabel: formatCadenceSpec(routine)
                })
            });
        }
        const data = await response.json();
        if (routine.mode === "gmail" && response.ok) {
            data.reply = data.summary;
            window.ayronGmail?.refresh?.();
        }
        if (!response.ok || data.error) {
            throw new Error(data.error || "Routine execution failed.");
        }

        const logs = getRoutineLogs();
        logs.unshift({
            id: `log-${Date.now()}`,
            routineId: routine.id,
            title: routine.title,
            prompt: routine.prompt,
            mode: routine.mode,
            cadenceLabel: formatCadenceSpec(routine),
            output: data.reply || "Routine completed with no output.",
            executedAt: Date.now(),
            trigger
        });
        saveRoutineLogs(logs);

        if (trigger !== "dry-run") {
            const routines = getRoutines().map(item => {
                if (item.id !== routine.id) return item;
                const updated = {
                    ...item,
                    lastRunAt: Date.now(),
                    runCount: (Number(item.runCount) || 0) + 1
                };
                if (trigger === "auto") {
                    if (item.cadence === "once") {
                        updated.enabled = false;
                        updated.nextRunAt = null;
                    } else {
                        updated.nextRunAt = computeNextRunAt(item, Date.now() + 1000);
                    }
                }
                return updated;
            });
            saveRoutines(routines);
        }

        if (trigger === "auto") {
            showToast(`Scheduled routine completed: "${routine.title}"`);
            if ("Notification" in window && Notification.permission === "granted") {
                new Notification(`Ayron Routine Ready: ${routine.title}`, {
                    body: (data.reply || "").replace(/[#*_`]/g, "").slice(0, 120)
                });
            }
        } else {
            switchSchedulerTab("logs");
            showToast(`"${routine.title}" executed. Output ready in Execution Console.`);
        }
    } catch (error) {
        console.error("Scheduled task execution error:", error);
        showToast(error.message || "Could not execute routine right now.");
    } finally {
        runningRoutineIds.delete(routine.id);
        renderSchedulerStudio();
    }
}

function renderTimelineList() {
    const query = routineSearchInput.value.trim().toLowerCase();
    const routines = getRoutines()
        .filter(item => `${item.title} ${item.prompt} ${item.tag} ${item.mode}`.toLowerCase().includes(query))
        .sort((a, b) => {
            if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
            return (a.nextRunAt || Infinity) - (b.nextRunAt || Infinity);
        });

    routineTimelineList.replaceChildren();
    routineTimelineEmpty.hidden = routines.length > 0;

    const modeNames = {
        assistant: "AI ASSISTANT",
        web: "WEB PULSE",
        think: "DEEP THINK",
        gmail: "GMAIL WATCH"
    };

    routines.forEach(routine => {
        const card = document.createElement("article");
        card.className = `timeline-item${routine.enabled ? "" : " paused"}`;

        const topRow = document.createElement("div");
        topRow.className = "timeline-top-row";

        const badges = document.createElement("div");
        badges.className = "timeline-badges";

        const timeBadge = document.createElement("span");
        timeBadge.className = "time-node-badge";
        timeBadge.textContent = routine.time || "08:30";

        const cadenceBadge = document.createElement("span");
        cadenceBadge.className = "cadence-node-badge";
        cadenceBadge.textContent = formatCadenceSpec(routine);

        const modeBadge = document.createElement("span");
        modeBadge.className = "mode-node-badge";
        modeBadge.textContent = modeNames[routine.mode] || "AI ASSISTANT";

        const trackBadge = document.createElement("span");
        trackBadge.className = "track-node-badge";
        trackBadge.textContent = routine.tag || "WORKFLOW";

        badges.append(timeBadge, cadenceBadge, modeBadge, trackBadge);

        const toggleBtn = document.createElement("button");
        toggleBtn.className = `switch-btn${routine.enabled ? " active" : ""}`;
        toggleBtn.type = "button";
        toggleBtn.setAttribute("role", "switch");
        toggleBtn.setAttribute("aria-checked", String(routine.enabled));
        toggleBtn.title = routine.enabled ? "Pause routine" : "Resume routine";
        const thumb = document.createElement("span");
        thumb.className = "switch-thumb";
        toggleBtn.appendChild(thumb);
        toggleBtn.addEventListener("click", () => {
            const updated = getRoutines().map(item => {
                if (item.id !== routine.id) return item;
                const nextEnabled = !item.enabled;
                return {
                    ...item,
                    enabled: nextEnabled,
                    nextRunAt: nextEnabled ? computeNextRunAt(item) : null
                };
            });
            saveRoutines(updated);
            renderSchedulerStudio();
            showToast(routine.enabled ? "Routine paused." : "Routine armed.");
        });

        topRow.append(badges, toggleBtn);

        const title = document.createElement("h3");
        title.className = "timeline-title";
        title.textContent = routine.title;

        const promptPreview = document.createElement("p");
        promptPreview.className = "timeline-prompt";
        promptPreview.textContent = routine.prompt;

        const footer = document.createElement("div");
        footer.className = "timeline-footer";

        const nextMeta = document.createElement("span");
        nextMeta.className = "timeline-next-meta";
        const nextText = routine.enabled ? formatRelativeNextRun(routine.nextRunAt) : "Paused";
        nextMeta.innerHTML = "";
        nextMeta.append(
            document.createTextNode("Next dispatch: "),
            Object.assign(document.createElement("strong"), { textContent: nextText })
        );

        const actions = document.createElement("div");
        actions.className = "timeline-actions";

        const isRunning = runningRoutineIds.has(routine.id);
        const runNowBtn = document.createElement("button");
        runNowBtn.className = "tl-btn run-now";
        runNowBtn.type = "button";
        runNowBtn.disabled = isRunning;
        runNowBtn.textContent = isRunning ? "Running…" : "▶ Run Now";
        runNowBtn.addEventListener("click", () => executeRoutine(routine, "manual"));

        const editBtn = document.createElement("button");
        editBtn.className = "tl-btn";
        editBtn.type = "button";
        editBtn.textContent = "Edit";
        editBtn.addEventListener("click", () => populateBuilderWithSpec(routine, true));

        const icsBtn = document.createElement("button");
        icsBtn.className = "tl-btn";
        icsBtn.type = "button";
        icsBtn.title = "Download .ICS calendar reminder";
        icsBtn.textContent = ".ICS";
        icsBtn.addEventListener("click", () => exportRoutineIcs(routine));

        const deleteBtn = document.createElement("button");
        deleteBtn.className = "tl-btn danger";
        deleteBtn.type = "button";
        deleteBtn.textContent = "Remove";
        deleteBtn.addEventListener("click", () => {
            const remaining = getRoutines().filter(item => item.id !== routine.id);
            saveRoutines(remaining);
            if (editingRoutineId === routine.id) resetBuilderForm();
            renderSchedulerStudio();
            showToast("Routine removed.");
        });

        actions.append(runNowBtn, editBtn, icsBtn, deleteBtn);
        footer.append(nextMeta, actions);
        card.append(topRow, title, promptPreview, footer);
        routineTimelineList.appendChild(card);
    });
}

function renderLogsList() {
    const query = routineSearchInput.value.trim().toLowerCase();
    const logs = getRoutineLogs().filter(item =>
        `${item.title} ${item.output} ${item.cadenceLabel}`.toLowerCase().includes(query)
    );

    routineLogsList.replaceChildren();
    routineLogsEmpty.hidden = logs.length > 0;

    logs.forEach(log => {
        const card = document.createElement("article");
        card.className = "log-entry-card";

        const head = document.createElement("div");
        head.className = "log-entry-head";

        const titleWrap = document.createElement("div");
        titleWrap.className = "log-entry-title";
        const strong = document.createElement("strong");
        strong.textContent = log.title;
        const badge = document.createElement("span");
        badge.className = "cadence-node-badge";
        badge.textContent = log.trigger === "auto" ? "AUTO-DISPATCH" : log.trigger === "dry-run" ? "TEST RUN" : "MANUAL RUN";
        titleWrap.append(strong, badge);

        const timestamp = document.createElement("time");
        timestamp.className = "log-entry-time";
        timestamp.textContent = new Intl.DateTimeFormat(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit"
        }).format(new Date(log.executedAt));

        head.append(titleWrap, timestamp);

        const body = document.createElement("div");
        body.className = "log-entry-body";
        renderAssistantMarkdown(body, log.output || "");

        const foot = document.createElement("div");
        foot.className = "log-entry-foot";
        const openChatBtn = document.createElement("button");
        openChatBtn.className = "tl-btn run-now";
        openChatBtn.type = "button";
        openChatBtn.textContent = "Continue in Chat →";
        openChatBtn.addEventListener("click", () => {
            startNewChat({ notifyServer: false });
            const userPrompt = `[Routine: ${log.title}] ${log.prompt || ""}`.trim();
            const replyOut = log.output || "";
            appendMessage("user", userPrompt);
            const assistantBubble = appendMessage("assistant", "", false);
            renderAssistantMarkdown(assistantBubble.content, replyOut);
            conversationHistory.push(
                { role: "user", content: userPrompt },
                { role: "assistant", content: replyOut }
            );
            window.ayronPersistChatTurn?.(userPrompt, replyOut, "automation");
            textInput.focus();
        });
        foot.appendChild(openChatBtn);

        card.append(head, body, foot);
        routineLogsList.appendChild(card);
    });
}

function renderBlueprintsMatrix() {
    const query = routineSearchInput.value.trim().toLowerCase();
    const filtered = ROUTINE_BLUEPRINTS.filter(bp =>
        `${bp.title} ${bp.summary} ${bp.tag} ${bp.cronLabel}`.toLowerCase().includes(query)
    );

    routineBlueprintsGrid.replaceChildren();
    filtered.forEach(bp => {
        const tile = document.createElement("article");
        tile.className = "blueprint-tile";

        const top = document.createElement("div");
        const specBar = document.createElement("div");
        specBar.className = "blueprint-spec-bar";
        const cron = document.createElement("span");
        cron.className = "blueprint-cron";
        cron.textContent = bp.cronLabel;
        const track = document.createElement("span");
        track.className = "blueprint-track";
        track.textContent = bp.tag;
        specBar.append(cron, track);

        const heading = document.createElement("h4");
        heading.textContent = bp.title;
        const desc = document.createElement("p");
        desc.textContent = bp.summary;
        top.append(specBar, heading, desc);

        const actions = document.createElement("div");
        actions.className = "blueprint-actions";

        const customizeBtn = document.createElement("button");
        customizeBtn.className = "bp-btn";
        customizeBtn.type = "button";
        customizeBtn.textContent = "Load into Builder";
        customizeBtn.addEventListener("click", () => {
            populateBuilderWithSpec(bp, false);
            showToast(`Loaded "${bp.title}" into spec builder.`);
        });

        const deployBtn = document.createElement("button");
        deployBtn.className = "bp-btn primary";
        deployBtn.type = "button";
        deployBtn.textContent = "1-Click Deploy →";
        deployBtn.addEventListener("click", () => {
            const created = createAndStoreRoutine(bp);
            switchSchedulerTab("timeline");
            showToast(`Deployed "${created.title}" (${formatCadenceSpec(created)}).`);
        });

        actions.append(customizeBtn, deployBtn);
        tile.append(top, actions);
        routineBlueprintsGrid.appendChild(tile);
    });
}

function renderSchedulerStudio() {
    syncGlobalRoutineBadges();
    syncAutoRunnerUI();
    syncNotificationButton();
    renderTimelineList();
    renderLogsList();
    renderBlueprintsMatrix();
}

function checkDueRoutines() {
    syncGlobalRoutineBadges();
    if (!schedulerSection.hidden && activeSchedulerTab === "timeline") {
        renderTimelineList();
    }
    if (!isAutoRunnerEnabled()) return;
    if (!window.rushoAuth?.getUserId()) return;

    const now = Date.now();
    const due = getRoutines().find(item => item.enabled && item.nextRunAt && item.nextRunAt <= now && !runningRoutineIds.has(item.id));
    if (due) {
        executeRoutine(due, "auto");
    }
}

/* ======================== MODULES & TOOL MODALS ======================== */
function openTools() {
    closeMoreMenu();
    toolsOverlay.classList.add("active");
    toolsOverlay.setAttribute("aria-hidden", "false");
    document.querySelector("#closeToolsBtn").focus();
    filterModules();
}

function closeTools() {
    toolsOverlay.classList.remove("active");
    toolsOverlay.setAttribute("aria-hidden", "true");
    openToolsBtn.focus();
}

function closeComposerTools(restoreFocus = false) {
    composerToolsMenu.hidden = true;
    composerAddBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) composerAddBtn.focus();
}

function toggleThinkMode() {
    const enabled = document.querySelector("#thinkBtn").getAttribute("aria-pressed") !== "true";
    document.querySelector("#thinkBtn").setAttribute("aria-pressed", String(enabled));
    if (thinkMenuOption) thinkMenuOption.setAttribute("aria-checked", String(enabled));
    showToast(enabled ? "Deep reasoning enabled." : "Standard speed restored.");
}

function filterModules() {
    const query = moduleSearchInput.value.trim().toLowerCase();
    const cards = [...toolsGrid.querySelectorAll(".tool-card")];
    let visibleCount = 0;
    cards.forEach(card => {
        const categories = card.dataset.category.split(" ");
        const matchesCategory = activeModuleCategory === "all" || categories.includes(activeModuleCategory);
        const matchesSearch = `${card.textContent} ${card.dataset.search}`.toLowerCase().includes(query);
        const visible = matchesCategory && matchesSearch;
        card.hidden = !visible;
        if (visible) visibleCount += 1;
    });
    moduleCount.textContent = String(visibleCount);
    modulesEmpty.hidden = visibleCount > 0;
}

const toolConfig = {
    resume: {
        title: "Resume Analyzer",
        fields: [{ type: "file", name: "file", label: "Upload your resume (PDF)", accept: ".pdf" }],
        endpoint: "/resume-analyze",
        submitLabel: "Analyze Resume",
        isFormData: true
    },
    notes: {
        title: "Notes Summarizer",
        fields: [{ type: "textarea", name: "text", label: "Paste your notes", placeholder: "Paste the notes you want summarized...", rows: 8 }],
        endpoint: "/notes-summarize",
        submitLabel: "Summarize Notes"
    },
    code: {
        title: "Code Reviewer",
        fields: [
            { type: "text", name: "language", label: "Language (optional)", placeholder: "e.g. Python, TypeScript" },
            { type: "textarea", name: "code", label: "Paste your code", placeholder: "Paste the code you want reviewed...", rows: 10 }
        ],
        endpoint: "/code-review",
        submitLabel: "Review Code"
    },
    email: {
        title: "Email Composer",
        fields: [
            { type: "select", name: "tone", label: "Tone", options: ["Professional", "Friendly", "Formal", "Persuasive"] },
            { type: "textarea", name: "details", label: "What should the email say?", placeholder: "e.g. Ask my manager for two days of leave next week...", rows: 6 }
        ],
        endpoint: "/email-write",
        submitLabel: "Generate Email"
    },
    planner: {
        title: "Study Sprint Planner",
        fields: [
            { type: "text", name: "subject", label: "Subject / Exam", placeholder: "e.g. System Design & Distributed Databases" },
            { type: "text", name: "duration", label: "Timeframe", placeholder: "e.g. 2 weeks, 5 days" },
            { type: "textarea", name: "goal", label: "Goal (optional)", placeholder: "e.g. Ace technical interviews", rows: 4 }
        ],
        endpoint: "/study-planner",
        submitLabel: "Create Plan"
    },
    quiz: {
        title: "Quiz Generator",
        fields: [
            { type: "text", name: "topic", label: "Topic", placeholder: "e.g. PostgreSQL indexing & transactions" },
            { type: "select", name: "difficulty", label: "Difficulty", options: ["Easy", "Medium", "Hard"] },
            { type: "select", name: "count", label: "Number of questions", options: ["3", "5", "10"] }
        ],
        endpoint: "/quiz-generate",
        submitLabel: "Generate Quiz",
        isQuiz: true
    },
    pdf: { title: "PDF Intelligence", isPdfChat: true },
    translator: {
        title: "Neural Translator",
        fields: [
            { type: "text", name: "target_language", label: "Translate to", placeholder: "e.g. French, Hindi, Japanese, Spanish" },
            { type: "textarea", name: "text", label: "Text to translate", placeholder: "Paste the text you want translated...", rows: 6 }
        ],
        endpoint: "/translate",
        submitLabel: "Translate"
    },
    grammar: {
        title: "Grammar & Clarity",
        fields: [{ type: "textarea", name: "text", label: "Paste your text", placeholder: "Paste the text you want refined...", rows: 6 }],
        endpoint: "/grammar-check",
        submitLabel: "Check Grammar"
    }
};

function buildToolField(field) {
    const wrapper = document.createElement("div");
    wrapper.className = "tool-field";
    const label = document.createElement("label");
    label.textContent = field.label;
    wrapper.appendChild(label);

    let input;
    if (field.type === "textarea") {
        input = document.createElement("textarea");
        input.rows = field.rows || 5;
        input.placeholder = field.placeholder || "";
    } else if (field.type === "select") {
        input = document.createElement("select");
        field.options.forEach(value => {
            const option = document.createElement("option");
            option.value = value;
            option.textContent = value;
            input.appendChild(option);
        });
    } else {
        input = document.createElement("input");
        input.type = field.type === "file" ? "file" : "text";
        input.placeholder = field.placeholder || "";
        input.accept = field.accept || "";
    }
    input.dataset.fieldName = field.name;
    label.htmlFor = `field-${field.name}`;
    input.id = `field-${field.name}`;
    wrapper.appendChild(input);
    return wrapper;
}

function openToolModal(key, fromModules = true, initialQuery = "") {
    if (key === "chat") {
        toolsOverlay.classList.remove("active");
        toolsOverlay.setAttribute("aria-hidden", "true");
        switchWorkspaceView("chat");
        textInput.focus();
        return;
    }

    if (key === "smart-scheduler") {
        toolsOverlay.classList.remove("active");
        toolsOverlay.setAttribute("aria-hidden", "true");
        switchWorkspaceView("smart-scheduler", { focusPrompt: true });
        return;
    }

    if (key === "scheduler") {
        toolsOverlay.classList.remove("active");
        toolsOverlay.setAttribute("aria-hidden", "true");
        switchWorkspaceView("scheduler", { tab: "timeline", focusTitle: true });
        return;
    }

    toolModalReturnToModules = fromModules;
    toolsOverlay.classList.remove("active");
    toolsOverlay.setAttribute("aria-hidden", "true");

    if (["web", "research", "image", "sketch"].includes(key)) {
        toolModalTitle.textContent = {
            web: "Live Web Search",
            research: "Deep Research",
            image: "Image Studio",
            sketch: "Canvas Sketch"
        }[key];
        toolModalBody.replaceChildren();
        toolModalOverlay.classList.add("active");
        toolModalOverlay.setAttribute("aria-hidden", "false");
        if (key === "sketch") buildSketchTool();
        else buildConnectedTool(key, initialQuery);
        return;
    }

    const config = toolConfig[key];
    if (!config) return;
    toolModalTitle.textContent = config.title;
    toolModalBody.replaceChildren();
    toolModalOverlay.classList.add("active");
    toolModalOverlay.setAttribute("aria-hidden", "false");

    if (config.isPdfChat) {
        buildPdfChatModal();
        return;
    }

    const form = document.createElement("div");
    config.fields.forEach(field => form.appendChild(buildToolField(field)));
    const submit = document.createElement("button");
    submit.className = "tool-submit-btn";
    submit.type = "button";
    submit.textContent = config.submitLabel;
    const result = document.createElement("div");
    toolModalBody.append(form, submit, result);

    submit.addEventListener("click", async () => {
        const fields = config.fields.map(field => ({
            ...field,
            element: form.querySelector(`[data-field-name="${field.name}"]`)
        }));
        const missing = fields.find(field => field.type === "file" ? !field.element.files[0] : !field.element.value.trim() && field.name !== "goal" && field.name !== "language");
        if (missing) {
            result.className = "tool-error";
            result.textContent = `Please provide ${missing.label.toLowerCase()}.`;
            return;
        }

        result.className = "";
        result.textContent = "";
        submit.disabled = true;
        submit.textContent = "Working...";
        try {
            let response;
            if (config.isFormData) {
                const formData = new FormData();
                fields.forEach(field => {
                    if (field.type === "file") formData.append(field.name, field.element.files[0]);
                    else formData.append(field.name, field.element.value);
                });
                response = await authenticatedFetch(config.endpoint, { method: "POST", body: formData });
            } else {
                const payload = Object.fromEntries(fields.map(field => [field.name, field.element.value]));
                response = await authenticatedFetch(config.endpoint, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload)
                });
            }
            const data = await response.json();
            if (!response.ok || data.error) {
                result.className = "tool-error";
                result.textContent = data.error || "Something went wrong.";
            } else if (config.isQuiz) {
                renderQuiz(result, data.questions || []);
            } else {
                result.className = "tool-result";
                renderAssistantMarkdown(result, data.reply || "No response was returned.");
            }
        } catch (error) {
            console.error(`${config.title} request failed:`, error);
            result.className = "tool-error";
            result.textContent = "Could not reach the server. Please try again.";
        } finally {
            submit.disabled = false;
            submit.textContent = config.submitLabel;
        }
    });
}

function addToolField(labelText, placeholder, type = "text") {
    const wrapper = document.createElement("div");
    wrapper.className = "tool-field";
    const label = document.createElement("label");
    label.textContent = labelText;
    const input = type === "textarea" ? document.createElement("textarea") : document.createElement("input");
    if (type !== "textarea") input.type = type;
    input.placeholder = placeholder;
    input.maxLength = type === "textarea" ? 1000 : 500;
    wrapper.append(label, input);
    return { wrapper, input };
}

function renderSearchResults(container, results) {
    container.replaceChildren();
    container.className = "tool-result search-results";
    if (!results.length) {
        container.textContent = "No results found. Try a different query.";
        return;
    }

    results.forEach(result => {
        const item = document.createElement("article");
        item.className = "search-result";
        const link = document.createElement("a");
        link.href = result.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.textContent = result.title || result.url;
        const excerpt = document.createElement("p");
        excerpt.textContent = result.content || "";
        item.append(link, excerpt);
        container.appendChild(item);
    });
}

function buildConnectedTool(key, initialQuery = "") {
    const isImage = key === "image";
    const { wrapper, input } = addToolField(
        isImage ? "Describe the image you want" : key === "research" ? "Research question" : "Search the web",
        isImage ? "Futuristic minimalist developer studio overlooking neon mountains..." : "What would you like to investigate?",
        isImage ? "textarea" : "text"
    );
    if (isImage) input.rows = 3;
    if (initialQuery) input.value = initialQuery;

    const submit = document.createElement("button");
    submit.className = "tool-submit-btn";
    submit.type = "button";
    submit.textContent = isImage ? "Generate image" : key === "research" ? "Start research" : "Search";
    const result = document.createElement("div");
    toolModalBody.append(wrapper, submit, result);

    const runAction = async () => {
        const query = input.value.trim();
        if (!query) {
            result.className = "tool-error";
            result.textContent = isImage ? "Describe the image first." : "Enter a query first.";
            return;
        }

        submit.disabled = true;
        submit.textContent = isImage ? "Generating..." : key === "research" ? "Researching..." : "Searching...";
        result.className = "tool-result";
        result.textContent = isImage ? "Rendering visual asset..." : "Querying live sources...";
        try {
            const response = await authenticatedFetch(
                isImage ? "/api/generate-image" : key === "research" ? "/api/deep-research" : "/api/web-search",
                {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(isImage ? { prompt: query } : { query })
                }
            );
            const data = await response.json();
            if (!response.ok || data.error) throw new Error(data.error || "The request could not be completed.");

            if (isImage) {
                result.className = "tool-result generated-image-result";
                renderInteractiveGeneratedImage(result, data.image, query, { inChat: false });
            } else if (key === "research") {
                result.replaceChildren();
                result.className = "tool-result research-result";
                const report = document.createElement("div");
                renderAssistantMarkdown(report, data.report || "No report was returned.");
                const sourceHeading = document.createElement("h4");
                sourceHeading.textContent = "Sources";
                const sources = document.createElement("div");
                result.append(report, sourceHeading, sources);
                renderSearchResults(sources, data.sources || []);
            } else {
                renderSearchResults(result, data.results || []);
            }
        } catch (error) {
            console.error(`${key} request failed:`, error);
            result.className = "tool-error";
            result.textContent = error.message || "Could not reach the server. Please try again.";
        } finally {
            submit.disabled = false;
            submit.textContent = isImage ? "Generate image" : key === "research" ? "Start research" : "Search";
        }
    };

    submit.addEventListener("click", runAction);
    if (initialQuery) runAction();
}

function buildSketchTool() {
    const instructions = document.createElement("p");
    instructions.className = "sketch-instructions";
    instructions.textContent = "Draw wireframes or diagrams with mouse, touch, or pen, then export as PNG.";
    const canvas = document.createElement("canvas");
    canvas.className = "sketch-canvas";
    canvas.width = 1000;
    canvas.height = 600;
    canvas.setAttribute("aria-label", "Sketch drawing area");
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#0f172a";
    context.lineWidth = 5;
    context.lineCap = "round";
    context.lineJoin = "round";
    let drawing = false;

    const getPoint = event => {
        const bounds = canvas.getBoundingClientRect();
        return {
            x: (event.clientX - bounds.left) * canvas.width / bounds.width,
            y: (event.clientY - bounds.top) * canvas.height / bounds.height
        };
    };
    canvas.addEventListener("pointerdown", event => {
        drawing = true;
        canvas.setPointerCapture(event.pointerId);
        const point = getPoint(event);
        context.beginPath();
        context.moveTo(point.x, point.y);
    });
    canvas.addEventListener("pointermove", event => {
        if (!drawing) return;
        const point = getPoint(event);
        context.lineTo(point.x, point.y);
        context.stroke();
    });
    canvas.addEventListener("pointerup", () => { drawing = false; });
    canvas.addEventListener("pointercancel", () => { drawing = false; });

    const actions = document.createElement("div");
    actions.className = "sketch-actions";
    const clear = document.createElement("button");
    clear.className = "tool-submit-btn sketch-secondary";
    clear.type = "button";
    clear.textContent = "Clear";
    clear.addEventListener("click", () => {
        context.fillStyle = "#fff";
        context.fillRect(0, 0, canvas.width, canvas.height);
    });
    const download = document.createElement("a");
    download.className = "tool-submit-btn sketch-download";
    download.href = canvas.toDataURL("image/png");
    download.download = "ayron-sketch.png";
    download.textContent = "Download sketch";
    download.addEventListener("click", () => {
        download.href = canvas.toDataURL("image/png");
    });
    actions.append(clear, download);
    toolModalBody.append(instructions, canvas, actions);
}

function renderQuiz(container, questions) {
    container.replaceChildren();
    container.className = "";
    if (!questions.length) {
        container.className = "tool-error";
        container.textContent = "No questions were generated. Try again.";
        return;
    }
    questions.forEach((question, index) => {
        const wrap = document.createElement("div");
        wrap.className = "quiz-question";
        const title = document.createElement("p");
        title.className = "q-text";
        title.textContent = `${index + 1}. ${question.question}`;
        wrap.appendChild(title);
        (question.options || []).forEach(option => {
            const button = document.createElement("button");
            button.className = "quiz-option";
            button.type = "button";
            button.textContent = option;
            button.addEventListener("click", () => {
                const buttons = wrap.querySelectorAll(".quiz-option");
                buttons.forEach(item => { item.disabled = true; });
                if (option === question.answer) button.classList.add("correct");
                else {
                    button.classList.add("incorrect");
                    buttons.forEach(item => {
                        if (item.textContent === question.answer) item.classList.add("correct");
                    });
                }
            });
            wrap.appendChild(button);
        });
        container.appendChild(wrap);
    });
}

function buildPdfChatModal() {
    let pdfContext = "";
    const uploadWrap = document.createElement("div");
    uploadWrap.className = "tool-field";
    const label = document.createElement("label");
    label.textContent = "Upload a PDF to interrogate";
    const fileInput = document.createElement("input");
    fileInput.type = "file";
    fileInput.accept = ".pdf";
    uploadWrap.append(label, fileInput);
    const uploadButton = document.createElement("button");
    uploadButton.className = "tool-submit-btn";
    uploadButton.type = "button";
    uploadButton.textContent = "Upload PDF";
    const status = document.createElement("div");
    const questionWrap = document.createElement("div");
    questionWrap.className = "tool-field";
    questionWrap.hidden = true;
    const questionLabel = document.createElement("label");
    questionLabel.textContent = "Ask a question about the document";
    const questionInput = document.createElement("input");
    questionInput.type = "text";
    questionInput.placeholder = "e.g. Summarize key architecture decisions in section 2";
    questionWrap.append(questionLabel, questionInput);
    const askButton = document.createElement("button");
    askButton.className = "tool-submit-btn";
    askButton.type = "button";
    askButton.textContent = "Ask";
    askButton.hidden = true;
    const answer = document.createElement("div");
    toolModalBody.append(uploadWrap, uploadButton, status, questionWrap, askButton, answer);

    uploadButton.addEventListener("click", async () => {
        if (!fileInput.files[0]) {
            status.className = "tool-error";
            status.textContent = "Choose a PDF file first.";
            return;
        }
        uploadButton.disabled = true;
        uploadButton.textContent = "Uploading...";
        status.className = "tool-result";
        status.textContent = "Extracting document text...";
        try {
            const formData = new FormData();
            formData.append("file", fileInput.files[0]);
            const response = await authenticatedFetch("/pdf-upload", { method: "POST", body: formData });
            const data = await response.json();
            if (!response.ok || data.error) throw new Error(data.error || "Could not read the PDF.");
            pdfContext = data.text;
            status.textContent = "PDF indexed. Enter your question below.";
            questionWrap.hidden = false;
            askButton.hidden = false;
        } catch (error) {
            status.className = "tool-error";
            status.textContent = error.message || "Could not reach the server.";
        } finally {
            uploadButton.disabled = false;
            uploadButton.textContent = "Upload PDF";
        }
    });

    askButton.addEventListener("click", async () => {
        const question = questionInput.value.trim();
        if (!question || !pdfContext) {
            answer.className = "tool-error";
            answer.textContent = "Enter a question about the uploaded PDF.";
            return;
        }
        askButton.disabled = true;
        askButton.textContent = "Analyzing...";
        answer.className = "tool-result";
        answer.textContent = "Analyzing document...";
        try {
            const response = await authenticatedFetch("/pdf-chat", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ context: pdfContext, question })
            });
            const data = await response.json();
            if (!response.ok || data.error) throw new Error(data.error || "Something went wrong.");
            renderAssistantMarkdown(answer, data.reply || "No response was returned.");
        } catch (error) {
            answer.className = "tool-error";
            answer.textContent = error.message || "Could not reach the server.";
        } finally {
            askButton.disabled = false;
            askButton.textContent = "Ask";
        }
    });
}

function closeToolModal(returnToModules = toolModalReturnToModules) {
    toolModalOverlay.classList.remove("active");
    toolModalOverlay.setAttribute("aria-hidden", "true");
    toolModalBody.replaceChildren();
    if (returnToModules) openTools();
}

/* ======================== EVENT BINDINGS ======================== */
newChatBtn.addEventListener("click", () => {
    startNewChat();
});

openSchedulerBtn.addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "timeline" });
});

document.querySelector("#topScheduleBtn")?.addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "timeline" });
});

document.querySelector("#topModulesBtn")?.addEventListener("click", openTools);
openToolsBtn.addEventListener("click", openTools);

document.querySelector("#schedulerBackToChatBtn")?.addEventListener("click", () => {
    switchWorkspaceView("chat");
});

document.querySelector("#launchpadScheduleBtn")?.addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "blueprints" });
});

document.querySelector("#homeManageRoutinesBtn")?.addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "timeline" });
});

document.querySelector("#inlineOpenStudioBtn")?.addEventListener("click", () => {
    const draft = textInput.value.trim();
    textInput.value = "";
    resizeInput();
    setComposerMode("chat");
    switchWorkspaceView("scheduler", { tab: "timeline", prefillPrompt: draft, focusTitle: true });
});

// Sidebar "More" menu events (optional)
moreNavBtn?.addEventListener("click", () => {
    if (!moreNavMenu) return;
    const willOpen = moreNavMenu.hidden;
    moreNavMenu.hidden = !willOpen;
    moreNavBtn.setAttribute("aria-expanded", String(willOpen));
});

moreNavMenu?.addEventListener("click", event => {
    const item = event.target.closest("[data-more-action]");
    if (!item) return;
    const action = item.dataset.moreAction;
    closeMoreMenu();
    if (action === "schedule-new") {
        switchWorkspaceView("scheduler", { tab: "timeline", focusTitle: true });
    } else if (action === "schedule-blueprints") {
        switchWorkspaceView("scheduler", { tab: "blueprints" });
    } else if (["image", "research", "sketch", "pdf"].includes(action)) {
        openToolModal(action, false);
    }
});

// Composer Mode Tabs
document.querySelectorAll(".composer-mode-tab").forEach(tab => {
    tab.addEventListener("click", () => {
        setComposerMode(tab.dataset.composerMode);
        textInput.focus();
    });
});

// Composer Attach Menu
composerAddBtn.addEventListener("click", () => {
    composerToolsMenu.hidden = !composerToolsMenu.hidden;
    composerAddBtn.setAttribute("aria-expanded", String(!composerToolsMenu.hidden));
    if (!composerToolsMenu.hidden) composerToolsMenu.querySelector('[role="menuitem"]').focus();
});

composerToolsMenu.addEventListener("click", event => {
    const option = event.target.closest("[data-composer-action]");
    if (!option) return;

    const action = option.dataset.composerAction;
    closeComposerTools(true);
    if (action === "gmail-studio") {
        switchWorkspaceView("gmail");
    } else if (action === "upload-image") {
        window.ayronHomeCalendarAgent?.openImagePicker?.();
    } else if (action === "connect-gcal") {
        window.ayronHomeCalendarAgent?.connectCalendar?.();
    } else if (action === "schedule") {
        const draft = textInput.value.trim();
        switchWorkspaceView("scheduler", { tab: "timeline", prefillPrompt: draft, focusTitle: true });
    } else if (["pdf", "image", "web", "research", "sketch"].includes(action)) {
        openToolModal(action, false);
    } else if (action === "library") {
        openTools();
    } else if (action === "think") {
        toggleThinkMode();
    } else {
        const destinations = {
            github: "https://github.com/login",
            platform: "https://platform.openai.com/api-keys",
            gmail: "https://mail.google.com/"
        };
        const destination = destinations[action];
        if (destination) window.open(destination, "_blank", "noopener,noreferrer");
    }
});

composerToolsMenu.addEventListener("keydown", event => {
    const options = [...composerToolsMenu.querySelectorAll('[role^="menuitem"]')];
    const index = options.indexOf(document.activeElement);
    let nextIndex;
    if (event.key === "ArrowDown") nextIndex = (index + 1) % options.length;
    else if (event.key === "ArrowUp") nextIndex = (index - 1 + options.length) % options.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = options.length - 1;
    if (nextIndex !== undefined) {
        event.preventDefault();
        options[nextIndex].focus();
    }
});

document.addEventListener("click", event => {
    if (!composerToolsMenu.hidden && !composerToolsMenu.contains(event.target) && !composerAddBtn.contains(event.target)) {
        closeComposerTools();
    }
    if (moreNavMenu && moreNavBtn && !moreNavMenu.hidden && !moreNavMenu.contains(event.target) && !moreNavBtn.contains(event.target)) {
        closeMoreMenu();
    }
});

// Routine Studio Form & Controls
routineModeGroup.addEventListener("click", event => {
    const btn = event.target.closest("[data-mode]");
    if (btn) setBuilderMode(btn.dataset.mode);
});

routineCadenceGroup.addEventListener("click", event => {
    const chip = event.target.closest("[data-cadence]");
    if (chip) setBuilderCadence(chip.dataset.cadence);
});

weekdaySelector.addEventListener("click", event => {
    const pill = event.target.closest("[data-day]");
    if (!pill) return;
    const day = Number(pill.dataset.day);
    if (selectedWeekdays.has(day) && selectedWeekdays.size > 1) {
        selectedWeekdays.delete(day);
    } else {
        selectedWeekdays.add(day);
    }
    syncWeekdayPills();
});

document.querySelectorAll(".time-preset-chip").forEach(chip => {
    chip.addEventListener("click", () => {
        routineTimeInput.value = chip.dataset.time;
    });
});

resetRoutineFormBtn.addEventListener("click", resetBuilderForm);

routineForm.addEventListener("submit", event => {
    event.preventDefault();
    const title = routineTitleInput.value.trim();
    const prompt = routinePromptInput.value.trim();
    if (!title) {
        showToast("Enter a routine identifier first.");
        routineTitleInput.focus();
        return;
    }
    if (!prompt) {
        showToast("Write the task prompt specification first.");
        routinePromptInput.focus();
        return;
    }

    const spec = {
        title,
        prompt,
        mode: selectedRoutineMode,
        cadence: selectedRoutineCadence,
        weekdays: [...selectedWeekdays].sort(),
        monthDay: Number(routineMonthDaySelect.value) || 1,
        onceDate: routineDateInput.value,
        time: routineTimeInput.value || "08:30",
        tag: routineTagSelect.value || "ENGINEERING",
        autoCalendar: document.querySelector("#routineAutoCalendar")?.checked !== false
    };

    if (editingRoutineId) {
        const updated = getRoutines().map(item => {
            if (item.id !== editingRoutineId) return item;
            return {
                ...item,
                ...spec,
                enabled: true,
                nextRunAt: computeNextRunAt(spec)
            };
        });
        saveRoutines(updated);
        resetBuilderForm();
        switchSchedulerTab("timeline");
        renderSchedulerStudio();
        showToast("Routine specification updated.");
    } else {
        const created = createAndStoreRoutine(spec);
        resetBuilderForm();
        switchSchedulerTab("timeline");
        showToast(`Routine "${created.title}" deployed.`);
    }
});

dryRunRoutineBtn.addEventListener("click", async () => {
    const title = routineTitleInput.value.trim() || "Ad-Hoc Spec Test";
    const prompt = routinePromptInput.value.trim();
    if (!prompt) {
        showToast("Enter a task prompt specification to run a test.");
        routinePromptInput.focus();
        return;
    }
    dryRunRoutineBtn.disabled = true;
    try {
        await executeRoutine({
            id: "dry-run-preview",
            title,
            prompt,
            mode: selectedRoutineMode,
            cadence: selectedRoutineCadence,
            weekdays: [...selectedWeekdays],
            monthDay: Number(routineMonthDaySelect.value) || 1,
            onceDate: routineDateInput.value,
            time: routineTimeInput.value || "08:30"
        }, "dry-run");
    } finally {
        dryRunRoutineBtn.disabled = false;
    }
});

document.querySelectorAll("[data-scheduler-tab]").forEach(tab => {
    tab.addEventListener("click", () => {
        switchSchedulerTab(tab.dataset.schedulerTab);
    });
});

document.querySelector("#emptyExploreBlueprintsBtn").addEventListener("click", () => {
    switchSchedulerTab("blueprints");
});

document.querySelector("#clearRoutineLogsBtn").addEventListener("click", () => {
    saveRoutineLogs([]);
    renderSchedulerStudio();
    showToast("Execution console cleared.");
});

routineSearchInput.addEventListener("input", () => {
    renderTimelineList();
    renderLogsList();
    renderBlueprintsMatrix();
});

autoRunToggle.addEventListener("click", () => {
    const next = !isAutoRunnerEnabled();
    setAutoRunnerEnabled(next);
    showToast(next ? "Auto-Runner armed for due routines." : "Auto-Runner paused.");
});

notifyPermBtn.addEventListener("click", async () => {
    if (!("Notification" in window)) return;
    const permission = await Notification.requestPermission();
    syncNotificationButton();
    showToast(permission === "granted" ? "Browser notifications enabled for routines." : "Notifications were not enabled.");
});

// Modules & General UI Events
document.querySelector("#closeToolsBtn").addEventListener("click", closeTools);
toolsGrid.querySelectorAll(".tool-card").forEach(card => {
    card.addEventListener("click", () => openToolModal(card.dataset.tool, true));
});
document.querySelectorAll(".module-filter").forEach(button => {
    button.addEventListener("click", () => {
        activeModuleCategory = button.dataset.category;
        document.querySelectorAll(".module-filter").forEach(filter => {
            const active = filter === button;
            filter.classList.toggle("active", active);
            filter.setAttribute("aria-pressed", String(active));
        });
        filterModules();
    });
});
moduleSearchInput.addEventListener("input", filterModules);
toolModalClose.addEventListener("click", () => closeToolModal());
toolModalOverlay.addEventListener("click", event => {
    if (event.target === toolModalOverlay) closeToolModal();
});

sendBtn.addEventListener("click", () => {
    unlockAudioAndSpeech();
    sendMessage();
});
textInput.addEventListener("input", resizeInput);
textInput.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        unlockAudioAndSpeech();
        sendMessage();
    }
});
voiceBtn.addEventListener("click", toggleVoiceCapture);
if (voiceOrbBtn) {
    voiceOrbBtn.addEventListener("click", toggleVoiceCapture);
}
if (voiceCloseBtn) {
    voiceCloseBtn.addEventListener("click", () => {
        playVoiceFx("stop");
        closeVoiceMode();
    });
}
if (voiceSpeechToggleBtn) {
    voiceSpeechToggleBtn.addEventListener("click", () => {
        unlockAudioAndSpeech();
        isSpeechRepliesEnabled = !isSpeechRepliesEnabled;
        voiceSpeechToggleBtn.setAttribute("aria-pressed", String(isSpeechRepliesEnabled));
        voiceSpeechToggleBtn.classList.toggle("is-muted", !isSpeechRepliesEnabled);
        voiceSpeechToggleBtn.title = isSpeechRepliesEnabled
            ? "Spoken replies enabled (click to mute)"
            : "Spoken replies muted (click to enable)";
        if (!isSpeechRepliesEnabled && "speechSynthesis" in window) {
            window.speechSynthesis.cancel();
        }
        playVoiceFx(isSpeechRepliesEnabled ? "start" : "stop");
        if (isVoiceModeOpen && !isVoiceListening && !isSending) {
            setVoiceOrbPhase("idle");
        }
        showToast(isSpeechRepliesEnabled ? "🔊 Spoken replies enabled" : "🔇 Spoken replies muted");
    });
}
document.querySelectorAll(".suggestion").forEach(button => {
    button.addEventListener("click", () => {
        setComposerMode("chat");
        textInput.value = button.dataset.prompt;
        sendMessage();
    });
});
document.querySelector("#clearHistoryBtn").addEventListener("click", () => {
    const legacyKey = getHistoryStorageKey();
    const persistKey = getPersistentChatStorageKey();
    if (legacyKey) localStorage.removeItem(legacyKey);
    if (persistKey) localStorage.removeItem(persistKey);
    chatSessions = [];
    activeSessionId = null;
    awaitingNewChat = true;
    startNewChat({ notifyServer: false });
    if (window.rushoAuth?.getUserId?.()) {
        authenticatedFetch("/api/chat/history", { method: "DELETE" }).catch(() => {});
    }
    showToast("Cleared saved chat history.");
});
document.querySelector("#searchHistoryBtn").addEventListener("click", () => {
    const wrap = document.querySelector("#historySearchWrap");
    wrap.hidden = !wrap.hidden;
    if (!wrap.hidden) document.querySelector("#historySearchInput").focus();
    else renderHistory();
});
document.querySelector("#historySearchInput").addEventListener("input", event => renderHistory(event.target.value));
document.querySelector("#sidebarCollapseBtn")?.addEventListener("click", () => {
    if (window.innerWidth <= 860) setMobileSidebarOpen(false);
    else document.body.classList.toggle("sidebar-collapsed");
});
document.querySelector("#mobileMenuBtn")?.addEventListener("click", () => {
    if (window.innerWidth <= 860) {
        const isOpen = document.querySelector(".sidebar")?.classList.contains("mobile-open");
        setMobileSidebarOpen(!isOpen);
    } else {
        document.body.classList.remove("sidebar-collapsed");
    }
});
document.querySelector("#sidebarBackdrop")?.addEventListener("click", () => {
    setMobileSidebarOpen(false);
});
window.addEventListener("resize", () => {
    if (window.innerWidth > 860) setMobileSidebarOpen(false);
});
document.querySelector("#upgradeBtn")?.addEventListener("click", () => showToast("Pro cloud runners coming soon."));
document.querySelector("#topUpgradeBtn")?.addEventListener("click", () => showToast("Pro cloud runners coming soon."));
document.querySelector("#thinkBtn")?.addEventListener("click", () => {
    toggleThinkMode();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        if (!composerToolsMenu.hidden) {
            closeComposerTools(true);
        } else if (moreNavMenu && !moreNavMenu.hidden) {
            closeMoreMenu();
        } else if (toolModalOverlay.classList.contains("active")) {
            closeToolModal();
        } else if (toolsOverlay.classList.contains("active")) {
            closeTools();
        } else {
            setMobileSidebarOpen(false);
        }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (toolModalOverlay.classList.contains("active")) closeToolModal(false);
        toolsOverlay.classList.remove("active");
        toolsOverlay.setAttribute("aria-hidden", "true");
        startNewChat();
        textInput.focus();
    }
    if (event.key === "/" && !toolsOverlay.classList.contains("active") &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        event.preventDefault();
        openTools();
        moduleSearchInput.focus();
    }
});

// Gentle handwriting placeholder hints when the composer is idle
(function initPlaceholderHandwriting() {
    if (!textInput || window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;
    const samples = [
        "Ask a coding, design, or study question…",
        "Monday 9 AM DSA quiz, remind 10m before…",
        "Upload a college timetable photo to sync Calendar…"
    ];
    let sampleIdx = 0;
    let charIdx = 0;
    let deleting = false;
    let timerId = null;

    function canAnimate() {
        return (
            document.activeElement !== textInput &&
            !textInput.value &&
            activeComposerMode === "chat" &&
            !mainPanel.classList.contains("chat-active")
        );
    }

    function step() {
        if (!canAnimate()) {
            timerId = window.setTimeout(step, 1800);
            return;
        }
        const phrase = samples[sampleIdx];
        if (!deleting) {
            charIdx += 1;
            textInput.placeholder = phrase.slice(0, charIdx) + (charIdx < phrase.length ? "✍️" : "");
            if (charIdx >= phrase.length) {
                deleting = true;
                timerId = window.setTimeout(step, 2200);
                return;
            }
            timerId = window.setTimeout(step, 46);
        } else {
            charIdx = 0;
            deleting = false;
            sampleIdx = (sampleIdx + 1) % samples.length;
            textInput.placeholder = "";
            timerId = window.setTimeout(step, 320);
        }
    }

    textInput.addEventListener("focus", () => {
        if (activeComposerMode === "chat" && !textInput.value) {
            textInput.placeholder = DEFAULT_CHAT_PLACEHOLDER;
        }
    });

    timerId = window.setTimeout(step, 2600);
})();

window.addEventListener("rusho-auth-state-changed", event => {
    const userId = event.detail.userId;
    if (!userId) {
        activeUserId = null;
        chatSessions = [];
        activeSessionId = null;
        startNewChat({ notifyServer: false });
        renderHistory();
        return;
    }
    if (userId !== activeUserId) {
        activeUserId = userId;
        resetBuilderForm();
        hydratePersistentChatForUser();
    } else {
        renderHistory(document.querySelector("#historySearchInput")?.value || "");
    }
    renderSchedulerStudio();
});

// Initialize Studio State
resetBuilderForm();
renderHistory();
renderSchedulerStudio();
filterModules();
getLocation();
loadSpecialDate();
window.setInterval(checkDueRoutines, 20000);
