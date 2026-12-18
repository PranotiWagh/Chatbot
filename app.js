const USE_MOCK_API = false;
const API_ENDPOINT = "http://localhost:8000/api/chat";
const STORAGE_KEY = "orbit-chat-state-v1";
const THEME_KEY = "orbit-theme";
const MAX_FILE_SIZE = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = new Set(["pdf", "txt", "csv", "png", "jpg", "jpeg"]);

const elements = {
  attachButton: document.getElementById("attachButton"),
  chatHistory: document.getElementById("chatHistory"),
  closeSidebar: document.getElementById("closeSidebar"),
  composer: document.getElementById("composer"),
  conversation: document.getElementById("conversation"),
  currentModelLabel: document.getElementById("currentModelLabel"),
  dropOverlay: document.getElementById("dropOverlay"),
  fileInput: document.getElementById("fileInput"),
  filePreviewStrip: document.getElementById("filePreviewStrip"),
  messageInput: document.getElementById("messageInput"),
  messages: document.getElementById("messages"),
  modelSelect: document.getElementById("modelSelect"),
  mobileBackdrop: document.getElementById("mobileBackdrop"),
  newChatButton: document.getElementById("newChatButton"),
  openSidebar: document.getElementById("openSidebar"),
  sendButton: document.getElementById("sendButton"),
  statusMessage: document.getElementById("statusMessage"),
  themeToggle: document.getElementById("themeToggle")
};

const state = {
  chats: loadChats(),
  activeChatId: null,
  stagedFiles: [],
  busy: false,
  statusTimer: null
};

function loadChats() {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(stored) ? stored.filter(isValidChat) : [];
  } catch (error) {
    console.error("Could not load saved chats:", error);
    return [];
  }
}

function isValidChat(chat) {
  return chat && typeof chat.id === "string" && Array.isArray(chat.messages);
}

function saveChats() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.chats));
  } catch (error) {
    console.error("Could not save chat history:", error);
    showStatus("Chat history could not be saved in this browser.");
  }
}

function createId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function getActiveChat() {
  return state.chats.find((chat) => chat.id === state.activeChatId) || null;
}

function startNewChat() {
  const chat = { id: createId(), title: "New chat", updatedAt: Date.now(), messages: [] };
  state.chats.unshift(chat);
  state.activeChatId = chat.id;
  state.stagedFiles = [];
  elements.messageInput.value = "";
  autoResizeInput();
  renderFilePreviews();
  renderConversation();
  renderChatHistory();
  saveChats();
  closeMobileSidebar();
  elements.messageInput.focus();
}

function openChat(chatId) {
  state.activeChatId = chatId;
  state.stagedFiles = [];
  renderFilePreviews();
  renderConversation();
  renderChatHistory();
  closeMobileSidebar();
}

function renderChatHistory() {
  elements.chatHistory.replaceChildren();
  const chats = [...state.chats].sort((a, b) => b.updatedAt - a.updatedAt);
  if (!chats.length) {
    const empty = document.createElement("div");
    empty.className = "empty-history";
    empty.textContent = "Your conversations will appear here.";
    elements.chatHistory.append(empty);
    return;
  }

  for (const chat of chats) {
    const button = document.createElement("button");
    button.className = `history-item${chat.id === state.activeChatId ? " active" : ""}`;
    button.type = "button";
    button.title = chat.title;
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.5-3A7.5 7.5 0 1 1 20 11.5Z"/></svg>';
    const title = document.createElement("span");
    title.className = "history-title";
    title.textContent = chat.title || "New chat";
    button.append(title);
    button.addEventListener("click", () => openChat(chat.id));
    elements.chatHistory.append(button);
  }
}

function renderConversation() {
  elements.messages.replaceChildren();
  const chat = getActiveChat();
  if (!chat || chat.messages.length === 0) {
    elements.messages.append(createWelcome());
    return;
  }

  for (const message of chat.messages) {
    elements.messages.append(createMessageElement(message));
  }
  scrollToLatest();
}

