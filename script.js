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
    const userId = window.rushoAuth?.getUserId();
    return userId ? `rushoBotHistory:${userId}` : null;
}

function getHistory() {
    const storageKey = getHistoryStorageKey();
    if (!storageKey) return [];
    try {
        const history = JSON.parse(localStorage.getItem(storageKey) || "[]");
        return Array.isArray(history) ? history.filter(item => typeof item === "string") : [];
    } catch (error) {
        console.error("Could not read recent conversations:", error);
        return [];
    }
}

function saveHistory(items) {
    const storageKey = getHistoryStorageKey();
    if (!storageKey) return;
    try {
        localStorage.setItem(storageKey, JSON.stringify(items.slice(0, 30)));
    } catch (error) {
        console.error("Could not save recent conversations:", error);
        showToast("Could not save this conversation to recents.");
    }
}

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
    moreNavMenu.hidden = true;
    moreNavBtn.setAttribute("aria-expanded", "false");
}

function switchWorkspaceView(view, options = {}) {
    activeWorkspaceView = view;
    closeMoreMenu();
    closeComposerTools();
    document.querySelector(".sidebar")?.classList.remove("mobile-open");
    const smartSection = document.querySelector("#smartSchedulerSection");
    const openSmartBtn = document.querySelector("#openSmartSchedulerBtn");

    if (view === "smart-scheduler") {
        chatWorkspaceView.hidden = true;
        schedulerSection.hidden = true;
        if (smartSection) smartSection.hidden = false;
        newChatBtn.classList.remove("active");
        openSchedulerBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.add("active");
        workspaceViewLabel.textContent = "Smart Timetable";
        window.dispatchEvent(new CustomEvent("ayron-open-smart-scheduler", { detail: options }));
    } else if (view === "scheduler") {
        chatWorkspaceView.hidden = true;
        if (smartSection) smartSection.hidden = true;
        schedulerSection.hidden = false;
        newChatBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.remove("active");
        openSchedulerBtn.classList.add("active");
        workspaceViewLabel.textContent = "Routine Studio";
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
        chatWorkspaceView.hidden = false;
        openSchedulerBtn.classList.remove("active");
        if (openSmartBtn) openSmartBtn.classList.remove("active");
        newChatBtn.classList.add("active");
        const hasMessages = chatThread.classList.contains("active");
        workspaceViewLabel.textContent = hasMessages ? "Active Session" : "Home Studio";
    }
}

function renderHistory(filter = "") {
    const items = getHistory().filter(item => item.toLowerCase().includes(filter.toLowerCase()));
    historyList.replaceChildren();
    emptyHistory.hidden = items.length > 0;
    emptyHistory.textContent = filter ? "No matching sessions." : "No recent sessions yet. Launch a prompt to begin.";

    items.forEach(item => {
        const li = document.createElement("li");
        const button = document.createElement("button");
        button.className = "history-item";
        button.type = "button";
        button.title = item;
        const label = document.createElement("span");
        label.textContent = item;
        button.appendChild(label);
        button.addEventListener("click", () => {
            startNewChat();
            setComposerMode("chat");
            textInput.value = item;
            sendMessage();
            document.querySelector(".sidebar")?.classList.remove("mobile-open");
        });
        li.appendChild(button);
        historyList.appendChild(li);
    });
}

