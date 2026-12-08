const test = require("node:test");
const assert = require("node:assert/strict");
const {
  zoomJoinUrl,
  powerOffCommands,
  powerOff,
  autostartFile,
  autostartEntry,
} = require("../../main/system");

test("zoomJoinUrl keeps the digits of the meeting ID and encodes the rest", () => {
  assert.equal(
    zoomJoinUrl("123 456-7890", "a&b,c", "Jean Dupont"),
    "zoommtg://zoom.us/join?confno=1234567890&pwd=a%26b%2Cc&uname=Jean%20Dupont",
  );
  assert.equal(
    zoomJoinUrl(123456789, "0", ""),
    "zoommtg://zoom.us/join?confno=123456789&pwd=0&uname=",
  );
});

test("zoomJoinUrl leaves the passcode out when there is none", () => {
  for (const password of ["", null, undefined]) {
    assert.equal(
      zoomJoinUrl("123 456 789", password, "Ann"),
      "zoommtg://zoom.us/join?confno=123456789&uname=Ann",
    );
  }
});

test("zoomJoinUrl refuses a meeting ID without digits", () => {
  for (const id of ["", null, undefined, "abc"]) {
    assert.throws(() => zoomJoinUrl(id, "pw", "name"), /Missing Zoom meeting ID/);
  }
});

test("zoomJoinUrl can't be steered to another host or scheme", () => {
  const url = new URL(
    zoomJoinUrl("123456789&x=1", "&confno=999", "x\" https://evil.example/"),
  );
  assert.equal(url.protocol, "zoommtg:");
  assert.equal(url.host, "zoom.us");
  assert.deepEqual(url.searchParams.getAll("confno"), ["1234567891"]);
  assert.equal(url.searchParams.get("pwd"), "&confno=999");
});

test("powerOffCommands picks the right command for each system", () => {
  assert.deepEqual(powerOffCommands("win32"), [["shutdown", ["-s", "-t", "0"]]]);
  assert.equal(powerOffCommands("darwin")[0][0], "osascript");
  assert.match(powerOffCommands("darwin")[0][1][1], /System Events" to shut down/);
  assert.deepEqual(
    powerOffCommands("linux").map(([command]) => command),
    ["systemctl", "shutdown"],
  );
});

test("powerOff stops at the first command that works", async () => {
  const ran = [];
  await powerOff(async (command) => {
    ran.push(command);
  }, "linux");
  assert.deepEqual(ran, ["systemctl"]);
});

test("powerOff falls back, then reports the last failure", async (t) => {
  t.mock.method(console, "warn", () => {});
  const ran = [];
  await powerOff(async (command) => {
    ran.push(command);
    if (command === "systemctl") throw new Error("not allowed");
  }, "linux");
  assert.deepEqual(ran, ["systemctl", "shutdown"]);

  await assert.rejects(
    powerOff(async (command) => {
      throw new Error(command + " refused");
    }, "linux"),
    /shutdown refused/,
  );
});

test("autostartFile follows XDG_CONFIG_HOME", () => {
  assert.equal(
    autostartFile({}, "/home/ann"),
    "/home/ann/.config/autostart/jw-launcher.desktop",
  );
  assert.equal(
    autostartFile({ XDG_CONFIG_HOME: "/cfg" }, "/home/ann"),
    "/cfg/autostart/jw-launcher.desktop",
  );
});

test("autostartEntry quotes the AppImage path for the Exec key", () => {
  const entry = autostartEntry("/home/ann/My \"Apps\"/JW-$1`x`\\.AppImage");
  assert.match(entry, /^\[Desktop Entry\]\n/);
  assert.match(entry, /\nType=Application\n/);
  assert.ok(
    entry.includes(
      "Exec=\"/home/ann/My \\\"Apps\\\"/JW-\\$1\\`x\\`\\\\.AppImage\"",
    ),
    entry,
  );
  assert.ok(entry.endsWith("\n"));
});
