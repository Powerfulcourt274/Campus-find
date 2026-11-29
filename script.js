/*
 * CampusFind — plain HTML, CSS and JavaScript with Supabase Cloud support.
 * Public browser keys only. SMTP credentials and Google client secrets belong
 * in the Supabase dashboard, never in this file.
 */

const STORAGE_KEY = "campusFindReports";
const config = window.CAMPUSFIND_CONFIG || {};
const isCloudConfigured = Boolean(
  window.supabase?.createClient &&
  config.supabaseUrl && !config.supabaseUrl.includes("YOUR_PROJECT_ID") &&
  config.supabaseAnonKey && !config.supabaseAnonKey.includes("YOUR_SUPABASE")
);

let supabaseClient = null;
if (isCloudConfigured) {
  try {
    supabaseClient = window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey);
  } catch (error) {
    console.error("Supabase client could not be initialized:", error);
  }
}
const cloudReady = Boolean(supabaseClient);
const requiredEmailDomain = (config.requiredEmailDomain || "gmail.com").toLowerCase().replace(/^@/, "");
const bucketName = config.storageBucket || "report-photos";
const categories = ["Electronics", "Personal Belongings", "Academic Items", "University Property", "Other Items"];

const PHOTO = {
  earbuds: "https://images.unsplash.com/photo-1636462061046-33ffdc7a0993?auto=format&fit=crop&w=1000&q=82",
  bottle: "https://images.unsplash.com/photo-1750327085962-c9705d9d05c4?auto=format&fit=crop&w=1000&q=82",
  notebook: "https://images.unsplash.com/photo-1642086545852-613c68d14e81?auto=format&fit=crop&w=1000&q=82",
  wallet: "https://images.unsplash.com/photo-1663472885403-52056145f4a7?auto=format&fit=crop&w=1000&q=82",
  keys: "https://images.unsplash.com/photo-1643804926339-e94f0a655185?auto=format&fit=crop&w=1000&q=82",
  phone: "https://images.unsplash.com/photo-1635398235411-2c41ca32ffbc?auto=format&fit=crop&w=1000&q=82",
  calculator: "https://images.unsplash.com/photo-1746221331496-a87689fc8eb9?auto=format&fit=crop&w=1000&q=82",
  backpack: "https://images.unsplash.com/photo-1526736068954-3d647ef94973?auto=format&fit=crop&w=1000&q=82"
};

function daysAgo(amount) {
  const date = new Date();
  date.setDate(date.getDate() - amount);
  return date.toISOString().slice(0, 10);
}

function addCreatedAt(report) {
  return { ...report, createdAt: report.createdAt || `${report.date}T12:00:00` };
}

// These are clearly labelled sample records. The item photos are real photographs,
// but the reports and locations below are illustrative, not actual campus reports.
const sampleReports = [
  {
    id: "demo-1", type: "Lost", itemName: "Wireless earbuds case", category: "Electronics",
    description: "A black charging case with a small mark near the hinge. Last seen after a study session.",
    location: "Central Library", date: daysAgo(1), studentName: "Sample listing", photo: PHOTO.earbuds, isDemo: true
  },
  {
    id: "demo-2", type: "Found", itemName: "Reusable water bottle", category: "Other Items",
    description: "A blue reusable bottle was found beside the study tables. Please check the colour and lid before collecting it.",
    location: "Academic Block", date: daysAgo(0), studentName: "Sample listing", photo: PHOTO.bottle, isDemo: true
  },
  {
    id: "demo-3", type: "Lost", itemName: "Engineering notebook", category: "Academic Items",
    description: "A spiral notebook containing lecture notes. The cover is plain and the pages have handwritten class work.",
    location: "Block A · Room 204", date: daysAgo(2), studentName: "Sample listing", photo: PHOTO.notebook, isDemo: true
  },
  {
    id: "demo-4", type: "Found", itemName: "Brown leather wallet", category: "Personal Belongings",
    description: "A brown leather wallet was handed in after being found near the library entrance.",
    location: "Library entrance", date: daysAgo(3), studentName: "Sample listing", photo: PHOTO.wallet, isDemo: true
  },
  {
    id: "demo-5", type: "Lost", itemName: "Silver key set", category: "Personal Belongings",
    description: "A small set of silver keys on a plain ring. One key has a black plastic head.",
    location: "Sports Complex", date: daysAgo(1), studentName: "Sample listing", photo: PHOTO.keys, isDemo: true
  },
  {
    id: "demo-6", type: "Found", itemName: "Black smartphone", category: "Electronics",
    description: "A black smartphone was found on a desk. The owner should identify the case and lock-screen details.",
    location: "Cafeteria", date: daysAgo(4), studentName: "Sample listing", photo: PHOTO.phone, isDemo: true
  },
  {
    id: "demo-7", type: "Lost", itemName: "Scientific calculator", category: "Academic Items",
    description: "A black scientific calculator with a few scuffs on the back cover.",
    location: "Engineering Block", date: daysAgo(5), studentName: "Sample listing", photo: PHOTO.calculator, isDemo: true
  },
  {
    id: "demo-8", type: "Found", itemName: "Pink campus backpack", category: "Personal Belongings",
    description: "A black backpack was left on a classroom chair after the afternoon lectures.",
    location: "Lecture Hall 2", date: daysAgo(6), studentName: "Sample listing", photo: PHOTO.backpack, isDemo: true
  }
].map(addCreatedAt);

function loadLocalReports() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return [...sampleReports];
    const parsed = JSON.parse(stored);
    return Array.isArray(parsed) ? [...parsed, ...sampleReports] : [...sampleReports];
  } catch (error) {
    console.warn("Local storage could not be read; showing sample records only.", error);
    return [...sampleReports];
  }
}

let reports = cloudReady ? [...sampleReports] : loadLocalReports();
let currentSession = null;
let activeCategory = "All";
let selectedPhoto = "";
let aiSuggestion = null;
let aiSuggestionApplied = false;
let aiRequestId = 0;
let editingReport = null;
let pendingReportType = null;
let pendingOtpEmail = "";
let pendingOtpFullName = "";
let pendingOtpMode = "signin";
let pendingSignupEmail = "";
let authMode = "signin";
let authMethod = "password";
let toastTimer;