function createWelcome() {
  const welcome = document.createElement("div");
  welcome.className = "welcome";
  welcome.innerHTML = `
    <div class="welcome-mark" aria-hidden="true">✦</div>
    <h1>What can I help with?</h1>
    <p>A thoughtful assistant for ideas, questions, and the little things you want to get done.</p>
    <div class="suggestions">
      <button class="suggestion" type="button" data-prompt="Help me brainstorm ideas for a project."><strong>Brainstorm ideas</strong>Find a fresh angle for your next project</button>
      <button class="suggestion" type="button" data-prompt="Explain a tricky topic in a simple way."><strong>Explain something</strong>Make a tricky topic easy to understand</button>
      <button class="suggestion" type="button" data-prompt="Help me turn a rough thought into a clear draft."><strong>Write with me</strong>Turn a rough thought into a clear draft</button>
      <button class="suggestion" type="button" data-prompt="Help me understand the file I attach."><strong>Explore a file</strong>Summarize or ask about an attachment</button>
    </div>`;
  welcome.querySelectorAll(".suggestion").forEach((button) => {
    button.addEventListener("click", () => {
      elements.messageInput.value = button.dataset.prompt;
      elements.messageInput.focus();
      autoResizeInput();
      updateSendButton();
    });
  });
  return welcome;
}

function createMessageElement(message) {
  const wrapper = document.createElement("article");
  wrapper.className = `message ${message.role === "user" ? "user" : "ai"}`;
  const avatar = document.createElement("div");
  avatar.className = "message-avatar";
  avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = message.role === "user" ? "O" : "✦";

  const content = document.createElement("div");
  content.className = "message-content";
  if (message.role === "user") {
    const text = document.createElement("div");
    text.textContent = message.text || "";
    content.append(text);
  } else {
    content.innerHTML = renderMarkdown(message.text || "");
  }

  if (Array.isArray(message.files) && message.files.length) {
    const files = document.createElement("div");
    files.className = "message-files";
    for (const file of message.files) {
      const fileItem = document.createElement("span");
      fileItem.className = "message-file";
      const icon = document.createElement("span");
      icon.className = "message-file-icon";
      icon.textContent = fileIcon(file.name);
      const name = document.createElement("span");
      name.textContent = file.name;
      fileItem.append(icon, name);
      files.append(fileItem);
    }
    content.append(files);
  }

  wrapper.append(avatar, content);
  return wrapper;
}

function renderMarkdown(markdown) {
  const codeBlocks = [];
  let html = String(markdown).replace(/```([a-zA-Z0-9_-]*)\n?([\s\S]*?)```/g, (_match, language, code) => {
    const token = `\u0000${codeBlocks.length}\u0000`;
    codeBlocks.push({ token, language: language || "Code", code: code.replace(/\n$/, "") });
    return `\n\n${token}\n\n`;
  });

  html = escapeHtml(html)
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/__(.+?)__/g, "<strong>$1</strong>")
    .split(/\n{2,}/)
    .filter((paragraph) => paragraph.trim())
    .map((paragraph) => /^\u0000\d+\u0000$/.test(paragraph)
      ? paragraph
      : `<p>${paragraph.replace(/\n/g, "<br>")}</p>`)
    .join("");

  for (const block of codeBlocks) {
    const safeCode = block.code;
    const codeHtml = `<div class="code-block"><div class="code-header"><span>${escapeHtml(block.language)}</span><button class="copy-code" type="button" data-code="${encodeURIComponent(safeCode)}"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>Copy</button></div><pre><code>${escapeHtml(safeCode)}</code></pre></div>`;
    html = html.replace(block.token, codeHtml);
  }
  return html;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileIcon(fileName) {
  const extension = fileName.split(".").pop().toLowerCase();
  return extension === "jpeg" ? "JPG" : extension.toUpperCase();
}

function renderFilePreviews() {
  elements.filePreviewStrip.replaceChildren();
  state.stagedFiles.forEach((file, index) => {
    const chip = document.createElement("div");
    chip.className = "file-chip";
    const icon = document.createElement("span");
    icon.className = "file-chip-icon";
    icon.textContent = fileIcon(file.name);
    const info = document.createElement("span");
    info.className = "file-chip-info";
    const name = document.createElement("span");
    name.className = "file-chip-name";
    name.title = file.name;
    name.textContent = file.name;
    const size = document.createElement("span");
    size.className = "file-chip-size";
    size.textContent = formatFileSize(file.size);
    info.append(name, size);

    const remove = document.createElement("button");
    remove.className = "remove-file";
    remove.type = "button";
    remove.setAttribute("aria-label", `Remove ${file.name}`);
    remove.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m7 7 10 10M17 7 7 17"/></svg>';
    remove.addEventListener("click", () => {
      state.stagedFiles.splice(index, 1);
      renderFilePreviews();
      updateSendButton();
    });
    chip.append(icon, info, remove);
    elements.filePreviewStrip.append(chip);
  });
}

