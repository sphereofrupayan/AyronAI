/* Gmail smart notifications + one-click "Add to Calendar" for Ayron. */
(function initGmailNotifications() {
    const $ = id => document.getElementById(id);
    const bell = $("notifBtn");
    const panel = $("notifPanel");
    if (!bell || !panel) return;

    const badge = $("notifBadge");
    const listEl = $("notifList");
    const statusEl = $("notifStatus");
    const refreshBtn = $("notifRefreshBtn");
    const connectBtn = $("notifConnectBtn");
    const disconnectBtn = $("notifDisconnectBtn");
    const POLL_MS = 5 * 60 * 1000;

    let connected = false;
    let items = [];
    let knownIds = new Set();
    let scanning = false;
    let pollTimer = null;
    let firstLoad = true;

    const tzInfo = () => ({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
        utcOffsetMinutes: -new Date().getTimezoneOffset()
    });
    const toast = msg => (window.showToast ? window.showToast(msg) : null);
    const api = (url, opts = {}) => window.authenticatedFetch(url, opts);
    const postJson = (url, body) => api(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tzInfo(), ...body })
    });

    const LABELS = {
        interview: "Interview",
        deadline: "Deadline",
        urgent: "Urgent",
        reply_needed: "Needs reply",
        meeting: "Meeting"
    };

    function fmtWhen(iso) {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return "";
        return new Intl.DateTimeFormat(undefined, {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
        }).format(d);
    }

    function setBadge() {
        const n = items.filter(i => i.unread || !i.addedToCalendar).length;
        badge.textContent = n > 9 ? "9+" : String(n);
        badge.hidden = n === 0 || !connected;
    }

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function render() {
        listEl.replaceChildren();
        connectBtn.hidden = connected;
        disconnectBtn.hidden = !connected;
        refreshBtn.hidden = !connected;
        setBadge();

        if (!connected) {
            listEl.appendChild(el("p", "notif-empty", "Connect Gmail and Google Calendar once. Ayron stays connected on future logins."));
            return;
        }
        if (!items.length) {
            listEl.appendChild(el("p", "notif-empty", scanning ? "Checking your inbox…" : "You're all caught up. No important emails right now."));
            return;
        }

        items.forEach(item => {
            const card = el("article", `notif-card cat-${item.category}`);
            const top = el("div", "notif-top");
            top.append(el("span", "notif-tag", LABELS[item.category] || "Important"));
            if (item.needsReply) top.append(el("span", "notif-tag reply", "Reply"));
            top.append(el("span", "notif-from", item.from || item.fromEmail || ""));
            card.append(top);
            card.append(el("h4", "notif-subject", item.subject));
            card.append(el("p", "notif-summary", item.summary || item.reason || ""));

            if (item.eventStartIso) {
                card.append(el("p", "notif-when", `📅 ${item.eventTitle || "Event"} · ${fmtWhen(item.eventStartIso)}`));
            }

            const actions = el("div", "notif-actions");
            const addBtn = el("button", "notif-btn primary");
            addBtn.type = "button";
            if (item.addedToCalendar) {
                addBtn.textContent = "✓ In Calendar";
                addBtn.disabled = true;
            } else {
                addBtn.textContent = item.eventStartIso ? "Add to Calendar" : "Add date & attach";
            }

            const dateRow = el("div", "notif-date-row");
            dateRow.hidden = true;
            const dateInput = document.createElement("input");
            dateInput.type = "datetime-local";
            const confirm = el("button", "notif-btn", "Add");
            confirm.type = "button";
            dateRow.append(dateInput, confirm);

            const doAdd = async (extra = {}) => {
                addBtn.disabled = true;
                try {
                    const resp = await postJson("/api/gmail/add-to-calendar", { id: item.id, ...extra });
                    const data = await resp.json();
                    if (resp.status === 422 && data.needsDate) {
                        dateRow.hidden = false;
                        addBtn.disabled = false;
                        toast(data.error);
                        return;
                    }
                    if (!resp.ok) throw new Error(data.error || "Could not add to Calendar.");
                    item.addedToCalendar = true;
                    item.calendarLink = data.htmlLink;
                    toast(`Added "${data.title}" to Google Calendar.`);
                    render();
                } catch (err) {
                    addBtn.disabled = false;
                    toast(err.message);
                }
            };
            addBtn.addEventListener("click", () => {
                if (item.eventStartIso) doAdd();
                else dateRow.hidden = !dateRow.hidden;
            });
            confirm.addEventListener("click", () => {
                if (!dateInput.value) return toast("Pick a date and time first.");
                const start = new Date(dateInput.value);
                doAdd({ startIso: start.toISOString(), endIso: new Date(start.getTime() + 3600000).toISOString() });
            });

            const draftBtn = el("button", "notif-btn", "Draft reply");
            draftBtn.type = "button";

            const draftBox = el("div", "notif-draft-box");
            draftBox.hidden = true;
            const draftArea = document.createElement("textarea");
            draftArea.rows = 4;
            draftArea.placeholder = "AI reply draft…";
            const draftActions = el("div", "notif-draft-actions");
            const saveDraftBtn = el("button", "notif-btn primary", "Save to Gmail Drafts");
            saveDraftBtn.type = "button";
            const copyDraftBtn = el("button", "notif-btn", "Copy");
            copyDraftBtn.type = "button";
            draftActions.append(saveDraftBtn, copyDraftBtn);
            draftBox.append(draftArea, draftActions);

            draftBtn.addEventListener("click", async () => {
                if (!draftBox.hidden) {
                    draftBox.hidden = true;
                    return;
                }
                draftBox.hidden = false;
                if (draftArea.value.trim()) return;
                draftBtn.disabled = true;
                draftArea.value = "Drafting reply…";
                try {
                    const resp = await postJson("/api/gmail/draft-reply", { id: item.id, saveToGmail: false });
                    const data = await resp.json();
                    if (!resp.ok) throw new Error(data.error || "Could not draft reply.");
                    draftArea.value = data.draft || "";
                } catch (err) {
                    draftArea.value = "";
                    toast(err.message);
                } finally {
                    draftBtn.disabled = false;
                }
            });

            saveDraftBtn.addEventListener("click", async () => {
                const body = draftArea.value.trim();
                if (!body) return toast("Write or generate a reply first.");
                saveDraftBtn.disabled = true;
                saveDraftBtn.textContent = "Saving…";
                try {
                    const resp = await postJson("/api/gmail/draft-reply", { id: item.id, body, saveToGmail: true });
                    const data = await resp.json();
                    if (!resp.ok) throw new Error(data.error || "Could not save draft.");
                    saveDraftBtn.textContent = "✓ Saved in Gmail";
                    toast("Reply saved to your Gmail Drafts.");
                    if (data.gmailDraftUrl) {
                        const existingLink = draftBox.querySelector(".notif-link");
                        if (!existingLink) {
                            const link = el("a", "notif-link", "Open Gmail Drafts ↗");
                            link.href = data.gmailDraftUrl;
                            link.target = "_blank";
                            link.rel = "noopener noreferrer";
                            draftBox.appendChild(link);
                        }
                    }
                } catch (err) {
                    saveDraftBtn.disabled = false;
                    saveDraftBtn.textContent = "Save to Gmail Drafts";
                    toast(err.message);
                }
            });

            copyDraftBtn.addEventListener("click", async () => {
                if (!draftArea.value.trim()) return;
                try {
                    await navigator.clipboard.writeText(draftArea.value);
                    toast("Draft copied to clipboard.");
                } catch (_) {
                    toast("Copy failed.");
                }
            });

            const open = el("a", "notif-btn", "Open");
            open.href = item.gmailUrl;
            open.target = "_blank";
            open.rel = "noopener noreferrer";

            const dismiss = el("button", "notif-btn ghost", "Dismiss");
            dismiss.type = "button";
            dismiss.addEventListener("click", async () => {
                items = items.filter(i => i.id !== item.id);
                render();
                api("/api/gmail/dismiss", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: item.id })
                }).catch(() => {});
            });

            actions.append(addBtn, draftBtn, open, dismiss);
            card.append(actions, dateRow, draftBox);
            if (item.calendarLink && item.calendarLink !== "added") {
                const link = el("a", "notif-link", "View event ↗");
                link.href = item.calendarLink;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                card.append(link);
            }
            listEl.append(card);
        });
    }

    function applyItems(next, announce) {
        const fresh = next.filter(i => !knownIds.has(i.id));
        next.forEach(i => knownIds.add(i.id));
        items = next;
        render();
        if (announce && !firstLoad && fresh.length) {
            const top = fresh[0];
            toast(`📬 ${LABELS[top.category] || "Important"}: ${top.subject}`);
            if ("Notification" in window && Notification.permission === "granted") {
                new Notification("Important email", { body: `${top.subject} — ${top.reason || ""}` });
            }
        }
    }

    async function checkStatus() {
        try {
            const resp = await api("/api/gmail/status");
            if (!resp.ok) return false;
            const data = await resp.json();
            connected = Boolean(data.connected);
            if (connected) {
                statusEl.textContent = `Connected as ${data.email}${data.persistent ? " · stays connected" : ""}`;
            } else {
                statusEl.textContent = data.needsGmailScope
                    ? "Calendar is linked. Reconnect once to also allow Gmail."
                    : "Not connected";
            }
            return connected;
        } catch (_) {
            return false;
        }
    }

    async function loadCached() {
        try {
            const resp = await api("/api/gmail/notifications");
            if (resp.ok) applyItems((await resp.json()).notifications || [], false);
        } catch (_) { /* offline */ }
    }

    async function scan(announce = true) {
        if (scanning || !connected) return;
        scanning = true;
        refreshBtn.disabled = true;
        render();
        try {
            const resp = await postJson("/api/gmail/scan", {});
            const data = await resp.json();
            if (resp.status === 401) {
                connected = false;
                statusEl.textContent = "Reconnect Google to continue.";
            } else if (resp.ok) {
                applyItems(data.notifications || [], announce);
            }
        } catch (_) { /* ignore transient errors */ }
        scanning = false;
        refreshBtn.disabled = false;
        firstLoad = false;
        render();
    }

    async function start() {
        window.clearInterval(pollTimer);
        firstLoad = true;
        items = [];
        knownIds = new Set();
        if (!(await checkStatus())) {
            render();
            return;
        }
        await loadCached();
        await scan(false);
        pollTimer = window.setInterval(() => scan(true), POLL_MS);
    }

    bell.addEventListener("click", () => {
        panel.hidden = !panel.hidden;
        bell.setAttribute("aria-expanded", String(!panel.hidden));
        if (!panel.hidden) {
            if ("Notification" in window && Notification.permission === "default") {
                Notification.requestPermission().catch(() => {});
            }
            if (connected) scan(false);
        }
    });
    document.addEventListener("click", event => {
        if (!panel.hidden && !panel.contains(event.target) && !bell.contains(event.target)) {
            panel.hidden = true;
            bell.setAttribute("aria-expanded", "false");
        }
    });
    refreshBtn.addEventListener("click", () => scan(false));

    connectBtn.addEventListener("click", async () => {
        connectBtn.disabled = true;
        try {
            await window.ayronHomeCalendarAgent?.connectGoogle?.();
            await start();
        } finally {
            connectBtn.disabled = false;
        }
    });

    disconnectBtn.addEventListener("click", async () => {
        if (!window.confirm("Disconnect Gmail and Google Calendar from Ayron?")) return;
        await window.ayronHomeCalendarAgent?.disconnectGoogle?.();
        connected = false;
        items = [];
        knownIds = new Set();
        window.clearInterval(pollTimer);
        statusEl.textContent = "Disconnected";
        render();
    });

    window.addEventListener("rusho-auth-state-changed", event => {
        if (event.detail?.userId) {
            window.setTimeout(start, 1500);
        } else {
            window.clearInterval(pollTimer);
            connected = false;
            items = [];
            render();
        }
    });

    window.ayronGmail = Object.freeze({ refresh: () => scan(false), restart: start });
    render();
})();
