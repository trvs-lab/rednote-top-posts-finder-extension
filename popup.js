const runBtn = document.getElementById("runBtn");
const exportBtn = document.getElementById("exportBtn");
const statusEl = document.getElementById("status");
const summaryEl = document.getElementById("summary");
const resultCardsEl = document.getElementById("resultCards");
const needDetailInput = document.getElementById("needDetail");

let isRunning = false;
let runningTabId = null;
let latestExportRows = [];
let latestExportFilename = "";

function setStatus(text) {
  statusEl.textContent = text;
}

function escapeHtml(raw) {
  return String(raw)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatNumber(num) {
  return Number.isFinite(num) ? num.toLocaleString("zh-CN") : "0";
}

function topNBy(list, key, topN = 10) {
  return list
    .filter((item) => Number.isFinite(item[key]))
    .sort((a, b) => b[key] - a[key])
    .slice(0, topN);
}

function updateExportButtonState() {
  exportBtn.disabled = isRunning || latestExportRows.length === 0;
}

function csvEscape(value) {
  if (value === null || value === undefined) return "";
  const text = String(value).replace(/\r?\n/g, " ").replace(/"/g, "\"\"");
  return /[",]/.test(text) ? `"${text}"` : text;
}

function buildCsv(rows) {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const lines = [headers.map(csvEscape).join(",")];

  rows.forEach((row) => {
    lines.push(headers.map((header) => csvEscape(row[header])).join(","));
  });

  return `\uFEFF${lines.join("\r\n")}`;
}

function buildRankMap(items) {
  const map = new Map();
  items.forEach((item, index) => {
    const key = item.id || item.url || "";
    if (key && !map.has(key)) {
      map.set(key, index + 1);
    }
  });
  return map;
}

function buildExportRows(allItems, options, topLiked, topCollected, topCommented) {
  const likedRankMap = buildRankMap(topLiked);
  const collectedRankMap = buildRankMap(topCollected);
  const commentedRankMap = buildRankMap(topCommented);

  return allItems.map((item, index) => {
    const key = item.id || item.url || "";
    const collectedValue = options.needDetailRead ? item.collected : "";
    const commentedValue = options.needDetailRead ? item.commented : "";

    return {
      序号: index + 1,
      标题: item.title || "",
      链接: item.url || "",
      点赞: Number.isFinite(item.liked) ? item.liked : "",
      收藏: Number.isFinite(collectedValue) ? collectedValue : "",
      评论: Number.isFinite(commentedValue) ? commentedValue : "",
      点赞Top10排名: likedRankMap.get(key) || "",
      收藏Top10排名: options.needDetailRead ? collectedRankMap.get(key) || "" : "",
      评论Top10排名: options.needDetailRead ? commentedRankMap.get(key) || "" : "",
      详情读取状态: item.error ? "失败" : "成功",
      失败原因: item.error || "",
    };
  });
}

function buildExportFilename(tabUrl, needDetailRead) {
  let pageType = "discover";
  if (typeof tabUrl === "string" && tabUrl.includes("/user/profile")) {
    pageType = "profile";
  }

  const now = new Date();
  const pad = (num) => String(num).padStart(2, "0");
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

  const mode = needDetailRead ? "like_collect_comment" : "like_only";
  return `xhs_top_posts_${pageType}_${mode}_${stamp}.csv`;
}

function downloadCsv(filename, content) {
  const blob = new Blob([content], { type: "text/csv;charset=utf-8;" });
  const blobUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = blobUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
}

function isSupportedPage(urlText) {
  try {
    const url = new URL(urlText);
    if (!url.hostname.endsWith("xiaohongshu.com")) return false;

    return (
      url.pathname.startsWith("/user/profile") ||
      url.pathname === "/explore"
    );
  } catch {
    return false;
  }
}

function renderRankCard(label, key, items) {
  if (!items.length) {
    return `
      <article class="card">
        <h3>${label} Top10</h3>
        <p class="metric">无可用数据</p>
      </article>
    `;
  }

  const rows = items
    .map(
      (item, index) => `
      <li class="rank-item">
        <div class="rank-head">
          <span class="rank-index">#${index + 1}</span>
          <span class="rank-value">${formatNumber(item[key])}</span>
        </div>
        <div class="rank-title-row">
          <a class="rank-link" href="${escapeHtml(item.url || "#")}" target="_blank">${escapeHtml(item.title || "未命名帖子")}</a>
          <button type="button" class="copy-btn" data-url="${escapeHtml(item.url || "")}" aria-label="复制链接" title="复制链接">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M9 9a2 2 0 0 1 2-2h8v10a2 2 0 0 1-2 2h-1"/>
              <rect x="5" y="5" width="10" height="12" rx="2" ry="2"/>
            </svg>
          </button>
        </div>
      </li>
    `
    )
    .join("");

  return `
    <article class="card">
      <h3>${label} Top10</h3>
      <ol class="rank-list">${rows}</ol>
    </article>
  `;
}

function setRunButtonIdle() {
  runBtn.textContent = "开始统计";
  runBtn.classList.remove("stop");
  runBtn.disabled = false;
  updateExportButtonState();
}

function setRunButtonRunning() {
  runBtn.textContent = "停止";
  runBtn.classList.add("stop");
  runBtn.disabled = false;
  updateExportButtonState();
}

function setOptionsDisabled(disabled) {
  needDetailInput.disabled = disabled;
}

async function copyText(text) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.setAttribute("readonly", "true");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }
}

async function requestStop(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    func: () => {
      window.__XHS_TOP_FINDER_STOP__ = true;
    },
  });
}