function addFiles(files) {
  let added = 0;
  for (const file of files) {
    const extension = file.name.split(".").pop().toLowerCase();
    if (!ALLOWED_EXTENSIONS.has(extension)) {
      showStatus(`${file.name}: this file type is not supported.`);
      continue;
    }
    if (file.size > MAX_FILE_SIZE) {
      showStatus(`${file.name}: files must be 10 MB or smaller.`);
      continue;
    }
    if (state.stagedFiles.some((existing) => existing.name === file.name && existing.size === file.size && existing.lastModified === file.lastModified)) {
      continue;
    }
    state.stagedFiles.push(file);
    added += 1;
  }
  if (added) clearStatus();
  renderFilePreviews();
  updateSendButton();
}

function updateSendButton() {
  elements.sendButton.disabled = state.busy || (!elements.messageInput.value.trim() && state.stagedFiles.length === 0);
}

function autoResizeInput() {
  elements.messageInput.style.height = "auto";
  elements.messageInput.style.height = `${Math.min(elements.messageInput.scrollHeight, 180)}px`;
}

function showStatus(message) {
  window.clearTimeout(state.statusTimer);
  elements.statusMessage.textContent = message;
  state.statusTimer = window.setTimeout(clearStatus, 6000);
}

function clearStatus() {
  window.clearTimeout(state.statusTimer);
  elements.statusMessage.textContent = "";
}

function setTheme(theme) {
  document.documentElement.dataset.theme = theme;
  elements.themeToggle.setAttribute("aria-label", `Switch to ${theme === "dark" ? "light" : "dark"} mode`);
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch (error) {
    console.error("Could not save theme preference:", error);
  }
}

function toggleMobileSidebar() {
  document.body.classList.toggle("sidebar-open");
}

function closeMobileSidebar() {
  document.body.classList.remove("sidebar-open");
}

function showThinking() {
  const thinking = document.createElement("div");
  thinking.className = "thinking";
  thinking.id = "thinkingIndicator";
  thinking.innerHTML = '<span>Thinking</span><span class="thinking-dots" aria-hidden="true"><span></span><span></span><span></span></span>';
  elements.messages.append(thinking);
  scrollToLatest();
}

function scrollToLatest() {
  requestAnimationFrame(() => { elements.messages.scrollTop = elements.messages.scrollHeight; });
}

async function handleSend() {
  const message = elements.messageInput.value.trim();
  if (state.busy || (!message && state.stagedFiles.length === 0)) return;

  if (!getActiveChat()) {
    const chat = { id: createId(), title: "New chat", updatedAt: Date.now(), messages: [] };
    state.chats.unshift(chat);
    state.activeChatId = chat.id;
  }

  const chat = getActiveChat();
  const files = [...state.stagedFiles];
  const model = elements.modelSelect.value;
  chat.messages.push({
    role: "user",
    text: message,
    files: files.map((file) => ({ name: file.name, size: file.size }))
  });
  if (chat.title === "New chat") chat.title = message ? message.slice(0, 42) : files[0].name;
  chat.updatedAt = Date.now();
  state.stagedFiles = [];
  elements.messageInput.value = "";
  autoResizeInput();
  renderFilePreviews();
  renderConversation();
  renderChatHistory();
  saveChats();

  state.busy = true;
  updateSendButton();
  showThinking();
  try {
    const responseText = await sendMessageToBackend(message, files, model);
    chat.messages.push({ role: "assistant", text: responseText });
    chat.updatedAt = Date.now();
    saveChats();
  } catch (error) {
    console.error("Chat request failed:", error);
    showStatus(error.message || "The response could not be loaded.");
  } finally {
    state.busy = false;
    document.getElementById("thinkingIndicator")?.remove();
    renderConversation();
    renderChatHistory();
    updateSendButton();
    elements.messageInput.focus();
  }
}

