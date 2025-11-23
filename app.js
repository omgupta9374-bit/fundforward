// ==============================
// Firebase imports (CDN modules)
// ==============================
import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.1/firebase-app.js";
import {
  getAuth,
  signInAnonymously,
  signInWithCustomToken,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  addDoc,
  onSnapshot,
  updateDoc,
  Timestamp,
  increment,
  query,
} from "https://www.gstatic.com/firebasejs/11.6.1/firebase-firestore.js";

// ==============================
// Basic config (dummy Firebase)
// ==============================
const appId = "default-app-id";

const DUMMY_FIREBASE_CONFIG = {
  apiKey: "dummy",
  authDomain: "dummy",
  projectId: "dummy",
};

const firebaseConfig = DUMMY_FIREBASE_CONFIG;
const isUsingDummyConfig = firebaseConfig.projectId === "dummy";
const initialAuthToken = null;

// ==============================
// Categories
// ==============================
const CATEGORIES = {
  medical: { name: "Medical", icon: "HeartHandshake", color: "text-red-500" },
  community: { name: "Community", icon: "Award", color: "text-blue-500" },
  tech: { name: "Tech", icon: "Cpu", color: "text-purple-500" },
  art: { name: "Art", icon: "BookOpen", color: "text-yellow-500" },
  other: { name: "Other", icon: "Gift", color: "text-gray-500" },
};

// ==============================
// Global State
// ==============================
let app, db, auth;
let userId = null;
let isAuthReady = false;

let campaigns = [];
let view = "login"; // 'login' | 'home' | 'create' | 'campaign'
let selectedCampaignId = null;
let appError = null;
let showChat = false;
let selectedCategory = "all";
let searchQuery = "";

// AI tidbits state
let isGeneratingTidbits = false;
let generatedTidbits = null;
let tidbitError = null;

// Donations state
let currentDonations = [];
let currentDonationsUnsubscribe = () => {};
let currentCampaignDetailUnsubscribe = () => {};
let donationSuccess = false;

// ==============================
// Utility functions
// ==============================
function getIconHtml(name, size = 18, className = "") {
  return `<i data-lucide="${name}" width="${size}" height="${size}" class="${className}" style="display:inline-block;"></i>`;
}

function formatCurrency(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount || 0);
}

function formatFullCurrency(amount) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(amount || 0);
}

function formatTimeAgo(date) {
  const seconds = Math.floor((new Date() - date) / 1000);
  let interval = seconds / 31536000;
  if (interval > 1) return Math.floor(interval) + "y ago";
  interval = seconds / 2592000;
  if (interval > 1) return Math.floor(interval) + "mo ago";
  interval = seconds / 86400;
  if (interval > 1) return Math.floor(interval) + "d ago";
  interval = seconds / 3600;
  if (interval > 1) return Math.floor(interval) + "h ago";
  interval = seconds / 60;
  if (interval > 1) return Math.floor(interval) + "m ago";
  if (seconds < 10) return "just now";
  return Math.floor(seconds) + "s ago";
}

function navigateTo(newView, campaignId = null) {
  view = newView;
  selectedCampaignId = campaignId;
  isGeneratingTidbits = false;
  generatedTidbits = null;
  tidbitError = null;
  renderApp();
}

function showCustomAlert(message) {
  const container = document.getElementById("app-container");
  const html = `
    <div id="custom-alert" class="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
      <div class="bg-white p-6 rounded-lg shadow-xl max-w-sm w-full space-y-4">
        <h3 class="text-xl font-bold text-slate-800 flex items-center">
          ${getIconHtml("AlertTriangle", 24, "text-red-500 mr-2")}
          Notification
        </h3>
        <p class="text-slate-600">${message}</p>
        <button
          onclick="document.getElementById('custom-alert').remove()"
          class="w-full bg-red-500 text-white p-3 rounded-lg font-semibold hover:bg-red-600 transition-colors">
          Close
        </button>
      </div>
    </div>
  `;
  container.insertAdjacentHTML("beforeend", html);
}

function showToast(msg, type = "success") {
  const color = type === "error" ? "bg-red-500" : "bg-indigo-500";
  const toast = document.createElement("div");
  toast.className = `${color} fixed bottom-4 right-4 text-white px-4 py-2 rounded-lg shadow-lg animate-fade z-[9999]`;
  toast.textContent = msg;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 2500);
}

function copyToClipboard(text) {
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.style.position = "fixed";
    document.body.appendChild(textarea);
    textarea.select();
    document.execCommand("copy");
    document.body.removeChild(textarea);
    showToast("Text copied to clipboard!");
  } catch (err) {
    showCustomAlert("Failed to copy text. Please copy manually.");
  }
}

// Dark mode
function toggleTheme() {
  const html = document.documentElement;
  if (html.classList.contains("dark")) {
    html.classList.remove("dark");
    localStorage.setItem("theme", "light");
  } else {
    html.classList.add("dark");
    localStorage.setItem("theme", "dark");
  }
}

// Init theme on load
(function initTheme() {
  if (localStorage.getItem("theme") === "dark") {
    document.documentElement.classList.add("dark");
  }
})();

// ==============================
// Firebase init & auth
// ==============================
async function authenticateUser() {
  if (isUsingDummyConfig) {
    userId = crypto.randomUUID();
    return;
  }

  try {
    if (initialAuthToken) {
      await signInWithCustomToken(auth, initialAuthToken);
    } else {
      await signInAnonymously(auth);
    }
  } catch (err) {
    console.error("Auth error:", err);
    appError = "Authentication failed.";
    try {
      await signInAnonymously(auth);
    } catch (err2) {
      console.error("Anonymous sign-in failed:", err2);
      appError = "Critical: Could not sign in user.";
    }
  }
}

function initApp() {
  try {
    app = initializeApp(firebaseConfig);
    auth = getAuth(app);
    db = isUsingDummyConfig ? null : getFirestore(app);

    onAuthStateChanged(auth, async () => {
      if (isUsingDummyConfig) {
        if (!userId) {
          await authenticateUser();
        }
        isAuthReady = true;
        renderApp();
        return;
      }

      // real config case (if user replaces dummy later)
      if (!auth.currentUser) {
        await authenticateUser();
      }
      userId = auth.currentUser?.uid || null;
      isAuthReady = true;
      if (db) setupCampaignsListener();
      renderApp();
    });
  } catch (e) {
    console.error("Error initializing Firebase:", e);
    appError = "Error initializing app. Check Firebase config.";
    isAuthReady = true;
    renderApp();
  }
}

