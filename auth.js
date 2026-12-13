import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
    GoogleAuthProvider,
    browserLocalPersistence,
    browserSessionPersistence,
    createUserWithEmailAndPassword,
    getAuth,
    linkWithPopup,
    onAuthStateChanged,
    reauthenticateWithPopup,
    sendPasswordResetEmail,
    setPersistence,
    signInWithEmailAndPassword,
    signInWithPopup,
    signOut,
    updateProfile
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
    doc,
    getDoc,
    getFirestore,
    serverTimestamp,
    setDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const authGate = document.querySelector("#authGate");
const appShell = document.querySelector("#appShell");
const authStatus = document.querySelector("#authStatus");
const orbisCard = document.querySelector("#orbisCard");
const orbisSpheres = Array.from(document.querySelectorAll(".orbis-sphere"));

const orbisWelcomeSignIn = document.querySelector("#orbisWelcomeSignIn");
const orbisWelcomeSignUp = document.querySelector("#orbisWelcomeSignUp");
const toSignUpBtn = document.querySelector("#toSignUpBtn");
const toSignInBtn = document.querySelector("#toSignInBtn");

const orbisSignInForm = document.querySelector("#orbisSignInForm");
const orbisSignUpForm = document.querySelector("#orbisSignUpForm");
const orbisResetForm = document.querySelector("#orbisResetForm");
const orbisWelcomeBackView = document.querySelector("#orbisWelcomeBackView");

const loginEmailInput = document.querySelector("#loginEmail");
const loginPasswordInput = document.querySelector("#loginPassword");
const rememberMeCheck = document.querySelector("#rememberMeCheck");
const forgotPasswordBtn = document.querySelector("#forgotPasswordBtn");
const signInSubmitBtn = document.querySelector("#signInSubmitBtn");
const passkeySignInBtn = document.querySelector("#passkeySignInBtn");
const googleSignInBtn = document.querySelector("#googleSignInBtn");

const signupNameInput = document.querySelector("#signupName");
const signupEmailInput = document.querySelector("#signupEmail");
const signupPasswordInput = document.querySelector("#signupPassword");
const signUpSubmitBtn = document.querySelector("#signUpSubmitBtn");
const googleSignUpBtn = document.querySelector("#googleSignUpBtn");

const resetEmailInput = document.querySelector("#resetEmail");
const resetSubmitBtn = document.querySelector("#resetSubmitBtn");
const backToSignInBtn = document.querySelector("#backToSignInBtn");

const orbisWbAvatar = document.querySelector("#orbisWbAvatar");
const orbisWbName = document.querySelector("#orbisWbName");
const orbisWbEmail = document.querySelector("#orbisWbEmail");
const enterWorkspaceBtn = document.querySelector("#enterWorkspaceBtn");
const welcomeSignOutBtn = document.querySelector("#welcomeSignOutBtn");

let auth = null;
let database = null;
let currentView = "signin";
let activeSignInAttempt = false;
let swapTimerA = null;
let swapTimerB = null;

function setStatus(message, kind = "") {
    if (!authStatus) return;
    authStatus.textContent = message;
    authStatus.className = `auth-status${kind ? ` ${kind}` : ""}`;
}

async function readJsonResponse(response, endpoint) {
    if (!response.headers.get("content-type")?.includes("json")) {
        throw new Error(
            `${endpoint} returned a webpage instead of JSON (HTTP ${response.status}). ` +
            "Make sure the site is served by the Flask app, not a static server."
        );
    }
    return response.json();
}

function setAuthButtonsEnabled(enabled) {
    if (googleSignInBtn) googleSignInBtn.disabled = !enabled;
    if (googleSignUpBtn) googleSignUpBtn.disabled = !enabled;
    if (signInSubmitBtn) signInSubmitBtn.disabled = !enabled;
    if (signUpSubmitBtn) signUpSubmitBtn.disabled = !enabled;
    if (resetSubmitBtn) resetSubmitBtn.disabled = !enabled;
}

function setButtonLoading(button, loading) {
    if (!button) return;
    button.classList.toggle("is-loading", loading);
    button.disabled = loading;
}

function showAppToast(message) {
    const toast = document.querySelector("#toast");
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add("show");
    window.setTimeout(() => toast.classList.remove("show"), 3500);
}

/* ======================== FLOATING LABELS & AUTOFILL ======================== */
function syncFieldHasValue(input) {
    const field = input?.closest(".orbis-field");
    if (!field) return;
    let isAutofilled = false;
    try {
        isAutofilled = input.matches(":-webkit-autofill");
    } catch (_) {
        isAutofilled = false;
    }
    field.classList.toggle("has-value", Boolean(input.value) || isAutofilled);
}