function addToHistory(message) {
    if (!message.trim()) return;
    const items = getHistory().filter(item => item !== message);
    items.unshift(message);
    saveHistory(items);
    renderHistory(document.querySelector("#historySearchInput").value);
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
function setComposerMode(mode) {
    activeComposerMode = mode;
    document.querySelectorAll(".composer-mode-tab").forEach(tab => {
        const isActive = tab.dataset.composerMode === mode;
        tab.classList.toggle("active", isActive);
        tab.setAttribute("aria-selected", String(isActive));
    });

    inlineScheduleBar.hidden = mode !== "schedule";
    const placeholders = {
        chat: "Describe an app architecture, ask a question, or spec a workflow for Ayron…",
        "smart-schedule": "Describe your tasks, priorities, deadlines & availability — Gemini will build a conflict-free timetable…",
        plan: "Describe what you want to build or solve — Ayron will generate a structured step-by-step plan first…",
        schedule: "Describe what Ayron should run automatically (e.g. Summarize top AI & cloud engineering news)…",
        "research-quick": "Enter a technical question or topic for cited multi-source research…"
    };
    const buttonLabels = {
        chat: "Run",
        "smart-schedule": "Optimize",
        plan: "Plan",
        schedule: "Deploy",
        "research-quick": "Research"
    };
    textInput.placeholder = placeholders[mode] || placeholders.chat;
    sendBtnLabel.textContent = buttonLabels[mode] || "Run";
}

function appendMessage(role, text, pending = false) {
    welcomeScreen.classList.add("hidden");
    chatThread.classList.add("active");
    mainPanel.classList.add("chat-active");
    if (activeWorkspaceView === "chat") {
        workspaceViewLabel.textContent = "Active Session";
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

function startNewChat() {
    conversationHistory = [];
    chatThread.replaceChildren();
    chatThread.classList.remove("active");
    mainPanel.classList.remove("chat-active");
    welcomeScreen.classList.remove("hidden");
    responseText.textContent = "";
    textInput.value = "";
    switchWorkspaceView("chat");
    resizeInput();
    textInput.focus();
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

async function requestAssistant(message, forceThink = false) {
    const isCricketRequest = /\b(cricket score|match score|live score|score update|current score)\b/i.test(message);
    const endpoint = isCricketRequest ? "/cricket-score" : "/chat";
    const thinkEnabled = forceThink || document.querySelector("#thinkBtn").getAttribute("aria-pressed") === "true";
    const payload = isCricketRequest
        ? { message }
        : {
            message,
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
    return data.reply;
}

function deriveRoutineTitle(promptText) {
    const cleaned = promptText.replace(/\s+/g, " ").trim();
    if (cleaned.length <= 46) return cleaned;
    return `${cleaned.slice(0, 44).trim()}…`;
}

async function sendMessage(messageOverride) {
    const rawMessage = (messageOverride || textInput.value).trim();
    const hasAttachedImages = Boolean(!messageOverride && window.ayronHomeCalendarAgent?.hasAttachments?.());
    if ((!rawMessage && !hasAttachedImages) || isSending) return;

    // Unified Home & Build Calendar, Timetable & Multimodal Vision Agent (stays directly inside Home & Build!)
    if (
        !messageOverride &&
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
        } finally {
            isSending = false;
            sendBtn.disabled = false;
            textInput.focus();
            chatThread.scrollTop = chatThread.scrollHeight;
        }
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
    addToHistory(rawMessage);
    appendMessage("user", rawMessage);
    conversationHistory.push({ role: "user", content: effectivePrompt });
    const pending = appendMessage("assistant", isPlanMode ? "Mapping execution plan…" : "Thinking…", true);

    try {
        const reply = await requestAssistant(effectivePrompt, isPlanMode);
        pending.content.classList.remove("message-status");
        const formattedReply = reply || "I couldn't generate a response. Please try again.";
        renderAssistantMarkdown(pending.content, formattedReply);
        responseText.textContent = reply || "";
        conversationHistory.push({ role: "assistant", content: reply || "" });
        if (conversationHistory.length > 20) conversationHistory = conversationHistory.slice(-20);
    } catch (error) {
        console.error("Assistant request failed:", error);
        pending.content.classList.remove("message-status");
        pending.content.textContent = `Sorry, I couldn't get a response. ${error.message}`;
        responseText.textContent = pending.content.textContent;
    } finally {
        isSending = false;
        sendBtn.disabled = false;
        textInput.focus();
        chatThread.scrollTop = chatThread.scrollHeight;
    }
}

/* ======================== VOICE INPUT ======================== */
const speechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
if (speechRecognition) {
    recognition = new speechRecognition();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = event => {
        const transcript = event.results[event.resultIndex][0].transcript.trim();
        textInput.value = transcript;
        resizeInput();
        sendMessage(transcript);
    };
    recognition.onerror = event => {
        console.error("Voice input failed:", event.error);
        showToast(event.error === "not-allowed" ? "Allow microphone access to use voice input." : "Voice input could not start.");
    };
    recognition.onend = () => voiceBtn.classList.remove("listening");
} else {
    voiceBtn.disabled = true;
    voiceBtn.title = "Voice input is not supported in this browser";
    voiceBtn.setAttribute("aria-label", "Voice input is not supported in this browser");
}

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
    builderFormBadge.textContent = "NEW SPEC";
    builderFormHeading.textContent = "Configure Routine";
    saveRoutineBtnText.textContent = "Deploy Routine";
    resetRoutineFormBtn.hidden = true;
    routineTitleInput.value = "";
    routinePromptInput.value = "";
    routineTimeInput.value = "08:30";
    routineTagSelect.value = "ENGINEERING";
    const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    routineDateInput.value = tomorrowIso;
    routineMonthDaySelect.value = "1";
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
    sidebarTaskBadge.textContent = String(activeCount);
    topScheduleCount.textContent = String(activeCount);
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
        const response = await authenticatedFetch("/api/scheduled-task/run", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                title: routine.title,
                prompt: routine.prompt,
                mode: routine.mode,
                cadenceLabel: formatCadenceSpec(routine)
            })
        });
        const data = await response.json();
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
        think: "DEEP THINK"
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
            startNewChat();
            const userPrompt = `[Routine: ${log.title}] ${log.prompt || ""}`.trim();
            appendMessage("user", userPrompt);
            const assistantBubble = appendMessage("assistant", "", false);
            renderAssistantMarkdown(assistantBubble.content, log.output || "");
            conversationHistory.push(
                { role: "user", content: userPrompt },
                { role: "assistant", content: log.output || "" }
            );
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
    thinkMenuOption.setAttribute("aria-checked", String(enabled));
    showToast(enabled ? "Deep structured reasoning enabled." : "Standard response speed restored.");
}

function closeComposerTools(restoreFocus = false) {
    composerToolsMenu.hidden = true;
    composerAddBtn.setAttribute("aria-expanded", "false");
    if (restoreFocus) composerAddBtn.focus();
}

function toggleThinkMode() {
    const enabled = document.querySelector("#thinkBtn").getAttribute("aria-pressed") !== "true";
    document.querySelector("#thinkBtn").setAttribute("aria-pressed", String(enabled));
    thinkMenuOption.setAttribute("aria-checked", String(enabled));
    showToast(enabled ? "Thoughtful response mode enabled." : "Thoughtful response mode disabled.");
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
                result.replaceChildren();
                result.className = "tool-result generated-image-result";
                const image = document.createElement("img");
                image.src = data.image;
                image.alt = query;
                const download = document.createElement("a");
                download.href = data.image;
                download.download = "ayron-generated-image.jpg";
                download.textContent = "Download image";
                result.append(image, download);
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

document.querySelector("#topScheduleBtn").addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "timeline" });
});

