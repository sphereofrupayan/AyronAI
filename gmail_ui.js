/* ==========================================================================
   Ayron Full-Control Gmail + Mandatory Send Approval + Auto-Calendar Controller
   Covers:
   1. Smart Notification Bell (with automatic Email -> Google Calendar sync & Approved Reply)
   2. Conversational Gmail Agent inside Home & Build Chat (Recent email actions,
      editable Approve & Send Email cards, and automatic Google Calendar event sync)
   3. Full 2-Pane Gmail Command Center Studio (Inbox/Unread/Starred/Sent/Drafts/Trash,
      Search, Reader, Label/Archive/Trash actions, and AI Compose with mandatory approval)
   ========================================================================== */

(function initAyronFullGmail() {
    const $ = id => document.getElementById(id);

    const bell = $("notifBtn");
    const panel = $("notifPanel");
    const badge = $("notifBadge");
    const listEl = $("notifList");
    const statusEl = $("notifStatus");
    const refreshBtn = $("notifRefreshBtn");
    const connectBtn = $("notifConnectBtn");
    const disconnectBtn = $("notifDisconnectBtn");
    const notifAutoCalCheck = $("notifAutoCalCheck");
    const notifOpenStudioBtn = $("notifOpenStudioBtn");

    const openGmailStudioBtn = $("openGmailStudioBtn");
    const sidebarGmailBadge = $("sidebarGmailBadge");
    const gmailStudioConnectBtn = $("gmailStudioConnectBtn");
    const gmailStudioConnectLabel = $("gmailStudioConnectLabel");
    const gmailOpenComposeBtn = $("gmailOpenComposeBtn");
    const gmailAutoExtractBtn = $("gmailAutoExtractBtn");
    const gmailRefreshInboxBtn = $("gmailRefreshInboxBtn");
    const gmailBackToChatBtn = $("gmailBackToChatBtn");

    const gmailComposeDrawer = $("gmailComposeDrawer");
    const gmailComposeHeading = $("gmailComposeHeading");
    const gmailCloseComposeBtn = $("gmailCloseComposeBtn");
    const gmailComposeAiPrompt = $("gmailComposeAiPrompt");
    const gmailGenerateDraftBtn = $("gmailGenerateDraftBtn");
    const gmailComposeTo = $("gmailComposeTo");
    const gmailComposeCc = $("gmailComposeCc");
    const gmailComposeSubject = $("gmailComposeSubject");
    const gmailComposeBody = $("gmailComposeBody");
    const gmailApproveSendBtn = $("gmailApproveSendBtn");
    const gmailSaveDraftBtn = $("gmailSaveDraftBtn");
    const gmailDiscardComposeBtn = $("gmailDiscardComposeBtn");

    const gmailAiCommandInput = $("gmailAiCommandInput");
    const gmailAiCommandRunBtn = $("gmailAiCommandRunBtn");
    const gmailAgentResultBanner = $("gmailAgentResultBanner");
    const gmailFolderTabs = $("gmailFolderTabs");
    const gmailSearchInput = $("gmailSearchInput");
    const gmailMessageList = $("gmailMessageList");
    const gmailEmptyState = $("gmailEmptyState");
    const gmailReaderPlaceholder = $("gmailReaderPlaceholder");
    const gmailReaderContent = $("gmailReaderContent");

    const POLL_MS = 5 * 60 * 1000;
    let connected = false;
    let connectedEmail = null;
    let items = [];
    let knownIds = new Set();
    let scanning = false;
    let pollTimer = null;
    let firstLoad = true;

    // Gmail Command Center state
    let currentFolderLabel = "INBOX";
    let studioMessages = [];
    let selectedMessageId = null;
    let activeComposeApprovalToken = null;
    let activeComposeThreadMeta = { threadId: null, inReplyTo: null, references: null };

    const LABELS = {
        interview: "Interview",
        deadline: "Deadline",
        urgent: "Urgent",
        reply_needed: "Needs reply",
        meeting: "Meeting"
    };

    const tzInfo = () => ({
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
        utcOffsetMinutes: -new Date().getTimezoneOffset()
    });

    const toast = msg => (window.showToast ? window.showToast(msg) : null);

    function el(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function getClientGoogleToken() {
        try {
            const raw = sessionStorage.getItem("ayronGcalTokenData");
            if (!raw) return null;
            const parsed = JSON.parse(raw);
            if (parsed.expiresAt && Date.now() < parsed.expiresAt && parsed.accessToken) {
                return parsed.accessToken;
            }
        } catch (_) { /* ignore */ }
        return null;
    }

    async function gmailFetch(url, opts = {}) {
        const headers = new Headers(opts.headers || {});
        const gTok = getClientGoogleToken();
        if (gTok) headers.set("X-Google-Access-Token", gTok);
        const gemKey = (sessionStorage.getItem("ayronGeminiApiKey") || "").trim();
        if (gemKey) headers.set("X-Gemini-Api-Key", gemKey);
        return window.authenticatedFetch(url, { ...opts, headers });
    }

    const postJson = (url, body) => gmailFetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...tzInfo(), ...body })
    });

    function isAutoCalEnabled() {
        const saved = localStorage.getItem("ayronGmailAutoCal");
        return saved === null ? true : saved === "true";
    }

    if (notifAutoCalCheck) {
        notifAutoCalCheck.checked = isAutoCalEnabled();
        notifAutoCalCheck.addEventListener("change", () => {
            localStorage.setItem("ayronGmailAutoCal", String(notifAutoCalCheck.checked));
            toast(notifAutoCalCheck.checked
                ? "Auto-adding detected email events to Google Calendar enabled."
                : "Automatic email-to-Calendar sync paused.");
        });
    }

    function fmtWhen(iso) {
        const d = new Date(iso);
        if (Number.isNaN(d.getTime())) return "";
        return new Intl.DateTimeFormat(undefined, {
            weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit"
        }).format(d);
    }

    function syncConnectionPills() {
        if (gmailStudioConnectBtn && gmailStudioConnectLabel) {
            gmailStudioConnectBtn.classList.toggle("connected", connected);
            gmailStudioConnectLabel.textContent = connected
                ? `Gmail Connected${connectedEmail ? ` (${connectedEmail})` : ""}`
                : "Connect Gmail";
        }
        const unreadCount = studioMessages.filter(m => m.isUnread).length || items.filter(i => i.unread).length;
        if (sidebarGmailBadge) {
            sidebarGmailBadge.hidden = !connected || unreadCount === 0;
            sidebarGmailBadge.textContent = unreadCount > 99 ? "99+" : String(unreadCount);
        }
    }

    async function connectFullGmailAndCalendar() {
        if (window.rushoAuth?.connectGoogleWorkspacePopup) {
            const { accessToken, email } = await window.rushoAuth.connectGoogleWorkspacePopup({
                includeCalendar: true,
                includeGmail: true
            });
            sessionStorage.setItem("ayronGcalTokenData", JSON.stringify({
                accessToken,
                email: email || null,
                expiresAt: Date.now() + 3300 * 1000
            }));
            await gmailFetch("/api/calendar/token-sync", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accessToken, email, expiresIn: 3300 })
            });
            connected = true;
            connectedEmail = email;
            syncConnectionPills();
            toast(`Connected Gmail & Google Calendar${email ? ` (${email})` : ""}!`);
            return true;
        }
        await window.ayronHomeCalendarAgent?.connectGoogle?.();
        return checkStatus();
    }

    /* ==========================================================================
       REUSABLE INTERACTIVE EMAIL APPROVAL CARD (MANDATORY HUMAN APPROVAL GATE)
       ========================================================================== */
    function renderEmailApprovalCard(container, proposal, { onSent } = {}) {
        const card = el("section", "chat-email-approval-card");

        const head = el("div", "approval-head");
        const badgeEl = el("span", "approval-badge", "⚠ APPROVAL REQUIRED — REVIEW BEFORE SENDING");
        const reasonEl = el("span", "strategy-meta", proposal.reason || "Nothing is sent until you approve");
        head.append(badgeEl, reasonEl);
        card.appendChild(head);

        const grid = el("div", "approval-grid");

        const toField = el("div", "approval-field");
        toField.appendChild(el("label", "", "TO"));
        const toInput = document.createElement("input");
        toInput.type = "email";
        toInput.value = proposal.to || "";
        toInput.placeholder = "recipient@example.com";
        toField.appendChild(toInput);

        const ccField = el("div", "approval-field");
        ccField.appendChild(el("label", "", "CC (OPTIONAL)"));
        const ccInput = document.createElement("input");
        ccInput.type = "text";
        ccInput.value = proposal.cc || "";
        ccInput.placeholder = "cc@example.com";
        ccField.appendChild(ccInput);

        grid.append(toField, ccField);
        card.appendChild(grid);

        const subjField = el("div", "approval-field");
        subjField.appendChild(el("label", "", "SUBJECT"));
        const subjInput = document.createElement("input");
        subjInput.type = "text";
        subjInput.value = proposal.subject || "";
        subjField.appendChild(subjInput);
        card.appendChild(subjField);

        const bodyField = el("div", "approval-field");
        bodyField.appendChild(el("label", "", "MESSAGE BODY (EDITABLE)"));
        const bodyInput = document.createElement("textarea");
        bodyInput.rows = 5;
        bodyInput.value = proposal.body || "";
        bodyField.appendChild(bodyInput);
        card.appendChild(bodyField);

        const actions = el("div", "gmail-approval-actions");
        const approveBtn = el("button", "deploy-routine-btn approve-send-btn", "✓ Approve & Send Email");
        approveBtn.type = "button";

        const draftBtn = el("button", "dry-run-btn", "💾 Save as Draft");
        draftBtn.type = "button";

        const cancelBtn = el("button", "builder-reset-btn", "Discard");
        cancelBtn.type = "button";

        approveBtn.addEventListener("click", async () => {
            const toVal = toInput.value.trim();
            const subjVal = subjInput.value.trim();
            const bodyVal = bodyInput.value.trim();
            if (!toVal || !toVal.includes("@")) {
                toast("Enter a valid recipient email address (To) first.");
                toInput.focus();
                return;
            }
            approveBtn.disabled = true;
            approveBtn.textContent = "Sending via Gmail…";
            try {
                if (!connected) {
                    await connectFullGmailAndCalendar();
                }
                let approvalToken = proposal.approvalToken;
                if (!approvalToken) {
                    const prepResp = await postJson("/api/gmail/prepare-send", {
                        to: toVal, subject: subjVal, body: bodyVal
                    });
                    const prepData = await prepResp.json();
                    approvalToken = prepData.proposal?.approvalToken;
                }

                const resp = await postJson("/api/gmail/send", {
                    approved: true,
                    approvalToken,
                    to: toVal,
                    cc: ccInput.value.trim(),
                    subject: subjVal,
                    body: bodyVal,
                    threadId: proposal.threadId || null,
                    inReplyTo: proposal.inReplyTo || null,
                    references: proposal.references || null
                });
                const data = await resp.json();
                if (resp.status === 401 && data.needsAuth) {
                    await connectFullGmailAndCalendar();
                    approveBtn.disabled = false;
                    approveBtn.textContent = "✓ Approve & Send Email";
                    toast("Gmail authorized! Click 'Approve & Send Email' once more to confirm.");
                    return;
                }
                if (!resp.ok || data.error) {
                    throw new Error(data.error || "Could not send email.");
                }

                card.classList.add("sent");
                badgeEl.textContent = `✓ APPROVED & SENT TO ${toVal.toUpperCase()}`;
                toInput.disabled = true;
                ccInput.disabled = true;
                subjInput.disabled = true;
                bodyInput.disabled = true;
                actions.replaceChildren(el("span", "tt-sync-dot", `● Delivered via Gmail (Thread ${data.threadId || data.id})`));
                toast(`Email sent to ${toVal}!`);
                if (onSent) onSent(data);
            } catch (err) {
                approveBtn.disabled = false;
                approveBtn.textContent = "✓ Approve & Send Email";
                toast(err.message || "Failed to send email.");
            }
        });

        draftBtn.addEventListener("click", async () => {
            const toVal = toInput.value.trim();
            if (!toVal) {
                toast("Enter a recipient address first.");
                toInput.focus();
                return;
            }
            draftBtn.disabled = true;
            draftBtn.textContent = "Saving…";
            try {
                if (!connected) await connectFullGmailAndCalendar();
                const resp = await postJson("/api/gmail/save-draft", {
                    to: toVal,
                    cc: ccInput.value.trim(),
                    subject: subjInput.value.trim(),
                    body: bodyInput.value,
                    threadId: proposal.threadId || null,
                    inReplyTo: proposal.inReplyTo || null,
                    references: proposal.references || null
                });
                const data = await resp.json();
                if (!resp.ok || data.error) throw new Error(data.error || "Could not save draft.");
                draftBtn.textContent = "✓ Saved in Drafts";
                toast("Saved to your Gmail Drafts folder.");
            } catch (err) {
                draftBtn.disabled = false;
                draftBtn.textContent = "💾 Save as Draft";
                toast(err.message);
            }
        });

        cancelBtn.addEventListener("click", () => {
            card.remove();
            toast("Email draft discarded.");
        });

        actions.append(approveBtn, draftBtn, cancelBtn);
        card.appendChild(actions);
        container.appendChild(card);
    }

    /* ==========================================================================
       SMART NOTIFICATION BELL PANEL
       ========================================================================== */
    function setBadge() {
        if (!badge) return;
        const n = items.filter(i => i.unread || !i.addedToCalendar).length;
        badge.textContent = n > 9 ? "9+" : String(n);
        badge.hidden = n === 0 || !connected;
        syncConnectionPills();
    }

    function renderBellNotifications() {
        if (!listEl) return;
        listEl.replaceChildren();
        connectBtn.hidden = connected;
        disconnectBtn.hidden = !connected;
        refreshBtn.hidden = !connected;
        setBadge();

        if (!connected) {
            listEl.appendChild(el("p", "notif-empty", "Connect Gmail and Google Calendar once for full email actions, approved send, and automatic Calendar sync."));
            return;
        }
        if (!items.length) {
            listEl.appendChild(el("p", "notif-empty", scanning ? "Checking your inbox…" : "You're all caught up. No urgent emails right now."));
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
                    renderBellNotifications();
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

            const draftBtn = el("button", "notif-btn", "Reply");
            draftBtn.type = "button";

            const draftBox = el("div", "notif-draft-box");
            draftBox.hidden = true;
            const draftArea = document.createElement("textarea");
            draftArea.rows = 4;
            draftArea.placeholder = "Review reply before approving to send…";
            const draftActions = el("div", "notif-draft-actions");
            const approveReplyBtn = el("button", "notif-btn primary", "✓ Approve & Send");
            approveReplyBtn.type = "button";
            const saveDraftBtn = el("button", "notif-btn", "Save Draft");
            saveDraftBtn.type = "button";
            draftActions.append(approveReplyBtn, saveDraftBtn);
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

            approveReplyBtn.addEventListener("click", async () => {
                const body = draftArea.value.trim();
                if (!body) return toast("Write or generate a reply first.");
                approveReplyBtn.disabled = true;
                approveReplyBtn.textContent = "Sending…";
                try {
                    const prepResp = await postJson("/api/gmail/prepare-send", {
                        to: item.fromEmail || "",
                        subject: (item.subject || "").toLowerCase().startsWith("re:") ? item.subject : `Re: ${item.subject || ""}`,
                        body,
                        threadId: item.threadId,
                        inReplyTo: item.messageIdHeader
                    });
                    const prepData = await prepResp.json();
                    const sendResp = await postJson("/api/gmail/send", {
                        approved: true,
                        approvalToken: prepData.proposal?.approvalToken,
                        to: item.fromEmail || "",
                        subject: prepData.proposal?.subject || `Re: ${item.subject || ""}`,
                        body,
                        threadId: item.threadId || null,
                        inReplyTo: item.messageIdHeader || null
                    });
                    const sendData = await sendResp.json();
                    if (!sendResp.ok || sendData.error) throw new Error(sendData.error || "Send failed.");
                    approveReplyBtn.textContent = "✓ Sent";
                    toast(`Approved & sent reply to ${item.fromEmail}!`);
                } catch (err) {
                    approveReplyBtn.disabled = false;
                    approveReplyBtn.textContent = "✓ Approve & Send";
                    toast(err.message);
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
                    saveDraftBtn.textContent = "✓ Draft Saved";
                    toast("Reply saved to your Gmail Drafts.");
                } catch (err) {
                    saveDraftBtn.disabled = false;
                    saveDraftBtn.textContent = "Save Draft";
                    toast(err.message);
                }
            });

            const open = el("a", "notif-btn", "Open");
            open.href = item.gmailUrl;
            open.target = "_blank";
            open.rel = "noopener noreferrer";

            const dismiss = el("button", "notif-btn ghost", "Dismiss");
            dismiss.type = "button";
            dismiss.addEventListener("click", () => {
                items = items.filter(i => i.id !== item.id);
                renderBellNotifications();
                gmailFetch("/api/gmail/dismiss", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: item.id })
                }).catch(() => {});
            });

            actions.append(addBtn, draftBtn, open, dismiss);
            card.append(actions, dateRow, draftBox);
            if (item.calendarLink && item.calendarLink !== "added") {
                const link = el("a", "notif-link", "View event in Calendar ↗");
                link.href = item.calendarLink;
                link.target = "_blank";
                link.rel = "noopener noreferrer";
                card.append(link);
            }
            listEl.append(card);
        });
    }

    function applyItems(next, announce, autoAddedCount = 0) {
        const fresh = next.filter(i => !knownIds.has(i.id));
        next.forEach(i => knownIds.add(i.id));
        items = next;
        renderBellNotifications();
        if (autoAddedCount > 0) {
            toast(`📅 Automatically added ${autoAddedCount} email event(s) to Google Calendar!`);
        } else if (announce && !firstLoad && fresh.length) {
            const top = fresh[0];
            toast(`📬 ${LABELS[top.category] || "Important"}: ${top.subject}`);
        }
    }

    async function checkStatus() {
        try {
            const resp = await gmailFetch("/api/gmail/status");
            if (!resp.ok) return false;
            const data = await resp.json();
            connected = Boolean(data.connected);
            connectedEmail = data.email || null;
            if (statusEl) {
                statusEl.textContent = connected
                    ? `Connected as ${data.email}`
                    : (data.needsGmailScope ? "Click Connect to grant full Gmail permissions." : "Not connected");
            }
            syncConnectionPills();
            return connected;
        } catch (_) {
            return false;
        }
    }

    async function loadCached() {
        try {
            const resp = await gmailFetch("/api/gmail/notifications");
            if (resp.ok) applyItems((await resp.json()).notifications || [], false, 0);
        } catch (_) { /* offline */ }
    }

    async function scan(announce = true) {
        if (scanning || !connected) return;
        scanning = true;
        if (refreshBtn) refreshBtn.disabled = true;
        renderBellNotifications();
        try {
            const resp = await postJson("/api/gmail/scan", { autoAddCalendar: isAutoCalEnabled() });
            const data = await resp.json();
            if (resp.status === 401) {
                connected = false;
                if (statusEl) statusEl.textContent = "Reconnect Gmail to continue.";
                syncConnectionPills();
            } else if (resp.ok) {
                applyItems(data.notifications || [], announce, Number(data.autoAddedCount) || 0);
            }
        } catch (_) { /* ignore */ }
        scanning = false;
        if (refreshBtn) refreshBtn.disabled = false;
        firstLoad = false;
        renderBellNotifications();
    }

    async function start() {
        window.clearInterval(pollTimer);
        firstLoad = true;
        items = [];
        knownIds = new Set();
        if (!(await checkStatus())) {
            renderBellNotifications();
            return;
        }
        await loadCached();
        await scan(false);
        pollTimer = window.setInterval(() => scan(true), POLL_MS);
    }

    /* ==========================================================================
       FULL 2-PANE GMAIL COMMAND CENTER STUDIO
       ========================================================================== */
    async function loadStudioInbox() {
        if (!gmailMessageList) return;
        if (!(await checkStatus())) {
            studioMessages = [];
            gmailMessageList.replaceChildren();
            if (gmailEmptyState) gmailEmptyState.hidden = false;
            return;
        }

        const q = (gmailSearchInput?.value || "").trim();
        const url = `/api/gmail/messages?label=${encodeURIComponent(currentFolderLabel)}&q=${encodeURIComponent(q)}&maxResults=16`;
        try {
            const resp = await gmailFetch(url);
            const data = await resp.json();
            if (resp.status === 401 && data.needsAuth) {
                connected = false;
                syncConnectionPills();
                gmailMessageList.replaceChildren();
                if (gmailEmptyState) gmailEmptyState.hidden = false;
                return;
            }
            if (!resp.ok) throw new Error(data.error || "Could not load Gmail messages.");
            studioMessages = Array.isArray(data.messages) ? data.messages : [];
            syncConnectionPills();
            renderStudioMessageList();
        } catch (err) {
            toast(err.message || "Could not load inbox.");
        }
    }

    function renderStudioMessageList() {
        if (!gmailMessageList) return;
        gmailMessageList.replaceChildren();
        if (gmailEmptyState) {
            gmailEmptyState.hidden = studioMessages.length > 0;
            if (connected && studioMessages.length === 0) {
                gmailEmptyState.querySelector("h3").textContent = "No messages in this view";
                gmailEmptyState.querySelector("p").textContent = "Try another Gmail folder tab or search query.";
            }
        }

        studioMessages.forEach(msg => {
            const btn = el("button", `gmail-row${msg.isUnread ? " unread" : ""}${msg.id === selectedMessageId ? " active" : ""}`);
            btn.type = "button";

            const head = el("div", "gmail-row-head");
            const starPrefix = msg.isStarred ? "★ " : "";
            head.append(
                el("span", "gmail-row-from", `${starPrefix}${msg.fromName || msg.fromEmail}`),
                el("span", "gmail-row-date", fmtWhen(msg.dateIso) || msg.dateHeader.slice(0, 16))
            );
            const subj = el("div", "gmail-row-subject", msg.subject);
            const snip = el("div", "gmail-row-snippet", msg.snippet || "");
            btn.append(head, subj, snip);

            btn.addEventListener("click", () => {
                selectedMessageId = msg.id;
                renderStudioMessageList();
                renderStudioMessageReader(msg);
                if (msg.isUnread) {
                    performMessageMutation(msg.id, "mark_read", { silent: true });
                }
            });
            gmailMessageList.appendChild(btn);
        });
    }

    async function performMessageMutation(messageId, action, { silent = false } = {}) {
        try {
            const resp = await gmailFetch(`/api/gmail/messages/${encodeURIComponent(messageId)}/action`, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ action })
            });
            const data = await resp.json();
            if (resp.status === 401 && data.needsGmailScope) {
                toast("Reconnect Gmail once to grant full modify/send control.");
                await connectFullGmailAndCalendar();
                return;
            }
            if (!resp.ok || data.error) throw new Error(data.error || "Gmail action failed.");

            studioMessages = studioMessages.map(m => {
                if (m.id !== messageId) return m;
                const labels = data.labelIds || m.labelIds || [];
                return {
                    ...m,
                    labelIds: labels,
                    isUnread: labels.includes("UNREAD"),
                    isStarred: labels.includes("STARRED"),
                    inInbox: labels.includes("INBOX")
                };
            });
            if (action === "archive" && currentFolderLabel === "INBOX") {
                studioMessages = studioMessages.filter(m => m.id !== messageId);
            } else if (action === "trash" && currentFolderLabel !== "TRASH") {
                studioMessages = studioMessages.filter(m => m.id !== messageId);
            }
            renderStudioMessageList();
            const current = studioMessages.find(m => m.id === messageId);
            if (current && selectedMessageId === messageId) {
                renderStudioMessageReader(current);
            } else if (!current && selectedMessageId === messageId) {
                selectedMessageId = null;
                if (gmailReaderContent) gmailReaderContent.hidden = true;
                if (gmailReaderPlaceholder) gmailReaderPlaceholder.hidden = false;
            }
            syncConnectionPills();
            if (!silent) toast(`Applied "${action.replace(/_/g, " ")}" on email.`);
        } catch (err) {
            if (!silent) toast(err.message || "Could not update email.");
        }
    }

    function openComposeDrawerWith(prefill = {}) {
        if (!gmailComposeDrawer) return;
        gmailComposeDrawer.hidden = false;
        gmailComposeHeading.textContent = prefill.isReply
            ? "Review & Approve Reply Before Sending"
            : "Compose & Review Direct Email Before Sending";
        gmailComposeTo.value = prefill.to || "";
        gmailComposeCc.value = prefill.cc || "";
        gmailComposeSubject.value = prefill.subject || "";
        gmailComposeBody.value = prefill.body || "";
        gmailComposeAiPrompt.value = prefill.aiPrompt || "";
        activeComposeApprovalToken = null;
        activeComposeThreadMeta = {
            threadId: prefill.threadId || null,
            inReplyTo: prefill.inReplyTo || null,
            references: prefill.references || null,
            replyContext: prefill.replyContext || ""
        };
        (prefill.to ? gmailComposeBody : gmailComposeTo).focus();
    }

    function renderStudioMessageReader(msg) {
        if (!gmailReaderContent || !gmailReaderPlaceholder) return;
        gmailReaderPlaceholder.hidden = true;
        gmailReaderContent.hidden = false;
        gmailReaderContent.replaceChildren();

        const head = el("div", "gmail-reader-head");
        head.appendChild(el("h2", "", msg.subject));
        const meta = el("div", "gmail-reader-meta");
        meta.append(
            el("span", "", `From: ${msg.from}`),
            el("span", "", fmtWhen(msg.dateIso) || msg.dateHeader)
        );
        head.appendChild(meta);
        if (msg.to) {
            head.appendChild(el("div", "strategy-meta", `To: ${msg.to}${msg.cc ? ` · Cc: ${msg.cc}` : ""}`));
        }

        const bar = el("div", "gmail-reader-toolbar");

        const replyBtn = el("button", "tl-btn run-now", "✦ Reply (Needs Approval)");
        replyBtn.type = "button";
        replyBtn.addEventListener("click", async () => {
            openComposeDrawerWith({
                isReply: true,
                to: msg.replyTo || msg.fromEmail,
                subject: msg.subject.toLowerCase().startsWith("re:") ? msg.subject : `Re: ${msg.subject}`,
                body: "",
                threadId: msg.threadId,
                inReplyTo: msg.rfcMessageId,
                references: msg.references,
                replyContext: msg.body || msg.snippet
            });
            gmailComposeAiPrompt.value = "Write a clear, helpful reply to this email";
            gmailGenerateDraftBtn.click();
        });

        const calBtn = el("button", "tl-btn", "📅 Auto-Add Event to Calendar");
        calBtn.type = "button";
        calBtn.addEventListener("click", async () => {
            calBtn.disabled = true;
            calBtn.textContent = "Extracting…";
            try {
                const resp = await postJson("/api/gmail/extract-to-calendar", { messageId: msg.id });
                const data = await resp.json();
                if (!resp.ok || data.error) throw new Error(data.error || "Extraction failed.");
                if (data.syncedCount > 0) {
                    toast(`Added ${data.syncedCount} event(s) from this email to Google Calendar!`);
                } else {
                    toast(data.reply || "No specific event date/time detected in this email.");
                }
            } catch (err) {
                toast(err.message);
            } finally {
                calBtn.disabled = false;
                calBtn.textContent = "📅 Auto-Add Event to Calendar";
            }
        });

        const starBtn = el("button", "tl-btn", msg.isStarred ? "★ Unstar" : "☆ Star");
        starBtn.type = "button";
        starBtn.addEventListener("click", () => performMessageMutation(msg.id, msg.isStarred ? "unstar" : "star"));

        const readBtn = el("button", "tl-btn", msg.isUnread ? "✓ Mark Read" : "● Mark Unread");
        readBtn.type = "button";
        readBtn.addEventListener("click", () => performMessageMutation(msg.id, msg.isUnread ? "mark_read" : "mark_unread"));

        const archBtn = el("button", "tl-btn", msg.inInbox ? "⬇ Archive" : "Move to Inbox");
        archBtn.type = "button";
        archBtn.addEventListener("click", () => performMessageMutation(msg.id, msg.inInbox ? "archive" : "move_to_inbox"));

        const trashBtn = el("button", "tl-btn danger", currentFolderLabel === "TRASH" ? "Restore" : "🗑 Trash");
        trashBtn.type = "button";
        trashBtn.addEventListener("click", () => performMessageMutation(msg.id, currentFolderLabel === "TRASH" ? "untrash" : "trash"));

        const openExt = el("a", "tl-btn", "Open in Gmail ↗");
        openExt.href = `https://mail.google.com/mail/u/0/#all/${msg.threadId || msg.id}`;
        openExt.target = "_blank";
        openExt.rel = "noopener noreferrer";

        bar.append(replyBtn, calBtn, starBtn, readBtn, archBtn, trashBtn, openExt);

        const bodyBox = el("div", "gmail-reader-body", msg.body || msg.snippet || "(Empty message body)");
        const inlineApprovalSlot = el("div", "");

        gmailReaderContent.append(head, bar, inlineApprovalSlot, bodyBox);
    }

    /* ==========================================================================
       HOME & BUILD CONVERSATIONAL GMAIL INTERCEPTOR + RICH CHAT CARDS
       ========================================================================== */
    function shouldInterceptChatForGmail(text) {
        const t = (text || "").trim();
        if (!t) return false;
        const patterns = [
            /\b(gmail|my\s+inbox|unread\s+(emails?|mails?)|recent\s+(emails?|mails?)|latest\s+(emails?|mails?)|my\s+(emails?|mails?))\b/i,
            /\b(send|compose|draft|reply|respond)\b.*\b(email|mail|gmail)\b/i,
            /\b(email|mail)\s+[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b/i,
            /\b(reply\s+to)\b.*\b(email|mail|professor|hr|recruiter|sender|message)\b/i,
            /\b(archive|unstar|star|trash|delete|mark\s+(as\s+)?(read|unread))\b.*\b(emails?|mails?|inbox|newsletters?)\b/i,
            /\b(from\s+my\s+(emails?|mails?|gmail))\b.*\b(calendar|calender|schedule|events?)\b/i
        ];
        return patterns.some(rx => rx.test(t));
    }

    function renderChatGmailRichPayload(container, data) {
        // 1. Connect Gmail CTA if not yet authorized
        if (data.needsGmailAuth) {
            const authBar = el("div", "chat-calendar-card");
            const btn = el("button", "chat-cal-cta", "🔗 Connect Gmail & Google Calendar");
            btn.type = "button";
            btn.addEventListener("click", async () => {
                btn.disabled = true;
                btn.textContent = "Connecting…";
                try {
                    await connectFullGmailAndCalendar();
                    authBar.replaceChildren(el("span", "tt-sync-dot", "● Gmail & Google Calendar connected! You can now approve emails or re-run inbox commands."));
                } catch (err) {
                    btn.disabled = false;
                    btn.textContent = "🔗 Connect Gmail & Google Calendar";
                    toast(err.message);
                }
            });
            authBar.appendChild(btn);
            container.appendChild(authBar);
        }

        // 2. Mandatory Approval Cards for any direct email or reply!
        if (Array.isArray(data.emailProposals) && data.emailProposals.length > 0) {
            data.emailProposals.forEach(prop => {
                renderEmailApprovalCard(container, prop);
            });
        }

        // 3. Auto-Added Google Calendar Events extracted from emails
        if (Array.isArray(data.calendarEvents) && data.calendarEvents.length > 0) {
            const calCard = el("section", "chat-calendar-card synced");
            const head = el("div", "chat-cal-head");
            head.appendChild(el("span", "chat-cal-badge",
                data.calendarSyncedCount > 0
                    ? `✓ AUTO-ADDED ${data.calendarSyncedCount} EMAIL EVENT${data.calendarSyncedCount === 1 ? "" : "S"} TO GOOGLE CALENDAR`
                    : `📅 DETECTED ${data.calendarEvents.length} EMAIL EVENT(S)`
            ));
            calCard.appendChild(head);
            const list = el("div", "chat-cal-events");
            data.calendarEvents.forEach(ev => {
                const row = el("div", `chat-cal-row prio-${ev.priority || "high"}`);
                const main = el("div", "chat-cal-row-main");
                main.append(
                    el("div", "chat-cal-row-title", ev.title),
                    el("div", "chat-cal-row-meta", fmtWhen(ev.startIso))
                );
                row.appendChild(main);
                if (ev.htmlLink) {
                    const actions = el("div", "chat-cal-row-actions");
                    const link = el("a", "", "View in Calendar ↗");
                    link.href = ev.htmlLink;
                    link.target = "_blank";
                    link.rel = "noopener noreferrer";
                    actions.appendChild(link);
                    row.appendChild(actions);
                }
                list.appendChild(row);
            });
            calCard.appendChild(list);
            container.appendChild(calCard);
        }

        // 4. Interactive Recent Emails list (when reading/summarizing/organizing recent emails)
        if (
            Array.isArray(data.recentEmails) &&
            data.recentEmails.length > 0 &&
            (data.intent === "read_and_summarize" || data.intent === "organize_mailbox")
        ) {
            const wrap = el("div", "chat-gmail-list");
            data.recentEmails.slice(0, 5).forEach(mail => {
                const item = el("div", `chat-gmail-item${mail.isUnread ? " unread" : ""}`);
                const top = el("div", "chat-gmail-top");
                top.append(
                    el("strong", "", mail.fromName || mail.fromEmail),
                    el("span", "", fmtWhen(mail.dateIso))
                );
                const subj = el("div", "chat-gmail-subj", `${mail.isStarred ? "★ " : ""}${mail.subject}`);
                const snip = el("div", "chat-gmail-snip", mail.snippet || "");
                const btns = el("div", "chat-gmail-btns");

                const quickReplyBtn = el("button", "tt-mini-btn", "✦ Reply (Approve)");
                quickReplyBtn.type = "button";
                quickReplyBtn.addEventListener("click", async () => {
                    quickReplyBtn.disabled = true;
                    quickReplyBtn.textContent = "Drafting…";
                    try {
                        const prep = await postJson("/api/gmail/prepare-send", {
                            to: mail.replyTo || mail.fromEmail,
                            subject: mail.subject.toLowerCase().startsWith("re:") ? mail.subject : `Re: ${mail.subject}`,
                            aiPrompt: "Write a concise, helpful reply to this email.",
                            replyContext: mail.body || mail.snippet,
                            threadId: mail.threadId,
                            inReplyTo: mail.rfcMessageId,
                            references: mail.references
                        });
                        const pData = await prep.json();
                        if (pData.proposal) renderEmailApprovalCard(item, pData.proposal);
                    } finally {
                        quickReplyBtn.disabled = false;
                        quickReplyBtn.textContent = "✦ Reply (Approve)";
                    }
                });

                const autoCalBtn = el("button", "tt-mini-btn", "📅 Add Event");
                autoCalBtn.type = "button";
                autoCalBtn.addEventListener("click", async () => {
                    autoCalBtn.disabled = true;
                    try {
                        const r = await postJson("/api/gmail/extract-to-calendar", { messageId: mail.id });
                        const d = await r.json();
                        toast(d.syncedCount > 0 ? `Added ${d.syncedCount} event(s) to Google Calendar!` : (d.reply || "No date found in email."));
                    } finally {
                        autoCalBtn.disabled = false;
                    }
                });

                const archBtn = el("button", "tt-mini-btn", "Archive");
                archBtn.type = "button";
                archBtn.addEventListener("click", async () => {
                    await performMessageMutation(mail.id, "archive");
                    item.remove();
                });

                const starBtn = el("button", "tt-mini-btn", mail.isStarred ? "Unstar" : "★ Star");
                starBtn.type = "button";
                starBtn.addEventListener("click", async () => {
                    await performMessageMutation(mail.id, mail.isStarred ? "unstar" : "star");
                    mail.isStarred = !mail.isStarred;
                    starBtn.textContent = mail.isStarred ? "Unstar" : "★ Star";
                });

                btns.append(quickReplyBtn, autoCalBtn, starBtn, archBtn);
                item.append(top, subj, snip, btns);
                wrap.appendChild(item);
            });
            container.appendChild(wrap);
        }
    }

    async function handleChatGmailPrompt({
        rawMessage,
        appendMessage,
        renderAssistantMarkdown,
        conversationHistory,
        responseText,
        chatThread
    }) {
        appendMessage("user", rawMessage);
        const pending = appendMessage("assistant", "Checking Gmail & preparing actions…", true);
        try {
            const resp = await postJson("/api/gmail/agent", {
                message: rawMessage,
                autoAddCalendar: true
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Gmail agent request failed.");

            pending.content.classList.remove("message-status");
            let md = data.reply || "Completed.";
            if (Array.isArray(data.executedMutations) && data.executedMutations.length > 0) {
                md += "\n\n**Executed Mailbox Actions:**\n" +
                    data.executedMutations.map(m => `- **${m.action.replace(/_/g, " ")}**: ${m.subject || m.id}`).join("\n");
            }
            if (Array.isArray(data.warnings) && data.warnings.length > 0) {
                md += "\n\n**Notes:**\n" + data.warnings.map(w => `- ${w}`).join("\n");
            }
            renderAssistantMarkdown(pending.content, md);
            renderChatGmailRichPayload(pending.content, data);

            responseText.textContent = md;
            conversationHistory.push(
                { role: "user", content: rawMessage },
                { role: "assistant", content: md }
            );
            window.ayronPersistChatTurn?.(rawMessage, md, "gmail-agent");
            chatThread.scrollTop = chatThread.scrollHeight;
        } catch (err) {
            pending.content.classList.remove("message-status");
            pending.content.textContent = `Could not complete Gmail action: ${err.message}`;
        }
    }

    /* ==========================================================================
       EVENT BINDINGS
       ========================================================================== */
    openGmailStudioBtn?.addEventListener("click", () => {
        window.switchWorkspaceView?.("gmail");
    });
    notifOpenStudioBtn?.addEventListener("click", () => {
        if (panel) panel.hidden = true;
        window.switchWorkspaceView?.("gmail");
    });
    gmailBackToChatBtn?.addEventListener("click", () => {
        window.switchWorkspaceView?.("chat");
    });

    gmailStudioConnectBtn?.addEventListener("click", async () => {
        gmailStudioConnectBtn.disabled = true;
        try {
            await connectFullGmailAndCalendar();
            await loadStudioInbox();
            await start();
        } catch (err) {
            toast(err.message || "Could not connect Gmail.");
        } finally {
            gmailStudioConnectBtn.disabled = false;
        }
    });

    gmailRefreshInboxBtn?.addEventListener("click", async () => {
        await loadStudioInbox();
        toast("Gmail inbox refreshed.");
    });

    gmailOpenComposeBtn?.addEventListener("click", () => {
        openComposeDrawerWith({ isReply: false });
    });
    gmailCloseComposeBtn?.addEventListener("click", () => {
        gmailComposeDrawer.hidden = true;
    });
    gmailDiscardComposeBtn?.addEventListener("click", () => {
        gmailComposeDrawer.hidden = true;
        gmailComposeTo.value = "";
        gmailComposeCc.value = "";
        gmailComposeSubject.value = "";
        gmailComposeBody.value = "";
    });

    gmailGenerateDraftBtn?.addEventListener("click", async () => {
        const aiPrompt = gmailComposeAiPrompt.value.trim();
        if (!aiPrompt) {
            toast("Describe what you want the email to say first.");
            gmailComposeAiPrompt.focus();
            return;
        }
        gmailGenerateDraftBtn.disabled = true;
        gmailGenerateDraftBtn.textContent = "Drafting…";
        try {
            const resp = await postJson("/api/gmail/prepare-send", {
                to: gmailComposeTo.value.trim(),
                cc: gmailComposeCc.value.trim(),
                subject: gmailComposeSubject.value.trim(),
                aiPrompt,
                threadId: activeComposeThreadMeta.threadId,
                inReplyTo: activeComposeThreadMeta.inReplyTo,
                references: activeComposeThreadMeta.references,
                replyContext: activeComposeThreadMeta.replyContext
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Could not draft email.");
            if (data.proposal) {
                if (data.proposal.subject && !gmailComposeSubject.value.trim()) {
                    gmailComposeSubject.value = data.proposal.subject;
                }
                gmailComposeBody.value = data.proposal.body || "";
                activeComposeApprovalToken = data.proposal.approvalToken;
            }
            toast("Draft ready! Review and click '✓ Approve & Send Email' when satisfied.");
        } catch (err) {
            toast(err.message);
        } finally {
            gmailGenerateDraftBtn.disabled = false;
            gmailGenerateDraftBtn.textContent = "✦ Draft with AI";
        }
    });

    gmailApproveSendBtn?.addEventListener("click", async () => {
        const toVal = gmailComposeTo.value.trim();
        const subjVal = gmailComposeSubject.value.trim();
        const bodyVal = gmailComposeBody.value.trim();
        if (!toVal || !toVal.includes("@")) {
            toast("Enter a valid recipient email address (To) first.");
            gmailComposeTo.focus();
            return;
        }
        if (!bodyVal) {
            toast("Write or draft the email message body before approving.");
            gmailComposeBody.focus();
            return;
        }
        gmailApproveSendBtn.disabled = true;
        gmailApproveSendBtn.textContent = "Sending…";
        try {
            if (!connected) await connectFullGmailAndCalendar();
            if (!activeComposeApprovalToken) {
                const prepResp = await postJson("/api/gmail/prepare-send", { to: toVal, subject: subjVal, body: bodyVal });
                activeComposeApprovalToken = (await prepResp.json()).proposal?.approvalToken;
            }
            const resp = await postJson("/api/gmail/send", {
                approved: true,
                approvalToken: activeComposeApprovalToken,
                to: toVal,
                cc: gmailComposeCc.value.trim(),
                subject: subjVal || "(No Subject)",
                body: bodyVal,
                threadId: activeComposeThreadMeta.threadId,
                inReplyTo: activeComposeThreadMeta.inReplyTo,
                references: activeComposeThreadMeta.references
            });
            const data = await resp.json();
            if (resp.status === 401 && data.needsAuth) {
                await connectFullGmailAndCalendar();
                toast("Gmail authorized! Click '✓ Approve & Send Email' once more to confirm.");
                return;
            }
            if (!resp.ok || data.error) throw new Error(data.error || "Send failed.");

            gmailComposeDrawer.hidden = true;
            gmailComposeTo.value = "";
            gmailComposeCc.value = "";
            gmailComposeSubject.value = "";
            gmailComposeBody.value = "";
            activeComposeApprovalToken = null;
            toast(`Approved & sent email to ${toVal}!`);
            if (currentFolderLabel === "SENT") loadStudioInbox();
        } catch (err) {
            toast(err.message || "Could not send email.");
        } finally {
            gmailApproveSendBtn.disabled = false;
            gmailApproveSendBtn.textContent = "✓ Approve & Send Email";
        }
    });

    gmailSaveDraftBtn?.addEventListener("click", async () => {
        const toVal = gmailComposeTo.value.trim();
        if (!toVal) {
            toast("Enter a recipient email address first.");
            gmailComposeTo.focus();
            return;
        }
        gmailSaveDraftBtn.disabled = true;
        try {
            if (!connected) await connectFullGmailAndCalendar();
            const resp = await postJson("/api/gmail/save-draft", {
                to: toVal,
                cc: gmailComposeCc.value.trim(),
                subject: gmailComposeSubject.value.trim(),
                body: gmailComposeBody.value,
                threadId: activeComposeThreadMeta.threadId,
                inReplyTo: activeComposeThreadMeta.inReplyTo,
                references: activeComposeThreadMeta.references
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Could not save draft.");
            toast("Saved to your Gmail Drafts folder!");
        } catch (err) {
            toast(err.message);
        } finally {
            gmailSaveDraftBtn.disabled = false;
        }
    });

    gmailAutoExtractBtn?.addEventListener("click", async () => {
        gmailAutoExtractBtn.disabled = true;
        gmailAutoExtractBtn.textContent = "Scanning & Syncing…";
        try {
            if (!connected) await connectFullGmailAndCalendar();
            const resp = await postJson("/api/gmail/extract-to-calendar", {});
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Auto-extract failed.");
            toast(data.syncedCount > 0
                ? `Automatically added ${data.syncedCount} email event(s) to Google Calendar!`
                : (data.reply || "No new calendar events found in recent emails."));
        } catch (err) {
            toast(err.message);
        } finally {
            gmailAutoExtractBtn.disabled = false;
            gmailAutoExtractBtn.textContent = "📅 Auto-Add Email Events";
        }
    });

    gmailAiCommandRunBtn?.addEventListener("click", async () => {
        const cmd = (gmailAiCommandInput?.value || "").trim();
        if (!cmd) {
            toast("Type a Gmail instruction first.");
            gmailAiCommandInput?.focus();
            return;
        }
        gmailAiCommandRunBtn.disabled = true;
        gmailAiCommandRunBtn.textContent = "Running…";
        try {
            if (!connected) await connectFullGmailAndCalendar();
            const resp = await postJson("/api/gmail/agent", {
                message: cmd,
                query: (gmailSearchInput?.value || "").trim(),
                autoAddCalendar: true
            });
            const data = await resp.json();
            if (!resp.ok || data.error) throw new Error(data.error || "Command failed.");

            gmailAgentResultBanner.hidden = false;
            gmailAgentResultBanner.replaceChildren();
            const p = el("p", "", data.reply || "Done.");
            gmailAgentResultBanner.appendChild(p);
            renderChatGmailRichPayload(gmailAgentResultBanner, data);
            gmailAiCommandInput.value = "";
            await loadStudioInbox();
        } catch (err) {
            toast(err.message);
        } finally {
            gmailAiCommandRunBtn.disabled = false;
            gmailAiCommandRunBtn.textContent = "⚡ Run Gmail Action";
        }
    });

    gmailAiCommandInput?.addEventListener("keydown", event => {
        if (event.key === "Enter") {
            event.preventDefault();
            gmailAiCommandRunBtn?.click();
        }
    });

    gmailFolderTabs?.addEventListener("click", event => {
        const tab = event.target.closest("[data-gmail-label]");
        if (!tab) return;
        currentFolderLabel = tab.dataset.gmailLabel;
        gmailFolderTabs.querySelectorAll(".board-tab").forEach(b => {
            b.classList.toggle("active", b === tab);
        });
        loadStudioInbox();
    });

    let searchDebounce = null;
    gmailSearchInput?.addEventListener("input", () => {
        window.clearTimeout(searchDebounce);
        searchDebounce = window.setTimeout(loadStudioInbox, 420);
    });

    window.addEventListener("ayron-open-gmail-studio", () => {
        loadStudioInbox();
    });

    if (bell && panel) {
        bell.addEventListener("click", () => {
            panel.hidden = !panel.hidden;
            bell.setAttribute("aria-expanded", String(!panel.hidden));
            if (!panel.hidden && connected) scan(false);
        });
        document.addEventListener("click", event => {
            if (!panel.hidden && !panel.contains(event.target) && !bell.contains(event.target)) {
                panel.hidden = true;
                bell.setAttribute("aria-expanded", "false");
            }
        });
    }

    refreshBtn?.addEventListener("click", () => scan(false));
    connectBtn?.addEventListener("click", async () => {
        connectBtn.disabled = true;
        try {
            await connectFullGmailAndCalendar();
            await start();
        } finally {
            connectBtn.disabled = false;
        }
    });
    disconnectBtn?.addEventListener("click", async () => {
        if (!window.confirm("Disconnect Gmail and Google Calendar from Ayron?")) return;
        await window.ayronHomeCalendarAgent?.disconnectGoogle?.();
        connected = false;
        connectedEmail = null;
        items = [];
        studioMessages = [];
        knownIds = new Set();
        window.clearInterval(pollTimer);
        if (statusEl) statusEl.textContent = "Disconnected";
        renderBellNotifications();
        renderStudioMessageList();
    });

    window.addEventListener("rusho-auth-state-changed", event => {
        if (event.detail?.userId) {
            window.setTimeout(start, 1200);
        } else {
            window.clearInterval(pollTimer);
            connected = false;
            connectedEmail = null;
            items = [];
            studioMessages = [];
            renderBellNotifications();
        }
    });

    window.ayronGmail = Object.freeze({
        refresh: () => scan(false),
        restart: start,
        connect: connectFullGmailAndCalendar,
        shouldInterceptChat: shouldInterceptChatForGmail,
        handleChatPrompt: handleChatGmailPrompt
    });

    renderBellNotifications();
})();