function clearFieldError(input) {
    const field = input?.closest(".orbis-field");
    if (!field) return;
    field.classList.remove("is-invalid", "is-shaking");
    const errEl = document.querySelector(`#${input.id}Error`);
    if (errEl) errEl.textContent = "";
}

function setFieldError(input, message) {
    if (!input) return;
    const field = input.closest(".orbis-field");
    const errEl = document.querySelector(`#${input.id}Error`);
    if (errEl) errEl.textContent = message;
    if (field) {
        field.classList.add("is-invalid");
        field.classList.remove("is-shaking");
        void field.offsetWidth; // restart CSS shake
        field.classList.add("is-shaking");
    }
    input.focus();
}

function clearAllErrors() {
    document.querySelectorAll(".orbis-field input").forEach(clearFieldError);
}

document.querySelectorAll(".orbis-field input").forEach(input => {
    const update = () => {
        syncFieldHasValue(input);
        clearFieldError(input);
    };
    input.addEventListener("input", update);
    input.addEventListener("change", update);
    input.addEventListener("blur", () => syncFieldHasValue(input));
    input.addEventListener("animationstart", event => {
        if (event.animationName === "orbis-autofill-detect") {
            syncFieldHasValue(input);
        }
    });
});
window.setTimeout(() => {
    document.querySelectorAll(".orbis-field input").forEach(syncFieldHasValue);
}, 200);
window.setTimeout(() => {
    document.querySelectorAll(".orbis-field input").forEach(syncFieldHasValue);
}, 700);

/* ======================== SHOW / HIDE PASSWORD ======================== */
document.querySelectorAll("[data-toggle-password]").forEach(btn => {
    btn.addEventListener("click", () => {
        const target = document.querySelector(`#${btn.dataset.togglePassword}`);
        if (!target) return;
        const showing = target.type === "text";
        target.type = showing ? "password" : "text";
        btn.textContent = showing ? "Show" : "Hide";
        btn.setAttribute("aria-label", showing ? "Show password" : "Hide password");
    });
});

/* ======================== POINTER PARALLAX SPHERES ======================== */
if (orbisCard && orbisSpheres.length) {
    orbisCard.addEventListener("pointermove", event => {
        if (orbisCard.classList.contains("is-transitioning")) return;
        const rect = orbisCard.getBoundingClientRect();
        const nx = (event.clientX - rect.left) / rect.width - 0.5;
        const ny = (event.clientY - rect.top) / rect.height - 0.5;
        orbisSpheres.forEach(sphere => {
            const depth = Number(sphere.dataset.depth || 20);
            sphere.style.setProperty("--px", `${(nx * depth).toFixed(1)}px`);
            sphere.style.setProperty("--py", `${(ny * depth).toFixed(1)}px`);
        });
    });
    orbisCard.addEventListener("pointerleave", () => {
        orbisSpheres.forEach(sphere => {
            sphere.style.setProperty("--px", "0px");
            sphere.style.setProperty("--py", "0px");
        });
    });
}

/* ======================== LIQUID WAVE PANEL SWAP ======================== */
function applyFormVisibility(view) {
    orbisSignInForm.hidden = view !== "signin";
    orbisSignUpForm.hidden = view !== "signup";
    orbisResetForm.hidden = view !== "reset";
    orbisWelcomeBackView.hidden = view !== "welcome";

    const showSignUpWelcome = view === "signup";
    if (orbisWelcomeSignIn) orbisWelcomeSignIn.hidden = showSignUpWelcome;
    if (orbisWelcomeSignUp) orbisWelcomeSignUp.hidden = !showSignUpWelcome;
}

function setAuthView(view) {
    clearAllErrors();
    setStatus("");
    const prevView = currentView;
    currentView = view;

    const swappingSides = (prevView === "signin" && view === "signup")
        || (prevView === "signup" && view === "signin")
        || (prevView === "reset" && view === "signup");

    window.clearTimeout(swapTimerA);
    window.clearTimeout(swapTimerB);

    if (swappingSides && orbisCard) {
        orbisCard.classList.add("is-transitioning");
        orbisCard.classList.toggle("is-signup", view === "signup");
        swapTimerA = window.setTimeout(() => {
            applyFormVisibility(view);
        }, 250);
        swapTimerB = window.setTimeout(() => {
            orbisCard.classList.remove("is-transitioning");
            document.querySelectorAll(".orbis-field input").forEach(syncFieldHasValue);
        }, 780);
    } else if (orbisCard && prevView !== view) {
        // Soft cross-fade for reset / welcome-back views
        orbisCard.classList.add("is-fading");
        orbisCard.classList.toggle("is-signup", view === "signup");
        swapTimerA = window.setTimeout(() => {
            applyFormVisibility(view);
            orbisCard.classList.remove("is-fading");
            document.querySelectorAll(".orbis-field input").forEach(syncFieldHasValue);
        }, 200);
    } else {
        if (orbisCard) orbisCard.classList.toggle("is-signup", view === "signup");
        applyFormVisibility(view);
        document.querySelectorAll(".orbis-field input").forEach(syncFieldHasValue);
    }
}