document.querySelector("#topModulesBtn").addEventListener("click", openTools);
openToolsBtn.addEventListener("click", openTools);

document.querySelector("#schedulerBackToChatBtn").addEventListener("click", () => {
    switchWorkspaceView("chat");
});

document.querySelector("#launchpadScheduleBtn").addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "blueprints" });
});

document.querySelector("#homeManageRoutinesBtn").addEventListener("click", () => {
    switchWorkspaceView("scheduler", { tab: "timeline" });
});

document.querySelector("#inlineOpenStudioBtn").addEventListener("click", () => {
    const draft = textInput.value.trim();
    textInput.value = "";
    resizeInput();
    setComposerMode("chat");
    switchWorkspaceView("scheduler", { tab: "timeline", prefillPrompt: draft, focusTitle: true });
});

// Sidebar "More" menu events
moreNavBtn.addEventListener("click", () => {
    const willOpen = moreNavMenu.hidden;
    moreNavMenu.hidden = !willOpen;
    moreNavBtn.setAttribute("aria-expanded", String(willOpen));
});

moreNavMenu.addEventListener("click", event => {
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
    if (action === "upload-image") {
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
    if (!moreNavMenu.hidden && !moreNavMenu.contains(event.target) && !moreNavBtn.contains(event.target)) {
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
        tag: routineTagSelect.value || "ENGINEERING"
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

sendBtn.addEventListener("click", () => sendMessage());
textInput.addEventListener("input", resizeInput);
textInput.addEventListener("keydown", event => {
    if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
});
voiceBtn.addEventListener("click", () => {
    if (!recognition) return;
    try {
        recognition.start();
        voiceBtn.classList.add("listening");
    } catch (error) {
        console.error("Could not start voice input:", error);
        showToast("Voice input is already listening.");
    }
});
document.querySelectorAll(".suggestion").forEach(button => {
    button.addEventListener("click", () => {
        setComposerMode("chat");
        textInput.value = button.dataset.prompt;
        sendMessage();
    });
});
document.querySelector("#clearHistoryBtn").addEventListener("click", () => {
    const storageKey = getHistoryStorageKey();
    if (storageKey) localStorage.removeItem(storageKey);
    renderHistory();
});
document.querySelector("#searchHistoryBtn").addEventListener("click", () => {
    const wrap = document.querySelector("#historySearchWrap");
    wrap.hidden = !wrap.hidden;
    if (!wrap.hidden) document.querySelector("#historySearchInput").focus();
    else renderHistory();
});
document.querySelector("#historySearchInput").addEventListener("input", event => renderHistory(event.target.value));
document.querySelector("#sidebarCollapseBtn").addEventListener("click", () => {
    if (window.innerWidth <= 740) document.querySelector(".sidebar").classList.remove("mobile-open");
    else document.body.classList.toggle("sidebar-collapsed");
});
document.querySelector("#mobileMenuBtn").addEventListener("click", () => {
    if (window.innerWidth <= 740) {
        document.querySelector(".sidebar").classList.toggle("mobile-open");
    } else {
        document.body.classList.remove("sidebar-collapsed");
    }
});
document.querySelector("#upgradeBtn").addEventListener("click", () => showToast("Pro multi-agent cloud runners coming soon."));
document.querySelector("#topUpgradeBtn").addEventListener("click", () => showToast("Pro multi-agent cloud runners coming soon."));
document.querySelector("#thinkBtn").addEventListener("click", () => {
    toggleThinkMode();
});

document.addEventListener("keydown", event => {
    if (event.key === "Escape") {
        if (!composerToolsMenu.hidden) {
            closeComposerTools(true);
        } else if (!moreNavMenu.hidden) {
            closeMoreMenu();
        } else if (toolModalOverlay.classList.contains("active")) {
            closeToolModal();
        } else if (toolsOverlay.classList.contains("active")) {
            closeTools();
        } else {
            document.querySelector(".sidebar").classList.remove("mobile-open");
        }
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (toolModalOverlay.classList.contains("active")) closeToolModal(false);
        toolsOverlay.classList.remove("active");
        toolsOverlay.setAttribute("aria-hidden", "true");
        startNewChat();
    }
    if (event.key === "/" && !toolsOverlay.classList.contains("active") &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName)) {
        event.preventDefault();
        openTools();
        moduleSearchInput.focus();
    }
});

window.addEventListener("rusho-auth-state-changed", event => {
    const userId = event.detail.userId;
    if (userId !== activeUserId) {
        activeUserId = userId;
        startNewChat();
        resetBuilderForm();
    }
    renderHistory();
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