const $ = id => document.getElementById(id);
const elements = {
  itemsGrid: $("itemsGrid"), itemCount: $("itemCount"), emptyState: $("emptyState"),
  browseSearch: $("browseSearch"), heroSearch: $("heroSearch"), statusFilter: $("statusFilter"),
  sortFilter: $("sortFilter"), categoryFilters: $("categoryFilters"), reportModal: $("reportModal"),
  detailsModal: $("detailsModal"), reportForm: $("reportForm"), reportTitle: $("reportTitle"),
  reportSubtitle: $("reportSubtitle"), reportModalHeader: $("reportModalHeader"), reportType: $("reportType"),
  placeLabel: $("placeLabel"), dateLabel: $("dateLabel"), itemDate: $("itemDate"), itemPhoto: $("itemPhoto"),
  photoPreview: $("photoPreview"), photoPreviewWrap: $("photoPreviewWrap"), uploadTitle: $("uploadTitle"),
  detailsContent: $("detailsContent"), toast: $("toast"), authModal: $("authModal"),
  mainNav: $("mainNav"), menuToggle: $("menuToggle")
};

const auth = {
  action: $("authActionBtn"), configNote: $("authConfigNote"), title: $("authTitle"),
  passwordForm: $("passwordAuthForm"), otpRequestForm: $("otpRequestForm"), otpVerifyForm: $("otpVerifyForm"),
  passwordSubmit: $("passwordAuthSubmit"), sendOtp: $("sendOtpButton"), verifyOtp: $("verifyOtpButton"),
  google: $("googleAuthButton"), nameWrap: $("authNameWrap"), otpNameWrap: $("otpNameWrap"),
  modeSwitch: document.querySelector(".auth-mode-switch"), methodSwitch: document.querySelector(".auth-method-switch"),
  divider: document.querySelector(".auth-divider")
};

function escapeHTML(value = "") {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[character]);
}