toSignUpBtn?.addEventListener("click", () => setAuthView("signup"));
toSignInBtn?.addEventListener("click", () => setAuthView("signin"));
forgotPasswordBtn?.addEventListener("click", () => {
    if (loginEmailInput.value.trim()) {
        resetEmailInput.value = loginEmailInput.value.trim();
        syncFieldHasValue(resetEmailInput);
    }
    setAuthView("reset");
    resetEmailInput.focus();
});
backToSignInBtn?.addEventListener("click", () => {
    setAuthView("signin");
    loginEmailInput.focus();
});

/* ======================== ERROR DESCRIPTIONS ======================== */
function describeAuthError(error) {
    const messages = {
        "auth/invalid-credential": "Incorrect email or password. Please check and try again.",
        "auth/wrong-password": "Incorrect password. Please try again.",
        "auth/user-not-found": "No account found with this work email.",
        "auth/email-already-in-use": "An account with this email already exists. Try signing in.",
        "auth/weak-password": "Password must be at least 6 characters.",
        "auth/invalid-email": "Enter a valid work email address.",
        "auth/popup-closed-by-user": "The Google sign-in window was closed before finishing.",
        "auth/popup-blocked": "Your browser blocked the sign-in popup. Allow popups and try again.",
        "auth/cancelled-popup-request": "Another sign-in window is already open.",
        "auth/too-many-requests": "Too many attempts. Please wait a moment before trying again.",
        "auth/operation-not-allowed": "Email/Password sign-in is not enabled in Firebase Authentication yet. Use Google or enable Email/Password in Firebase Console.",
        "auth/network-request-failed": "Network request failed. Check your connection and try again."
    };
    return messages[error?.code] || error?.message || "Authentication failed. Please try again.";
}

function validateEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/* ======================== FIRESTORE PROFILE & AUTH STATE ======================== */
async function saveUserProfile(user) {
    const profileRef = doc(database, "users", user.uid);
    const existingProfile = await getDoc(profileRef);
    const profile = {
        displayName: user.displayName || "Ayron user",
        email: user.email || null,
        phoneNumber: user.phoneNumber || null,
        photoURL: user.photoURL || null,
        providerIds: user.providerData.map(provider => provider.providerId),
        lastLoginAt: serverTimestamp()
    };
    if (!existingProfile.exists()) profile.createdAt = serverTimestamp();
    await setDoc(profileRef, profile, { merge: true });
}

let gateFadeTimer = null;

function enterWorkspaceApp({ animate = true } = {}) {
    window.clearTimeout(gateFadeTimer);
    appShell.inert = false;
    if (!animate || authGate.hidden) {
        authGate.hidden = true;
        authGate.classList.remove("is-leaving");
        return;
    }
    authGate.classList.add("is-leaving");
    gateFadeTimer = window.setTimeout(() => {
        authGate.hidden = true;
        authGate.classList.remove("is-leaving");
        appShell.classList.remove("is-entering");
        void appShell.offsetWidth;
        appShell.classList.add("is-entering");
        window.setTimeout(() => appShell.classList.remove("is-entering"), 600);
    }, 430);
}

function showAuthGate() {
    window.clearTimeout(gateFadeTimer);
    authGate.classList.remove("is-leaving");
    authGate.hidden = false;
    appShell.inert = true;
}

async function handleAuthState(user) {
    window.dispatchEvent(new CustomEvent("rusho-auth-state-changed", {
        detail: { userId: user?.uid || null }
    }));
    if (!user) {
        activeSignInAttempt = false;
        showAuthGate();
        setAuthView("signin");
        setStatus("Sign in with your work email, passkey, or Google.");
        return;
    }

    const accountName = user.displayName || user.email?.split("@")[0] || "Ayron user";
    const accountEmail = user.email || user.phoneNumber || "Signed in";
    const initials = accountName.split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "A";

    document.querySelector("#accountName").textContent = accountName;
    document.querySelector("#accountEmail").textContent = accountEmail;
    document.querySelector(".avatar").textContent = initials;

    if (orbisWbName) orbisWbName.textContent = accountName;
    if (orbisWbEmail) orbisWbEmail.textContent = accountEmail;
    if (orbisWbAvatar) orbisWbAvatar.textContent = initials;

    try {
        await saveUserProfile(user);
    } catch (error) {
        console.error("Could not save Firestore profile:", error);
    }

    if (activeSignInAttempt) {
        activeSignInAttempt = false;
        showAuthGate();
        setAuthView("welcome");
        setStatus("Signed in successfully.", "success");
    } else {
        enterWorkspaceApp();
    }
}