function setupCampaignsListener() {
  if (!db || !isAuthReady) return;

  const campaignsCollection = collection(
    db,
    "artifacts",
    appId,
    "public",
    "data",
    "campaigns"
  );

  onSnapshot(
    campaignsCollection,
    (snapshot) => {
      const data = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      data.sort((a, b) => {
        const aT = a.createdAt?.seconds || 0;
        const bT = b.createdAt?.seconds || 0;
        return bT - aT;
      });
      campaigns = data;
      if (view === "home" || view === "campaign") renderApp();
    },
    (err) => {
      console.error("Error fetching campaigns:", err);
      appError = "Failed to load campaigns.";
      renderApp();
    }
  );
}

// ==============================
// Render helpers
// ==============================
function renderLoading() {
  return `
    <div class="flex justify-center items-center min-h-screen">
      <div class="w-16 h-16 border-4 border-t-indigo-500 border-slate-200 rounded-full animate-spin"></div>
    </div>
  `;
}

function renderSpinner() {
  return `
    <div class="w-5 h-5 border-2 border-t-white border-transparent rounded-full animate-spin"></div>
  `;
}

// Header with logout + dark mode
function renderHeader() {
  const userDisplay = userId
    ? `<div class="flex items-center space-x-2 text-sm text-slate-500 bg-slate-100 px-3 py-1.5 rounded-full">
        ${getIconHtml("User", 16)}
        <span class="hidden sm:inline">User ID:</span>
        <span class="font-mono text-xs hidden sm:inline">${userId}</span>
        <span class="font-mono text-xs sm:hidden">${userId.substring(0, 8)}...</span>
       </div>`
    : "";

  return `
    <header class="bg-white shadow-md sticky top-0 z-20">
      <nav class="container mx-auto px-4 py-4 max-w-7xl flex justify-between items-center">
        <div class="text-3xl font-bold text-indigo-600 cursor-pointer flex items-center"
             onclick="navigateTo('home')">
          ${getIconHtml("Heart", 24, "inline-block mr-2 text-indigo-500")}
          FundForward
        </div>
        <div class="flex items-center space-x-2 sm:space-x-3">
          ${userDisplay}
          <button onclick="navigateTo('home')"
            class="text-slate-600 hover:text-indigo-600 flex items-center space-x-1 px-3 py-2 rounded-md hover:bg-slate-100 transition-colors">
            ${getIconHtml("Home", 18)}
            <span class="hidden sm:inline">Home</span>
          </button>
          <button onclick="toggleTheme()"
            class="text-slate-600 hover:text-indigo-600 flex items-center space-x-1 px-3 py-2 rounded-md hover:bg-slate-100 transition-colors">
            ${getIconHtml("Moon", 18)}
          </button>
          <button onclick="logoutUser()"
            class="text-slate-600 hover:text-red-600 flex items-center space-x-1 px-3 py-2 rounded-md hover:bg-slate-100 transition-colors">
            ${getIconHtml("LogOut", 18)}
            <span class="hidden sm:inline">Logout</span>
          </button>
          <button onclick="navigateTo('create')"
            class="bg-indigo-500 text-white px-4 py-2 rounded-full font-semibold hover:bg-indigo-600 transition-all duration-300 shadow-sm hover:shadow-md transform hover:-translate-y-0.5 flex items-center space-x-2">
            ${getIconHtml("PlusCircle", 18)}
            <span>Start Campaign</span>
          </button>
        </div>
      </nav>
    </header>
  `;
}

function renderFooter() {
  return `
    <footer class="bg-slate-800 text-slate-300 mt-16 py-10">
      <div class="container mx-auto px-4 max-w-7xl text-center">
        <p class="text-2xl font-bold text-indigo-400 mb-2">FundForward</p>
        <p class="text-sm">&copy; ${new Date().getFullFullYear?.() || new Date().getFullYear()} FundForward Prototype. All rights reserved.</p>
        <p class="text-xs mt-2">This is a demo application using a simulated backend. Do not use real financial information.</p>
      </div>
    </footer>
  `;
}

// ==============================
// Login page & auth guard
// ==============================
function renderLoginPage() {
  return `
    <div class="flex items-center justify-center min-h-screen">
      <div class="w-full max-w-md p-8 space-y-6 bg-white rounded-lg shadow-xl">
        <div class="text-center">
          ${getIconHtml("Heart", 48, "inline-block mr-2 text-indigo-500")}
          <h1 class="text-3xl font-bold text-indigo-600">FundForward Login</h1>
          <p class="mt-2 text-slate-600">Enter credentials to access the dashboard.</p>
        </div>
        <div class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Email</label>
            <input id="loginEmail"
              class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
              placeholder="admin@fund.com" value="admin@fund.com" />
          </div>
          <div>
            <label class="block text-sm font-medium text-slate-700 mb-1">Password</label>
            <input id="loginPass" type="password"
              class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
              placeholder="admin123" value="admin123" />
          </div>
          <button onclick="verifyLogin()"
            class="w-full bg-indigo-500 text-white p-3 rounded-lg font-bold text-lg hover:bg-indigo-600 transition-colors shadow-md hover:shadow-lg">
            Login
          </button>
        </div>
        <p class="text-xs text-slate-400 text-center mt-2">
          Demo credentials: <span class="font-mono">admin@fund.com / admin123</span>
        </p>
      </div>
    </div>
  `;
}

function verifyLogin() {
  const email = document.getElementById("loginEmail")?.value || "";
  const pass = document.getElementById("loginPass")?.value || "";

  if (email === "admin@fund.com" && pass === "admin123") {
    localStorage.setItem("userLogged", "yes");
    showToast("Login successful 🎉");
    navigateTo("home");
  } else {
    showToast("Invalid credentials ❌", "error");
  }
}

function logoutUser() {
  if (confirm("Are you sure you want to logout?")) {
    localStorage.removeItem("userLogged");
    showToast("Logged out successfully 👋");
    view = "login";
    renderApp();
  }
}

// ==============================
// Home view helpers
// ==============================
function renderProgressBar(progress) {
  const p = Math.min(Math.max(progress, 0), 100);
  return `
    <div class="w-full bg-slate-200 rounded-full h-3.5">
      <div class="bg-indigo-500 h-3.5 rounded-full transition-all duration-500" style="width: ${p}%;"></div>
    </div>
  `;
}