function formatDate(value) {
  if (!value) return "Date not provided";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatRelativeDate(value) {
  if (!value) return "Recently";
  const target = new Date(`${value}T12:00:00`);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  target.setHours(0, 0, 0, 0);
  const days = Math.round((today - target) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  if (days > 1 && days < 7) return `${days} days ago`;
  return formatDate(value);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove("show"), 3600);
}

function openModal(modal) {
  modal.hidden = false;
  document.body.classList.add("modal-open");
}

function closeModal(modal) {
  modal.hidden = true;
  if ([elements.reportModal, elements.detailsModal, elements.authModal].every(item => item.hidden)) {
    document.body.classList.remove("modal-open");
  }
}

function renderReports() {
  const query = elements.browseSearch.value.trim().toLowerCase();
  const status = elements.statusFilter.value;
  const sort = elements.sortFilter.value;
  const visible = reports.filter(report => {
    const text = [report.itemName, report.category, report.location, report.description, report.type].filter(Boolean).join(" ").toLowerCase();
    return text.includes(query) && (activeCategory === "All" || report.category === activeCategory) && (status === "All" || report.type === status);
  });
  visible.sort((a, b) => sort === "newest"
    ? new Date(b.createdAt || b.date) - new Date(a.createdAt || a.date)
    : new Date(a.createdAt || a.date) - new Date(b.createdAt || b.date));

  elements.itemCount.textContent = visible.length;
  elements.itemsGrid.innerHTML = visible.map(createReportCard).join("");
  elements.emptyState.hidden = visible.length > 0;
  elements.itemsGrid.hidden = visible.length === 0;
  elements.categoryFilters.querySelectorAll("[data-filter]").forEach(button => {
    button.classList.toggle("selected", button.dataset.filter === activeCategory);
  });
}

function createReportCard(report) {
  const status = report.type === "Found" ? "status-found" : "status-lost";
  const image = report.photo
    ? `<img src="${escapeHTML(report.photo)}" alt="Photograph of ${escapeHTML(report.itemName)}" loading="lazy" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'photo-unavailable',textContent:'Photo unavailable'}));">`
    : `<div class="photo-unavailable">Photo not supplied</div>`;
  const label = report.isDemo ? "SAMPLE" : (report.userId && currentSession?.user?.id === report.userId ? "YOUR REPORT" : "CAMPUS REPORT");
  return `
    <article class="item-card">
      <div class="item-visual">${image}<span class="status-badge ${status}">${escapeHTML(report.type)}</span><span class="demo-badge">${label}</span></div>
      <div class="item-info">
        <span class="item-category">${escapeHTML(report.category)}</span>
        <h3 title="${escapeHTML(report.itemName)}">${escapeHTML(report.itemName)}</h3>
        <div class="item-meta"><span><b class="meta-icon">⌖</b>${escapeHTML(report.location)}</span><span><b class="meta-icon">◷</b>${escapeHTML(formatRelativeDate(report.date))}</span></div>
        <div class="item-card-footer"><span class="reporter-mini">${report.isDemo ? "Illustrative example" : `By ${escapeHTML(report.studentName || "Campus member")}`}</span><button class="details-link" data-details="${escapeHTML(report.id)}">View details <span>→</span></button></div>
      </div>
    </article>`;
}

function setCategory(category) {
  activeCategory = category;
  renderReports();
}

function imagePreviewMarkup(report) {
  return report.photo
    ? `<img src="${escapeHTML(report.photo)}" alt="Photograph of ${escapeHTML(report.itemName)}" onerror="this.replaceWith(Object.assign(document.createElement('div'),{className:'photo-unavailable',textContent:'Photo unavailable'}));">`
    : `<div class="photo-unavailable">No photograph added</div>`;
}

async function openDetails(id) {
  const report = reports.find(item => String(item.id) === String(id));
  if (!report) return;
  let contact = "";

  if (report.isDemo) {
    contact = `<div class="details-contact sample-contact"><h3>Sample listing</h3><p>This is an illustrative example using a real item photograph. It is not an actual report, and no contact information is attached.</p></div>`;
  } else if (cloudReady) {
    if (!currentSession) {
      contact = `<div class="details-contact"><h3>Reporter contact</h3><p>Sign in with your Gmail account to view the contact details attached to this report.</p><button class="button button-soft" type="button" id="detailsSignIn">Sign in to continue</button></div>`;
    } else {
      const { data, error } = await supabaseClient.from("report_contacts").select("full_name,email,phone").eq("report_id", report.id).maybeSingle();
      if (!error && data) {
        const phone = data.phone ? `<p>Phone: <a href="tel:${escapeHTML(data.phone)}">${escapeHTML(data.phone)}</a></p>` : "";
        contact = `<div class="details-contact"><h3>Reporter contact</h3><p>Name: <strong>${escapeHTML(data.full_name || report.studentName || "Campus member")}</strong></p><p>Email: <a href="mailto:${escapeHTML(data.email)}">${escapeHTML(data.email)}</a></p>${phone}<p class="contact-note">Confirm the item's identifying details before arranging a handover.</p></div>`;
      } else {
        contact = `<div class="details-contact"><h3>Reporter contact</h3><p>Contact details are not available for this listing.</p></div>`;
      }
    }
  } else {
    contact = `<div class="details-contact"><h3>Demo mode</h3><p>Local reports are saved in this browser only. Connect Supabase to share reports with other users.</p></div>`;
  }

  const ownReport = Boolean(cloudReady && currentSession && report.userId === currentSession.user.id && !report.isDemo);
  const localReport = Boolean(!cloudReady && !report.isDemo);
  const manage = ownReport || localReport
    ? `<div class="details-actions"><button type="button" class="button button-soft" id="editReportButton">Edit report</button><button type="button" class="button button-danger" id="deleteReportButton">Delete report</button></div>`
    : "";

  const status = report.type === "Found" ? "status-found" : "status-lost";
  elements.detailsContent.innerHTML = `
    <div class="details-visual">${imagePreviewMarkup(report)}</div>
    <div class="details-topline"><span class="item-category">${escapeHTML(report.category)}</span><span class="status-badge ${status}">${escapeHTML(report.type)}</span>${report.isDemo ? '<span class="demo-badge">Sample</span>' : ""}</div>
    <h2 id="detailsTitle">${escapeHTML(report.itemName)}</h2>
    <p class="details-description">${escapeHTML(report.description || "No description provided.")}</p>
    <div class="details-facts">
      <div class="details-fact"><small>${report.type === "Lost" ? "Last seen at" : "Found at"}</small><strong>${escapeHTML(report.location)}</strong></div>
      <div class="details-fact"><small>${report.type === "Lost" ? "Date lost" : "Date found"}</small><strong>${escapeHTML(formatDate(report.date))}</strong></div>
      <div class="details-fact"><small>Reported by</small><strong>${escapeHTML(report.isDemo ? "Sample listing" : report.studentName || "Campus member")}</strong></div>
      <div class="details-fact"><small>Listing</small><strong>${report.isDemo ? "Illustrative sample" : "Community report"}</strong></div>
    </div>
    ${contact}${manage}`;

  const signInButton = $("detailsSignIn");
  if (signInButton) signInButton.addEventListener("click", () => { closeModal(elements.detailsModal); openAuthModal(); });
  const editButton = $("editReportButton");
  if (editButton) editButton.addEventListener("click", async () => { closeModal(elements.detailsModal); await openReportForm(report.type, report); });
  const deleteButton = $("deleteReportButton");
  if (deleteButton) deleteButton.addEventListener("click", () => deleteReport(report));
  openModal(elements.detailsModal);
}

function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("The photo could not be read."));
    reader.onload = () => {
      const image = new Image();
      image.onerror = () => reject(new Error("Please choose a valid image file."));
      image.onload = () => {
        const maxSide = 1200;
        const ratio = Math.min(1, maxSide / Math.max(image.width, image.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(image.width * ratio));
        canvas.height = Math.max(1, Math.round(image.height * ratio));
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.82));
      };
      image.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function resetAiRecognition() {
  aiRequestId += 1;
  aiSuggestion = null;
  aiSuggestionApplied = false;
  const panel = $("aiReviewPanel");
  if (!panel) return;
  panel.hidden = true;
  $("aiReviewContent").hidden = true;
  $("aiConfirmWrap").hidden = true;
  $("aiConfirmCheck").checked = false;
  $("aiAnalyzeAgain").hidden = true;
  $("aiStatusText").textContent = "Choose a photo to receive an item suggestion.";
  $("aiStatusPill").textContent = "Gemini AI";
  $("aiStatusPill").className = "ai-review-pill";
  $("aiConfidenceBar").style.width = "0%";
}

async function analyzeItemPhoto(file) {
  const panel = $("aiReviewPanel");
  if (!panel || !file) return;
  const requestId = ++aiRequestId;
  aiSuggestion = null;
  aiSuggestionApplied = false;
  $("aiConfirmWrap").hidden = true;
  $("aiConfirmCheck").checked = false;
  $("aiReviewContent").hidden = true;
  $("aiStatusText").textContent = "Analysing the photograph…";
  $("aiStatusPill").textContent = "Analysing";
  $("aiStatusPill").className = "ai-review-pill is-loading";
  $("aiAnalyzeAgain").hidden = true;
  panel.hidden = false;

  try {
    if (!cloudReady) {
      throw new Error("Connect CampusFind to Supabase before using photo recognition.");
    }
    if (!currentSession) {
      throw new Error("Sign in with a verified Gmail account before using photo recognition.");
    }

    // compressPhoto() already creates a small JPEG data URL in the browser.
    // The Gemini key stays in Supabase Edge Function Secrets, never in this file.
    const image = selectedPhoto || await compressPhoto(file);
    const { data: result, error } = await supabaseClient.functions.invoke("recognize-item", {
      body: { image }
    });
    if (error) {
      let message = error.message || "Photo analysis could not be completed.";
      try {
        const detail = await error.context?.json?.();
        message = detail?.error || detail?.message || message;
      } catch (_) { /* retain the SDK error message */ }
      throw new Error(message);
    }
    if (!result) throw new Error("The AI function returned an empty response.");
    if (requestId !== aiRequestId) return;

    aiSuggestion = result;
    $("aiSuggestedName").textContent = result.item_name || "No reliable item name";
    $("aiSuggestedCategory").textContent = result.suggested_category || "Choose a category manually";
    $("aiSuggestedDescription").textContent = result.suggested_description || "No description could be suggested from this photo.";
    const score = Math.round((Number(result.confidence) || 0) * 100);
    $("aiConfidenceValue").textContent = `${score}%`;
    $("aiConfidenceBar").style.width = `${score}%`;
    $("aiReasoning").textContent = result.reasoning || "Please inspect the photograph and complete the details manually.";
    $("aiConfidenceLabel").textContent = result.cached ? "Evidence score · cached result" : "Evidence score · not an accuracy guarantee";
    $("aiReviewContent").hidden = false;
    $("aiStatusText").textContent = result.suggested_category
      ? "A possible match is ready. Review it before applying."
      : "The photo is not clear enough for a confident category. Choose one yourself.";
    $("aiStatusPill").textContent = result.suggested_category ? "Review suggestion" : "Manual review";
    $("aiStatusPill").className = `ai-review-pill ${result.suggested_category ? "is-ready" : "is-review"}`;
    $("aiAnalyzeAgain").hidden = false;
  } catch (error) {
    if (requestId !== aiRequestId) return;
    const friendlyMessage = error.message || "AI recognition is unavailable.";
    $("aiStatusText").textContent = friendlyMessage;
    $("aiStatusPill").textContent = "Unavailable";
    $("aiStatusPill").className = "ai-review-pill is-review";
    $("aiAnalyzeAgain").hidden = false;
    showToast(`${friendlyMessage} You can still complete the form manually.`);
  }
}