enterWorkspaceBtn?.addEventListener("click", () => {
    enterWorkspaceApp();
});

welcomeSignOutBtn?.addEventListener("click", async () => {
    if (!auth) return;
    try {
        await signOut(auth);
        setStatus("Signed out.", "");
    } catch (error) {
        showAppToast("Could not sign out. Please try again.");
    }
});

/* ======================== SIGN IN / SIGN UP / RESET / PASSKEY ======================== */
orbisSignInForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!auth) return;
    const email = loginEmailInput.value.trim();
    const password = loginPasswordInput.value;

    if (!email || !validateEmail(email)) {
        setFieldError(loginEmailInput, "Enter a valid work email address.");
        return;
    }
    if (!password) {
        setFieldError(loginPasswordInput, "Enter your password.");
        return;
    }

    setButtonLoading(signInSubmitBtn, true);
    setStatus("Signing in…");
    try {
        await setPersistence(auth, rememberMeCheck?.checked ? browserLocalPersistence : browserSessionPersistence);
        activeSignInAttempt = true;
        await signInWithEmailAndPassword(auth, email, password);
    } catch (error) {
        activeSignInAttempt = false;
        const msg = describeAuthError(error);
        if (error?.code === "auth/user-not-found" || error?.code === "auth/invalid-email") {
            setFieldError(loginEmailInput, msg);
        } else if (error?.code === "auth/wrong-password" || error?.code === "auth/invalid-credential") {
            setFieldError(loginPasswordInput, msg);
        }
        setStatus(msg, "error");
    } finally {
        setButtonLoading(signInSubmitBtn, false);
    }
});

orbisSignUpForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!auth) return;
    const name = signupNameInput.value.trim();
    const email = signupEmailInput.value.trim();
    const password = signupPasswordInput.value;

    if (name.length < 2) {
        setFieldError(signupNameInput, "Enter your full name.");
        return;
    }
    if (!email || !validateEmail(email)) {
        setFieldError(signupEmailInput, "Enter a valid work email address.");
        return;
    }
    if (password.length < 6) {
        setFieldError(signupPasswordInput, "Password must be at least 6 characters.");
        return;
    }

    setButtonLoading(signUpSubmitBtn, true);
    setStatus("Creating your account…");
    try {
        activeSignInAttempt = true;
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        await updateProfile(cred.user, { displayName: name });
    } catch (error) {
        activeSignInAttempt = false;
        const msg = describeAuthError(error);
        if (error?.code === "auth/email-already-in-use" || error?.code === "auth/invalid-email") {
            setFieldError(signupEmailInput, msg);
        } else if (error?.code === "auth/weak-password") {
            setFieldError(signupPasswordInput, msg);
        }
        setStatus(msg, "error");
    } finally {
        setButtonLoading(signUpSubmitBtn, false);
    }
});

orbisResetForm?.addEventListener("submit", async event => {
    event.preventDefault();
    if (!auth) return;
    const email = resetEmailInput.value.trim();
    if (!email || !validateEmail(email)) {
        setFieldError(resetEmailInput, "Enter a valid work email address.");
        return;
    }

    setButtonLoading(resetSubmitBtn, true);
    setStatus("Sending reset link…");
    try {
        await sendPasswordResetEmail(auth, email);
        setStatus(`Password reset link sent to ${email}. Check your inbox.`, "success");
    } catch (error) {
        const msg = describeAuthError(error);
        setFieldError(resetEmailInput, msg);
        setStatus(msg, "error");
    } finally {
        setButtonLoading(resetSubmitBtn, false);
    }
});