resultCardsEl.addEventListener("click", async (event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;

  const button = target.closest(".copy-btn");
  if (!(button instanceof HTMLButtonElement)) return;

  const url = button.dataset.url || "";
  if (!url) {
    setStatus("复制失败：链接为空");
    return;
  }

  const copied = await copyText(url);
  if (!copied) {
    setStatus("复制失败：浏览器未允许复制");
    return;
  }

  button.classList.add("copied");
  setStatus("已复制帖子链接");
  window.setTimeout(() => {
    button.classList.remove("copied");
  }, 900);
});

exportBtn.addEventListener("click", () => {
  if (isRunning) return;

  if (!latestExportRows.length) {
    setStatus("暂无可导出的结果，请先完成一次统计。");
    return;
  }

  const csvContent = buildCsv(latestExportRows);
  if (!csvContent) {
    setStatus("导出失败：结果数据为空。");
    return;
  }

  try {
    const filename =
      latestExportFilename || buildExportFilename("", needDetailInput.checked);
    downloadCsv(filename, csvContent);
    setStatus(`已导出 CSV（${latestExportRows.length} 行）`);
  } catch (error) {
    setStatus(`导出失败：${error instanceof Error ? error.message : String(error)}`);
  }
});

async function runHumanLikeCollector(tabId, options) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId },
    func: async (collectorOptions) => {
      window.__XHS_TOP_FINDER_STOP__ = false;

      const needDetailRead = Boolean(collectorOptions?.needDetailRead);

      const NOTE_ID_PATTERN = /\/(?:user\/profile\/[^/]+\/|explore\/)([0-9a-f]{24})(?:[/?#]|$)/i;
      const normalizePath = (path) => (path || "/").replace(/\/+$/, "") || "/";
      const ROOT_PATH = normalizePath(location.pathname);
      const ROOT_HREF = location.href;

      const random = (min, max) =>
        Math.floor(Math.random() * (max - min + 1)) + min;

      const sleep = (min, max) =>
        new Promise((resolve) => setTimeout(resolve, random(min, max)));

      const isStopped = () => window.__XHS_TOP_FINDER_STOP__ === true;

      const waitRandomWithStopCheck = async (minMs, maxMs) => {
        const total = random(minMs, maxMs);
        let elapsed = 0;

        while (elapsed < total) {
          if (isStopped()) return false;
          const chunk = Math.min(450, total - elapsed);
          await new Promise((resolve) => setTimeout(resolve, chunk));
          elapsed += chunk;
        }

        return true;
      };

      const applyDetailReadCooldown = async (processedCount) => {
        const shortMin = 320;
        const shortMax = 720;
        const longEvery = 20;
        const longMin = 2200;
        const longMax = 4200;

        const passedShortCooldown = await waitRandomWithStopCheck(shortMin, shortMax);
        if (!passedShortCooldown) return false;

        if (processedCount > 0 && processedCount % longEvery === 0) {
          const passedLongCooldown = await waitRandomWithStopCheck(longMin, longMax);
          if (!passedLongCooldown) return false;
        }

        return true;
      };

      const parseCount = (raw) => {
        if (raw === undefined || raw === null) return 0;
        let text = String(raw).trim();
        if (!text) return 0;

        text = text.replace(/[\s,，]/g, "").replace(/\+/g, "");

        let multiplier = 1;
        if (text.endsWith("万")) {
          multiplier = 10000;
          text = text.slice(0, -1);
        } else if (text.endsWith("千")) {
          multiplier = 1000;
          text = text.slice(0, -1);
        }

        const value = Number(text);
        if (!Number.isFinite(value)) return 0;
        return Math.round(value * multiplier);
      };

      const isCountToken = (text) => /^\d+(?:\.\d+)?[万千]?\+?$/.test(text);

      const normalizeText = (text) => String(text || "").replace(/\s+/g, " ").trim();

      const getNoteId = (url) => {
        const match = String(url).match(NOTE_ID_PATTERN);
        return match ? match[1].toLowerCase() : "";
      };

      const pickBestNoteLink = (candidates) => {
        if (!candidates.length) return null;
        return candidates.reduce((best, current) => {
          if (!best) return current;
          return current.score > best.score ? current : best;
        }, null);
      };

      const buildAccessibleUrl = (note) => {
        const noteId = note?.id || "";
        if (!noteId) return note?.openUrl || "";

        const token = note?.xsecToken || "";
        const source = note?.xsecSource || "pc_feed";

        if (token) {
          const url = new URL(`https://www.xiaohongshu.com/explore/${noteId}`);
          url.searchParams.set("xsec_token", token);
          url.searchParams.set("xsec_source", source);
          return url.toString();
        }

        if (note?.openUrl) return note.openUrl;
        return `https://www.xiaohongshu.com/explore/${noteId}`;
      };

      const isBackAtRoot = () => normalizePath(location.pathname) === ROOT_PATH;
      const getCurrentRouteNoteId = () => getNoteId(location.href);
      const findDetailRoot = () => {
        const strongSelectors = [
          ".note-detail-mask",
          ".note-detail-container",
          ".note-scroller",
        ];

        for (const selector of strongSelectors) {
          const node = document.querySelector(selector);
          if (isVisibleElement(node)) return node;
        }

        const routedId = getCurrentRouteNoteId();
        if (routedId) return document.body;

        const closeLikeNode = document.querySelector(
          "button[aria-label*='关闭'], button[aria-label*='返回'], .close-circle, .close-box, [class*='close-circle'], [class*='close-box']"
        );
        const detailContentNode = document.querySelector(".note-content, .engage-bar-container");
        if (isVisibleElement(closeLikeNode) && isVisibleElement(detailContentNode)) {
          return document.body;
        }

        return null;
      };
      const isDetailOpen = () => {
        if (!isBackAtRoot() && getCurrentRouteNoteId()) return true;
        return Boolean(findDetailRoot());
      };
      const isDetailReady = () => {
        if (!isDetailOpen()) return false;
        const hasKnownReadyNode = Boolean(
          document.querySelector(
            ".engage-bar-container, .interactions.engage-bar, .engage-bar, [class*='engage-bar'], [class*='interact'][class*='bar'], .interact-container, [class*='interact-container'], [class*='collect-wrapper'], [class*='chat-wrapper'], [class*='comment-wrapper']"
          )
        );
        if (hasKnownReadyNode) return true;

        return Boolean(
          document.querySelector("input[placeholder*='说点什么'], textarea[placeholder*='说点什么']")
        );
      };

      const waitFor = async (checker, timeoutMs = 9000, intervalMs = 180) => {
        const startedAt = Date.now();
        while (Date.now() - startedAt < timeoutMs) {
          if (checker()) return true;
          await new Promise((resolve) => setTimeout(resolve, intervalMs));
        }
        return false;
      };

      const clickLikeHuman = (element) => {
        if (!element) return false;
        try {
          element.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
          element.dispatchEvent(new MouseEvent("mouseenter", { bubbles: true }));
          element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
          element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
          if (typeof element.click === "function") {
            element.click();
          } else {
            element.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          }
          return true;
        } catch {
          return false;
        }
      };

      const isVisibleElement = (el) => {
        if (!el) return false;
        const rect = el.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return false;
        const style = window.getComputedStyle(el);
        return style.display !== "none" && style.visibility !== "hidden";
      };

      const smoothScrollBy = async (distance) => {
        const total = Math.abs(distance);
        const direction = distance >= 0 ? 1 : -1;
        let moved = 0;

        while (moved < total) {
          if (isStopped()) return;
          const step = Math.min(random(240, 520), total - moved);
          window.scrollBy({ top: step * direction, behavior: "smooth" });
          moved += step;
          await sleep(120, 260);
        }
      };

      const collectVisibleNotes = (notesMap) => {
        const cards = document.querySelectorAll("section.note-item, .note-item");

        cards.forEach((card) => {
          const anchors = card.querySelectorAll("a[href]");
          const candidates = [];

          anchors.forEach((anchor) => {
            const rawHref = anchor.getAttribute("href") || "";
            if (!rawHref) return;

            let absoluteUrl = "";
            try {
              absoluteUrl = new URL(rawHref, location.origin).toString();
            } catch {
              return;
            }

            const id = getNoteId(absoluteUrl);
            if (!id) return;
            let parsed = null;
            try {
              parsed = new URL(absoluteUrl);
            } catch {
              return;
            }

            const xsecToken = parsed.searchParams.get("xsec_token") || "";
            const xsecSource = parsed.searchParams.get("xsec_source") || "";
            const isExplorePath = /^\/explore\/[0-9a-f]{24}$/i.test(parsed.pathname);
            const isProfileNotePath = /^\/user\/profile\/[^/]+\/[0-9a-f]{24}$/i.test(parsed.pathname);

            let score = 0;
            if (xsecToken) score += 100;
            if (isExplorePath) score += 40;
            if (isProfileNotePath) score += 30;

            candidates.push({
              id,
              openUrl: absoluteUrl,
              xsecToken,
              xsecSource,
              score,
            });
          });

          const best = pickBestNoteLink(candidates);
          if (!best) return;
          const noteId = best.id;

          const title = normalizeText(
            card.querySelector(".title")?.textContent ||
              card.querySelector("a.title")?.textContent ||
              ""
          );

          const likeText = normalizeText(
            card.querySelector(".like-wrapper .count")?.textContent ||
              card.querySelector(".count")?.textContent ||
              ""
          );

          const prev = notesMap.get(noteId) || {};
          const prevScore = Number.isFinite(prev.openUrlScore) ? prev.openUrlScore : -1;
          const shouldReplaceUrl = !prev.openUrl || best.score > prevScore;

          notesMap.set(noteId, {
            id: noteId,
            title: prev.title || title,
            openUrl: shouldReplaceUrl ? best.openUrl : prev.openUrl,
            xsecToken: shouldReplaceUrl ? best.xsecToken : prev.xsecToken || "",
            xsecSource: shouldReplaceUrl ? best.xsecSource : prev.xsecSource || "",
            openUrlScore: shouldReplaceUrl ? best.score : prevScore,
            cardLiked: Math.max(prev.cardLiked || 0, parseCount(likeText)),
          });
        });
      };

      const parseCountsFromOpenedDetail = () => {
        const detailRoot = findDetailRoot();
        if (!detailRoot) return null;

        const parseCommentTotal = () => {
          const text = normalizeText(document.body?.innerText || "");
          const matched = text.match(/(?:共\s*)?([0-9]+(?:\.[0-9]+)?(?:万|千)?\+?)\s*条评论/);
          return matched ? parseCount(matched[1]) : null;
        };

        const readCountFromElement = (el) => {
          if (!el) return { value: null, tokenText: "", hasToken: false };
          const countNode =
            (el.matches?.(".count, [class*='count']") ? el : null) ||
            el.querySelector(".count, [class*='count']");
          const countText = normalizeText(countNode?.textContent || "");
          if (!countText) {
            return { value: null, tokenText: "", hasToken: false };
          }

          const matched = countText.match(/\d+(?:\.\d+)?(?:万|千)?\+?/);
          if (!matched) {
            return { value: null, tokenText: countText, hasToken: false };
          }

          const tokenText = matched[0];
          if (!isCountToken(tokenText)) {
            return { value: null, tokenText, hasToken: false };
          }

          return {
            value: parseCount(tokenText),
            tokenText,
            hasToken: true,
          };
        };

        const queryFirstVisible = (root, selectors) => {
          for (const selector of selectors) {
            const node = root.querySelector(selector);
            if (isVisibleElement(node)) return node;
          }
          return null;
        };

        // Strict mode: match exact interaction structure from current XHS detail page.
        const strictRoots = Array.from(
          detailRoot.querySelectorAll(
            ".interact-container, .buttons.engage-bar-style, .engage-bar-container, .interactions.engage-bar, .engage-bar"
          )
        )
          .filter(isVisibleElement)
          .sort(
            (a, b) =>
              b.getBoundingClientRect().bottom - a.getBoundingClientRect().bottom ||
              b.getBoundingClientRect().top - a.getBoundingClientRect().top
          );

        for (const root of strictRoots) {
          const rootRect = root.getBoundingClientRect();
          if (rootRect.bottom < window.innerHeight * 0.55) continue;

          const likeNode = queryFirstVisible(root, [
            ":scope > .left > .like-wrapper",
            ".left > .like-wrapper",
            ".left .like-wrapper",
            ".like-wrapper",
          ]);
          const collectNode = queryFirstVisible(root, [
            ":scope > .left > #note-page-collect-board-guide",
            ":scope > .left > .collect-wrapper",
            ".left > #note-page-collect-board-guide",
            ".left > .collect-wrapper",
            ".left .collect-wrapper",
            "#note-page-collect-board-guide",
            ".collect-wrapper",
          ]);
          const chatNode = queryFirstVisible(root, [
            ":scope > .left > .chat-wrapper",
            ":scope > .left > .comment-wrapper",
            ".left > .chat-wrapper",
            ".left > .comment-wrapper",
            ".left .chat-wrapper",
            ".left .comment-wrapper",
            ".chat-wrapper",
            ".comment-wrapper",
          ]);

          const likedInfo = readCountFromElement(likeNode);
          const collectedInfo = readCountFromElement(collectNode);
          const commentedInfo = readCountFromElement(chatNode);
          const likedStrict = likedInfo.value;
          const collectedStrict = collectedInfo.value;
          const commentedStrict = commentedInfo.value;
          const commentTotal = parseCommentTotal();
          const explicitTokenCount = [likedInfo, collectedInfo, commentedInfo].filter(
            (info) => info.hasToken
          ).length;

          if (Number.isFinite(likedStrict) && Number.isFinite(collectedStrict) && Number.isFinite(commentedStrict)) {
            if (
              likedStrict === 0 &&
              collectedStrict === 0 &&
              commentedStrict === 0 &&
              explicitTokenCount < 2 &&
              !(Number.isFinite(commentTotal) && commentTotal > 0)
            ) {
              continue;
            }
            return {
              liked: likedStrict,
              collected: collectedStrict,
              commented: Number.isFinite(commentTotal) ? commentTotal : commentedStrict,
            };
          }

          if (Number.isFinite(likedStrict) && Number.isFinite(collectedStrict)) {
            if (Number.isFinite(commentTotal)) {
              return {
                liked: likedStrict,
                collected: collectedStrict,
                commented: commentTotal,
              };
            }
          }
        }

        const readThreeCountsFromScope = (scope, constraints = {}) => {
          const minTop = Number.isFinite(constraints.minTop) ? constraints.minTop : window.innerHeight * 0.72;
          const maxBottom = Number.isFinite(constraints.maxBottom) ? constraints.maxBottom : window.innerHeight + 28;
          const minLeft = Number.isFinite(constraints.minLeft) ? constraints.minLeft : -Infinity;

          const nodes = Array.from(scope.querySelectorAll(".count, [class*='count']"))
            .map((el) => {
              if (!isVisibleElement(el)) return null;
              const text = normalizeText(el.textContent);
              if (!isCountToken(text)) return null;
              const rect = el.getBoundingClientRect();
              if (rect.top < minTop || rect.bottom > maxBottom) return null;
              if (rect.left < minLeft) return null;
              return {
                count: parseCount(text),
                top: rect.top,
                left: rect.left,
              };
            })
            .filter(Boolean);

          if (nodes.length < 3) return null;

          nodes.sort((a, b) => a.top - b.top || a.left - b.left);
          const rows = [];
          for (const node of nodes) {
            const row = rows.find((r) => Math.abs(r.top - node.top) <= 16);
            if (row) {
              row.items.push(node);
            } else {
              rows.push({ top: node.top, items: [node] });
            }
          }

          const candidateRows = rows
            .map((row) => ({
              top: row.top,
              items: row.items.slice().sort((a, b) => a.left - b.left),
            }))
            .filter((row) => row.items.length >= 3)
            .sort((a, b) => b.top - a.top);

          if (!candidateRows.length) return null;

          const deduped = [];
          for (const item of candidateRows[0].items) {
            const prev = deduped[deduped.length - 1];
            if (!prev || Math.abs(item.left - prev.left) > 12) {
              deduped.push(item);
            }
          }

          if (deduped.length < 3) return null;
          return {
            liked: deduped[0].count,
            collected: deduped[1].count,
            commented: deduped[2].count,
          };
        };

        const findComposerBar = () => {
          const candidates = [];
          const scopes = ["div", "section", "footer", "form"];
          scopes.forEach((selector) => {
            detailRoot.querySelectorAll(selector).forEach((node) => {
              if (!isVisibleElement(node)) return;
              const rect = node.getBoundingClientRect();
              if (rect.height < 34 || rect.height > 220) return;
              if (rect.bottom < window.innerHeight - 240 || rect.top > window.innerHeight - 10) return;

              const text = normalizeText(node.textContent || "");
              const hasPrompt = text.includes("说点什么");
              const hasInput = Boolean(node.querySelector("input, textarea, [contenteditable='true']"));
              if (!hasPrompt && !hasInput) return;

              const area = rect.width * rect.height;
              const pageArea = window.innerWidth * window.innerHeight;
              if (area > pageArea * 0.5) return;

              candidates.push({ node, rect });
            });
          });

          if (!candidates.length) return null;
          candidates.sort((a, b) => b.rect.bottom - a.rect.bottom || a.rect.height - b.rect.height);
          return candidates[0];
        };

        const composer = findComposerBar();
        if (composer) {
          const barRect = composer.rect;
          const composerCounts = readThreeCountsFromScope(composer.node, {
            minTop: Math.max(window.innerHeight * 0.72, barRect.top - 6),
            maxBottom: barRect.bottom + 8,
            minLeft: barRect.left + Math.min(140, barRect.width * 0.2),
          });

          if (composerCounts) {
            const commentTotal = parseCommentTotal();
            const allZero =
              composerCounts.liked === 0 &&
              composerCounts.collected === 0 &&
              composerCounts.commented === 0;
            if (!(allZero && !(Number.isFinite(commentTotal) && commentTotal > 0))) {
              return {
                liked: composerCounts.liked,
                collected: composerCounts.collected,
                commented: commentTotal ?? composerCounts.commented,
              };
            }
          }
        }

        const actionRoots = Array.from(
          document.querySelectorAll(
            ".engage-bar-container, .interactions.engage-bar, .engage-bar, [class*='engage-bar'], .interact-container, [class*='interact-container']"
          )
        ).filter(isVisibleElement);

        for (const root of actionRoots) {
          const rootRect = root.getBoundingClientRect();
          const counts = readThreeCountsFromScope(root, {
            minTop: Math.max(window.innerHeight * 0.65, rootRect.top - 6),
            maxBottom: rootRect.bottom + 8,
            minLeft: rootRect.left + Math.min(100, rootRect.width * 0.12),
          });
          if (counts) {
            const commentTotal = parseCommentTotal();
            const allZero =
              counts.liked === 0 &&
              counts.collected === 0 &&
              counts.commented === 0;
            if (allZero && !(Number.isFinite(commentTotal) && commentTotal > 0)) {
              continue;
            }
            return {
              liked: counts.liked,
              collected: counts.collected,
              commented: commentTotal ?? counts.commented,
            };
          }
        }

        return null;
      };

      const getCurrentTitle = () =>
        normalizeText(
          document.querySelector(".note-content .title")?.textContent ||
            document.querySelector(".note-scroller .title")?.textContent ||
            document.querySelector("meta[property='og:title']")?.getAttribute("content") ||
            document.title.replace(/\s*-\s*小红书\s*$/i, "")
        );

      const closeDetailAndBack = async () => {
        const closeSelectors = [
          "button[aria-label='关闭']",
          "button[aria-label*='关闭']",
          "[role='button'][aria-label*='关闭']",
          "button[aria-label='返回']",
          "button[aria-label*='返回']",
          "[role='button'][aria-label*='返回']",
          ".close-circle",
          ".close-box",
          "[class*='close-circle']",
          "[class*='close-box']",
          "[aria-label='关闭']",
          ".back-btn",
          ".back-icon",
          "[class*='back-btn']",
          "[class*='back-icon']",
        ];

        for (const selector of closeSelectors) {
          if (!isDetailOpen()) break;
          const buttons = Array.from(document.querySelectorAll(selector)).filter(isVisibleElement);
          for (const btn of buttons) {
            clickLikeHuman(btn);
            const closed = await waitFor(() => !isDetailOpen(), 1300, 120);
            if (closed) break;
          }
        }

        if (isDetailOpen()) {
          document.dispatchEvent(
            new KeyboardEvent("keydown", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            })
          );
          document.dispatchEvent(
            new KeyboardEvent("keyup", {
              key: "Escape",
              bubbles: true,
              cancelable: true,
            })
          );
          await waitFor(() => !isDetailOpen(), 1600, 120);
        }

        if (isDetailOpen()) {
          for (let i = 0; i < 3; i += 1) {
            history.back();
            const backOk = await waitFor(() => !isDetailOpen(), 2600, 150);
            if (backOk) break;
          }
        }

        if (isDetailOpen() && location.href !== ROOT_HREF) {
          history.go(-1);
          await waitFor(() => !isDetailOpen(), 2600, 150);
        }

        await sleep(120, 260);
      };

      const openAndReadOne = async (note) => {
        const isAppOnlyOrInvalidDetail = () => {
          const href = String(location.href || "");
          const title = String(document.title || "");
          const text = String(document.body?.innerText || "");
          let pathname = "";
          try {
            pathname = new URL(href).pathname || "";
          } catch {
            pathname = "";
          }

          if (/\/404(?:\/|$)/.test(pathname)) return true;
          // NOTE: only check `sec_` in the path to avoid false positives on query like `xsec_token`.
          if (/\/sec_[A-Za-z0-9]+(?:\/|$)/.test(pathname)) return true;
          if (/安全限制|404/.test(title)) return true;

          const hasAppOnlyHint = /仅支持在小红书\s*App|仅支持在小红书\s*APP|请在小红书\s*App\s*查看|打开小红书\s*App/.test(text);
          const hasDetailContent = Boolean(
            document.querySelector(".note-content, .note-scroller, [class*='comment'], img")
          );
          if (hasAppOnlyHint && !hasDetailContent) return true;

          return false;
        };

        if (isDetailOpen()) {
          await closeDetailAndBack();
          if (isDetailOpen()) {
            return {
              id: note.id,
              title: note.title,
              url: buildAccessibleUrl(note),
              liked: note.cardLiked || 0,
              collected: 0,
              commented: 0,
              error: "未能关闭上一条详情页，已跳过",
            };
          }
        }

        const tryFindCard = () => {
          const cards = document.querySelectorAll("section.note-item, .note-item");
          for (const card of cards) {
            const anchors = card.querySelectorAll("a[href]");
            const matchedAnchors = [];
            for (const anchor of anchors) {
              const rawHref = anchor.getAttribute("href") || "";
              let absoluteUrl = "";
              try {
                absoluteUrl = new URL(rawHref, location.origin).toString();
              } catch {
                continue;
              }
              if (getNoteId(absoluteUrl) === note.id) matchedAnchors.push(anchor);
            }
            if (matchedAnchors.length) return { card, anchors: matchedAnchors };
          }
          return null;
        };

        let located = tryFindCard();
        if (!located) {
          return {
            id: note.id,
            title: note.title,
            url: buildAccessibleUrl(note),
            liked: note.cardLiked || 0,
            collected: 0,
            commented: 0,
            error: "当前视野未找到帖子卡片",
          };
        }

        let opened = false;
        const targetUrl = buildAccessibleUrl(note);

        if (located) {
          const cardRect = located.card.getBoundingClientRect();
          const cardIsVisible =
            cardRect.bottom > 0 &&
            cardRect.top < window.innerHeight &&
            cardRect.width > 2 &&
            cardRect.height > 2;
          if (!cardIsVisible) {
            located.card.scrollIntoView({ behavior: "smooth", block: "center" });
            await sleep(120, 260);
          }

          const anchors = located.anchors || [];
          const tokenAnchor = anchors.find((anchor) => {
            const rawHref = anchor.getAttribute("href") || "";
            try {
              const u = new URL(rawHref, location.origin);
              return Boolean(u.searchParams.get("xsec_token"));
            } catch {
              return false;
            }
          });

          const clickTarget =
            tokenAnchor ||
            anchors[0] ||
            located.card.querySelector("a.title") ||
            located.card.querySelector("a.cover") ||
            located.card;

          opened = clickLikeHuman(clickTarget);
        }

        if (!opened && targetUrl) {
          const rawAnchors = Array.from(document.querySelectorAll("a[href]"));
          const fallbackAnchor = rawAnchors.find((anchor) => {
            const rawHref = anchor.getAttribute("href") || "";
            let absoluteUrl = "";
            try {
              absoluteUrl = new URL(rawHref, location.origin).toString();
            } catch {
              return false;
            }
            return getNoteId(absoluteUrl) === note.id;
          });
          if (fallbackAnchor) {
            const anchorRect = fallbackAnchor.getBoundingClientRect();
            const anchorIsVisible =
              anchorRect.bottom > 0 &&
              anchorRect.top < window.innerHeight &&
              anchorRect.width > 2 &&
              anchorRect.height > 2;
            if (!anchorIsVisible) {
              fallbackAnchor.scrollIntoView({ behavior: "smooth", block: "center" });
              await sleep(80, 180);
            }
            opened = clickLikeHuman(fallbackAnchor);
          }
        }

        const pageOpened = await waitFor(() => isDetailOpen(), 6500, 140);

        if (!pageOpened) {
          return {
            id: note.id,
            title: note.title,
            url: buildAccessibleUrl(note),
            liked: note.cardLiked || 0,
            collected: 0,
            commented: 0,
            error: "打开帖子超时",
          };
        }

        const detailReady = await waitFor(() => isDetailReady(), 2200, 140);
        if (!detailReady) {
          await closeDetailAndBack();
          return {
            id: note.id,
            title: note.title,
            url: targetUrl || buildAccessibleUrl(note),
            liked: note.cardLiked || 0,
            collected: 0,
            commented: 0,
            error: "详情页未完成加载（互动栏未出现）",
          };
        }

        if (isAppOnlyOrInvalidDetail()) {
          await closeDetailAndBack();
          return {
            id: note.id,
            title: note.title,
            url: targetUrl || buildAccessibleUrl(note),
            liked: note.cardLiked || 0,
            collected: 0,
            commented: 0,
            error: "帖子链接受限或 token 失效",
          };
        }

        const waitForMetrics = async (timeoutMs = 1900) => {
          const startAt = Date.now();
          let firstAllZeroAt = null;
          while (Date.now() - startAt < timeoutMs) {
            if (isStopped()) return null;
            const maybeMetrics = parseCountsFromOpenedDetail();
            if (maybeMetrics) {
              const allZero =
                maybeMetrics.liked === 0 &&
                maybeMetrics.collected === 0 &&
                maybeMetrics.commented === 0;

              if (!allZero) return maybeMetrics;

              if (firstAllZeroAt === null) {
                firstAllZeroAt = Date.now();
              } else if (Date.now() - firstAllZeroAt >= 650) {
                return maybeMetrics;
              }
            }
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          return null;
        };

        let metrics = await waitForMetrics();
        if (!metrics) {
          await sleep(80, 160);
          metrics = parseCountsFromOpenedDetail();
        }

        const detailUrl = location.href;
        const detailId = getNoteId(detailUrl) || note.id;
        const detailTitle = getCurrentTitle() || note.title || `帖子 ${detailId.slice(0, 8)}`;

        const result = {
          id: detailId,
          title: detailTitle,
          url: detailUrl || targetUrl,
          liked: Math.max(note.cardLiked || 0, metrics?.liked || 0),
          collected: needDetailRead ? (metrics?.collected || 0) : 0,
          commented: needDetailRead ? (metrics?.commented || 0) : 0,
          error: metrics ? "" : "未识别到互动节点",
        };

        await closeDetailAndBack();
        if (isDetailOpen()) {
          result.error = result.error
            ? `${result.error}; 未成功返回列表`
            : "未成功返回列表";
        }

        return result;
      };

      const notesMap = new Map();
      collectVisibleNotes(notesMap);

      const detailResultsById = new Map();
      let detailReadTotal = 0;
      let stopReason = "manual";

      const buildLikeOnlyItem = (note, errorMessage) => ({
        id: note.id,
        title: note.title || `帖子 ${note.id.slice(0, 8)}`,
        url: buildAccessibleUrl(note),
        liked: note.cardLiked || 0,
        collected: 0,
        commented: 0,
        error: errorMessage || "",
      });

      const getPendingDetailNotes = () =>
        Array.from(notesMap.values()).filter(
          (note) => note.id && note.openUrl && !detailResultsById.has(note.id)
        );

      const findCardForNote = (noteId) => {
        if (!noteId) return null;
        const cards = document.querySelectorAll("section.note-item, .note-item");
        for (const card of cards) {
          const anchors = card.querySelectorAll("a[href]");
          for (const anchor of anchors) {
            const rawHref = anchor.getAttribute("href") || "";
            let absoluteUrl = "";
            try {
              absoluteUrl = new URL(rawHref, location.origin).toString();
            } catch {
              continue;
            }
            if (getNoteId(absoluteUrl) === noteId) return card;
          }
        }
        return null;
      };

      const isCardVisibleInViewport = (card) => {
        if (!card || !isVisibleElement(card)) return false;
        const rect = card.getBoundingClientRect();
        return rect.bottom >= 0 && rect.top <= window.innerHeight;
      };

      const pickNextPendingDetailNote = () => {
        const pending = getPendingDetailNotes();
        if (!pending.length) return null;

        for (const note of pending) {
          const card = findCardForNote(note.id);
          if (card && isCardVisibleInViewport(card)) return note;
        }

        for (const note of pending) {
          const card = findCardForNote(note.id);
          if (card) return note;
        }

        return null;
      };

      const pickVisiblePendingDetailNote = () => {
        const pending = getPendingDetailNotes();
        if (!pending.length) return null;

        const visible = [];
        for (const note of pending) {
          const card = findCardForNote(note.id);
          if (!card || !isCardVisibleInViewport(card)) continue;
          visible.push({ note, cardTop: card.getBoundingClientRect().top });
        }

        if (!visible.length) return null;
        visible.sort((a, b) => a.cardTop - b.cardTop);
        return visible[0].note;
      };

      const readDetailsWhileScrolling = async (maxItems, stopIfRequested = true, visibleOnly = false) => {
        if (!needDetailRead) return;

        let handled = 0;
        while (handled < maxItems) {
          if (stopIfRequested && isStopped()) {
            stopReason = "manual";
            break;
          }

          const note = visibleOnly
            ? pickVisiblePendingDetailNote()
            : pickNextPendingDetailNote();
          if (!note) break;

          const item = await openAndReadOne(note);
          detailResultsById.set(note.id, item);
          handled += 1;
          detailReadTotal += 1;

          if (stopIfRequested && isStopped()) {
            stopReason = "manual";
            break;
          }

          const hasMorePending = getPendingDetailNotes().length > 0;
          if (hasMorePending) {
            const passedCooldown = await applyDetailReadCooldown(detailReadTotal);
            if (!passedCooldown) {
              stopReason = "manual";
              break;
            }
          }
        }

        return handled;
      };

      let stableRounds = 0;
      let prevCount = notesMap.size;
      let prevHeight = document.documentElement.scrollHeight;

      if (needDetailRead) {
        await readDetailsWhileScrolling(Number.POSITIVE_INFINITY, true, true);
      }

      while (true) {
        if (isStopped()) {
          stopReason = "manual";
          break;
        }

        collectVisibleNotes(notesMap);

        if (needDetailRead) {
          const processedVisible = await readDetailsWhileScrolling(
            Number.POSITIVE_INFINITY,
            true,
            true
          );
          if (stopReason === "manual" && isStopped()) {
            break;
          }
          if (processedVisible > 0) {
            continue;
          }
        }

        const beforeY = window.scrollY;
        await smoothScrollBy(Math.max(window.innerHeight * 0.9, 620));
        await sleep(180, 360);

        const nowY = window.scrollY;
        const nowCount = notesMap.size;
        const nowHeight = document.documentElement.scrollHeight;
        const nearBottom = nowY + window.innerHeight >= nowHeight - 12;

        const noGrowth = nowCount === prevCount && Math.abs(nowHeight - prevHeight) < 8;
        const noMove = Math.abs(nowY - beforeY) < 8;

        if ((noGrowth && nearBottom) || (noGrowth && noMove)) {
          stableRounds += 1;
        } else {
          stableRounds = 0;
        }

        prevCount = nowCount;
        prevHeight = nowHeight;

        if (stableRounds >= 8) {
          stopReason = "end";
          break;
        }
      }

      window.scrollTo({ top: 0, behavior: "smooth" });
      await sleep(120, 220);

      const notes = Array.from(notesMap.values()).filter((note) => note.id && note.openUrl);

      if (!needDetailRead) {
        const visited = notes.map((note) => ({
          id: note.id,
          title: note.title || `帖子 ${note.id.slice(0, 8)}`,
          url: buildAccessibleUrl(note),
          liked: note.cardLiked || 0,
          collected: 0,
          commented: 0,
          error: "",
        }));

        return {
          stopReason,
          collectedCount: notes.length,
          visited,
          detailRead: false,
          detailReadCount: 0,
        };
      }

      if (stopReason === "end") {
        await readDetailsWhileScrolling(Number.POSITIVE_INFINITY, true);
      }

      const visited = notes.map((note) => {
        const detail = detailResultsById.get(note.id);
        if (detail) return detail;
        return buildLikeOnlyItem(
          note,
          stopReason === "manual" ? "手动停止前未读取详情" : "未读取详情"
        );
      });

      return {
        stopReason,
        collectedCount: notes.length,
        visited,
        detailRead: true,
        detailReadCount: detailResultsById.size,
      };
    },
    args: [options],
  });

  return result;
}