$("applyAiSuggestion").addEventListener("click", () => {
  if (!aiSuggestion) return;
  const itemName = String(aiSuggestion.item_name || "").trim();
  const category = String(aiSuggestion.suggested_category || "").trim();
  const description = String(aiSuggestion.suggested_description || "").trim();
  if (!itemName && !category && !description) {
    showToast("The photo did not provide a usable suggestion. Enter the details manually.");
    return;
  }
  if (itemName) $("itemName").value = itemName;
  if (category && categories.includes(category)) $("reportCategory").value = category;
  if (description && !$("itemDescription").value.trim()) $("itemDescription").value = description;
  aiSuggestionApplied = true;
  $("aiConfirmWrap").hidden = false;
  $("aiConfirmCheck").checked = false;
  showToast("Suggestions added. Review the fields and confirm them before submitting.");
});

$("aiAnalyzeAgain").addEventListener("click", () => {
  const file = elements.itemPhoto.files[0];
  if (!file) return showToast("Choose a new photo before analysing again.");
  analyzeItemPhoto(file);
});

function saveLocalReports() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(reports.filter(report => !report.isDemo)));
    return true;
  } catch (error) {
    console.error("Local report storage failed:", error);
    return false;
  }
}

function categoryEmoji(category) {
  return ({ Electronics: "🎧", "Personal Belongings": "🔑", "Academic Items": "📚", "University Property": "🪪", "Other Items": "📦" })[category] || "📦";
}

async function openReportForm(type, reportToEdit = null) {
  if (cloudReady && !currentSession) {
    pendingReportType = type;
    openAuthModal();
    showToast("Sign in with your Gmail account before reporting an item.");
    return;
  }

  editingReport = reportToEdit;
  elements.reportForm.reset();
  selectedPhoto = "";
  resetAiRecognition();
  elements.photoPreview.src = "";
  elements.photoPreviewWrap.hidden = true;
  elements.uploadTitle.textContent = "Choose an item photo";
  elements.reportType.value = type;
  const isLost = type === "Lost";
  elements.reportTitle.textContent = reportToEdit ? "Update report" : `Report ${type.toLowerCase()} item`;
  elements.reportSubtitle.textContent = reportToEdit
    ? "Keep the details accurate so the right person can recognise the item."
    : isLost ? "Share a few details so the campus community can help you find it." : "Your report might help someone get a belonging back.";
  elements.reportModalHeader.classList.toggle("found", !isLost);
  elements.placeLabel.innerHTML = `${isLost ? "Where was it lost?" : "Where was it found?"} <b>*</b>`;
  elements.dateLabel.innerHTML = `${isLost ? "Date lost" : "Date found"} <b>*</b>`;
  elements.itemDate.max = daysAgo(0);
  elements.itemDate.value = daysAgo(0);

  if (currentSession) {
    const meta = currentSession.user.user_metadata || {};
    $("studentName").value = meta.full_name || meta.name || currentSession.user.email?.split("@")[0] || "";
    $("studentEmail").value = currentSession.user.email || "";
    $("studentEmail").readOnly = true;
  } else {
    $("studentEmail").readOnly = false;
  }

  if (reportToEdit) {
    $("itemName").value = reportToEdit.itemName || "";
    $("reportCategory").value = reportToEdit.category || "";
    $("itemLocation").value = reportToEdit.location || "";
    $("itemDate").value = reportToEdit.date || daysAgo(0);
    $("itemDescription").value = reportToEdit.description || "";
    $("studentName").value = reportToEdit.studentName || $("studentName").value;
    if (!cloudReady) {
      $("studentEmail").value = reportToEdit.email || "";
      $("studentPhone").value = reportToEdit.phone || "";
    } else {
      const { data } = await supabaseClient.from("report_contacts").select("full_name,email,phone").eq("report_id", reportToEdit.id).maybeSingle();
      if (data) {
        $("studentName").value = data.full_name || $("studentName").value;
        $("studentEmail").value = data.email || $("studentEmail").value;
        $("studentPhone").value = data.phone || "";
      }
    }
    if (reportToEdit.photo) {
      selectedPhoto = reportToEdit.photo;
      elements.photoPreview.src = reportToEdit.photo;
      elements.photoPreviewWrap.hidden = false;
      elements.uploadTitle.textContent = "Current photograph (choose another to replace)";
    }
  }

  $("studentEmail").readOnly = Boolean(currentSession && cloudReady);
  $("submitReport").innerHTML = reportToEdit ? "Save changes <span>→</span>" : "Submit report <span>→</span>";
  document.querySelector(".privacy-note").innerHTML = cloudReady
    ? "<span>ⓘ</span> Item details and photos are public. Reporter contact details are stored separately and shown only to signed-in Gmail users. Photo recognition sends the resized image to Gemini through a protected Supabase function."
    : "<span>ⓘ</span> Demo mode: reports you submit are saved in this browser only. The sample listings are examples, not actual campus reports.";
  openModal(elements.reportModal);
  setTimeout(() => $("itemName").focus(), 80);
  elements.mainNav.classList.remove("open");
  elements.menuToggle.setAttribute("aria-expanded", "false");
}