passkeySignInBtn?.addEventListener("click", async () => {
    if (!window.PublicKeyCredential || !navigator.credentials?.get) {
        setStatus("Passkeys are not supported in this browser. Sign in with email or Google.", "error");
        return;
    }
    setStatus("Checking device passkey…");
    try {
        const challenge = new Uint8Array(32);
        window.crypto.getRandomValues(challenge);
        await navigator.credentials.get({
            publicKey: {
                challenge,
                timeout: 30000,
                userVerification: "preferred"
            }
        });
        setStatus("Passkey verified. Connect with Google or Email to sync your session.", "success");
    } catch (error) {
        if (error?.name === "NotAllowedError") {
            setStatus("No passkey selected or no passkey registered for this site yet.", "error");
        } else {
            setStatus("Passkey prompt closed. Use work email or Google to sign in.", "error");
        }
    }
});

async function handleGoogleAuth() {
    if (!auth) return;
    if (googleSignInBtn) googleSignInBtn.disabled = true;
    if (googleSignUpBtn) googleSignUpBtn.disabled = true;
    setStatus("Opening secure Google sign-in…");
    try {
        activeSignInAttempt = true;
        const provider = new GoogleAuthProvider();
        provider.setCustomParameters({ prompt: "select_account" });
        await signInWithPopup(auth, provider);
    } catch (error) {
        activeSignInAttempt = false;
        setStatus(describeAuthError(error), "error");
    } finally {
        if (googleSignInBtn) googleSignInBtn.disabled = false;
        if (googleSignUpBtn) googleSignUpBtn.disabled = false;
    }
}

googleSignInBtn?.addEventListener("click", handleGoogleAuth);
googleSignUpBtn?.addEventListener("click", handleGoogleAuth);

document.querySelector("#logoutBtn").addEventListener("click", async () => {
    if (!auth) return;
    try {
        await signOut(auth);
    } catch (error) {
        console.error("Sign-out failed:", error);
        showAppToast("Could not sign out. Please try again.");
    }
});

window.rushoAuth = Object.freeze({
    getUserId() {
        return auth?.currentUser?.uid || null;
    },
    getUserEmail() {
        return auth?.currentUser?.email || null;
    },
    async getIdToken() {
        if (!auth?.currentUser) throw new Error("Please sign in to continue.");
        return auth.currentUser.getIdToken();
    },
    async connectGoogleCalendarPopup() {
        return this.connectGoogleWorkspacePopup({ includeCalendar: true, includeGmail: true });
    },
    async connectGoogleWorkspacePopup({ includeCalendar = true, includeGmail = true } = {}) {
        if (!auth) throw new Error("Authentication is still initializing.");
        const provider = new GoogleAuthProvider();
        if (includeCalendar) {
            provider.addScope("https://www.googleapis.com/auth/calendar.events");
            provider.addScope("https://www.googleapis.com/auth/calendar.readonly");
        }
        if (includeGmail) {
            provider.addScope("https://www.googleapis.com/auth/gmail.modify");
            provider.addScope("https://www.googleapis.com/auth/gmail.send");
            provider.addScope("https://www.googleapis.com/auth/gmail.compose");
        }
        provider.setCustomParameters({ prompt: "consent" });

        let result;
        const currentUser = auth.currentUser;
        if (currentUser) {
            const hasGoogle = currentUser.providerData.some(p => p.providerId === "google.com");
            try {
                result = hasGoogle
                    ? await reauthenticateWithPopup(currentUser, provider)
                    : await linkWithPopup(currentUser, provider);
            } catch (err) {
                if (
                    err?.code === "auth/credential-already-in-use" ||
                    err?.code === "auth/provider-already-linked" ||
                    err?.code === "auth/user-mismatch"
                ) {
                    result = await signInWithPopup(auth, provider);
                } else {
                    throw err;
                }
            }
        } else {
            result = await signInWithPopup(auth, provider);
        }

        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (!credential?.accessToken) {
            throw new Error("Google did not return an OAuth access token. Allow Gmail & Calendar permissions in the popup.");
        }
        return {
            accessToken: credential.accessToken,
            email: result.user?.email || currentUser?.email || null
        };
    }
});

async function initializeAuthentication() {
    setStatus("Loading secure sign-in…");
    try {
        const response = await fetch("/api/firebase-config", { cache: "no-store" });
        const config = await readJsonResponse(response, "/api/firebase-config");
        if (!response.ok) throw new Error(config.error || "Firebase sign-in is not configured.");

        const firebaseApp = initializeApp(config);
        auth = getAuth(firebaseApp);
        database = getFirestore(firebaseApp);
        setAuthButtonsEnabled(true);
        setStatus("Sign in with your work email, passkey, or Google.");
        onAuthStateChanged(auth, handleAuthState);
    } catch (error) {
        console.error("Could not initialize Firebase authentication:", error);
        setAuthButtonsEnabled(false);
        setStatus(error.message || "Secure sign-in could not be initialized.", "error");
    }
}

initializeAuthentication();
