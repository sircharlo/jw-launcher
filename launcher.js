// Globals: $ (jQuery), axios, shortcutLetter (utils/shortcuts.js),
// pickDueSchedule/isValidTime/scheduleKey (utils/schedule.js)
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

// Use axios default adapter selection (XHR in renderer, HTTP in Node)
function checkInternet(online) {
  if (online) {
    $("#overlayInternetCheck").fadeIn("fast", () => {
      $("#overlayInternetFail").stop().hide();
    });
    launcher.autoUpdate();
  } else {
    $("#overlayInternetFail").fadeIn("fast", () => {
      $("#overlayInternetCheck").stop().hide();
    });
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
updateOnlineStatus();
launcher.onHideThenShow((message) => {
  $("#overlay" + message[1]).fadeIn(400, () => {
    $("#overlay" + message[0]).hide();
  });
});
launcher.onUpdateDownloadProgress((message) => {
  const dotsDone = Math.floor(Number.parseFloat(message[0]) / 10);
  $("#updatePercent i:nth-of-type(" + dotsDone + ")")
    .addClass("fa-circle text-primary")
    .removeClass("fa-dot-circle");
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
$(".links tbody").on("change", "input, select", function () {
  $(".links tbody input:visible, .links tbody select:visible")
    .removeClass("is-invalid")
    .filter(function () {
      return !this.value;
    })
    .addClass("is-invalid");
  $(this)
    .closest("tr")
    .find(".btn-delete-link")
    .toggle($(this).closest("tr").find(".linkType").val() !== "");
  updateScheduleTargets();
});
// Each startup step is isolated so that one failure (jw-cdn down, unreadable
// or corrupt prefs, ...) can never leave the app stuck on the wait overlay.
async function goAhead() {
  try {
    await languageRefresh();
  } catch (err) {
    console.error(err);
  }
  let prefsOk = true;
  try {
    const savedPrefs = await launcher.readPrefs();
    if (savedPrefs !== null) {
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
  if (!prefsOk) toggleScreen("overlaySettings", "show");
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

function setShortcutScope(scope) {
  unregisterShortcuts();
  currentShortcutScope = scope;
  currentKeyHandler = function (event) {
    // "a".."z" or "escape"; null for anything that isn't a shortcut
    const key = shortcutLetter(event);
    if (key === null || $("#overlayPleaseWait").is(":visible")) return;
    // If any overlay other than videos/video player is visible, ignore shortcuts
    if ($(".overlay:visible").not("#videos, #videoPlayer").length > 0) return;

    switch (currentShortcutScope) {
      case "home": {
        if (key === "escape") return; // nothing to do
        // First, check reverse alphabetical shortcuts for advanced actions
        if (actionShortcutMap.has(key)) {
          event.preventDefault();
          const sel = actionShortcutMap.get(key);
          try {
            $(sel).click();
          } catch (error) {
            console.error(error);
            return;
          }
          return;
        }
        const linksCount = $(".links tbody tr").filter(function () {
          return $(this).find(".linkName").val() !== "";
        }).length;
        const broadcastKey = String.fromCodePoint(
          linksCount + 65,
        ).toLowerCase();
        if (key === broadcastKey) {
          event.preventDefault();
          $("#broadcast1button").click();
        } else {
          const idx = key.codePointAt(0) - 97;
          if (idx >= 0) {
            event.preventDefault();
            $(".actions .buttonContainer button").eq(idx).click();
          }
        }
        break;
      }
      case "featured": {
        if (key === "escape") {
          event.preventDefault();
          $("#btnGoHome").click();
          return;
        }
        if (!$("#closeButton").is(":visible")) {
          const idx = key.codePointAt(0) - 97;
          if (idx >= 0) {
            event.preventDefault();
            $(".featuredVideos > div > div").eq(idx).click();
          }
        }
        break;
      }
      case "streaming": {
        if (key === "escape") {
          event.preventDefault();
          $("#btnGoHome2").click();
          return;
        }
        if (!$("#closeButton").is(":visible")) {
          const idx = key.codePointAt(0) - 97;
          if (idx >= 0) {
            event.preventDefault();
            $(".streamingVideos > div > div").eq(idx).click();
          }
        }
        break;
      }
      case "player": {
        if (key === "x" || key === "escape") {
          event.preventDefault();
          $("#closeButton").click();
        }
        break;
      }
    }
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
  let val = $(this).val();
  // If it's a full URL starting with https://, extract the last part after the last /
  if (val.startsWith("https://")) {
    val = val.split("/").pop();
  }
  // Also remove any existing prefix like https://fle.stream.jw.org/
  val = val.replace("https://fle.stream.jw.org/", "");
  $(this).val(val);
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
        "<div class='input-group input-group-sm'><span class='input-group-text'>ID</span><input type='text' class='form-control form-control-sm zoomId dynamic-field' placeholder='Zoom meeting ID' /><span class='input-group-text'>Password</span><input type='text' class='form-control form-control-sm zoomPassword dynamic-field' placeholder='Zoom meeting password' /></div>",
      );
    thisRow
      .find(".zoomId")
      .inputmask(
        ["999 999 999", "999 999 9999", "999 999 9999 9", "999 999 9999 99"],
        { clearIncomplete: true },
      );
  } else if (linkType === "stream") {
    thisRow
      .find(".linkDetails")
      .append(
        "<div class='input-group input-group-sm'><span class='input-group-text'>https://fle.stream.jw.org/</span><input type='text' class='form-control form-control-sm streamUrl dynamic-field' placeholder='t/ABCDEFGHIJKLOMNOPQRSTUVWXYZ' /></div>",
      );
  }
  thisRow.find("input:not(.linkId)").addClass("is-invalid");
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
  } else {
    console.error("Could not load the JW Broadcasting language list");
    setTimeout(() => {
      languageRefresh().catch(console.error);
    }, LANGUAGE_RETRY_MS);
  }
  ensureLanguageOption(prefs.broadcastLang);
  $select.val(prefs.broadcastLang || "").select2({ width: "100%" });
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
function addNewLink() {
  $(".links tbody").append(
    "<tr draggable='true'><td><select class='form-select form-select-sm linkType dynamic-field'><option value='' hidden>Select a type</option><option value='zoom'>Zoom</option><option value='stream'>JW Stream</option></select></td><td><input type='text' class='form-control form-control-sm linkName dynamic-field' data-hidden placeholder='Enter a meaningful description' /></td><td><div class='linkDetails input-group'></div></td><td class='text-end'><input type='hidden' class='linkId dynamic-field' /><button type='button' class='btn btn-light btn-sm btn-sort-schedule me-2 text-dark'><i class='fas fa-sort'></i></button><button type='button' class='btn btn-danger btn-sm btn-delete btn-delete-link' data-hidden><i class='fas fa-minus'></i></button></td></tr>",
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
    "<tr draggable='true'><td><select class='form-select form-select-sm triggerDay dynamic-field is-invalid'><option value='' hidden></option><option value='1'>Monday</option><option value='2'>Tuesday</option><option value='3'>Wednesday</option><option value='4'>Thursday</option><option value='5'>Friday</option><option value='6'>Saturday</option><option value='0'>Sunday</option></select></td><td><input type='text' class='form-control form-control-sm triggerTime dynamic-field is-invalid' /></td><td><select class='form-select form-select-sm targetAction dynamic-field is-invalid'><option value='' hidden></option></select></td><td class='text-end'><button type='button' class='btn btn-light btn-sm btn-sort-schedule me-2 text-dark'><i class='fas fa-sort'></i></button><button type='button' class='btn btn-danger btn-sm btn-delete btn-delete-schedule'><i class='fas fa-minus'></i></button></td></tr>",
  );
  $(".schedule tbody tr")
    .last()
    .find(".triggerTime")
    .inputmask({ regex: "[0-2]\\d:[0-5]\\d", clearIncomplete: true });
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
async function broadcastLoad() {
  var videos = 0;
  if (prefs.broadcastLang) {
    let req = await getJson(
      "https://b.jw-cdn.org/apis/mediator/v1/translations/" +
        prefs.broadcastLang,
    );
    // Fall back to English labels if the translations can't be fetched
    broadcastStrings = {
      ttlHome: "JW Broadcasting",
      btnStillWatchingGoBack: "Go back",
      ...req?.translations?.[prefs.broadcastLang],
    };
    $("#broadcast1button")
      .css(
        "background-color",
        colors[
          $(
            $(".links tbody tr").filter(function () {
              return $(this).find(".linkName").val() !== "";
            }).length % colors.length,
          )
        ],
      )
      .html(
        "<div><kbd>" +
          String.fromCharCode(
            $(".links tbody tr").filter(function () {
              return $(this).find(".linkName").val() !== "";
            }).length + 65,
          ) +
          "</kbd></div><div class='align-items-center flex-fill flex'>" +
          broadcastStrings.ttlHome +
          "</div>",
      );
    $("#lblGoHome").html(broadcastStrings.btnStillWatchingGoBack);
    $("#lblGoHome2").html(broadcastStrings.btnStillWatchingGoBack);
    try {
      const studioFeatured =
        (
          await getJson(
            "https://b.jw-cdn.org/apis/mediator/v1/categories/" +
              prefs.broadcastLang +
              "/StudioFeatured?detailed=0&clientType=www",
          )
        )?.category?.media ?? [];
      const latestVideos =
        (
          await getJson(
            "https://b.jw-cdn.org/apis/mediator/v1/categories/" +
              prefs.broadcastLang +
              "/LatestVideos?detailed=0&clientType=www",
          )
        )?.category?.media ?? [];
      // De-duplicate by guid before keeping 16 (the two lists overlap, and
      // they are separate objects, so an identity check never matched), and
      // skip anything without a playable file
      const seen = new Set();
      const allVideos = [...studioFeatured, ...latestVideos]
        .filter((item) => {
          const playable = item?.files?.at(-1)?.progressiveDownloadURL;
          if (!item?.guid || !playable || seen.has(item.guid)) return false;
          seen.add(item.guid);
          return true;
        })
        .slice(0, 16);
      $(".featuredVideos > div:not(:first)").remove();
      for (var featuredVideo of allVideos) {
        videos++;
        var featuredVideoElement = $(
          "<div class='mt-0 pt-2'><div class='flex-column flex-fill h-100 rounded flex tile-cover' data-url='" +
            featuredVideo.files.slice(-1)[0].progressiveDownloadURL +
            "'><div class='flex-column flex-fill p-2 flex tile-shade'><div><h5 class='kbd'><kbd class='tile-key'>" +
            String.fromCharCode(65 + videos) +
            "</kbd></h5></div><div class='align-items-center flex-fill flex-row flex'><h5 class='tile-text'>" +
            featuredVideo.title +
            "</h5></div></div></div></div>",
        ).click(function () {
          $("#videoPlayer")
            .append("<video controls autoplay></video>")
            .fadeIn();
          $("#videoPlayer video").append(
            "<source src='" + $(this).find("div").data("url") + "' / >",
          );
          setShortcutScope("player");
        });
        featuredVideoElement
          .find(".tile-cover")
          .css(
            "background-image",
            'url("' + (featuredVideo.images?.pnr?.lg ?? "") + '")',
          );
        $(".featuredVideos").append(featuredVideoElement);
      }
      $(".featuredVideos > div").css(
        "height",
        100 / Math.ceil($(".featuredVideos > div").length / 5) + "%",
      );
    } catch (err) {
      console.error(
        "[ERROR] https://b.jw-cdn.org/apis/mediator/v1/categories/" +
          prefs.broadcastLang +
          "/StudioFeatured?detailed=0&clientType=www",
      );
    }
    $("#broadcast1button")
      .parent()
      .toggle(videos > 0);
  }
  return videos;
}
function buttonHeight(broadcastVideos) {
  let links = $(".links tbody tr").filter(function () {
      return $(this).find(".linkName").val() !== "";
    }).length,
    broadcast = broadcastVideos > 0 ? 1 : 0;
  $(".actions > div").css(
    "height",
    100 / Math.ceil((broadcast + links) / 3) + "%",
  );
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
      $("<kbd>").text(String.fromCharCode(link + 65)),
    );

    // Text label (safe: text(), not html())
    const $label = $("<div>")
      .addClass("align-items-center flex-fill")
      .css("display", "flex")
      .text(linkName);

    // Assemble button
    $button.append($kbdWrapper, $label);
    $container.append($button);

    // Append to actions
    $(".actions").append($container);
  }
  $(".actions").append($(".actions > .broadcastContainer"));
}
async function getJson(url) {
  try {
    const response = await axios.get(url);
    return response.data;
  } catch (err) {
    console.error(url, err);
    return null;
  }
}
// linkArray/scheduleArray are stored as JSON strings of row arrays. Anything
// unreadable is treated as empty instead of aborting startup.
function parseRowsPref(pref) {
  if (!prefs[pref]) return [];
  try {
    const rows = JSON.parse(prefs[pref]);
    return Array.isArray(rows) ? rows.filter(Array.isArray) : [];
  } catch (err) {
    console.error("Ignoring unreadable " + pref, err);
    return [];
  }
}
function prefsInitialize() {
  for (var pref of [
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
  ]) {
    if (!Object.keys(prefs).includes(pref) || !prefs[pref]) {
      prefs[pref] = null;
    }
    if (
      $("#" + pref)[0].type == "text" ||
      $("#" + pref)[0].type == "select-one" ||
      $("#" + pref)[0].type == "range" ||
      $("#" + pref)[0].type == "hidden"
    ) {
      $("#" + pref).val(prefs[pref]);
    } else if ($("#" + pref)[0].type == "checkbox") {
      $("#" + pref).prop("checked", prefs[pref]);
    }
  }
  ensureLanguageOption(prefs.broadcastLang);
  $("#broadcastLang")
    .val(prefs.broadcastLang ? prefs.broadcastLang : "")
    .select2({ width: "100%" });
  const savedLinks = parseRowsPref("linkArray");
  if (savedLinks.length > 0) {
    for (let link of savedLinks) {
      addNewLink();
      $(".links tbody tr")
        .last()
        .find(".linkType")
        .addClass("initializing")
        .val(link[0])
        .change()
        .removeClass("initializing is-invalid");
      link.shift();
      for (let linkPart = 0; linkPart < link.length; linkPart++) {
        $(".links tbody tr")
          .last()
          .find("input")
          .eq(linkPart)
          .val(link[linkPart])
          .removeClass("is-invalid");
      }
    }
    $(".links tbody tr").last().find(".linkName").change();
  }
  const savedSchedules = parseRowsPref("scheduleArray");
  if (savedSchedules.length > 0) {
    for (let schedule of savedSchedules) {
      addNewSchedule();
      if (schedule.length > 2) schedule[2] = migrateScheduleTarget(schedule[2]);
      for (
        let schedulePart = 0;
        schedulePart < schedule.length;
        schedulePart++
      ) {
        $(".schedule tbody tr")
          .last()
          .find("input, select")
          .eq(schedulePart)
          .val(schedule[schedulePart])
          .removeClass("is-invalid");
      }
    }
    $(".schedule tbody tr").last().find("input").first().change();
  }
  processSettings();
}
// Reusable confirmation overlay with keyboard shortcuts
function showConfirm(message) {
  return new Promise((resolve) => {
    const $overlay = $("#overlayConfirm");
    const $msg = $("#overlayConfirmMessage");
    const $yes = $("#overlayConfirmYes");
    const $no = $("#overlayConfirmNo");
    let done = false;
    const cleanup = () => {
      if (done) return;
      done = true;
      $yes.off("click", onYes);
      $no.off("click", onNo);
      window.removeEventListener("keyup", onKey, true);
      $overlay.fadeOut("fast");
    };
    const onYes = () => {
      resolve(true);
      cleanup();
    };
    const onNo = () => {
      resolve(false);
      cleanup();
    };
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
    $msg.text(message);
    $yes.on("click", onYes);
    $no.on("click", onNo);
    window.addEventListener("keyup", onKey, true);
    $overlay.fadeIn("fast");
  });
}
async function confirmIfNeeded(prefKey, actionDesc, proceedFn) {
  if (prefs[prefKey]) {
    const ok = await showConfirm(`Are you sure you want to ${actionDesc}?`);
    if (!ok) return;
  }
  proceedFn();
}
function processSettings() {
  const defaultLabels = {
    Settings: "Settings",
    Shutdown: "Shutdown",
    RemoteAssistance: "Remote assistance",
    Close: "Close",
  };
  for (var label of ["Settings", "Shutdown", "RemoteAssistance", "Close"]) {
    $("#lbl" + label).text(prefs["label" + label] || defaultLabels[label]);
  }
  for (var enableMe of ["Shutdown", "RemoteAssistance"]) {
    $("#btn" + enableMe)
      .parent()
      .toggle(!!prefs["enable" + enableMe]);
  }
  // Close action visibility
  $("#btnCloseContainer").toggle(!!prefs.enableClose);
  launcher.setOpenAtLogin(prefs.autoRunAtBoot);
  // A failed broadcast load must not stop the link buttons from being built
  broadcastLoad()
    .catch((err) => {
      console.error(err);
      return 0;
    })
    .then(function (broadcastVideos) {
      for (var setting of ["broadcastLang", "username"]) {
        $("#" + setting)
          .toggleClass("is-invalid", !prefs[setting])
          .next("span.select2")
          .toggleClass("is-invalid", !prefs[setting]);
      }
      validateSettings();
      buttonHeight(broadcastVideos);
      updateActionShortcuts();
      renderActionShortcutBadges();
    })
    .catch(console.error);
}
function updateActionShortcuts() {
  // Build list of visible actions with shortcut enabled, in priority order: Close, Settings, Remote, Shutdown
  const candidates = [];
  if (prefs.enableClose && prefs.enableShortcutClose)
    candidates.push({ key: null, sel: "#btnClose" });
  if (prefs.enableShortcutSettings)
    candidates.push({ key: null, sel: "#btnSettings" });
  if (prefs.enableRemoteAssistance && prefs.enableShortcutRemoteAssistance)
    candidates.push({ key: null, sel: "#btnRemoteAssistance" });
  if (prefs.enableShutdown && prefs.enableShortcutShutdown)
    candidates.push({ key: null, sel: "#btnShutdown" });
  // Assign reverse alphabetical keys starting from 'z'
  actionShortcutMap = new Map();
  let code = "z".charCodeAt(0);
  for (let i = 0; i < candidates.length; i++) {
    const k = String.fromCharCode(code - i);
    actionShortcutMap.set(k, candidates[i].sel);
  }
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
  $("#scheduledDelayProgress .progress-bar").css("width", "0%");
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
  const countdownTimer = setInterval(function () {
    if (timeLeft <= 0) clearInterval(countdownTimer);
    $("#scheduledDelayProgress .progress-bar").css(
      "width",
      (10 - timeLeft + 1) * 10 + "%",
    );
    timeLeft -= 1;
  }, 1000);
}
function toggleScreen(screen, action = "") {
  var visible = $("#" + screen).is(":visible");
  if (action == "show") {
    $("#" + screen).fadeIn("fast");
    $(
      "#home" + (screen !== "overlayPleaseWait" ? ", #overlayPleaseWait" : ""),
    ).hide();
  } else if (action == "hide" || visible) {
    $("#home").show();
    $("#" + screen).fadeOut("fast");
  } else {
    $("#" + screen).fadeIn("fast");
    $(
      "#home" + (screen !== "overlayPleaseWait" ? ", #overlayPleaseWait" : ""),
    ).hide();
  }
}
function updateCleanup() {
  try {
    for (var oldHidePref of ["Shutdown", "RemoteAssistance"]) {
      if ("hide" + oldHidePref in prefs) {
        prefs["enable" + oldHidePref] = !prefs["hide" + oldHidePref];
        delete prefs["hide" + oldHidePref];
      }
    }
    launcher.writePrefs(
      JSON.stringify(
        Object.keys(prefs)
          .sort()
          .reduce((acc, key) => ({ ...acc, [key]: prefs[key] }), {}),
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(err);
  }
}
function validateSettings() {
  let configIsValid = $("#overlaySettings .is-invalid").length === 0;
  $(".btnSettings")
    .prop("disabled", !configIsValid)
    .toggleClass("btn-danger", !configIsValid)
    .toggleClass("btn-secondary", configIsValid);
  $("#settingsIcon")
    .toggleClass("text-danger", !configIsValid)
    .toggleClass("text-muted", configIsValid);
  if (configIsValid) generateButtons();
  if (!configIsValid) toggleScreen("overlaySettings", "show");
  return configIsValid;
}
$(".btnSettings, #btnSettings").on("click", function () {
  toggleScreen("overlaySettings");
});
$("#overlayScheduledAction button").on("click", function () {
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
  launcher.writePrefs(
    JSON.stringify(
      Object.keys(prefs)
        .sort()
        .reduce((acc, key) => ({ ...acc, [key]: prefs[key] }), {}),
      null,
      2,
    ),
  );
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
    (prefs.labelShutdown || "Shutdown").toLowerCase(),
    () => {
      launcher
        .powerOff()
        .then((ok) => {
          if (!ok) console.error("The computer refused to shut down");
        })
        .catch(console.error);
    },
  );
});
$("#btnClose").on("click", function () {
  confirmIfNeeded(
    "confirmClose",
    (prefs.labelClose || "Close").toLowerCase(),
    () => {
      launcher.quit();
    },
  );
});
$(".btn-add-link").on("click", function () {
  addNewLink();
});
$(".btn-add-schedule").on("click", function () {
  addNewSchedule();
  validateSettings();
});
$("#btnExport").on("click", function () {
  launcher.exportPrefs(JSON.stringify(prefs, null, 2)).catch(console.error);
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
// Bound to .tile-cover only: its inner .tile-shade is also a .flex-column, so a
// broader selector ran this twice per click (once without the tile's data)
$(".streamingVideos").on(
  "click",
  ".tile-cover",
  async function () {
    try {
      toggleScreen("overlayPleaseWait", "show");
      const guid = $(this).data("guid");
      const specialtyGuid = $(this).data("specialty");
      const url = $(this).data("playurl") || $(this).data("url");
      const audioUrl = $(this).data("audiourl") || "";
      const quality = $(this).data("quality") || "undefined";
      await axios.put(
        "https://stream.jw.org/api/v1/libraryBranch/program/presignURL",
        {
          guid,
          specialtyGuid,
          url,
          audioUrl,
          programUrlType: "video",
          quality,
          size: 0,
          legacyQuality: "",
          programType: "vod",
          isHome: true,
          isAudioOnly: false,
        },
        {
          headers: {
            "X-Referer": "https://stream.jw.org/home?playerOpen=true",
          },
        },
      );
      const detail = await axios.get(
        `https://stream.jw.org/api/v1/program/getByGuidForHome/vod/${guid}`,
        { headers: { "content-type": undefined } },
      );
      if (detail && detail.data && Array.isArray(detail.data.downloadUrls)) {
        const dls = detail.data.downloadUrls;
        const preferred =
          dls.find((d) => d.quality === "720") ||
          dls.find((d) => d.quality === "540") ||
          dls.find((d) => d.quality === "360") ||
          dls[0];
        const mp4Url = preferred && preferred.url ? preferred.url : null;
        if (mp4Url) {
          const presignBody = {
            guid,
            specialtyGuid,
            url: mp4Url,
            quality: preferred.quality || "undefined",
            size: preferred.size || 0,
            legacyQuality: preferred.legacyQuality || "",
            programType: detail.data.programType || "vod",
            isHome: true,
            isAudioOnly: false,
            category_categoryType: detail.data.category_categoryType,
            category_guid: detail.data.category_guid,
          };
          const presigned = await axios.put(
            "https://stream.jw.org/api/v1/libraryBranch/program/presignURL",
            presignBody,
          );
          console.log(
            "PUT https://stream.jw.org/api/v1/libraryBranch/program/presignURL",
            presigned.status,
            presigned.data,
          );
          const signedUrl =
            presigned &&
            presigned.data &&
            (presigned.data.presignedUrl || presigned.data.url)
              ? presigned.data.presignedUrl || presigned.data.url
              : mp4Url;
          console.log("Signed URL: ", signedUrl);
          $("#videoPlayer")
            .append(
              "<video controls autoplay><source src='" +
                signedUrl +
                "' / ></video>",
            )
            .fadeIn();
          setShortcutScope("player");
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      toggleScreen("overlayPleaseWait", "hide");
    }
  },
);
// The connection details generateButtons() stored on a link button
function linkDetailsOf(button) {
  try {
    const details = JSON.parse($(button).attr("data-link-details") || "[]");
    return Array.isArray(details) ? details : [];
  } catch {
    return [];
  }
}
$(".actions").on("click", ".btn-zoom", function () {
  let linkDetails = linkDetailsOf(this);
  launcher
    .openZoom(linkDetails[0], linkDetails[1], prefs.username)
    .catch(console.error);
  let timeLeft = 15;
  let loadZoomTimer = setInterval(function () {
    $("#loadingProgress .progress-bar")
      .css("width", ((15 - timeLeft + 1) * 100) / 15 + "%")
      .closest("div.align-self-center")
      .show();
    if (timeLeft <= 0) {
      clearInterval(loadZoomTimer);
      $("#loadingProgress .progress-bar")
        .css("width", "0%")
        .closest("div.align-self-center")
        .hide();
    }
    timeLeft -= 1;
  }, 1000);
  $("#overlayPleaseWait").fadeIn().delay(15000).fadeOut();
});
// HTTP statuses meaning JW Stream refused the share link (not a temporary error)
const STREAM_LINK_REJECTED = new Set([400, 401, 403, 404, 410]);
$(".actions").on("click", ".btn-stream", async function () {
  // Ensure we are in the videos overlay (streaming list view)
  $("#videos>div").hide();
  $(".streamingVideos").first().parent().show();
  toggleScreen("videos", "hide");
  toggleScreen("overlayPleaseWait", "show");
  try {
    $(".streamingVideos > div:not(:first)").remove();
    let linkTokenRaw = decodeURIComponent(linkDetailsOf(this)[0] || "");
    let linkToken = linkTokenRaw.split("/").slice(-1)[0];
    console.log("Creating axios client for link token: ", linkToken);
    const loginRes = await axios.post(
      `https://stream.jw.org/api/v1/auth/login/share`,
      { token: linkToken },
      { headers: { "X-Referer": `https://stream.jw.org/${linkToken}` } },
    );
    console.log(
      "POST https://stream.jw.org/api/v1/auth/login/share",
      loginRes.status,
      loginRes.data,
    );
    const whoamiRes = await axios.get(
      `https://stream.jw.org/api/v1/auth/whoami`,
      { headers: { "X-Referer": `https://stream.jw.org/${linkToken}` } },
    );
    console.log(
      "GET https://stream.jw.org/api/v1/auth/whoami",
      whoamiRes.status,
      whoamiRes.data,
    );
    const linkRes = await axios.get(
      `https://stream.jw.org/api/v1/libraryBranch/library/link/${linkToken}`,
      { headers: { "X-Referer": `https://stream.jw.org/${linkToken}` } },
    );
    console.log(
      `GET https://stream.jw.org/api/v1/libraryBranch/library/link/${linkToken}`,
      linkRes.status,
      linkRes.data,
    );
    const categoriesRes = await axios.get(
      `https://stream.jw.org/api/v1/libraryBranch/home/category`,
    );
    console.log(
      "GET https://stream.jw.org/api/v1/libraryBranch/home/category",
      categoriesRes.status,
      categoriesRes.data,
    );
    const categoryList = Array.isArray(categoriesRes.data)
      ? categoriesRes.data
      : categoriesRes.data && Array.isArray(categoriesRes.data.items)
        ? categoriesRes.data.items
        : [];
    const categoryType =
      (categoryList.find((x) => x && x.categoryType) || {}).categoryType ||
      "theocraticProgram";
    const subCatsRes = await axios.get(
      `https://stream.jw.org/api/v1/libraryBranch/home/subCategory/${categoryType}`,
    );
    console.log(
      `GET https://stream.jw.org/api/v1/libraryBranch/home/subCategory/${categoryType}`,
      subCatsRes.status,
      subCatsRes.data,
    );
    let specialtyIds = [];
    if (subCatsRes && subCatsRes.data) {
      if (Array.isArray(subCatsRes.data)) {
        specialtyIds = subCatsRes.data.flatMap((x) =>
          x.specialties.map((s) => s.key).filter(Boolean),
        );
      } else if (Array.isArray(subCatsRes.data.items)) {
        specialtyIds = subCatsRes.data.items.flatMap((x) =>
          x.specialties.map((s) => s.key).filter(Boolean),
        );
      }
    }
    let allPrograms = [];
    for (let i = 0; i < specialtyIds.length; i++) {
      $("#loadingProgress .progress-bar")
        .css("width", ((i + 1) * 100) / specialtyIds.length + "%")
        .closest("div.align-self-center")
        .show();
      try {
        console.log("Fetching program for specialty ID: ", specialtyIds[i]);
        const prog = await axios.get(
          `https://stream.jw.org/api/v1/libraryBranch/home/vodProgram/specialty/${specialtyIds[i]}`,
        );
        console.log(
          `GET https://stream.jw.org/api/v1/libraryBranch/home/vodProgram/specialty/${specialtyIds[i]}`,
          prog.status,
          prog.data,
        );
        if (prog && prog.data) allPrograms.push(prog.data);
      } catch (error) {
        console.error(error);
      }
    }
    $("#loadingProgress .progress-bar")
      .css("width", "0%")
      .closest("div.align-self-center")
      .hide();
    let items = [];
    for (const p of allPrograms) {
      let arr = [];
      if (Array.isArray(p)) arr = p;
      else if (Array.isArray(p.items)) arr = p.items;
      else if (Array.isArray(p.programs)) arr = p.programs;
      for (const it of arr) items.push(it);
    }
    let added = 0;
    for (const it of items) {
      let playUrl = it.playUrl?.url ?? null;
      if (
        !playUrl &&
        Array.isArray(it.downloadUrls) &&
        it.downloadUrls.length > 0
      ) {
        const preferred =
          it.downloadUrls.find((d) => d.quality === "720") ||
          it.downloadUrls.find((d) => d.quality === "540") ||
          it.downloadUrls[0];
        playUrl = preferred?.url ?? null;
      }
      if (!playUrl) continue;
      const thumb =
        typeof it.thumbnail === "string" && it.thumbnail.length > 0
          ? it.thumbnail.startsWith("/")
            ? "https://stream.jw.org" + it.thumbnail
            : it.thumbnail
          : "";
      const pub = it.publishedDate
        ? new Date(Number.parseInt(it.publishedDate)).toLocaleDateString()
        : "";
      let desc = it.title;
      console.log("Additional fields: ", it.additionalFields);
      if (!desc?.length && it.additionalFields) {
        try {
          const jsonObj = JSON.parse(it.additionalFields);
          desc = jsonObj.themeAndSession;
          if (it.languageCode) {
            const i18nRes = await axios.get(
              `https://stream.jw.org/assetsbWVkaWEK/translations/all/${it.languageCode}.json`,
            );
            console.log(
              `GET https://stream.jw.org/assetsbWVkaWEK/translations/all/${it.languageCode}.json`,
              i18nRes.status,
              i18nRes.data,
            );
            const i18n = i18nRes.data;
            desc = i18n[desc];
          }
        } catch (e) {
          console.error(e);
        }
      }
      if (!desc) {
        desc = it.subcategory_name || it.categoryProgramType || "Program";
      }
      console.log("Description: ", desc);
      const guid = it.key || it.guid || (it.playUrl && it.playUrl.guid) || "";
      const specialtyGuid =
        (it.playUrl && it.playUrl.specialtyGuid) || it.specialtyGuid || "";
      const audioUrl = (it.playUrl && it.playUrl.audioUrl) || "";
      const quality = (it.playUrl && it.playUrl.quality) || "undefined";
      const $tile = $(
        "<div class='mt-0 pt-2'>" +
          "<div class='flex-column flex-fill h-100 rounded flex tile-row tile-cover' " +
          "data-url='" +
          playUrl +
          "' " +
          "data-playurl='" +
          playUrl +
          "' " +
          "data-guid='" +
          guid +
          "' " +
          "data-specialty='" +
          specialtyGuid +
          "' " +
          "data-audiourl='" +
          audioUrl +
          "' " +
          "data-quality='" +
          quality +
          "'>" +
          "<div class='flex-column flex-fill p-2 flex tile-shade'>" +
          "<div><h6 class='kbd'><kbd class='tile-key'>" +
          String.fromCharCode(66 + added) +
          "</kbd></h6></div>" +
          "<div class='align-items-center flex-fill flex-row flex'><h6 class='tile-text'>" +
          desc +
          "</h6></div>" +
          (pub
            ? "<div><p class='tile-text'>" +
              pub +
              "</p></div>"
            : "") +
          "</div>" +
          "</div>" +
          "</div>" +
          "</div>",
      );
      $tile.find(".tile-cover").css("background-image", 'url("' + thumb + '")');
      $(".streamingVideos").append($tile);
      added++;
    }
    $(".streamingVideos > div").css(
      "height",
      100 / Math.ceil($(".streamingVideos > div").length / 4) + "%",
    );
    toggleScreen("videos");
    setShortcutScope("streaming");
  } catch (err) {
    console.error(err);
    $("#loadingProgress .progress-bar")
      .css("width", "0%")
      .closest("div.align-self-center")
      .hide();
    if (STREAM_LINK_REJECTED.has(err?.response?.status)) {
      // The share link itself was refused: flag it in Settings
      const badLink = linkDetailsOf(this)[0];
      $(".streamUrl")
        .filter(function () {
          return $(this).val() === badLink;
        })
        .addClass("is-invalid");
      toggleScreen("overlaySettings", "show");
    } else {
      // Network drop or server error: temporary, so go back home (where
      // scheduled launches keep being checked) instead of opening Settings
      toggleScreen("overlayPleaseWait", "hide");
    }
  }
});
launcher.onQuickSupportProgress((percent) => {
  $("#loadingProgress .progress-bar").css("width", percent + "%");
});
$("#btnRemoteAssistance").on("click", async function () {
  const run = async () => {
    $("#loadingProgress .progress-bar").closest("div.align-self-center").show();
    $("#overlayPleaseWait").fadeIn();
    var initialTriggerText = $(this).html();
    $(this).prop("disabled", true);
    const launched = await launcher.runQuickSupport();
    $("#overlayPleaseWait")
      .delay(15000)
      .fadeOut(400, function () {
        $("#loadingProgress .progress-bar")
          .closest("div.align-self-center")
          .hide();
      });
    if (!launched) console.error("Failed to run TeamViewer QuickSupport");
    $(this).html(initialTriggerText).prop("disabled", false);
  };
  await confirmIfNeeded(
    "confirmRemoteAssistance",
    (prefs.labelRemoteAssistance || "Remote assistance").toLowerCase(),
    run,
  );
});
$(document).on("select2:open", () => {
  document.querySelector(".select2-search__field").focus();
});
$(".btn-sort-schedules").on("click", function () {
  const getCellValue = (tr, idx) => {
    let val = $(tr).find("td").eq(idx).find("input, select").val();
    return val == 0 ? val + 7 : val;
  };
  const comparer = (idx, asc) => (a, b) =>
    ((v1, v2) =>
      v1 !== "" && v2 !== "" && !isNaN(v1) && !isNaN(v2)
        ? v1 - v2
        : v1.toString().localeCompare(v2))(
      getCellValue(asc ? a : b, idx),
      getCellValue(asc ? b : a, idx),
    );
  const table = $(".schedule tbody").get(0);
  Array.from(table.querySelectorAll("tr"))
    .sort(comparer(1, true))
    .sort(comparer(0, true))
    .forEach((tr) => table.appendChild(tr));
  $(".schedule tbody input, .schedule tbody select").last().change();
});
let eventSrcElem, sourceRow;
$(".links tbody, .schedule tbody")
  .on("dragstart", "tr", function () {
    eventSrcElem = $(event.target).closest("tbody").get(0);
    sourceRow = $(event.target).closest("tr");
    if ($(event.target).closest("tr").find(".btn-delete:visible").length === 0)
      return false;
  })
  .on("dragover", "tr", function () {
    event.preventDefault();
    try {
      if (eventSrcElem === $(event.target).closest("tbody").get(0)) {
        let targetRow = $(event.target).closest("tr").get(0);
        let targetTableChildren = Array.from(
          $(event.target).closest("tbody").get(0).children,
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