async function uploadReportPhoto(file) {
  const dataUrl = await compressPhoto(file);
  const blob = await (await fetch(dataUrl)).blob();
  const uniqueId = window.crypto?.randomUUID ? window.crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const path = `${currentSession.user.id}/${uniqueId}.jpg`;
  const { data, error } = await supabaseClient.storage.from(bucketName).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  return data.path;
}

async function submitReport(event) {
  event.preventDefault();
  const button = $("submitReport");
  const formData = Object.fromEntries(new FormData(elements.reportForm).entries());
  const file = elements.itemPhoto.files[0];
  if (file && file.size > 5 * 1024 * 1024) return showToast("Please choose an image smaller than 5 MB.");
  if (cloudReady && !currentSession) {
    closeModal(elements.reportModal);
    pendingReportType = formData.type;
    openAuthModal();
    return showToast("Your session has expired. Sign in again to publish this report.");
  }
  if (formData.email && !validateCampusEmail(formData.email)) return showToast(`Use an @${requiredEmailDomain} address.`);
  if (aiSuggestionApplied && !$("aiConfirmCheck").checked) {
    $("aiConfirmCheck").focus();
    return showToast("Please confirm that you reviewed the AI suggestions before submitting.");
  }

  button.disabled = true;
  button.textContent = editingReport ? "Saving changes…" : (cloudReady ? "Publishing report…" : "Saving report…");
  try {
    if (cloudReady) {
      let photoPath = editingReport?.photoPath || null;
      let oldPhotoPath = editingReport?.photoPath || null;
      if (file) photoPath = await uploadReportPhoto(file);
      else if (editingReport && !selectedPhoto) photoPath = null;

      const payload = {
        type: formData.type,
        item_name: formData.itemName.trim(),
        category: formData.category,
        description: formData.description.trim(),
        location: formData.location.trim(),
        item_date: formData.date,
        photo_path: photoPath,
        reporter_name: "Campus member"
      };

      if (editingReport) {
        const { error } = await supabaseClient.from("reports").update(payload).eq("id", editingReport.id).eq("user_id", currentSession.user.id);
        if (error) throw error;
        const contactPayload = {
          report_id: editingReport.id,
          user_id: currentSession.user.id,
          full_name: formData.studentName.trim(),
          email: formData.email.trim(),
          phone: formData.phone.trim() || null
        };
        const { error: contactError } = await supabaseClient.from("report_contacts").upsert(contactPayload, { onConflict: "report_id" });
        if (contactError) throw contactError;
        if (file && oldPhotoPath) await supabaseClient.storage.from(bucketName).remove([oldPhotoPath]);
        if (!file && oldPhotoPath && !photoPath) await supabaseClient.storage.from(bucketName).remove([oldPhotoPath]);
        showToast("Your report has been updated.");
      } else {
        const { data: inserted, error } = await supabaseClient.from("reports").insert({
          ...payload, user_id: currentSession.user.id
        }).select().single();
        if (error) {
          if (file && photoPath) await supabaseClient.storage.from(bucketName).remove([photoPath]);
          throw error;
        }
        const { error: contactError } = await supabaseClient.from("report_contacts").insert({
          report_id: inserted.id, user_id: currentSession.user.id,
          full_name: formData.studentName.trim(), email: formData.email.trim(), phone: formData.phone.trim() || null
        });
        if (contactError) {
          await supabaseClient.from("reports").delete().eq("id", inserted.id);
          if (photoPath) await supabaseClient.storage.from(bucketName).remove([photoPath]);
          throw contactError;
        }
        showToast(`${formData.type} report published to the campus board.`);
      }
      await loadCloudReports();
    } else {
      const photo = file ? await compressPhoto(file) : (selectedPhoto || "");
      const record = {
        id: editingReport?.id || `local-${Date.now()}`,
        type: formData.type, itemName: formData.itemName.trim(), category: formData.category,
        description: formData.description.trim(), location: formData.location.trim(), date: formData.date,
        studentName: formData.studentName.trim(), email: formData.email.trim(), phone: formData.phone.trim(),
        photo, emoji: categoryEmoji(formData.category), createdAt: editingReport?.createdAt || new Date().toISOString(), isDemo: false
      };
      if (editingReport) reports = reports.map(item => item.id === editingReport.id ? record : item);
      else reports.unshift(record);
      if (!saveLocalReports()) throw new Error("Browser storage is full. Try removing the photograph and submitting again.");
      showToast(editingReport ? "Your local report has been updated." : "Report saved in this browser only.");
    }

    editingReport = null;
    resetReportForm();
    closeModal(elements.reportModal);
    elements.browseSearch.value = "";
    elements.heroSearch.value = "";
    elements.statusFilter.value = "All";
    elements.sortFilter.value = "newest";
    activeCategory = "All";
    renderReports();
    document.getElementById("browse").scrollIntoView({ behavior: "smooth" });
  } catch (error) {
    console.error(error);
    showToast(error.message || "The report could not be saved.");
  } finally {
    button.disabled = false;
    button.innerHTML = editingReport ? "Save changes <span>→</span>" : "Submit report <span>→</span>";
  }
}

function resetReportForm() {
  elements.reportForm.reset();
  resetAiRecognition();
  selectedPhoto = "";
  elements.itemPhoto.value = "";
  elements.photoPreview.src = "";
  elements.photoPreviewWrap.hidden = true;
  elements.uploadTitle.textContent = "Choose an item photo";
  editingReport = null;
  $("submitReport").innerHTML = "Submit report <span>→</span>";
}

