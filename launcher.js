// Globals: $ (jQuery), axios, shortcutLetter (utils/shortcuts.js),
// pickDueSchedule/isValidTime/scheduleKey (utils/schedule.js),
// isValidZoomId/formatZoomId/plainText/shortBroadcastTitle (utils/links.js)
// and launcher (preload.js), the only bridge to the main process

// The CSP blocks style attributes, so elements start hidden via [data-hidden].
// Hand that over to jQuery so .show()/.fadeIn() restore the stylesheet display.
function initHidden($root) {
  $root
    .find("[data-hidden]")
    .addBack("[data-hidden]")
    .hide()
    .removeAttr("data-hidden");
}
initHidden($(document.body));

// Text under the wait overlay's icon
function setWaitMessage(message) {
  $("#pleaseWaitMessage").text(message || "Please wait…");
}

// The progress bar on the wait overlay; null hides it
function setLoadingProgress(percent) {
  const visible = percent !== null && percent !== undefined;
  $("#loadingProgress").val(visible ? percent : 0);
  $("#loadingProgress").parent().toggle(visible);
}

// Tells the user something failed, above every screen and overlay
let noticeTimer = null;
function showNotice(message) {
  console.warn("[NOTICE] " + message);
  $("#noticeText").text(message);
  $("#notice").stop(true, true).fadeIn("fast");
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $("#notice").fadeOut(), 10000);
}
$("#noticeClose").on("click", () => {
  clearTimeout(noticeTimer);
  $("#notice").fadeOut("fast");
});

// Briefly shows "Saved" (or another confirmation) next to Go back
function flashSaved(text = "Saved") {
  $("#savedIndicatorText").text(text);
  $("#savedIndicator").stop(true, true).fadeIn("fast").delay(2000).fadeOut();
}

// prefs.json is written with its keys sorted, so it diffs cleanly
function prefsJson() {
  return prefsToJson(prefs);
}
function savePrefs({ quiet = false } = {}) {
  launcher
    .writePrefs(prefsJson())
    .then((ok) => {
      if (!ok) showNotice("Your settings could not be saved.");
      else if (!quiet) flashSaved();
    })
    .catch((err) => {
      console.error(err);
      showNotice("Your settings could not be saved.");
    });
}

//          green        pink         blue         deeporange   purple       yellow        cyan        brown
const colors = [
  "#00e676",
  "#ff80ab",
  "#64b5f6",
  "#ffb74d",
  "#ea80fc",
  "#ffff8d",
  "#18ffff",
  "#bcaaa4",
];
let scheduledActionInfo = { items: {} };
let broadcastStrings = {};
let prefs = {};

// Map of action key -> jQuery button selector for advanced actions (Shutdown/Remote/Settings/Close)
let actionShortcutMap = new Map();

// After this long offline, offer a way out (the app is useless without internet)
const OFFLINE_QUIT_DELAY_MS = 10000;
let offlineQuitTimer = null;
// Use axios default adapter selection (XHR in renderer, HTTP in Node)
function checkInternet(online) {
  if (online) {
    clearTimeout(offlineQuitTimer);
    offlineQuitTimer = null;
    $("#btnOfflineQuit").hide();
    $("#overlayInternetCheck").fadeIn("fast", () => {
      $("#overlayInternetFail").stop().hide();
    });
    launcher.autoUpdate();
  } else {
    $("#overlayInternetFail").fadeIn("fast", () => {
      $("#overlayInternetCheck").stop().hide();
    });
    offlineQuitTimer ??= setTimeout(() => {
      $("#btnOfflineQuit").fadeIn();
    }, OFFLINE_QUIT_DELAY_MS);
    setTimeout(updateOnlineStatus, 1000);
  }
}
const updateOnlineStatus = async () => {
  let online = false;
  try {
    online = await launcher.isOnline();
  } catch (err) {
    console.error(err);
  }
  checkInternet(online);
};
updateOnlineStatus().catch(console.error);
$("#btnOfflineQuit").on("click", () => launcher.quit());
launcher.onHideThenShow((message) => {
  $("#overlay" + message[1]).fadeIn(400, () => {
    $("#overlay" + message[0]).hide();
  });
});
launcher.onUpdateDownloadProgress((message) => {
  const percent = Math.min(100, Math.max(0, Number(message[0]) || 0));
  $("#updateProgress").val(percent);
});
launcher.onMacUpdate(() => {
  $("#btn-mac-update")
    .click(function () {
      launcher.openReleasesPage();
    })
    .parent()
    .fadeIn();
});
// The main process can send goAhead more than once (e.g. the updater's error
// event and its rejected promise); only the first one starts the app.
let goAheadStarted = false;
// Everything shown before startup can continue. A failed update download used
// to leave UpdateAvailable on top of the app; a fast failure can also arrive
// while InternetCheck/UpdateCheck are still fading.
const startupOverlays =
  "#overlayInternetCheck, #overlayInternetFail, #overlayUpdateCheck, #overlayUpdateAvailable, #overlayUpdateDownloaded";
launcher.onGoAhead(() => {
  if (goAheadStarted) {
    $(startupOverlays).stop(true, true).hide();
    return;
  }
  goAheadStarted = true;
  $("#overlayPleaseWait").fadeIn(400, () => {
    $(startupOverlays).stop(true, true).hide();
    goAhead().catch(console.error);
  });
});
// Not every Zoom meeting has a passcode, but a forgotten one is an easy
// mistake: an empty passcode doesn't block saving, but is outlined in amber
// with a note under it
let passcodeHints = 0;
function updatePasscodeWarnings() {
  $(".links tbody .zoomPassword").each(function () {
    const empty = !this.value;
    const $hint = $(this).closest(".linkDetails").find(".passcode-hint");
    $(this)
      .toggleClass("passcode-empty", empty)
      .attr("aria-describedby", empty ? $hint.attr("id") : null);
    $hint.toggle(empty);
  });
}
$(".links tbody").on("input", ".zoomPassword", updatePasscodeWarnings);
$(".links tbody").on("change", "input, select", function () {
  $(".links tbody input:visible, .links tbody select:visible")
    .removeClass("is-invalid")
    .filter(function () {
      // Not every Zoom meeting has a passcode: an empty one gets a warning
      // instead (updatePasscodeWarnings)
      if ($(this).hasClass("zoomPassword")) return false;
      return (
        !this.value ||
        ($(this).hasClass("zoomId") && !isValidZoomId(this.value))
      );
    })
    .addClass("is-invalid");
  updatePasscodeWarnings();
  updateScheduleTargets();
  // Rows being restored at startup are briefly invalid; don't react to that
  if (!$(this).hasClass("initializing")) validateSettings();
});
// Each startup step is isolated so that one failure (jw-cdn down, unreadable
// or corrupt prefs, ...) can never leave the app stuck on the wait overlay.
// Nothing here waits for jw-cdn, which can be slow or down: the JW
// Broadcasting language list (only used in Settings) and JW Broadcasting
// itself fill in when they arrive.
async function goAhead() {
  languageRefresh().catch(console.error);
  let prefsOk = true;
  let firstRun = false;
  try {
    const savedPrefs = await launcher.readPrefs();
    firstRun = savedPrefs === null;
    if (!firstRun) {
      const parsed = JSON.parse(savedPrefs);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        throw new Error("prefs.json does not contain an object");
      }
      prefs = parsed;
      updateCleanup();
    }
  } catch (err) {
    console.error("Could not load prefs", err);
    prefs = {};
    prefsOk = false;
  }
  try {
    prefsInitialize();
    processSettings();
  } catch (err) {
    console.error(err);
  }
  try {
    $("#version span.badge").text("v" + (await launcher.getVersion()));
  } catch (err) {
    console.error(err);
  }
  $("#overlayPleaseWait").fadeOut();
  $("#welcomeAlert").toggle(firstRun);
  if (!prefsOk) {
    showNotice(
      "Your settings file could not be read. Please check your settings.",
    );
  }
  if (firstRun || !prefsOk) toggleScreen("overlaySettings", "show");
  // Initialize scoped keyboard shortcuts on first load
  setShortcutScope("home");
  scheduleLoader();
}
// Centralized, scoped keyboard shortcuts
let currentKeyHandler = null;
let currentShortcutScope = null; // one of: 'home' | 'featured' | 'streaming' | 'player'