async function startRun() {
  summaryEl.classList.add("hidden");
  resultCardsEl.classList.add("hidden");
  resultCardsEl.innerHTML = "";
  latestExportRows = [];
  latestExportFilename = "";
  updateExportButtonState();

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab?.id || !tab.url) {
    throw new Error("未找到当前标签页");
  }

  if (!isSupportedPage(tab.url)) {
    throw new Error("请先打开小红书用户主页或发现页再运行。\n当前不支持在帖子详情页直接启动。");
  }

  const options = {
    needDetailRead: needDetailInput.checked,
  };

  isRunning = true;
  runningTabId = tab.id;
  setRunButtonRunning();
  setOptionsDisabled(true);

  if (options.needDetailRead) {
    setStatus("开始自动滚动采集，并从一开始边滚动边读取收藏/评论（含随机冷却）...");
  } else {
    setStatus("开始自动滚动采集（仅统计点赞，不点开帖子）...");
  }

  const result = await runHumanLikeCollector(tab.id, options);
  const all = result?.visited || [];

  if (!all.length) {
    if (result?.stopReason === "manual") {
      summaryEl.innerHTML = "已手动停止，尚未采集到可分析帖子。";
      summaryEl.classList.remove("hidden");
      resultCardsEl.classList.add("hidden");
      setStatus("已手动停止，暂无可分析结果。");
      return;
    }
    throw new Error("未抓到可分析的帖子，请重试。");
  }

  const likePool = all.filter((item) => Number.isFinite(item.liked));
  const detailSuccess = all.filter((item) => !item.error);
  const detailFailed = all.filter((item) => item.error);

  const topLiked = topNBy(likePool, "liked", 10);
  const topCollected = options.needDetailRead ? topNBy(detailSuccess, "collected", 10) : [];
  const topCommented = options.needDetailRead ? topNBy(detailSuccess, "commented", 10) : [];

  const summaryParts = [
    `采集帖子 <strong>${result.collectedCount || all.length}</strong> 条`,
  ];

  if (result.detailRead) {
    summaryParts.push(`点开读取 <strong>${result.detailReadCount}</strong> 条`);
    summaryParts.push(`成功识别 <strong>${detailSuccess.length}</strong> 条`);
    if (detailFailed.length) {
      summaryParts.push(`识别失败 <strong>${detailFailed.length}</strong> 条`);
    }
  }

  summaryEl.innerHTML = summaryParts.join("，");
  summaryEl.classList.remove("hidden");

  const cards = [renderRankCard("点赞", "liked", topLiked)];
  if (options.needDetailRead) {
    cards.push(renderRankCard("收藏", "collected", topCollected));
    cards.push(renderRankCard("评论", "commented", topCommented));
  }

  resultCardsEl.innerHTML = cards.join("");
  resultCardsEl.classList.remove("hidden");

  latestExportRows = buildExportRows(
    all,
    options,
    topLiked,
    topCollected,
    topCommented
  );
  latestExportFilename = buildExportFilename(tab.url, options.needDetailRead);
  updateExportButtonState();

  if (result.stopReason === "end") {
    if (result.detailRead && detailFailed.length) {
      const reasonCounter = new Map();
      detailFailed.forEach((item) => {
        const key = item.error || "未知原因";
        reasonCounter.set(key, (reasonCounter.get(key) || 0) + 1);
      });
      const [topReason, topCount] = Array.from(reasonCounter.entries()).sort((a, b) => b[1] - a[1])[0];
      setStatus(`已完成，失败 ${detailFailed.length} 条（主要原因：${topReason} ×${topCount}）`);
    } else {
      setStatus("已到达底部并自动停止，统计完成。");
    }
  } else {
    if (result.detailRead && detailFailed.length) {
      const reasonCounter = new Map();
      detailFailed.forEach((item) => {
        const key = item.error || "未知原因";
        reasonCounter.set(key, (reasonCounter.get(key) || 0) + 1);
      });
      const [topReason, topCount] = Array.from(reasonCounter.entries()).sort((a, b) => b[1] - a[1])[0];
      setStatus(`已手动停止并完成统计，失败 ${detailFailed.length} 条（主要原因：${topReason} ×${topCount}）`);
    } else {
      setStatus("已手动停止并完成当前结果统计。");
    }
  }
}

async function stopRun() {
  if (!isRunning || !runningTabId) return;

  runBtn.disabled = true;
  setStatus("已请求停止，正在收尾，请稍候...");

  try {
    await requestStop(runningTabId);
  } catch (error) {
    setStatus(`停止信号发送失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    runBtn.disabled = false;
  }
}

runBtn.addEventListener("click", async () => {
  if (isRunning) {
    await stopRun();
    return;
  }

  runBtn.disabled = true;

  try {
    await startRun();
  } catch (error) {
    setStatus(`失败：${error instanceof Error ? error.message : String(error)}`);
  } finally {
    isRunning = false;
    runningTabId = null;
    setRunButtonIdle();
    setOptionsDisabled(false);
  }
});
updateExportButtonState();