async function deleteReport(report) {
  if (!window.confirm(`Delete the report “${report.itemName}”? This cannot be undone.`)) return;
  try {
    if (cloudReady && !report.isDemo) {
      const { error } = await supabaseClient.from("reports").delete().eq("id", report.id).eq("user_id", currentSession.user.id);
      if (error) throw error;
      if (report.photoPath) await supabaseClient.storage.from(bucketName).remove([report.photoPath]);
      await loadCloudReports();
    } else {
      reports = reports.filter(item => item.id !== report.id);
      if (!saveLocalReports()) throw new Error("Could not update browser storage.");
      renderReports();
    }
    closeModal(elements.detailsModal);
    showToast("Report deleted.");
  } catch (error) {
    console.error(error);
    showToast(error.message || "The report could not be deleted.");
  }
}

function validateCampusEmail(email) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!requiredEmailDomain) return true;
  return /^[^\s@]+@[^\s@]+$/.test(normalized) && normalized.endsWith(`@${requiredEmailDomain}`);
}

function updateAuthUI() {
  if (!auth.action) return;
  if (currentSession) {
    const name = currentSession.user.user_metadata?.full_name || currentSession.user.user_metadata?.name || currentSession.user.email?.split("@")[0] || "Account";
    auth.action.textContent = `Sign out · ${name.split(" ")[0]}`;
    auth.action.setAttribute("aria-label", `Sign out ${name}`);
  } else {
    auth.action.textContent = "Sign in / Sign up";
    auth.action.setAttribute("aria-label", "Sign in or create account");
  }
  const reportButton = $("navReportBtn");
  if (reportButton) reportButton.textContent = currentSession || !cloudReady ? "Report an item ↗" : "Sign in to report ↗";
}

function setAuthMode(mode) {
  authMode = mode;
  const pendingNote = $("signupPendingNote");
  if (pendingNote) pendingNote.hidden = true;
  auth.title.textContent = mode === "signup" ? "Create your CampusFind account" : "Welcome to CampusFind";
  document.querySelectorAll("[data-auth-mode]").forEach(button => {
    const active = button.dataset.authMode === mode;
    button.classList.toggle("active", active);
    button.setAttribute("aria-selected", String(active));
  });
  auth.nameWrap.hidden = mode !== "signup";
  auth.otpNameWrap.hidden = mode !== "signup";
  auth.passwordSubmit.innerHTML = `${mode === "signup" ? "Create account" : "Sign in"} <span>→</span>`;
  $("authPassword").autocomplete = mode === "signup" ? "new-password" : "current-password";
}

function setAuthMethod(method) {
  authMethod = method;
  document.querySelectorAll("[data-auth-method]").forEach(button => button.classList.toggle("active", button.dataset.authMethod === method));
  auth.passwordForm.hidden = method !== "password";
  auth.otpRequestForm.hidden = method !== "otp";
  auth.otpVerifyForm.hidden = true;
}

function openAuthModal() {
  const connected = cloudReady;
  const pendingNote = $("signupPendingNote");
  if (pendingNote) pendingNote.hidden = true;
  auth.configNote.hidden = connected;
  auth.passwordForm.hidden = !connected;
  auth.otpRequestForm.hidden = true;
  auth.otpVerifyForm.hidden = true;
  auth.google.disabled = !connected;
  auth.modeSwitch.hidden = !connected;
  auth.methodSwitch.hidden = !connected;
  auth.divider.hidden = !connected;
  auth.google.hidden = !connected;
  auth.title.textContent = connected ? "Welcome to CampusFind" : "Cloud sign-in is not connected";
  if (connected) {
    setAuthMode("signin");
    setAuthMethod("password");
  }
  if (pendingSignupEmail && pendingNote) {
    pendingNote.hidden = false;
    $("signupPendingText").textContent = `Verification is still pending for ${pendingSignupEmail}. Confirm the address before signing in or submitting reports.`;
  }
  openModal(elements.authModal);
}

async function loadCloudReports() {
  if (!cloudReady) return;
  const { data, error } = await supabaseClient.from("reports")
    .select("id,user_id,type,item_name,category,description,location,item_date,reporter_name,photo_path,created_at")
    .order("created_at", { ascending: false });
  if (error) {
    console.error("Could not load cloud reports:", error);
    showToast("Cloud listings could not load. Check the reports table and its read policy.");
    return;
  }
  const cloudReports = (data || []).map(row => {
    const photo = row.photo_path ? supabaseClient.storage.from(bucketName).getPublicUrl(row.photo_path).data.publicUrl : "";
    return {
      id: row.id, userId: row.user_id, type: row.type, itemName: row.item_name,
      category: row.category, description: row.description, location: row.location,
      date: row.item_date, studentName: row.reporter_name, photo, photoPath: row.photo_path,
      emoji: categoryEmoji(row.category), createdAt: row.created_at, isDemo: false
    };
  });
  reports = [...cloudReports, ...sampleReports];
  renderReports();
}

async function handleSession(session, notify = false) {
  const user = session?.user;
  if (user?.email && !validateCampusEmail(user.email)) {
    currentSession = null;
    updateAuthUI();
    await supabaseClient.auth.signOut();
    showToast(`Please use an @${requiredEmailDomain} address.`);
    return;
  }

  // Supabase should only create a usable session after email confirmation.
  // Reject sessions with no confirmation timestamp as a second client-side guard.
  // The project-level "Confirm email" setting must also remain enabled.
  if (user?.email && !(user.email_confirmed_at || user.confirmed_at)) {
    currentSession = null;
    updateAuthUI();
    await supabaseClient.auth.signOut();
    pendingSignupEmail = user.email;
    const pendingNote = $("signupPendingNote");
    if (pendingNote) {
      pendingNote.hidden = false;
      $("signupPendingText").textContent = `We sent a verification email to ${user.email}. This account is still pending. Confirm your email before signing in or submitting reports.`;
    }
    showToast("Your email is not verified yet. Check your inbox to activate the account.");
    await loadCloudReports();
    return;
  }

  if (user?.email) {
    pendingSignupEmail = "";
    const pendingNote = $("signupPendingNote");
    if (pendingNote) pendingNote.hidden = true;
  }
  const changed = currentSession?.user?.id !== user?.id;
  currentSession = session;
  updateAuthUI();
  if (changed) renderReports();
  if (session && changed) {
    closeModal(elements.authModal);
    if (notify) showToast(`Signed in as ${session.user.email}.`);
    await loadCloudReports();
    if (pendingReportType) {
      const type = pendingReportType;
      pendingReportType = null;
      await openReportForm(type);
    }
  } else if (!session && changed) {
    await loadCloudReports();
  }
}