function unregisterShortcuts() {
  if (currentKeyHandler) {
    globalThis.removeEventListener("keyup", currentKeyHandler, true);
    currentKeyHandler = null;
  }
}

// Clicks the item a letter stands for: "a" is the first
function clickByLetter(event, key, $items) {
  const index = key.codePointAt(0) - 97;
  if (index < 0) return;
  event.preventDefault();
  $items.eq(index).click();
}
function onHomeKey(event, key) {
  if (key === "escape") return; // nothing to do
  // The action buttons take letters from z backwards
  if (actionShortcutMap.has(key)) {
    event.preventDefault();
    $(actionShortcutMap.get(key)).click();
    return;
  }
  const linksCount = $(".links tbody tr").filter(function () {
    return $(this).find(".linkName").val() !== "";
  }).length;
  // JW Broadcasting's letter does nothing while it is hidden (no language,
  // or jw-cdn hasn't sent its videos)
  if (key === letterFor(linksCount)) {
    event.preventDefault();
    if (broadcastVideos > 0) $("#broadcast1button").click();
  } else {
    clickByLetter(event, key, $(".actions .buttonContainer button"));
  }
}
// JW Broadcasting and JW Stream: Esc goes home, letters pick a video (unless
// one is playing)
function onVideosKey(event, key, homeButton, tiles) {
  if (key === "escape") {
    event.preventDefault();
    $(homeButton).click();
  } else if (!$("#closeButton").is(":visible")) {
    clickByLetter(event, key, $(tiles));
  }
}
const scopeKeyHandlers = {
  home: onHomeKey,
  featured: (event, key) =>
    onVideosKey(event, key, "#btnGoHome", ".featuredVideos .tile"),
  streaming: (event, key) =>
    onVideosKey(event, key, "#btnGoHome2", ".streamingVideos .tile"),
  player: (event, key) => {
    if (key === "x" || key === "escape") {
      event.preventDefault();
      $("#closeButton").click();
    }
  },
};
function setShortcutScope(scope) {
  unregisterShortcuts();
  currentShortcutScope = scope;
  currentKeyHandler = function (event) {
    // "a".."z" or "escape"; null for anything that isn't a shortcut
    const key = shortcutLetter(event);
    if (key === null) return;
    // Esc cancels a scheduled launch's countdown
    if (key === "escape" && $("#overlayScheduledAction").is(":visible")) {
      event.preventDefault();
      $("#btnCancelScheduled").click();
      return;
    }
    if ($("#overlayPleaseWait").is(":visible")) return;
    // If any overlay other than videos/video player is visible, ignore shortcuts
    if ($(".overlay:visible").not("#videos, #videoPlayer").length > 0) return;
    scopeKeyHandlers[currentShortcutScope]?.(event, key);
  };
  globalThis.addEventListener("keyup", currentKeyHandler, true);
}
$("#overlaySettings tbody").on("click", ".btn-delete", function () {
  let parentTable = $(this).closest("tbody");
  const isLinks = parentTable.closest("table").hasClass("links");
  $(this).closest("tr").remove();
  let lastInput = parentTable.find("tr").last().find("input").first();
  if (lastInput.length) {
    lastInput.change();
  } else if (isLinks) {
    $("#linkArray").val("[]").change();
  } else if (parentTable.closest("table").hasClass("schedule")) {
    $("#scheduleArray").val("[]").change();
  }
  // Schedules that pointed at a deleted link lose their target
  if (isLinks) updateScheduleTargets();
});
$(".links tbody").on("change", ".streamUrl", function () {
  $(this).val(streamLinkInput($(this).val()));
});
// Shown the way Zoom groups meeting IDs; validity is checked on the digits
$(".links tbody").on("change", ".zoomId", function () {
  $(this).val(formatZoomId($(this).val()));
});
// .linkId is included because it is the row's last input, which is what the
// drag-and-drop handler fires "change" on after a reorder
$(".links tbody").on("change", ".linkName, .linkDetails input, .linkId", function () {
  let linkArray = [];
  $(".links tbody tr").each(function () {
    if ($(this).find(".linkType").val().length > 0) {
      linkArray.push(
        $(this)
          .find(".linkType, .linkName, .linkDetails input, .linkId")
          .map(function () {
            return $(this).val();
          })
          .get(),
      );
    }
  });
  if ($(".links tbody tr .is-invalid:visible").length === 0)
    $("#linkArray").val(JSON.stringify(linkArray)).change();
});
$(".links tbody").on("change", ".linkType", function () {
  let linkType = $(this).val();
  let thisRow = $(this).closest("tr");
  thisRow.find(".linkDetails").empty();
  thisRow.find(".linkName").val("").toggle(!!linkType);
  if (linkType === "zoom") {
    thisRow
      .find(".linkDetails")
      .append(
        "<div class='input-group'><span class='input-group-text'>ID</span><input type='text' inputmode='numeric' class='form-control zoomId dynamic-field' placeholder='123 456 7890' aria-label='Zoom meeting ID (9 to 12 digits)' /><span class='input-group-text'>Passcode</span><input type='text' class='form-control zoomPassword dynamic-field' placeholder='if there is one' aria-label='Zoom meeting passcode, if there is one' /></div>" +
          "<div class='form-text passcode-hint' data-hidden><i class='fas fa-fw fa-triangle-exclamation' aria-hidden='true'></i> No passcode. If this meeting has one, add it here, or Zoom will ask for it every time.</div>",
      );
    thisRow.find(".passcode-hint").attr("id", "passcodeHint" + ++passcodeHints);
  } else if (linkType === "stream") {
    thisRow
      .find(".linkDetails")
      .append(
        "<div class='input-group'><span class='input-group-text'>https://fle.stream.jw.org/</span><input type='text' class='form-control streamUrl dynamic-field' placeholder='t/ABCDEFGHIJKLOMNOPQRSTUVWXYZ' aria-label='JW Stream share link' /></div>",
      );
  }
  thisRow.find("input:not(.linkId, .zoomPassword)").addClass("is-invalid");
  updatePasscodeWarnings();
  if (!$(this).hasClass("initializing")) validateSettings();
});
$(".schedule tbody").on("change", "input, select", function () {
  $(".schedule tbody input, .schedule tbody select")
    .removeClass("is-invalid")
    .filter(function () {
      // The time mask lets 24:00-29:59 through; those would never fire
      return (
        !this.value ||
        ($(this).hasClass("triggerTime") && !isValidTime(this.value))
      );
    })
    .addClass("is-invalid");
  let scheduleArray = [];
  $(".schedule tbody tr").each(function () {
    scheduleArray.push(
      $(this)
        .find("input, select")
        .map(function () {
          return $(this).val();
        })
        .get(),
    );
  });
  if ($(".schedule tbody tr .is-invalid:visible").length === 0) {
    $("#scheduleArray").val(JSON.stringify(scheduleArray)).change();
  } else {
    validateSettings();
  }
});
// Fills the JW Broadcasting language list. If jw-cdn is unreachable (or its
// responses change shape), keeps the saved language selectable and retries.
// It can arrive while Settings is open, so it only updates the options and
// leaves the select2 control (set up by prefsInitialize) in place.
const LANGUAGE_RETRY_MS = 60000;
async function languageRefresh() {
  const [featured, latest, languages] = await Promise.all([
    getJson("https://b.jw-cdn.org/apis/mediator/v1/categories/E/StudioFeatured"),
    getJson("https://b.jw-cdn.org/apis/mediator/v1/categories/E/LatestVideos"),
    getJson(
      "https://b.jw-cdn.org/apis/mediator/v1/languages/E/all?clientType=www",
    ),
  ]);
  const media = [
    ...(featured?.category?.media ?? []),
    ...(latest?.category?.media ?? []),
  ];
  const availLangs = new Set(
    media.flatMap((item) => item?.availableLanguages ?? []),
  );
  const langList = Object.values(languages?.languages ?? {}).filter(
    (lang) => lang && availLangs.has(lang.code),
  );
  const $select = $("#broadcastLang");
  if (langList.length > 0) {
    $select
      .find("option")
      .filter((_, option) => option.value !== "")
      .remove();
    for (const lang of langList) {
      $select.append(
        $("<option>", {
          value: lang.code,
          text: lang.vernacular + " (" + lang.name + ")",
        }),
      );
    }
    // Replacing the options cleared the selection: put the saved one back
    // (change.select2 only redraws the control; it doesn't save anything)
    ensureLanguageOption(prefs.broadcastLang);
    $select.val(prefs.broadcastLang || "").trigger("change.select2");
  } else {
    console.error("Could not load the JW Broadcasting language list");
    setTimeout(() => {
      languageRefresh().catch(console.error);
    }, LANGUAGE_RETRY_MS);
  }
}
// JW Broadcasting is optional: clearing the language hides its button
function initLanguageSelect() {
  ensureLanguageOption(prefs.broadcastLang);
  $("#broadcastLang")
    .val(prefs.broadcastLang || "")
    .select2({
      width: "100%",
      allowClear: true,
      placeholder: "None (hide JW Broadcasting)",
    });
}
// Make sure the saved language stays selected even when the list is missing it
function ensureLanguageOption(code) {
  if (!code) return;
  const $select = $("#broadcastLang");
  const exists = $select
    .find("option")
    .filter((_, option) => option.value === code).length;
  if (!exists) $select.append($("<option>", { value: code, text: code }));
}
// Each link has a stable id so schedules keep pointing at the same link when
// links are reordered or deleted. The hidden .linkId input is the row's last
// input, so it is saved as the last element of the row's linkArray entry
// (older versions ignore it; older entries without one get a new id).
function newLinkId() {
  return "l" + crypto.randomUUID().replaceAll("-", "").slice(0, 12);
}
// Drag handle, move up/down and delete buttons, shared by links and schedules.
// Delete is always shown, so a row added by mistake can be removed.
function rowControls(deleteLabel, deleteClass) {
  return (
    "<span class='drag-handle' aria-hidden='true' title='Drag to reorder'><i class='fas fa-grip-vertical'></i></span>" +
    "<button type='button' class='btn btn-outline-secondary btn-move me-1' data-move='up' aria-label='Move up' title='Move up'><i class='fas fa-arrow-up' aria-hidden='true'></i></button>" +
    "<button type='button' class='btn btn-outline-secondary btn-move me-1' data-move='down' aria-label='Move down' title='Move down'><i class='fas fa-arrow-down' aria-hidden='true'></i></button>" +
    `<button type='button' class='btn btn-outline-danger btn-delete ${deleteClass}' aria-label='${deleteLabel}' title='${deleteLabel}'><i class='fas fa-trash-alt' aria-hidden='true'></i></button>`
  );
}
function addNewLink() {
  $(".links tbody").append(
    "<tr draggable='true'><td><select class='form-select linkType dynamic-field' aria-label='Link type'><option value='' hidden>Choose a type</option><option value='zoom'>Zoom</option><option value='stream'>JW Stream</option></select></td><td><input type='text' class='form-control linkName dynamic-field' data-hidden placeholder='e.g. Midweek meeting' aria-label='Button label' /></td><td><div class='linkDetails input-group'></div></td><td class='text-end text-nowrap'><input type='hidden' class='linkId dynamic-field' />" +
      rowControls("Delete this link", "btn-delete-link") +
      "</td></tr>",
  );
  const $row = $(".links tbody tr").last();
  initHidden($row);
  $row.find(".linkId").val(newLinkId());
  $row.find(".linkType").addClass("is-invalid");
}
// Link rows that are shown as buttons (the ones with a name), in order
function namedLinkRows() {
  return $(".links tbody tr").filter(function () {
    return $(this).find(".linkName").val() !== "";
  });
}
function addNewSchedule() {
  $(".schedule tbody").append(
    "<tr draggable='true'><td><select class='form-select triggerDay dynamic-field is-invalid' aria-label='Day'><option value='' hidden>Choose a day</option><option value='1'>Monday</option><option value='2'>Tuesday</option><option value='3'>Wednesday</option><option value='4'>Thursday</option><option value='5'>Friday</option><option value='6'>Saturday</option><option value='0'>Sunday</option></select></td><td><input type='time' class='form-control triggerTime dynamic-field is-invalid' aria-label='Time' /></td><td><select class='form-select targetAction dynamic-field is-invalid' aria-label='Link to open'><option value='' hidden>Choose a link</option></select></td><td class='text-end text-nowrap'>" +
      rowControls("Delete this schedule", "btn-delete-schedule") +
      "</td></tr>",
  );
  updateScheduleTargets();
}
// Rebuilds every schedule's target list from the current links. A schedule
// whose link was deleted loses its target and is flagged as invalid.
function updateScheduleTargets() {
  const links = namedLinkRows()
    .map(function () {
      return {
        id: $(this).find(".linkId").val(),
        label:
          $(this).find(".linkName").val() +
          " - " +
          $(this).find(".linkType option:selected").text(),
      };
    })
    .get();
  $(".schedule select.targetAction").each(function () {
    const $sel = $(this);
    const current = $sel.val();
    $sel
      .find("option")
      .filter((_, option) => option.value !== "")
      .remove();
    for (const link of links) {
      $sel.append($("<option>", { value: link.id, text: link.label }));
    }
    const kept = links.some((link) => link.id === current);
    $sel.val(kept ? current : "");
    if (current && !kept) $sel.change();
  });
}
// Schedules saved before link ids existed point at a link by its position
// among the named links; convert those to the link's id.
function migrateScheduleTarget(target) {
  if (!/^\d+$/.test(String(target ?? ""))) return target;
  const row = namedLinkRows().eq(Number(target));
  return row.length ? row.find(".linkId").val() : "";
}
const JW_CDN = "https://b.jw-cdn.org/apis/mediator/v1/";
// JW Broadcasting loads in the background: the home screen doesn't wait for
// it, and its button shows once it has videos. Every settings change starts a
// new load; an older one that answers late (or times out) is ignored, so it
// can't replace what a newer one showed. If jw-cdn can't be reached, it tries
// again every minute.
const BROADCAST_RETRY_MS = 60000;
let broadcastLoads = 0;
let broadcastRetryTimer = null;
let broadcastVideos = 0; // videos on the JW Broadcasting screen
async function broadcastLoad() {
  const load = ++broadcastLoads;
  clearTimeout(broadcastRetryTimer);
  let videos = 0;
  const lang = prefs.broadcastLang;
  if (lang) {
    const [req, featured, latest] = await Promise.all([
      getJson(JW_CDN + "translations/" + lang),
      getJson(`${JW_CDN}categories/${lang}/StudioFeatured?detailed=0&clientType=www`),
      getJson(`${JW_CDN}categories/${lang}/LatestVideos?detailed=0&clientType=www`),
    ]);
    if (load !== broadcastLoads) return;
    // Fall back to English labels if the translations can't be fetched
    broadcastStrings = {
      ttlHome: "JW Broadcasting",
      btnStillWatchingGoBack: "Go back",
      ...req?.translations?.[lang],
    };
    renderBroadcastButton();
    $("#lblGoHome, #lblGoHome2").text(
      plainText(broadcastStrings.btnStillWatchingGoBack) || "Go back",
    );
    videos = showFeaturedVideos(featured, latest);
    if (!featured && !latest) {
      broadcastRetryTimer = setTimeout(() => {
        broadcastLoad().catch(console.error);
      }, BROADCAST_RETRY_MS);
    }
  }
  broadcastVideos = videos;
  // Hidden without a language, and when no video could be loaded
  $("#broadcast1button")
    .parent()
    .toggle(videos > 0);
  buttonHeight(videos);
}
// The JW Broadcasting button comes after the link buttons, in the next colour
function renderBroadcastButton() {
  const position = namedLinkRows().length;
  const label =
    prefs.labelBroadcast?.trim() ||
    shortBroadcastTitle(broadcastStrings.ttlHome);
  $("#broadcast1button")
    .css("background-color", colors[position % colors.length])
    .empty()
    .append(
      $("<div>").append($("<kbd>").text(String.fromCodePoint(65 + position))),
      $("<span>").addClass("link-label").text(label),
    );
}
// Fills the JW Broadcasting screen from jw-cdn's two video lists (null for a
// list that couldn't be fetched); returns how many videos it shows
function showFeaturedVideos(featured, latest) {
  // De-duplicate by guid before keeping 16 (the two lists overlap, and
  // they are separate objects, so an identity check never matched), and
  // skip anything without a playable file
  const seen = new Set();
  const allVideos = [
    ...(featured?.category?.media ?? []),
    ...(latest?.category?.media ?? []),
  ]
    .filter((item) => {
      const playable = item?.files?.at(-1)?.progressiveDownloadURL;
      if (!item?.guid || !playable || seen.has(item.guid)) return false;
      seen.add(item.guid);
      return true;
    })
    .slice(0, 16);
  $(".featuredVideos > div:not(:first)").remove();
  allVideos.forEach((video, index) => {
    const videoUrl = video.files.at(-1).progressiveDownloadURL;
    $(".featuredVideos").append(
      buildTile({
        key: String.fromCodePoint(66 + index),
        title: video.title,
        thumbnail: video.images?.pnr?.lg,
        onClick: () => playVideo(videoUrl),
      }),
    );
  });
  $(".featuredVideos > div").css(
    "height",
    rowHeight($(".featuredVideos > div").length, 5),
  );
  return allVideos.length;
}
// A JW Broadcasting or JW Stream tile: shortcut key and title over the
// video's picture. Built with text(), so a title can't inject markup.
function buildTile({ key, title, date, thumbnail, data = {}, onClick }) {
  const $button = $("<button>", { type: "button" })
    .addClass("tile tile-cover rounded h-100 w-100")
    .append(
      $("<span>")
        .addClass("tile-body")
        .append(
          $("<kbd>").addClass("tile-key").text(key),
          $("<span>").addClass("tile-title").text(plainText(title)),
          date ? $("<span>").addClass("tile-date").text(date) : null,
        ),
    );
  for (const [name, value] of Object.entries(data)) {
    $button.attr("data-" + name, value ?? "");
  }
  if (thumbnail) {
    $button.css("background-image", `url(${JSON.stringify(thumbnail)})`);
  }
  if (onClick) $button.on("click", onClick);
  return $("<div>").addClass("mt-0 pt-2").append($button);
}
// Opens the video player over the current screen. Only https video URLs
// from the JW APIs are played; anything else is refused.
function playVideo(url) {
  const notPlayable = () =>
    showNotice("This video could not be played. Try again in a moment.");
  let parsed;
  try {
    parsed = new URL(url);
  } catch {
    parsed = null;
  }
  if (parsed?.protocol !== "https:") {
    notPlayable();
    return;
  }
  $("#videoPlayer video").remove();
  const source = document.createElement("source");
  source.src = parsed.href;
  source.addEventListener("error", notPlayable);
  const video = document.createElement("video");
  video.controls = true;
  video.autoplay = true;
  video.append(source);
  $("#videoPlayer").append(video).fadeIn();
  setShortcutScope("player");
}
function buttonHeight(videos) {
  let links = $(".links tbody tr").filter(function () {
      return $(this).find(".linkName").val() !== "";
    }).length,
    broadcast = videos > 0 ? 1 : 0;
  $(".actions > div").css("height", rowHeight(broadcast + links, 3));
}
function generateButtons() {
  $(".actions .buttonContainer").remove();
  let links = $(".links tbody tr").filter(function () {
    return $(this).find(".linkName").val() !== "";
  });
  for (let link = 0; link < links.length; link++) {
    // Build container
    const $container = $("<div>").addClass("buttonContainer pt-2 flex-grow-1");

    // Build button
    const linkType = $(links[link]).find(".linkType").val();
    const linkName = $(links[link]).find(".linkName").val();
    const bgColor = colors[link % colors.length];

    // Collect link details safely (JSON, so a comma in a password survives)
    const linkDetails = JSON.stringify(
      $(links[link])
        .find(".linkDetails input")
        .map(function () {
          return $(this).val();
        })
        .get(),
    );

    // Button element
    const $button = $("<button>", {
      type: "button",
    })
      .addClass("align-items-center btn btn-lg flex-column h-100 w-100")
      // add linkType as a class without HTML concatenation
      .addClass("btn-" + linkType)
      // styles via css()
      .css({
        display: "flex",
        backgroundColor: bgColor,
      })
      // data attributes via attr()
      .attr("data-link-details", linkDetails)
      .attr("data-link-id", $(links[link]).find(".linkId").val());

    // Keyboard label
    const $kbdWrapper = $("<div>").append(
      $("<kbd>").text(letterFor(link).toUpperCase()),
    );

    // Text label (safe: text(), not html()); long labels are cut at 3 lines
    const $label = $("<span>").addClass("link-label").text(linkName);

    // Assemble button
    $button.append($kbdWrapper, $label);
    $container.append($button);

    // Append to actions
    $(".actions").append($container);
  }
  $(".actions").append($(".actions > .broadcastContainer"));
}
// jw-cdn answers in well under a second. A request that hangs is given up
// on, so that it fails (and is tried again) instead of waiting forever.
const JW_CDN_TIMEOUT_MS = 15000;
async function getJson(url) {
  try {
    const response = await axios.get(url, { timeout: JW_CDN_TIMEOUT_MS });
    return response.data;
  } catch (err) {
    console.error(url, err);
    return null;
  }
}
// linkArray/scheduleArray are stored as JSON strings of row arrays. Anything
// unreadable is treated as empty instead of aborting startup.
function parseRowsPref(pref) {
  const rows = parseRows(prefs[pref]);
  if (rows === null) console.error("Ignoring unreadable " + pref);
  return rows ?? [];
}
// The settings shown as a single control in Settings, by element id
const PREF_CONTROLS = [
  "linkArray",
  "scheduleArray",
  "labelShutdown",
  "labelRemoteAssistance",
  "labelSettings",
  "labelClose",
  "autoRunAtBoot",
  "enableShutdown",
  "enableRemoteAssistance",
  "enableClose",
  "enableShortcutShutdown",
  "enableShortcutRemoteAssistance",
  "enableShortcutSettings",
  "enableShortcutClose",
  // confirm toggles
  "confirmShutdown",
  "confirmRemoteAssistance",
  "confirmSettings",
  "confirmClose",
  "username",
  "labelBroadcast",
];
const VALUE_CONTROL_TYPES = new Set(["text", "select-one", "range", "hidden"]);
// Puts each saved setting in its control (a missing or empty one as null)
function fillPrefControls() {
  for (const pref of PREF_CONTROLS) {
    if (!prefs[pref]) prefs[pref] = null;
    const control = $("#" + pref)[0];
    if (VALUE_CONTROL_TYPES.has(control.type)) {
      $(control).val(prefs[pref]);
    } else if (control.type === "checkbox") {
      $(control).prop("checked", prefs[pref]);
    }
  }
}
// Rebuilds the Settings rows of the saved links
function restoreLinkRows() {
  const savedLinks = parseRowsPref("linkArray");
  if (savedLinks.length === 0) return;
  for (const [linkType, ...fields] of savedLinks) {
    addNewLink();
    const $row = $(".links tbody tr").last();
    $row
      .find(".linkType")
      .addClass("initializing")
      .val(linkType)
      .change()
      .removeClass("initializing is-invalid");
    fields.forEach((value, i) => {
      $row.find("input").eq(i).val(value).removeClass("is-invalid");
    });
  }
  $(".links tbody tr").last().find(".linkName").change();
}
// Rebuilds the Settings rows of the saved schedules
function restoreScheduleRows() {
  const savedSchedules = parseRowsPref("scheduleArray");
  if (savedSchedules.length === 0) return;
  for (const schedule of savedSchedules) {
    addNewSchedule();
    if (schedule.length > 2) schedule[2] = migrateScheduleTarget(schedule[2]);
    const $row = $(".schedule tbody tr").last();
    schedule.forEach((value, i) => {
      $row.find("input, select").eq(i).val(value).removeClass("is-invalid");
    });
  }
  $(".schedule tbody tr").last().find("input").first().change();
}
function prefsInitialize() {
  // Shutting the computer down by accident is costly: ask first, unless the
  // user turned that off (a saved false or null is kept as is)
  if (!("confirmShutdown" in prefs)) prefs.confirmShutdown = true;
  fillPrefControls();
  initLanguageSelect();
  restoreLinkRows();
  restoreScheduleRows();
  processSettings();
}
// Reusable confirmation overlay with keyboard shortcuts. For a destructive
// action Yes is red and No has the focus, so pressing Enter is the safe answer.
function showConfirm(message, { danger = false } = {}) {
  return new Promise((resolve) => {
    const $overlay = $("#overlayConfirm");
    const $yes = $("#overlayConfirmYes");
    const $no = $("#overlayConfirmNo");
    const previousFocus = document.activeElement;
    let done = false;
    const finish = (answer) => {
      if (done) return;
      done = true;
      $yes.off("click", onYes);
      $no.off("click", onNo);
      globalThis.removeEventListener("keyup", onKey, true);
      $overlay.fadeOut("fast");
      previousFocus?.focus?.();
      resolve(answer);
    };
    const onYes = () => finish(true);
    const onNo = () => finish(false);
    const onKey = (e) => {
      const key = shortcutLetter(e);
      if (key === "y") {
        e.preventDefault();
        onYes();
      } else if (key === "n" || key === "escape") {
        e.preventDefault();
        onNo();
      }
    };
    $("#overlayConfirmMessage").text(message);
    $yes.toggleClass("btn-danger", danger).toggleClass("btn-success", !danger);
    $yes.on("click", onYes);
    $no.on("click", onNo);
    globalThis.addEventListener("keyup", onKey, true);
    $overlay.fadeIn("fast", () => (danger ? $no : $yes).trigger("focus"));
  });
}
async function confirmIfNeeded(prefKey, message, proceedFn, options) {
  if (prefs[prefKey]) {
    const ok = await showConfirm(message, options);
    if (!ok) return;
  }
  await proceedFn();
}
function processSettings() {
  const defaultLabels = {
    Settings: "Settings",
    Shutdown: "Shutdown",
    RemoteAssistance: "Remote assistance",
    Close: "Close",
  };
  for (const label of ["Settings", "Shutdown", "RemoteAssistance", "Close"]) {
    $("#lbl" + label).text(prefs["label" + label] || defaultLabels[label]);
  }
  for (const enableMe of ["Shutdown", "RemoteAssistance"]) {
    $("#btn" + enableMe)
      .parent()
      .toggle(!!prefs["enable" + enableMe]);
  }
  // Close action visibility
  $("#btnCloseContainer").toggle(!!prefs.enableClose);
  launcher.setOpenAtLogin(prefs.autoRunAtBoot);
  // The link buttons and action shortcuts don't wait for JW Broadcasting,
  // which resizes the buttons again when it has loaded
  validateSettings();
  buttonHeight(broadcastVideos);
  updateActionShortcuts();
  renderActionShortcutBadges();
  broadcastLoad().catch(console.error);
}
function updateActionShortcuts() {
  // Close, Settings, Remote assistance, Shutdown get "z", "y", ... in turn
  actionShortcutMap = actionShortcuts(prefs);
}
function renderActionShortcutBadges() {
  // Clear existing badges
  $("#kbdShutdown, #kbdRemoteAssistance, #kbdSettings, #kbdClose").each(
    function () {
      $(this).html("").hide();
    },
  );
  // Helper to find key by selector
  const getKeyForSelector = (sel) => {
    for (const [k, v] of actionShortcutMap.entries()) if (v === sel) return k;
    return null;
  };
  const mapping = [
    { sel: "#btnShutdown", kbd: "#kbdShutdown" },
    { sel: "#btnRemoteAssistance", kbd: "#kbdRemoteAssistance" },
    { sel: "#btnSettings", kbd: "#kbdSettings" },
    { sel: "#btnClose", kbd: "#kbdClose" },
  ];
  for (const m of mapping) {
    const key = getKeyForSelector(m.sel);
    if (key)
      $(m.kbd)
        .html("<kbd>" + key.toUpperCase() + "</kbd>")
        .show();
  }
}
// Valid schedule rows from the Settings table, with the label of their target
function readSchedules() {
  return $(".schedule tbody tr")
    .filter(function () {
      return $(this).find(".is-invalid").length === 0;
    })
    .map(function () {
      return {
        triggerDay: $(this).find(".triggerDay").val(),
        triggerTime: $(this).find(".triggerTime").val(),
        targetAction: $(this).find(".targetAction").val(),
        label: $(this).find(".targetAction option:selected").text(),
      };
    })
    .get();
}
// Every 15 s while the home screen shows: launch at most one due schedule
// (see utils/schedule.js for the timing rules)
function scheduleLoader() {
  try {
    if ($("#home:visible").length > 0) {
      const now = new Date();
      const { due, superseded } = pickDueSchedule(
        readSchedules(),
        now,
        scheduledActionInfo.items,
      );
      // Other schedules in their window at the same time won't launch too
      for (const key of superseded) scheduledActionInfo.items[key] = now;
      if (due) startScheduledCountdown(due);
    }
  } catch (err) {
    console.error(err);
  }
  setTimeout(scheduleLoader, 15000);
}
// Shows the 10 s countdown, then clicks the target link's button unless the
// countdown was cancelled
function startScheduledCountdown({ schedule, key }) {
  console.log("[SCHEDULE] Triggering scheduled item: " + key);
  scheduledActionInfo.items[key] = { pending: true, since: new Date() };
  $("#actionDesc").text(schedule.label);
  const $overlay = $("#overlayScheduledAction");
  $overlay.data("sKey", key);
  $("#scheduledDelayProgress").val(0);
  $overlay
    .stop(true)
    .fadeIn()
    .delay(10000)
    .fadeOut(400, function () {
      if (!scheduledActionInfo.items[key]?.pending) return; // cancelled
      scheduledActionInfo.items[key] = new Date();
      $(".actions button")
        .filter(function () {
          return $(this).attr("data-link-id") === schedule.targetAction;
        })
        .first()
        .click();
    });
  let timeLeft = 10;
  const $countdown = $("#scheduledCountdown").text(`Starting in ${timeLeft} s`);
  const countdownTimer = setInterval(function () {
    timeLeft -= 1;
    $("#scheduledDelayProgress").val((10 - timeLeft) * 10);
    $countdown.text(timeLeft > 0 ? `Starting in ${timeLeft} s` : "Starting…");
    if (timeLeft <= 0 || !scheduledActionInfo.items[key]?.pending) {
      clearInterval(countdownTimer);
    }
  }, 1000);
}
// Shows or hides a screen over the home screen: "show", "hide", or (without
// an action) the opposite of now
function toggleScreen(screen, action = "") {
  const $screen = $("#" + screen);
  const hide =
    action === "hide" || (action !== "show" && $screen.is(":visible"));
  if (hide) {
    $("#home").show();
    $screen.fadeOut("fast");
  } else {
    $screen.fadeIn("fast");
    $(
      "#home" + (screen === "overlayPleaseWait" ? "" : ", #overlayPleaseWait"),
    ).hide();
  }
}
function updateCleanup() {
  try {
    for (const oldHidePref of ["Shutdown", "RemoteAssistance"]) {
      if ("hide" + oldHidePref in prefs) {
        prefs["enable" + oldHidePref] = !prefs["hide" + oldHidePref];
        delete prefs["hide" + oldHidePref];
      }
    }
    savePrefs({ quiet: true });
  } catch (err) {
    console.error(err);
  }
}
// The Zoom display name is only needed once there is a Zoom link
function updateUsernameValidity() {
  const hasZoomLink = $(".links tbody .linkType")
    .toArray()
    .some((select) => select.value === "zoom");
  const $username = $("#username");
  $username.toggleClass(
    "is-invalid",
    hasZoomLink && !String($username.val() ?? "").trim(),
  );
}
function validateSettings() {
  updateUsernameValidity();
  let configIsValid = $("#overlaySettings .is-invalid").length === 0;
  $(".btnSettings")
    .prop("disabled", !configIsValid)
    .toggleClass("btn-danger", !configIsValid)
    .toggleClass("btn-secondary", configIsValid);
  $("#invalidHint").toggle(!configIsValid);
  // "Saved" next to "Fix the fields…" reads as a contradiction
  if (!configIsValid) $("#savedIndicator").stop(true, true).hide();
  if (configIsValid) generateButtons();
  if (!configIsValid) toggleScreen("overlaySettings", "show");
  return configIsValid;
}
$(".btnSettings, #btnSettings").on("click", function () {
  toggleScreen("overlaySettings");
});
$("#btnCancelScheduled").on("click", function () {
  // stop(true) drops the queued fadeOut whose callback would launch the link
  $("#overlayScheduledAction").stop(true).fadeOut();
  const sKey = $("#overlayScheduledAction").data("sKey");
  // Cancelled counts as handled: it won't fire again for 12 hours
  if (sKey) scheduledActionInfo.items[sKey] = new Date();
});
$(
  "#overlaySettings input:not(.dynamic-field), #overlaySettings select:not(.dynamic-field)",
).on("change", function () {
  if ($(this).prop("tagName") == "INPUT") {
    if ($(this).prop("type") == "checkbox") {
      prefs[$(this).prop("id")] = $(this).prop("checked");
    } else if ($(this).prop("type") == "radio") {
      prefs[$(this).closest("div").prop("id")] = $(this)
        .closest("div")
        .find("input:checked")
        .val();
    } else if (
      $(this).prop("type") == "text" ||
      $(this).prop("type") == "password" ||
      $(this).prop("type") == "range" ||
      $(this).prop("type") == "hidden"
    ) {
      prefs[$(this).prop("id")] = $(this).val();
    }
  } else if ($(this).prop("tagName") == "SELECT") {
    prefs[$(this).prop("id")] = $(this).find("option:selected").val();
  }
  savePrefs();
  processSettings();
});
$("#autoRunAtBoot").on("change", function () {
  launcher.setOpenAtLogin(prefs.autoRunAtBoot);
});
$("#broadcastLang").on("change", function () {
  $(".featuredVideos > div:not(:first-of-type)").remove();
});
$("#btnShutdown").on("click", function () {
  confirmIfNeeded(
    "confirmShutdown",
    "Shut down this computer?",
    async () => {
      if (!(await launcher.powerOff())) {
        showNotice("This computer refused to shut down.");
      }
    },
    { danger: true },
  ).catch((err) => {
    console.error(err);
    showNotice("This computer could not be shut down.");
  });
});
$("#btnClose").on("click", function () {
  confirmIfNeeded("confirmClose", "Close JW Launcher?", () => launcher.quit(), {
    danger: true,
  }).catch(console.error);
});
$(".btn-add-link").on("click", function () {
  addNewLink();
  validateSettings();
});
$(".btn-add-schedule").on("click", function () {
  addNewSchedule();
  validateSettings();
});
$("#btnExport").on("click", function () {
  launcher
    .exportPrefs(prefsJson())
    .then((saved) => {
      if (saved) flashSaved("Exported");
    })
    .catch((err) => {
      console.error(err);
      showNotice("The settings file could not be saved.");
    });
});
// On success the main process reloads the window with the imported settings
$("#btnImport").on("click", function () {
  launcher
    .importPrefs()
    .then((result) => {
      if (result === "invalid") {
        showNotice("That file is not a JW Launcher settings file.");
      }
    })
    .catch((err) => {
      console.error(err);
      showNotice("The settings file could not be imported.");
    });
});
$("#closeButton").on("click", function () {
  $("#videoPlayer").fadeOut().find("video").remove();
  // Return to the appropriate shortcuts scope after closing player
  if ($("#videos").is(":visible")) {
    if ($(".streamingVideos").first().parent().is(":visible")) {
      setShortcutScope("streaming");
    } else if ($(".featuredVideos").first().parent().is(":visible")) {
      setShortcutScope("featured");
    }
  } else if ($("#home").is(":visible")) {
    setShortcutScope("home");
  }
});
$("#broadcast1button").on("click", function () {
  toggleScreen("videos", "show");
  $("#videos>div").show();
  $(".streamingVideos").first().parent().hide();
  $("#videoPlayer").hide();
  setShortcutScope("featured");
});
$("#btnGoHome, #btnGoHome2").on("click", function () {
  toggleScreen("videos", "hide");
  setShortcutScope("home");
});
// Requests to stream.jw.org go through here, so each answer is logged
async function streamRequest({ method = "get", path, data, headers }) {
  const url = "https://stream.jw.org" + path;
  const res = await axios.request({ method, url, data, headers });
  console.log(method.toUpperCase() + " " + url, res.status, res.data);
  return res;
}
const PRESIGN_PATH = "/api/v1/libraryBranch/program/presignURL";
// Plays a JW Stream program tile: JW Stream hands out a presigned address
// for its best download. Returns whether it played.
async function playStreamProgram(tile) {
  const $tile = $(tile);
  const guid = $tile.data("guid");
  const specialtyGuid = $tile.data("specialty");
  await streamRequest({
    method: "put",
    path: PRESIGN_PATH,
    data: {
      guid,
      specialtyGuid,
      url: $tile.data("playurl") || $tile.data("url"),
      audioUrl: $tile.data("audiourl") || "",
      programUrlType: "video",
      quality: $tile.data("quality") || "undefined",
      size: 0,
      legacyQuality: "",
      programType: "vod",
      isHome: true,
      isAudioOnly: false,
    },
    headers: { "X-Referer": "https://stream.jw.org/home?playerOpen=true" },
  });
  const { data: detail } = await streamRequest({
    path: `/api/v1/program/getByGuidForHome/vod/${guid}`,
    headers: { "content-type": undefined },
  });
  const download = preferredDownload(detail?.downloadUrls, ["720", "540", "360"]);
  if (!download?.url) return false;
  const { data: presigned } = await streamRequest({
    method: "put",
    path: PRESIGN_PATH,
    data: {
      guid,
      specialtyGuid,
      url: download.url,
      quality: download.quality || "undefined",
      size: download.size || 0,
      legacyQuality: download.legacyQuality || "",
      programType: detail.programType || "vod",
      isHome: true,
      isAudioOnly: false,
      category_categoryType: detail.category_categoryType,
      category_guid: detail.category_guid,
    },
  });
  playVideo(presignedUrlOf(presigned, download.url));
  return true;
}
// Bound to the tile button (.tile-cover) only: a selector that also matched an
// inner element ran this twice per click (once without the tile's data)
$(".streamingVideos").on("click", ".tile-cover", async function () {
  setWaitMessage("Loading the program…");
  toggleScreen("overlayPleaseWait", "show");
  let played = false;
  try {
    played = await playStreamProgram(this);
  } catch (err) {
    console.error(err);
  }
  if (!played) {
    showNotice("This program could not be played. Try again in a moment.");
  }
  toggleScreen("overlayPleaseWait", "hide");
});
// The connection details generateButtons() stored on a link button
function linkDetailsOf(button) {
  return parseLinkDetails($(button).attr("data-link-details"));
}
// Zoom takes a while to open; the wait overlay covers that time
const ZOOM_WAIT_SECONDS = 15;
$(".actions").on("click", ".btn-zoom", function () {
  const [meetingId, password] = linkDetailsOf(this);
  let elapsed = 0;
  const finish = () => {
    clearInterval(zoomTimer);
    setLoadingProgress(null);
  };
  const zoomTimer = setInterval(function () {
    elapsed += 1;
    setLoadingProgress((elapsed * 100) / ZOOM_WAIT_SECONDS);
    if (elapsed >= ZOOM_WAIT_SECONDS) finish();
  }, 1000);
  setWaitMessage("Opening Zoom…");
  setLoadingProgress(0);
  $("#overlayPleaseWait")
    .stop(true)
    .fadeIn()
    .delay(ZOOM_WAIT_SECONDS * 1000)
    .fadeOut();
  launcher
    .openZoom(meetingId, password, prefs.username)
    .catch((err) => {
      console.error(err);
      finish();
      $("#overlayPleaseWait").stop(true).fadeOut();
      showNotice("Zoom could not be opened. Check that Zoom is installed.");
    });
});
// HTTP statuses meaning JW Stream refused the share link (not a temporary error)
const STREAM_LINK_REJECTED = new Set([400, 401, 403, 404, 410]);
// Signs in to JW Stream with a share link's token
async function loginToStream(linkToken) {
  const headers = { "X-Referer": `https://stream.jw.org/${linkToken}` };
  await streamRequest({
    method: "post",
    path: "/api/v1/auth/login/share",
    data: { token: linkToken },
    headers,
  });
  await streamRequest({ path: "/api/v1/auth/whoami", headers });
  await streamRequest({
    path: `/api/v1/libraryBranch/library/link/${linkToken}`,
    headers,
  });
}
// Every program the signed-in link gives access to. The lists load together;
// one that fails is left out.
async function fetchStreamPrograms() {
  const categories = await streamRequest({
    path: "/api/v1/libraryBranch/home/category",
  });
  const categoryType = streamCategoryType(categories.data);
  const subCategories = await streamRequest({
    path: `/api/v1/libraryBranch/home/subCategory/${categoryType}`,
  });
  const keys = streamSpecialtyKeys(subCategories.data);
  let loaded = 0;
  const lists = await Promise.all(
    keys.map(async (key) => {
      try {
        const res = await streamRequest({
          path: `/api/v1/libraryBranch/home/vodProgram/specialty/${key}`,
        });
        return streamPrograms(res.data);
      } catch (err) {
        console.error(err);
        return [];
      } finally {
        loaded += 1;
        setLoadingProgress((loaded * 100) / keys.length);
      }
    }),
  );
  setLoadingProgress(null);
  return lists.flat();
}
// A program's title. Without one, its theme is looked up in the
// translations for its language (each language's file is fetched once).
async function streamProgramTitle(program, translationsFor) {
  if (program.title) return program.title;
  let title = streamThemeKey(program);
  if (title && program.languageCode) {
    try {
      title = (await translationsFor(program.languageCode))[title];
    } catch (err) {
      console.error(err);
    }
  }
  return (
    title || program.subcategory_name || program.categoryProgramType || "Program"
  );
}
function streamTranslations() {
  const byLanguage = new Map();
  return (languageCode) => {
    if (!byLanguage.has(languageCode)) {
      const path = `/assetsbWVkaWEK/translations/all/${languageCode}.json`;
      byLanguage.set(
        languageCode,
        streamRequest({ path }).then((res) => res.data ?? {}),
      );
    }
    return byLanguage.get(languageCode);
  };
}
// Adds a tile for each program that can be played, lettered from B
async function showStreamPrograms(programs) {
  const playable = programs
    .map((program) => ({ program, playUrl: streamPlayUrl(program) }))
    .filter(({ playUrl }) => playUrl);
  const translationsFor = streamTranslations();
  const titles = await Promise.all(
    playable.map(({ program }) => streamProgramTitle(program, translationsFor)),
  );
  playable.forEach(({ program, playUrl }, i) => {
    $(".streamingVideos").append(
      buildTile({
        key: letterFor(i + 1).toUpperCase(),
        title: titles[i],
        date: program.publishedDate
          ? new Date(Number.parseInt(program.publishedDate)).toLocaleDateString()
          : "",
        thumbnail: streamThumbnail(program),
        data: streamTileData(program, playUrl),
      }),
    );
  });
  $(".streamingVideos > div").css(
    "height",
    rowHeight($(".streamingVideos > div").length, 4),
  );
}
// A share link JW Stream refused is flagged in Settings; anything else (a
// network drop, a server error) is temporary, so the app goes back home,
// where scheduled launches keep being checked
function onStreamLoadFailed(err, link) {
  console.error(err);
  setLoadingProgress(null);
  if (STREAM_LINK_REJECTED.has(err?.response?.status)) {
    $(".streamUrl")
      .filter(function () {
        return $(this).val() === link;
      })
      .addClass("is-invalid");
    toggleScreen("overlaySettings", "show");
    showNotice("JW Stream refused this link. Check it in Settings.");
  } else {
    toggleScreen("overlayPleaseWait", "hide");
    showNotice("JW Stream could not be reached. Try again in a moment.");
  }
}
$(".actions").on("click", ".btn-stream", async function () {
  // Ensure we are in the videos overlay (streaming list view)
  $("#videos>div").hide();
  $(".streamingVideos").first().parent().show();
  toggleScreen("videos", "hide");
  setWaitMessage("Loading JW Stream programs…");
  toggleScreen("overlayPleaseWait", "show");
  const link = linkDetailsOf(this)[0];
  try {
    $(".streamingVideos > div:not(:first)").remove();
    await loginToStream(streamLinkToken(link));
    await showStreamPrograms(await fetchStreamPrograms());
    toggleScreen("videos");
    setShortcutScope("streaming");
  } catch (err) {
    onStreamLoadFailed(err, link);
  }
});
launcher.onQuickSupportProgress((percent) => {
  setLoadingProgress(percent);
});
// After the download, leave QuickSupport a moment to open before going home
const QUICKSUPPORT_WAIT_MS = 15000;
$("#btnRemoteAssistance").on("click", function () {
  const $button = $(this);
  const run = async () => {
    setWaitMessage("Downloading TeamViewer QuickSupport…");
    setLoadingProgress(0);
    $("#overlayPleaseWait").stop(true).fadeIn();
    $button.prop("disabled", true);
    try {
      if (await launcher.runQuickSupport()) {
        setWaitMessage("Starting TeamViewer QuickSupport…");
        $("#overlayPleaseWait").delay(QUICKSUPPORT_WAIT_MS).fadeOut();
      } else {
        $("#overlayPleaseWait").fadeOut();
        showNotice(
          "TeamViewer QuickSupport could not be downloaded or started.",
        );
      }
    } finally {
      setLoadingProgress(null);
      $button.prop("disabled", false);
    }
  };
  confirmIfNeeded(
    "confirmRemoteAssistance",
    "Start a remote assistance session?",
    run,
  ).catch((err) => {
    console.error(err);
    $("#overlayPleaseWait").stop(true).fadeOut();
    showNotice("TeamViewer QuickSupport could not be started.");
  });
});
$(document).on("select2:open", () => {
  document.querySelector(".select2-search__field").focus();
});
$(".btn-sort-schedules").on("click", function () {
  const fieldsOf = (tr) => ({
    triggerDay: $(tr).find(".triggerDay").val(),
    triggerTime: $(tr).find(".triggerTime").val(),
  });
  const table = $(".schedule tbody").get(0);
  Array.from(table.querySelectorAll("tr"))
    .sort((a, b) => compareSchedules(fieldsOf(a), fieldsOf(b)))
    .forEach((tr) => table.appendChild(tr));
  $(".schedule tbody input, .schedule tbody select").last().change();
});
let eventSrcElem, sourceRow;
$(".links tbody, .schedule tbody")
  .on("dragstart", "tr", function (e) {
    eventSrcElem = $(e.target).closest("tbody").get(0);
    sourceRow = $(e.target).closest("tr");
    if (sourceRow.find(".btn-delete:visible").length === 0) return false;
  })
  .on("dragover", "tr", function (e) {
    e.preventDefault();
    try {
      if (eventSrcElem === $(e.target).closest("tbody").get(0)) {
        let targetRow = $(e.target).closest("tr").get(0);
        let targetTableChildren = Array.from(
          $(e.target).closest("tbody").get(0).children,
        );
        if (
          targetTableChildren.indexOf(targetRow) >
          targetTableChildren.indexOf(sourceRow.get(0))
        ) {
          targetRow.after(sourceRow.get(0));
        } else if (
          targetTableChildren.indexOf(targetRow) <
          targetTableChildren.indexOf(sourceRow.get(0))
        ) {
          targetRow.before(sourceRow.get(0));
        }
      }
    } catch (err) {
      console.error(err);
    }
  })
  .on("dragend", "tr", function () {
    sourceRow.find("input, select").last().change();
  });
// Keyboard-friendly alternative to drag and drop. Like dragend, a change on
// the row's last field saves the new order.
$(".links tbody, .schedule tbody").on("click", ".btn-move", function () {
  const $row = $(this).closest("tr");
  if ($(this).attr("data-move") === "up") $row.prev().before($row);
  else $row.next().after($row);
  $row.find("input, select").last().change();
  // Moving the row took the focus away from the button
  $(this).trigger("focus");
});