function renderCampaignCard(campaign) {
  const { id, title, description, imageUrl, goal, raised, createdAt, category, supporterCount } =
    campaign;
  const progress = goal > 0 ? (raised / goal) * 100 : 0;
  const formattedRaised = formatCurrency(raised);
  const formattedGoal = formatCurrency(goal);

  let createdDate = null;
  if (createdAt instanceof Timestamp) createdDate = createdAt.toDate();
  else if (createdAt instanceof Date) createdDate = createdAt;
  const daysAgo = createdDate ? formatTimeAgo(createdDate) : "N/A";

  const categoryInfo = CATEGORIES[category] || CATEGORIES.other;

  return `
    <div class="bg-white rounded-lg shadow-md overflow-hidden transition-all duration-300 hover:shadow-xl cursor-pointer flex flex-col group"
         onclick="navigateTo('campaign', '${id}')">
      <div class="relative">
        <img
          src="${imageUrl || `https://placehold.co/600x400/6366f1/ffffff?text=${encodeURIComponent(
            title.substring(0, 15)
          )}`}"
          alt="${title}"
          onerror="this.onerror=null; this.src='https://placehold.co/600x400/6366f1/ffffff?text=Image+Error';"
          class="w-full h-48 object-cover transition-transform duration-300 group-hover:scale-105"
        />
        <span class="absolute top-2 left-2 bg-white px-2 py-1 rounded-full text-xs font-semibold ${
          categoryInfo.color
        } flex items-center space-x-1">
          ${getIconHtml(categoryInfo.icon, 14)}
          <span>${categoryInfo.name}</span>
        </span>
      </div>
      <div class="p-5 flex flex-col flex-grow">
        <h3 class="text-xl font-semibold text-slate-800 h-14 line-clamp-2">${title}</h3>
        <p class="text-sm text-slate-600 mt-2 h-20 line-clamp-4 flex-grow">${description}</p>
        <div class="mt-4">
          ${renderProgressBar(progress)}
          <div class="flex justify-between items-baseline mt-2">
            <span class="text-xl font-bold text-indigo-600">${formattedRaised}</span>
            <span class="text-sm text-slate-500">raised of ${formattedGoal}</span>
          </div>
        </div>
      </div>
      <div class="p-4 bg-slate-50 border-t border-slate-100">
        <div class="flex justify-between items-center text-xs text-slate-500">
          <div class="flex items-center space-x-1">
            ${getIconHtml("User", 14)}
            <span>${campaign.creatorName || "Anonymous"}</span>
          </div>
          <div class="flex items-center space-x-1">
            ${getIconHtml("Users", 14)}
            <span>${supporterCount || 0} supporters</span>
          </div>
          <div class="flex items-center space-x-1">
            ${getIconHtml("Calendar", 14)}
            <span>${daysAgo}</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderCategoryButton(key, name, icon, isSelected) {
  return `
    <button
      onclick="setSelectedCategory('${key}')"
      class="flex items-center space-x-2 px-4 py-2 rounded-full font-medium text-sm transition-all ${
        isSelected
          ? "bg-indigo-500 text-white shadow-md"
          : "bg-slate-100 text-slate-600 hover:bg-slate-200"
      }">
      ${getIconHtml(icon, 16)}
      <span>${name}</span>
    </button>
  `;
}

function setSelectedCategory(key) {
  selectedCategory = key;
  renderApp();
}

function handleSearch(query) {
  searchQuery = query.trim();
  renderApp();
}

function renderHowItWorks() {
  const steps = [
    {
      icon: "Rocket",
      title: "Start your fundraiser",
      description:
        "It'll take only 2 minutes. Just tell us a few details about you and the ones you are raising funds for.",
    },
    {
      icon: "Share2",
      title: "Share your fundraiser",
      description:
        "All you need to do is share the fundraiser with your friends and family. In no time, support will start pouring in.",
    },
    {
      icon: "Banknote",
      title: "Withdraw Funds",
      description:
        "The funds raised can be withdrawn without any hassle directly to your bank account. (Simulation)",
    },
  ];

  return `
    <div class="bg-white rounded-lg shadow-lg p-8 md:p-12">
      <h2 class="text-3xl font-bold text-center text-slate-800 mb-12">
        Start a Fundraiser in three simple steps
      </h2>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-8 md:gap-12 relative">
        <div class="hidden md:block absolute top-1/2 -translate-y-1/2 left-0 w-full h-0 border-t-2 border-dashed border-slate-300" style="z-index: 0;"></div>
        ${steps
          .map(
            (step) => `
          <div class="flex flex-col items-center text-center relative z-10">
            <div class="bg-indigo-100 text-indigo-500 rounded-full p-5 mb-4 border-4 border-white shadow-md">
              ${getIconHtml(step.icon, 32)}
            </div>
            <h3 class="text-xl font-semibold text-slate-700 mb-2">${step.title}</h3>
            <p class="text-slate-500 text-sm">${step.description}</p>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderStatsBar() {
  const stats = [
    { icon: "Award", value: "1,500+", label: "Campaigns Funded" },
    { icon: "Users", value: "85,000+", label: "Donors" },
    { icon: "DollarSign", value: "$3M+", label: "Raised (Simulated)" },
  ];

  return `
    <div class="bg-white rounded-lg shadow-lg p-8">
      <h2 class="text-3xl font-bold text-center text-slate-800 mb-8">
        Our Impact
      </h2>
      <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
        ${stats
          .map(
            (stat) => `
          <div class="flex flex-col items-center text-center">
            <div class="bg-indigo-100 text-indigo-500 rounded-full p-5 mb-4">
              ${getIconHtml(stat.icon, 32)}
            </div>
            <p class="text-4xl font-extrabold text-indigo-600 mb-1">${stat.value}</p>
            <p class="text-lg font-medium text-slate-500">${stat.label}</p>
          </div>
        `
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderHomeView() {
  const filteredCampaigns = campaigns.filter((c) => {
    const matchesCategory = selectedCategory === "all" || c.category === selectedCategory;
    const matchesSearch =
      searchQuery === "" ||
      c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      c.description.toLowerCase().includes(searchQuery.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const selectedCategoryName =
    selectedCategory === "all" ? "All Active" : CATEGORIES[selectedCategory].name;

  const campaignList =
    filteredCampaigns.length === 0
      ? `
      <div class="text-center text-slate-500 p-8 bg-white rounded-lg shadow">
        <p class="text-lg">No campaigns found for this filter.</p>
        ${
          selectedCategory === "all"
            ? `
        <p class="mt-2">Why not be the first to start one?</p>
        <button
          onclick="navigateTo('create')"
          class="mt-4 bg-indigo-500 text-white px-6 py-2 rounded-full font-semibold hover:bg-indigo-600 transition-colors">
          Start a Campaign
        </button>
        `
            : ""
        }
      </div>
    `
      : `
      <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
        ${filteredCampaigns.map(renderCampaignCard).join("")}
      </div>
    `;

  return `
    <div class="space-y-8">
      <div class="text-center bg-gradient-to-r from-indigo-500 to-blue-500 text-white p-12 md:p-16 rounded-xl shadow-lg">
        <h1 class="text-5xl font-bold mb-3">Raise Funds for What You Love</h1>
        <p class="text-xl text-indigo-100 max-w-2xl mx-auto">
          Support important causes, help your community, or fund your next project. Start your own fundraiser today.
        </p>
      </div>

      ${renderHowItWorks()}
      ${renderStatsBar()}

      <div class="bg-white p-4 rounded-lg shadow-sm space-y-4">
        <div class="flex flex-wrap justify-center gap-2">
          ${renderCategoryButton("all", "All", "List", selectedCategory === "all")}
          ${Object.entries(CATEGORIES)
            .map(([key, { name, icon }]) =>
              renderCategoryButton(key, name, icon, selectedCategory === key)
            )
            .join("")}
        </div>
        <div class="flex justify-center">
          <input
            type="text"
            oninput="handleSearch(this.value)"
            placeholder="Search campaigns by title or description..."
            class="w-full md:w-1/2 px-4 py-2 border border-slate-300 rounded-full focus:ring-indigo-500 focus:border-indigo-500 text-sm"
          />
        </div>
      </div>

      <h2 class="text-3xl font-semibold text-slate-700 border-b-2 border-indigo-300 pb-2">
        ${selectedCategoryName} Campaigns
      </h2>

      ${campaignList}
    </div>
  `;
}

// ==============================
// Create campaign
// ==============================
async function handleGenerateStory(event) {
  const button = event.currentTarget;
  const titleInput = document.getElementById("title");
  const descriptionTextarea = document.getElementById("description");
  const generationErrorElement = document.getElementById("generation-error");
  const imageFileInput = document.getElementById("image-upload-input");

  if (!titleInput.value.trim()) {
    generationErrorElement.textContent =
      "Please enter a campaign title first to provide context.";
    return;
  }
  generationErrorElement.textContent = "";

  button.disabled = true;
  button.innerHTML = `${renderSpinner()} <span>Generating...</span>`;
  descriptionTextarea.disabled = true;

  try {
    await new Promise((resolve) => setTimeout(resolve, 1500));

    let story = `This is a compelling story generated by our AI-powered copywriter, based on your campaign title: "${titleInput.value}". `;

    if (imageFileInput.files && imageFileInput.files.length > 0) {
      story +=
        "The AI recognized the image you uploaded and used it to set an empathetic, personal tone for this narrative. ";
    }

    story +=
      "It emphasizes the crucial need for this cause, detailing how every donation will directly fund the project, bringing hope to the community and driving real change. We need your support now more than ever to reach our goal!\n\nEdit this story to make it more personal and detailed.";

    descriptionTextarea.value = story;
    generationErrorElement.textContent = "Story successfully enhanced! (Simulated)";
    generationErrorElement.classList.remove("text-red-600");
    generationErrorElement.classList.add("text-green-600");
  } catch (err) {
    console.error(err);
    generationErrorElement.textContent =
      "Failed to generate story: Backend AI service unavailable in this demo.";
    generationErrorElement.classList.remove("text-green-600");
    generationErrorElement.classList.add("text-red-600");
  } finally {
    descriptionTextarea.disabled = false;
    button.disabled = false;
    button.innerHTML = `${getIconHtml("Sparkles", 14)} <span>Enhance with AI</span>`;
  }
}

async function handleCreateCampaign(event) {
  event.preventDefault();
  const form = event.target;
  const submitButton = document.getElementById("create-submit-btn");
  const errorContainer = document.getElementById("create-error");

  submitButton.disabled = true;
  submitButton.innerHTML = `${renderSpinner()} <span>Creating Campaign...</span>`;
  errorContainer.textContent = "";
  errorContainer.classList.add("hidden");

  if (!db || !userId) {
    errorContainer.classList.remove("hidden");
    errorContainer.textContent =
      "WARNING: Database connection failed. Campaign created locally but will not sync online.";

    await new Promise((resolve) => setTimeout(resolve, 400));

    const simulatedId = crypto.randomUUID();
    const newCampaign = {
      id: simulatedId,
      title: form.title.value,
      description: form.description.value,
      goal: parseInt(form.goal.value, 10),
      imageUrl: form.imageUrl.value,
      creatorName: form.creatorName.value || "Anonymous",
      category: form.category.value,
      raised: 0,
      supporterCount: 0,
      createdAt: new Date(),
    };
    campaigns.unshift(newCampaign);
    navigateTo("campaign", simulatedId);
    return;
  }

  try {
    const formData = new FormData(form);
    const goalAmount = parseInt(formData.get("goal"), 10);
    if (isNaN(goalAmount) || goalAmount <= 0) {
      throw new Error("Please enter a valid fundraising goal.");
    }

    const newCampaign = {
      title: formData.get("title"),
      description: formData.get("description"),
      goal: goalAmount,
      imageUrl: formData.get("imageUrl"),
      creatorName: formData.get("creatorName") || "Anonymous",
      category: formData.get("category"),
      raised: 0,
      supporterCount: 0,
      creatorId: userId,
      createdAt: Timestamp.now(),
    };

    const campaignsCollection = collection(
      db,
      "artifacts",
      appId,
      "public",
      "data",
      "campaigns"
    );
    const docRef = await addDoc(campaignsCollection, newCampaign);
    navigateTo("campaign", docRef.id);
  } catch (err) {
    console.error("Error creating campaign: ", err);
    errorContainer.classList.remove("hidden");
    errorContainer.textContent = `Failed to create campaign: ${
      err.message || "Unknown error."
    }`;
    submitButton.disabled = false;
    submitButton.innerHTML = "Launch Campaign";
  }
}

function handleImageChange(event) {
  const file = event.target.files?.[0];
  const previewContainer = document.getElementById("image-preview-container");
  const fileError = document.getElementById("image-file-error");

  previewContainer.innerHTML = "";
  fileError.textContent = "";

  if (file) {
    if (!["image/jpeg", "image/png"].includes(file.type)) {
      fileError.textContent = "Invalid file type. Please upload a JPEG or PNG.";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      fileError.textContent = "File is too large. Please upload an image under 5MB.";
      return;
    }

    const imageUrl = URL.createObjectURL(file);
    previewContainer.innerHTML = `
      <div class="text-center">
        <img src="${imageUrl}" alt="Image preview" class="mx-auto h-48 rounded-md object-contain"/>
        <button type="button" onclick="removeImage('${imageUrl}')"
          class="text-xs text-red-500 hover:text-red-700 mt-2">
          Remove Image
        </button>
      </div>
    `;
  } else {
    previewContainer.innerHTML = `
      <div class="space-y-1 text-center">
        ${getIconHtml("Upload", 48, "mx-auto h-12 w-12 text-slate-400")}
        <div class="flex text-sm text-slate-600 justify-center">
          <label for="image-upload-input"
            class="relative cursor-pointer bg-white rounded-md font-medium text-indigo-600 hover:text-indigo-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-indigo-500">
            <span>Upload a file</span>
            <input id="image-upload-input" name="image-file" type="file" class="sr-only"
              onchange="handleImageChange(event)" accept="image/png, image/jpeg" />
          </label>
          <p class="pl-1">or drag and drop</p>
        </div>
        <p class="text-xs text-slate-500">PNG, JPG up to 5MB</p>
      </div>
    `;
  }
}

function removeImage(oldUrl) {
  const fileInput = document.getElementById("image-upload-input");
  fileInput.value = "";
  URL.revokeObjectURL(oldUrl);
  handleImageChange({ target: { files: [] } });
}

function renderCreateCampaign() {
  const categoryOptions = Object.entries(CATEGORIES)
    .map(([key, { name }]) => `<option value="${key}">${name}</option>`)
    .join("");

  return `
    <div class="max-w-2xl mx-auto bg-white p-8 rounded-lg shadow-xl">
      <h1 class="text-3xl font-bold text-slate-800 mb-6 text-center">Start Your Campaign</h1>
      <div id="create-error" class="p-3 bg-red-100 text-red-700 rounded-md mb-6 hidden"></div>

      <form onsubmit="handleCreateCampaign(event)" class="space-y-6">
        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Campaign Title</label>
          <input type="text" id="title" name="title"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            placeholder="e.g., Help Build a Community Library" required />
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Category</label>
          <select id="category" name="category"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            required>
            ${categoryOptions}
          </select>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Campaign Image (for AI)</label>
          <div class="mt-1 flex justify-center items-center px-6 pt-5 pb-6 border-2 border-slate-300 border-dashed rounded-md">
            <div id="image-preview-container" class="w-full">
              <div class="space-y-1 text-center">
                ${getIconHtml("Upload", 48, "mx-auto h-12 w-12 text-slate-400")}
                <div class="flex text-sm text-slate-600 justify-center">
                  <label for="image-upload-input"
                    class="relative cursor-pointer bg-white rounded-md font-medium text-indigo-600 hover:text-indigo-500 focus-within:outline-none focus-within:ring-2 focus-within:ring-offset-2 focus-within:ring-indigo-500">
                    <span>Upload a file</span>
                    <input id="image-upload-input" name="image-file" type="file" class="sr-only"
                      onchange="handleImageChange(event)" accept="image/png, image/jpeg" />
                  </label>
                  <p class="pl-1">or drag and drop</p>
                </div>
                <p class="text-xs text-slate-500">PNG, JPG up to 5MB</p>
              </div>
            </div>
          </div>
          <p id="image-file-error" class="text-xs text-red-600 mt-1"></p>
          <p class="text-xs text-slate-500 mt-1">
            (Optional) Upload an image to generate a story from.
          </p>
        </div>

        <div>
          <div class="flex justify-between items-center mb-1">
            <label class="block text-sm font-medium text-slate-700">Story</label>
            <button type="button" onclick="handleGenerateStory(event)"
              class="flex items-center space-x-1 text-xs text-indigo-600 font-semibold hover:text-indigo-800">
              ${getIconHtml("Sparkles", 14)} <span>Enhance with AI</span>
            </button>
          </div>
          <textarea id="description" name="description"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            rows="5"
            placeholder="Tell us about your cause... or click 'Enhance with AI' to get started!"
            required></textarea>
          <p id="generation-error" class="text-xs text-slate-500 mt-1">
            Enter a title to enable AI enhancement.
          </p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Fundraising Goal ($)</label>
          <input type="number" id="goal" name="goal"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            value="1000" min="1" required />
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Cover Image URL</label>
          <input type="url" id="imageUrl" name="imageUrl"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            placeholder="https://example.com/image.png" />
          <p class="text-xs text-slate-500 mt-1">
            (Optional) Link to an image. This will override the uploaded image for the campaign card.
          </p>
        </div>

        <div>
          <label class="block text-sm font-medium text-slate-700 mb-1">Your Name</label>
          <input type="text" id="creatorName" name="creatorName"
            class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
            placeholder="e.g., Jane Doe" />
          <p class="text-xs text-slate-500 mt-1">
            (Optional, will show as 'Anonymous' if left blank)
          </p>
        </div>

        <button type="submit" id="create-submit-btn"
          class="w-full bg-indigo-500 text-white p-4 rounded-lg font-bold text-lg hover:bg-indigo-600 transition-colors flex justify-center items-center space-x-2 shadow-md hover:shadow-lg">
          Launch Campaign
        </button>
      </form>
    </div>
  `;
}

// ==============================
// AI Tidbits generation (simulated)
// ==============================
async function handleGenerateTidbits(campaignId) {
  const campaign = campaigns.find((c) => c.id === campaignId);
  if (!campaign) return;

  isGeneratingTidbits = true;
  generatedTidbits = null;
  tidbitError = null;
  renderApp();

  try {
    const { title, description } = campaign;
    if (!description || description.length < 50) {
      throw new Error("Story is too short. Please provide a detailed story first.");
    }

    await new Promise((r) => setTimeout(r, 2000));

    const formattedRaised = formatFullCurrency(campaign.raised);
    const formattedGoal = formatFullCurrency(campaign.goal);

    generatedTidbits = [
      `✨ "${title}" has already raised ${formattedRaised} of ${formattedGoal}! Help them reach the finish line. #FundForward`,
      `💡 This ${CATEGORIES[campaign.category].name} campaign could change lives. Read the story and share it today.`,
      `💖 If 50 people donate just $10, "${title}" will reach a huge milestone. Be one of them!`,
      `🚀 Highlight: "${description.substring(
        0,
        Math.min(description.length, 90)
      )}..." — read more and support this cause.`,
    ];
  } catch (err) {
    console.error("Tidbit generation failed:", err);
    tidbitError = `Failed to generate tidbits (simulated). Error: ${
      err.message || "Unknown"
    }`;
  } finally {
    isGeneratingTidbits = false;
    renderApp();
  }
}

// ==============================
// Donations + Leaderboard
// ==============================
function setupDonationsListener(campaignId, callback) {
  if (!db || !campaignId) return () => {};

  const donationsColRef = collection(
    db,
    "artifacts",
    appId,
    "public",
    "data",
    "campaigns",
    campaignId,
    "donations"
  );

  const unsubscribe = onSnapshot(
    query(donationsColRef),
    (snapshot) => {
      const donationData = snapshot.docs.map((docSnap) => ({
        id: docSnap.id,
        ...docSnap.data(),
      }));
      donationData.sort((a, b) => {
        const aT = a.donatedAt?.seconds || 0;
        const bT = b.donatedAt?.seconds || 0;
        return bT - aT;
      });
      callback(donationData);
    },
    (err) => {
      console.error("Error fetching donations:", err);
    }
  );

  return unsubscribe;
}

async function handleDonate(event) {
  event.preventDefault();
  const amountInput = document.getElementById("donationAmount");
  const nameInput = document.getElementById("donorName");
  const submitButton = document.getElementById("donate-submit-btn");
  const successMessage = document.getElementById("donation-success-message");

  const amount = parseInt(amountInput.value, 10);
  const donorName = nameInput.value;

  if (isNaN(amount) || amount <= 0) {
    showCustomAlert("Please enter a valid donation amount.");
    return;
  }

  submitButton.disabled = true;
  submitButton.innerHTML = `${renderSpinner()} <span>Processing...</span>`;
  successMessage.classList.add("hidden");

  if (!db) {
    await new Promise((r) => setTimeout(r, 500));
    showToast(`Donation of $${amount} received! (Simulated)`);
    submitButton.disabled = false;
    submitButton.innerHTML = `${getIconHtml(
      "DollarSign",
      20
    )} <span>Donate Now (Simulated)</span>`;

    // add local donation to current list
    currentDonations.unshift({
      id: crypto.randomUUID(),
      amount,
      donorName: donorName || "Anonymous",
      donatedAt: new Date(),
    });
    renderApp();
    return;
  }

  try {
    const campaignDocRef = doc(
      db,
      "artifacts",
      appId,
      "public",
      "data",
      "campaigns",
      selectedCampaignId
    );

    await updateDoc(campaignDocRef, {
      raised: increment(amount),
      supporterCount: increment(1),
    });

    const donationsColRef = collection(campaignDocRef, "donations");
    await addDoc(donationsColRef, {
      amount,
      donatedAt: Timestamp.now(),
      donatorId: userId,
      donorName: donorName || "Anonymous",
    });

    donationSuccess = true;
    amountInput.value = "25";
    nameInput.value = "";
    successMessage.classList.remove("hidden");

    setTimeout(() => {
      donationSuccess = false;
      successMessage.classList.add("hidden");
    }, 3000);
  } catch (err) {
    console.error("Error processing donation:", err);
    showCustomAlert("Donation failed. Please try again.");
  } finally {
    submitButton.disabled = false;
    submitButton.innerHTML = `${getIconHtml(
      "DollarSign",
      20
    )} <span>Donate Now (Simulated)</span>`;
  }
}

function renderDonationList(donations) {
  if (!donations.length) {
    return `<p class="text-slate-500 text-center p-6">
      💙 Be the first to donate and support this cause!
    </p>`;
  }

  const listItems = donations
    .map((donation) => {
      const formattedAmount = formatFullCurrency(donation.amount);
      let dateObj = null;
      if (donation.donatedAt instanceof Timestamp) {
        dateObj = donation.donatedAt.toDate();
      } else if (donation.donatedAt instanceof Date) {
        dateObj = donation.donatedAt;
      }
      const timeAgo = dateObj ? formatTimeAgo(dateObj) : "";

      return `
        <li class="flex items-center space-x-3 pb-2 border-b border-slate-100 last:border-b-0">
          <div class="flex-shrink-0 bg-indigo-100 text-indigo-600 rounded-full p-2">
            ${getIconHtml("Gift", 18)}
          </div>
          <div class="flex-grow">
            <p class="font-semibold text-slate-700">${donation.donorName || "Anonymous"}</p>
            <p class="text-sm text-slate-500">${timeAgo}</p>
          </div>
          <span class="font-bold text-lg text-indigo-500">${formattedAmount}</span>
        </li>
      `;
    })
    .join("");

  return `<ul class="space-y-4 max-h-80 overflow-y-auto pr-2 donation-list">${listItems}</ul>`;
}

function renderLeaderboard(donations) {
  if (!donations.length) {
    return `<p class="text-slate-500 text-sm">No donations yet.</p>`;
  }

  const sorted = [...donations].sort((a, b) => b.amount - a.amount).slice(0, 5);

  return `
    <ol class="space-y-3 leaderboard-list">
      ${sorted
        .map(
          (d, i) => `
        <li class="flex justify-between items-center p-2 bg-slate-50 rounded-lg border border-slate-200">
          <div class="flex items-center space-x-2">
            <span class="font-bold text-indigo-600">#${i + 1}</span>
            <span class="font-semibold">${d.donorName || "Anonymous"}</span>
          </div>
          <span class="font-bold text-green-600">$${d.amount}</span>
        </li>
      `
        )
        .join("")}
    </ol>
  `;
}

// ==============================
// Campaign Detail
// ==============================
function renderCampaignDetail() {
  let campaign = campaigns.find((c) => c.id === selectedCampaignId);

  if (!campaign) {
    if (isUsingDummyConfig) {
      const mockCampaign = {
        id: selectedCampaignId,
        title: "Simulated Campaign View (DB Offline)",
        description:
          "The database is currently unavailable. This view displays static, mocked content for demonstration purposes. Features requiring write access (like donations) will be simulated.",
        imageUrl:
          "https://placehold.co/800x500/f87171/ffffff?text=Database+Offline",
        goal: 5000,
        raised: 1500,
        creatorName: "Mock User",
        createdAt: new Date(),
        category: "other",
        supporterCount: 15,
      };
      campaigns.push(mockCampaign);
      campaign = mockCampaign;
    } else {
      return `<div class="text-center p-8">Campaign not found or still loading.</div>`;
    }
  }

  currentDonationsUnsubscribe();
  currentCampaignDetailUnsubscribe();

  if (db) {
    currentDonationsUnsubscribe = setupDonationsListener(
      campaign.id,
      (donations) => {
        currentDonations = donations;
        renderApp();
      }
    );
  } else {
    currentDonations = [
      { id: "m1", amount: 50, donorName: "Alice", donatedAt: new Date(Date.now() - 3600000) },
      { id: "m2", amount: 10, donorName: "Anonymous", donatedAt: new Date(Date.now() - 7200000) },
      { id: "m3", amount: 100, donorName: "Bob", donatedAt: new Date(Date.now() - 10800000) },
    ];
  }

  const {
    title,
    description,
    imageUrl,
    goal,
    raised,
    creatorName,
    createdAt,
    category,
    supporterCount,
  } = campaign;

  const progress = goal > 0 ? (raised / goal) * 100 : 0;
  const formattedRaised = formatFullCurrency(raised);
  const formattedGoal = formatFullCurrency(goal);

  let createdDate = null;
  if (createdAt instanceof Timestamp) createdDate = createdAt.toDate();
  else if (createdAt instanceof Date) createdDate = createdAt;
  const formattedDate = createdDate ? createdDate.toLocaleDateString() : "N/A";

  const categoryInfo = CATEGORIES[category] || CATEGORIES.other;

  const tidbitContent = generatedTidbits
    ? `
      <div class="mt-4 space-y-3">
        <h3 class="font-semibold text-slate-700 text-lg border-b pb-1">Suggested Share Content:</h3>
        ${generatedTidbits
          .map(
            (tidbit) => `
          <div class="p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm text-slate-700 whitespace-pre-wrap flex justify-between items-start">
            <span class="pr-2 flex-grow">${tidbit}</span>
            <button onclick="copyToClipboard(\`${tidbit.replace(/`/g, "\\`")}\`)"
              class="text-indigo-500 hover:text-indigo-700 flex-shrink-0 ml-2">
              ${getIconHtml("Copy", 14)}
            </button>
          </div>
        `
          )
          .join("")}
      </div>
    `
    : "";

  return `
    <div class="max-w-6xl mx-auto">
      <button onclick="navigateTo('home')"
        class="mb-4 text-indigo-600 hover:text-indigo-800 font-semibold flex items-center space-x-1">
        ${getIconHtml("ArrowLeft", 18)}
        <span>Back to all campaigns</span>
      </button>

      <div class="bg-white rounded-lg shadow-lg overflow-hidden p-6 md:p-8 mb-8">
        <h1 class="text-3xl lg:text-4xl font-bold text-slate-800 mb-4">${title}</h1>
        <div class="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-slate-500 mb-4">
          <div class="flex items-center space-x-1">
            ${getIconHtml("User", 16)} <span>By ${creatorName || "Anonymous"}</span>
          </div>
          <span class="text-slate-300 hidden sm:inline">|</span>
          <div class="flex items-center space-x-1">
            ${getIconHtml("Calendar", 16)} <span>Created: ${formattedDate}</span>
          </div>
          <span class="text-slate-300 hidden sm:inline">|</span>
          <div class="flex items-center space-x-1 font-medium ${categoryInfo.color}">
            ${getIconHtml(categoryInfo.icon, 16)} <span>${categoryInfo.name}</span>
          </div>
        </div>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div class="lg:col-span-2 space-y-6">
          <div class="bg-white rounded-lg shadow-lg overflow-hidden">
            <img
              src="${imageUrl || `https://placehold.co/800x500/6366f1/ffffff?text=${encodeURIComponent(
                title.substring(0, 20)
              )}`}"
              alt="${title}"
              onerror="this.onerror=null; this.src='https://placehold.co/800x500/6366f1/ffffff?text=Image+Error';"
              class="w-full h-auto object-cover"
            />
          </div>

          <div class="bg-white rounded-lg shadow-lg p-6 md:p-8">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 border-b pb-2">Our Story</h2>
            <p class="text-slate-600 text-base leading-relaxed whitespace-pre-wrap">${description}</p>
          </div>

          <div class="bg-white rounded-lg shadow-lg p-6 md:p-8 border-t-4 border-indigo-500">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 flex items-center">
              ${getIconHtml("Sparkles", 24, "mr-2 text-indigo-500")}
              AI Shareable Tidbit Generator
            </h2>
            <p class="text-slate-600 mb-4 text-sm">
              Click below to get instant, punchy social media snippets based on the campaign's story.
              <span class="font-medium text-red-500">
                (Feature is simulated, real AI would require a secure backend).
              </span>
            </p>
            <button
              onclick="handleGenerateTidbits('${campaign.id}')"
              ${isGeneratingTidbits ? "disabled" : ""}
              class="w-full bg-indigo-500 text-white p-3 rounded-lg font-bold hover:bg-indigo-600 transition-colors disabled:bg-slate-300 flex justify-center items-center space-x-2 shadow-md hover:shadow-lg"
            >
              ${
                isGeneratingTidbits
                  ? `${renderSpinner()} <span>Generating Share Ideas...</span>`
                  : `${getIconHtml(
                      "MessageSquareText",
                      20
                    )} <span>Generate Shareable Tidbits ✨</span>`
              }
            </button>
            ${
              tidbitError
                ? `<p class="text-red-500 text-sm mt-3">${tidbitError}</p>`
                : ""
            }
            ${tidbitContent}
          </div>

          <div class="hidden lg:block bg-white rounded-lg shadow-lg p-6 md:p-8">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 border-b pb-2">
              Recent Donations
            </h2>
            ${renderDonationList(currentDonations)}
          </div>

          <div class="hidden lg:block bg-white rounded-lg shadow-lg p-6 md:p-8 mt-6">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 border-b pb-2 flex items-center">
              ${getIconHtml("Trophy", 22, "text-yellow-500 mr-2")} Top Donors
            </h2>
            ${renderLeaderboard(currentDonations)}
          </div>
        </div>

        <div class="lg:col-span-1 space-y-6 lg:sticky lg:top-24 self-start">
          <div class="bg-white rounded-lg shadow-lg p-6">
            <div class="mb-6">
              <div class="flex justify-between items-baseline mt-2">
                <span class="text-3xl font-bold text-indigo-600">${formattedRaised}</span>
                <span class="base text-slate-500">of ${formattedGoal} goal</span>
              </div>
              ${renderProgressBar(progress)}
              <div class="flex justify-between items-baseline mt-2 text-slate-600">
                <span class="text-lg font-semibold flex items-center">
                  ${getIconHtml("Users", 18, "mr-2")} Supporters
                </span>
                <span class="text-lg font-bold">${supporterCount || 0}</span>
              </div>
            </div>

            <button
              onclick="openQRPopup()"
              class="w-full bg-green-500 text-white p-3 rounded-lg font-bold hover:bg-green-600 transition-colors flex justify-center items-center space-x-2 shadow-md hover:shadow-lg mb-3">
              ${getIconHtml("QrCode", 20)}
              <span>Donate via UPI / QR (Demo)</span>
            </button>

            <form onsubmit="handleDonate(event)" class="space-y-4">
              <h3 class="text-xl font-semibold">Make a Donation</h3>
              <div>
                <label class="block text-sm font-medium text-slate-700 mb-1">
                  Your Name (Optional)
                </label>
                <input type="text" id="donorName"
                  class="w-full p-3 border border-slate-300 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
                  placeholder="e.g., Jane Doe" />
              </div>
              <div>
                <label class="block text-sm font-medium text-slate-700 mb-1">
                  Amount ($)
                </label>
                <div class="flex items-center space-x-2">
                  <span class="text-2xl font-bold text-slate-500">$</span>
                  <input type="number" id="donationAmount"
                    class="w-full text-2xl font-bold p-3 border-2 border-slate-200 rounded-lg focus:border-indigo-500 focus:ring-indigo-500"
                    value="25" min="1" required />
                </div>
              </div>

              <button type="submit" id="donate-submit-btn"
                class="w-full bg-indigo-500 text-white p-4 rounded-lg font-bold text-lg hover:bg-indigo-600 transition-colors flex justify-center items-center space-x-2 shadow-md hover:shadow-lg">
                ${getIconHtml("DollarSign", 20)}
                <span>Donate Now (Simulated)</span>
              </button>

              <div id="donation-success-message"
                class="mt-2 p-3 bg-indigo-100 text-indigo-800 rounded-lg text-center flex items-center justify-center space-x-2 ${
                  donationSuccess ? "" : "hidden"
                }">
                ${getIconHtml("CheckCircle", 18)}
                <span>Thank you for your donation!</span>
              </div>

              <div class="mt-4 p-3 bg-blue-50 border border-blue-200 text-blue-800 rounded-lg text-sm flex items-center space-x-2">
                ${getIconHtml("ShieldCheck", 24, "flex-shrink-0")}
                <span>
                  Donations are simulated. On a real site, this is where payment gateway & tax info would appear.
                </span>
              </div>
            </form>
          </div>

          <div class="lg:hidden bg-white rounded-lg shadow-lg p-6 md:p-8">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 border-b pb-2">
              Recent Donations
            </h2>
            ${renderDonationList(currentDonations)}
          </div>

          <div class="lg:hidden bg-white rounded-lg shadow-lg p-6 md:p-8 mt-6">
            <h2 class="text-2xl font-semibold text-slate-700 mb-4 border-b pb-2 flex items-center">
              ${getIconHtml("Trophy", 22, "text-yellow-500 mr-2")} Top Donors
            </h2>
            ${renderLeaderboard(currentDonations)}
          </div>
        </div>
      </div>
    </div>
  `;
}

// ==============================
// Chat widget + QR popup helpers
// ==============================
function toggleChat(state = null) {
  showChat = state !== null ? state : !showChat;
  renderApp();
}

function openQRPopup() {
  const el = document.getElementById("qr-popup");
  if (el) el.classList.remove("hidden");
}

function closeQRPopup() {
  const el = document.getElementById("qr-popup");
  if (el) el.classList.add("hidden");
}

function simulatePayment() {
  closeQRPopup();
  showToast("Payment Successful! 🎉");
  const donationInput = document.getElementById("donationAmount");
  if (donationInput) {
    donationInput.value = Math.floor(Math.random() * 200 + 50);
  }
}

// ==============================
// Main render
// ==============================
function renderApp() {
  const container = document.getElementById("app-container");

  // auth ready check
  if (!isAuthReady) {
    container.innerHTML = renderLoading();
    if (window.lucide) lucide.createIcons();
    return;
  }

  // auth guard: require login
  const logged = localStorage.getItem("userLogged") === "yes";
  if (!logged) {
    view = "login";
  } else if (logged && view === "login") {
    view = "home";
  }

  if (appError) {
    container.innerHTML = `<div class="p-8 text-center text-red-600 text-lg">${appError}</div>`;
    return;
  }

  // stop donations listener when not on campaign
  if (view !== "campaign") {
    currentDonationsUnsubscribe();
    currentDonationsUnsubscribe = () => {};
  }

  let contentHtml = "";
  let skipHeaderFooter = false;

  if (view === "login") {
    contentHtml = renderLoginPage();
    skipHeaderFooter = true;
  } else if (view === "home") {
    contentHtml = renderHomeView();
  } else if (view === "create") {
    contentHtml = renderCreateCampaign();
  } else if (view === "campaign") {
    contentHtml = renderCampaignDetail();
  } else {
    contentHtml = renderHomeView();
  }

  const mainContent = skipHeaderFooter
    ? contentHtml
    : `
      ${renderHeader()}
      <main class="container mx-auto px-4 py-8 max-w-7xl">
        ${contentHtml}
      </main>
      ${renderFooter()}

      <div id="chat-widget-wrapper">
        <div id="chat-box"
          class="fixed bottom-20 right-4 sm:right-6 bg-white p-4 rounded-lg shadow-xl border border-slate-200 w-80 space-y-3 transition-all duration-300 ${
            showChat
              ? "opacity-100 translate-y-0"
              : "opacity-0 translate-y-4 pointer-events-none"
          }" style="z-index: 100;">
          <div class="flex justify-between items-center">
            <h4 class="font-bold text-slate-800">Support Chat</h4>
            <button onclick="toggleChat(false)" class="text-slate-400 hover:text-slate-600">
              ${getIconHtml("X", 20)}
            </button>
          </div>
          <p class="text-sm text-slate-600">
            This is a simulated chat widget. On a real site, this would connect you with a live support agent.
          </p>
          <button class="w-full bg-indigo-500 text-white text-sm px-4 py-2 rounded-lg font-semibold hover:bg-indigo-600">
            Start Chat (Demo)
          </button>
        </div>
        <button
          onclick="toggleChat()"
          class="fixed bottom-4 right-4 sm:right-6 bg-indigo-500 text-white p-4 rounded-full shadow-lg hover:bg-indigo-600 transition-all duration-300 transform hover:scale-110"
          aria-label="Open support chat"
          style="z-index: 101;">
          ${getIconHtml(showChat ? "X" : "MessageCircle", 24)}
        </button>
      </div>
    `;

  container.innerHTML = mainContent;
  if (window.lucide) lucide.createIcons();
}

// ==============================
// Expose for HTML inline handlers
// ==============================
window.navigateTo = navigateTo;
window.setSelectedCategory = setSelectedCategory;
window.handleCreateCampaign = handleCreateCampaign;
window.handleImageChange = handleImageChange;
window.removeImage = removeImage;
window.handleGenerateStory = handleGenerateStory;
window.handleDonate = handleDonate;
window.handleGenerateTidbits = handleGenerateTidbits;
window.copyToClipboard = copyToClipboard;
window.handleSearch = handleSearch;
window.toggleTheme = toggleTheme;
window.toggleChat = toggleChat;
window.openQRPopup = openQRPopup;
window.closeQRPopup = closeQRPopup;
window.simulatePayment = simulatePayment;
window.verifyLogin = verifyLogin;
window.logoutUser = logoutUser;

// ==============================
// Start app
// ==============================
window.addEventListener("load", initApp);