// Auth callbacks are registered once. The callback is deferred so follow-up
// database calls do not run inside Supabase's auth event lock.
if (cloudReady) {
  supabaseClient.auth.onAuthStateChange((event, session) => {
    setTimeout(() => handleSession(session, event === "SIGNED_IN"), 0);
  });
  supabaseClient.auth.getSession().then(async ({ data, error }) => {
    if (error) console.warn("Could not restore session:", error);
    if (data?.session) handleSession(data.session, false);
    else {
      currentSession = null;
      updateAuthUI();
      await loadCloudReports();
    }
  });
  $("dataModeNote").innerHTML = "<span>i</span> Cloud mode is connected. Live reports load from Supabase; cards marked SAMPLE are illustrative examples.";
} else {
  $("dataModeNote").innerHTML = "<span>i</span> Preview mode: sample cards use real item photographs. Reports submitted here stay in this browser until Supabase is connected.";
}
updateAuthUI();

// Sign in / sign out button.
auth.action.addEventListener("click", async () => {
  if (currentSession && cloudReady) {
    const { error } = await supabaseClient.auth.signOut();
    if (error) showToast(error.message);
    else showToast("You have signed out.");
  } else openAuthModal();
});

document.querySelectorAll("[data-auth-mode]").forEach(button => button.addEventListener("click", () => {
  setAuthMode(button.dataset.authMode);
  setAuthMethod(authMethod);
}));
document.querySelectorAll("[data-auth-method]").forEach(button => button.addEventListener("click", () => setAuthMethod(button.dataset.authMethod)));

auth.passwordForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!cloudReady) return showToast("Add your Supabase URL and public key first.");
  const email = $("authEmail").value.trim().toLowerCase();
  const password = $("authPassword").value;
  const fullName = $("authFullName").value.trim();
  if (!validateCampusEmail(email)) return showToast(`Use an @${requiredEmailDomain} address.`);
  if (authMode === "signup" && !fullName) return showToast("Enter your full name.");
  auth.passwordSubmit.disabled = true;
  auth.passwordSubmit.textContent = authMode === "signup" ? "Creating account…" : "Signing in…";
  try {
    const result = authMode === "signup"
      ? await supabaseClient.auth.signUp({ email, password, options: { data: { full_name: fullName }, emailRedirectTo: window.location.href } })
      : await supabaseClient.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    if (authMode === "signup" && !result.data.session) {
      pendingSignupEmail = email;
      const pendingNote = $("signupPendingNote");
      if (pendingNote) {
        pendingNote.hidden = false;
        $("signupPendingText").textContent = `A verification email has been sent to ${email}. Supabase may show a pending user record, but it is not an active CampusFind session. Confirm the address before signing in or submitting reports.`;
      }
      showToast("Verification email sent. Your account remains pending until you confirm it.");
    } else if (result.data.session) {
      await handleSession(result.data.session, true);
    }
  } catch (error) {
    const message = String(error.message || "");
    if (/email not confirmed|email not verified/i.test(message)) {
      pendingSignupEmail = email;
      const pendingNote = $("signupPendingNote");
      if (pendingNote) {
        pendingNote.hidden = false;
        $("signupPendingText").textContent = `Your email ${email} has not been confirmed yet. Confirm it before signing in. You can request another confirmation email below.`;
      }
      showToast("Please confirm your email before signing in.");
    } else {
      showToast(error.message || "Authentication failed.");
    }
  } finally {
    auth.passwordSubmit.disabled = false;
    auth.passwordSubmit.innerHTML = `${authMode === "signup" ? "Create account" : "Sign in"} <span>→</span>`;
  }
});

const resendSignupButton = $("resendSignupConfirmation");
if (resendSignupButton) {
  resendSignupButton.addEventListener("click", async () => {
    if (!cloudReady || !pendingSignupEmail) return showToast("Create an account first.");
    resendSignupButton.disabled = true;
    resendSignupButton.textContent = "Sending…";
    try {
      const { error } = await supabaseClient.auth.resend({
        type: "signup",
        email: pendingSignupEmail,
        options: { emailRedirectTo: window.location.href }
      });
      if (error) throw error;
      showToast(`A new confirmation email was sent to ${pendingSignupEmail}.`);
    } catch (error) {
      showToast(error.message || "Could not resend the confirmation email.");
    } finally {
      resendSignupButton.disabled = false;
      resendSignupButton.textContent = "Resend confirmation email";
    }
  });
}

auth.otpRequestForm.addEventListener("submit", async event => {
  event.preventDefault();
  if (!cloudReady) return showToast("Add your Supabase URL and public key first.");
  const email = $("otpEmail").value.trim().toLowerCase();
  const fullName = $("otpFullName").value.trim();
  if (!validateCampusEmail(email)) return showToast(`Use an @${requiredEmailDomain} address.`);
  if (authMode === "signup" && !fullName) return showToast("Enter your full name.");
  pendingOtpEmail = email;
  pendingOtpFullName = fullName;
  pendingOtpMode = authMode;
  auth.sendOtp.disabled = true;
  auth.sendOtp.textContent = "Sending code…";
  try {
    const { error } = await supabaseClient.auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: pendingOtpMode === "signup",
        ...(pendingOtpMode === "signup" ? { data: { full_name: pendingOtpFullName } } : {}),
        emailRedirectTo: window.location.origin + window.location.pathname
      }
    });
    if (error) throw error;
    auth.otpRequestForm.hidden = true;
    auth.otpVerifyForm.hidden = false;
    $("otpSentNote").textContent = `Enter the six-digit code sent to ${email}. Your account stays pending until this code is verified.`;
    $("otpCode").focus();
    showToast("Verification code sent. Check your inbox.");
  } catch (error) {
    showToast(error.message || "Could not send the verification code.");
  } finally {
    auth.sendOtp.disabled = false;
    auth.sendOtp.innerHTML = "Send one-time code <span>→</span>";
  }
});