// Sends a message and any attached files to the selected backend model.
async function sendMessageToBackend(message, files, selectedModel) {
  if (USE_MOCK_API) {
    await new Promise((resolve) => window.setTimeout(resolve, 850));
    const attachmentLine = files.length
      ? `I see ${files.length} attached file${files.length === 1 ? "" : "s"}: **${files.map((file) => file.name).join(", ")}**.`
      : "";
    return [
      message ? `You said: **${message}**` : "I received your attachment.",
      attachmentLine,
      `You're chatting with **${selectedModel}** in mock mode. Switch \`USE_MOCK_API\` to \`false\` in \`app.js\` to connect your backend.`,
      "Here's a small code example:\n```js\nconst greeting = \"Hello from Meridian\";\nconsole.log(greeting);\n```"
    ].filter(Boolean).join("\n\n");
  }

  const formData = new FormData();
  formData.append("message", message);
  formData.append("model", selectedModel);
  for (const file of files) formData.append("files", file, file.name);

  const response = await fetch(API_ENDPOINT, { method: "POST", body: formData });
  if (!response.ok) throw new Error(`The backend returned HTTP ${response.status}.`);
  const payload = await response.json();
  const responseText = payload.response ?? payload.message ?? payload.reply;
  if (typeof responseText !== "string") {
    throw new Error("The backend response did not contain a string in response, message, or reply.");
  }
  return responseText;
}

elements.newChatButton.addEventListener("click", startNewChat);
elements.openSidebar.addEventListener("click", toggleMobileSidebar);
elements.closeSidebar.addEventListener("click", closeMobileSidebar);
elements.mobileBackdrop.addEventListener("click", closeMobileSidebar);
elements.themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  setTheme(nextTheme);
});
elements.modelSelect.addEventListener("change", () => {
  elements.currentModelLabel.textContent = elements.modelSelect.value;
});
elements.attachButton.addEventListener("click", () => elements.fileInput.click());
elements.fileInput.addEventListener("change", (event) => {
  addFiles(Array.from(event.target.files || []));
  elements.fileInput.value = "";
});
elements.messageInput.addEventListener("input", () => {
  autoResizeInput();
  updateSendButton();
});
elements.messageInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey && !event.isComposing) {
    event.preventDefault();
    handleSend();
  }
});
elements.sendButton.addEventListener("click", handleSend);
elements.messages.addEventListener("click", async (event) => {
  const button = event.target.closest(".copy-code");
  if (!button) return;
  try {
    await navigator.clipboard.writeText(decodeURIComponent(button.dataset.code));
    button.lastChild.textContent = "Copied";
    window.setTimeout(() => { button.lastChild.textContent = "Copy"; }, 1400);
  } catch (error) {
    console.error("Could not copy code:", error);
    showStatus("Could not copy code to the clipboard.");
  }
});

let dragDepth = 0;
elements.conversation.addEventListener("dragenter", (event) => {
  if (!Array.from(event.dataTransfer.types).includes("Files")) return;
  event.preventDefault();
  dragDepth += 1;
  elements.conversation.classList.add("dragging");
});
elements.conversation.addEventListener("dragover", (event) => {
  if (Array.from(event.dataTransfer.types).includes("Files")) event.preventDefault();
});
elements.conversation.addEventListener("dragleave", (event) => {
  event.preventDefault();
  dragDepth = Math.max(0, dragDepth - 1);
  if (dragDepth === 0) elements.conversation.classList.remove("dragging");
});
elements.conversation.addEventListener("drop", (event) => {
  event.preventDefault();
  dragDepth = 0;
  elements.conversation.classList.remove("dragging");
  addFiles(Array.from(event.dataTransfer.files || []));
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    startNewChat();
  }
  if (event.key === "Escape") closeMobileSidebar();
});

function initialize() {
  try {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === "light" || savedTheme === "dark") {
      document.documentElement.dataset.theme = savedTheme;
    }
  } catch (error) {
    console.error("Could not load theme preference:", error);
  }
  elements.modelSelect.value = "Qwen (Local)";
  elements.currentModelLabel.textContent = elements.modelSelect.value;
  const latestChat = [...state.chats].sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (latestChat) state.activeChatId = latestChat.id;
  renderChatHistory();
  renderConversation();
}

initialize();