auth.otpVerifyForm.addEventListener("submit", async event => {
  event.preventDefault();
  const token = $("otpCode").value.trim();
  if (!/^\d{6}$/.test(token)) return showToast("Enter the six-digit code from your email.");
  auth.verifyOtp.disabled = true;
  auth.verifyOtp.textContent = "Verifying…";
  try {
    const { data, error } = await supabaseClient.auth.verifyOtp({ email: pendingOtpEmail, token, type: "email" });
    if (error) throw error;
    await handleSession(data.session, true);
  } catch (error) {
    showToast(error.message || "The code could not be verified.");
  } finally {
    auth.verifyOtp.disabled = false;
    auth.verifyOtp.innerHTML = "Verify and continue <span>→</span>";
  }
});

$("backToEmail").addEventListener("click", () => {
  auth.otpVerifyForm.hidden = true;
  auth.otpRequestForm.hidden = false;
  $("otpCode").value = "";
});
$("resendOtpButton").addEventListener("click", async () => {
  if (!cloudReady || !pendingOtpEmail) return showToast("Request a code first.");
  const button = $("resendOtpButton");
  button.disabled = true;
  button.textContent = "Sending…";
  try {
    const { error } = await supabaseClient.auth.signInWithOtp({
      email: pendingOtpEmail,
      options: {
        shouldCreateUser: pendingOtpMode === "signup",
        ...(pendingOtpMode === "signup" ? { data: { full_name: pendingOtpFullName } } : {})
      }
    });
    if (error) throw error;
    showToast("A new verification code has been sent.");
  } catch (error) {
    showToast(error.message || "Could not resend the code.");
  } finally {
    button.textContent = "Resend code";
    window.setTimeout(() => { button.disabled = false; }, 60000);
  }
});

auth.google.addEventListener("click", async () => {
  if (!cloudReady) return showToast("Connect Supabase first.");
  auth.google.disabled = true;
  auth.google.textContent = "Connecting to Google…";
  const { error } = await supabaseClient.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin + window.location.pathname, scopes: "openid email profile" }
  });
  if (error) {
    showToast(error.message || "Google sign-in could not start.");
    auth.google.disabled = false;
    auth.google.innerHTML = '<span class="google-g">G</span> Continue with Google';
  }
});

// Report submission and photo previews.
elements.reportForm.addEventListener("submit", submitReport);
elements.itemPhoto.addEventListener("change", async event => {
  const file = event.target.files[0];
  if (!file) return;
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
    showToast("Use a JPG, PNG or WEBP image."); event.target.value = ""; return;
  }
  if (file.size > 5 * 1024 * 1024) {
    showToast("Please choose an image smaller than 5 MB."); event.target.value = ""; return;
  }
  try {
    selectedPhoto = await compressPhoto(file);
    elements.photoPreview.src = selectedPhoto;
    elements.photoPreviewWrap.hidden = false;
    elements.uploadTitle.textContent = file.name;
    await analyzeItemPhoto(file);
  } catch (error) {
    showToast(error.message); event.target.value = "";
  }
});

$("removePhoto").addEventListener("click", () => {
  selectedPhoto = "";
  resetAiRecognition();
  elements.itemPhoto.value = "";
  elements.photoPreview.src = "";
  elements.photoPreviewWrap.hidden = true;
  elements.uploadTitle.textContent = "Choose an item photo";
});

// Main navigation and report buttons.
document.querySelectorAll("[data-report]").forEach(button => button.addEventListener("click", () => openReportForm(button.dataset.report)));
$("navReportBtn").addEventListener("click", () => openReportForm("Lost"));
elements.menuToggle.addEventListener("click", () => {
  const opened = elements.mainNav.classList.toggle("open");
  elements.menuToggle.setAttribute("aria-expanded", String(opened));
});
elements.mainNav.querySelectorAll("a").forEach(link => link.addEventListener("click", () => {
  elements.mainNav.classList.remove("open"); elements.menuToggle.setAttribute("aria-expanded", "false");
}));

// Search, category, status and sort controls.
function runSearch() {
  elements.browseSearch.value = elements.heroSearch.value;
  renderReports();
  document.getElementById("browse").scrollIntoView({ behavior: "smooth" });
}
elements.browseSearch.addEventListener("input", () => { elements.heroSearch.value = elements.browseSearch.value; renderReports(); });
elements.heroSearch.addEventListener("input", () => { elements.browseSearch.value = elements.heroSearch.value; renderReports(); });
$("heroSearchBtn").addEventListener("click", runSearch);
elements.heroSearch.addEventListener("keydown", event => { if (event.key === "Enter") runSearch(); });
$("clearSearch").addEventListener("click", () => { elements.heroSearch.value = ""; elements.browseSearch.value = ""; renderReports(); elements.browseSearch.focus(); });
elements.statusFilter.addEventListener("change", renderReports);
elements.sortFilter.addEventListener("change", renderReports);
elements.categoryFilters.addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (button) setCategory(button.dataset.filter);
});
document.querySelectorAll("[data-category]").forEach(button => button.addEventListener("click", () => {
  setCategory(button.dataset.category);
  document.getElementById("browse").scrollIntoView({ behavior: "smooth" });
}));
document.querySelectorAll("[data-query]").forEach(button => button.addEventListener("click", () => {
  elements.heroSearch.value = button.dataset.query; runSearch();
}));
elements.itemsGrid.addEventListener("click", event => {
  const button = event.target.closest("[data-details]");
  if (button) openDetails(button.dataset.details);
});
$("resetFilters").addEventListener("click", () => {
  activeCategory = "All"; elements.heroSearch.value = ""; elements.browseSearch.value = "";
  elements.statusFilter.value = "All"; elements.sortFilter.value = "newest"; renderReports();
});

// Modal close controls and escape key.
document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeModal($(button.dataset.close))));
[elements.reportModal, elements.detailsModal, elements.authModal].forEach(modal => modal.addEventListener("click", event => {
  if (event.target === modal) closeModal(modal);
}));
document.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    const open = [elements.authModal, elements.detailsModal, elements.reportModal].find(modal => !modal.hidden);
    if (open) closeModal(open);
  }
});

renderReports();
