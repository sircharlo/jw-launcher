# JW Launcher user guide

JW Launcher puts meetings and videos behind a few large buttons. It was made for older brothers and sisters who find it hard to join meetings, assemblies and conventions by themselves.

This guide is for the person who sets JW Launcher up: a family member, a friend or someone from the congregation. Once it is set up, the user only presses a button, or nothing at all if the meeting is scheduled.

![The home screen, with large buttons for two meetings, JW Broadcasting, and the action buttons](https://github.com/sircharlo/jw-launcher/blob/main/screenshots/01-main.png?raw=true)

On this page:

- [Install](#install)
- [First start](#first-start)
- [Settings](#settings)
- [Using JW Launcher](#using-jw-launcher)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Updates](#updates)
- [Troubleshooting](#troubleshooting)
- [Help and ideas](#help-and-ideas)

## Install

Download the file for your computer from the [latest release](https://github.com/sircharlo/jw-launcher/releases/latest):

| System | File to download |
| --- | --- |
| Windows 10 or 11 | `JW-Launcher-Setup-<version>.exe` |
| macOS 13 (Ventura) or later, Intel or Apple silicon | `JW-Launcher-<version>-universal.dmg` |
| Linux (64-bit) | `JW-Launcher-<version>.AppImage` |

Install **Zoom** too if you will add Zoom meetings. You don't need to sign in to Zoom.

### Windows

Run the installer. It puts a JW Launcher shortcut on the desktop.

Windows may say **"Windows protected your PC"**, because the app is not downloaded often enough for Windows to recognise it. Click **More info**, then **Run anyway**.

### macOS

Open the `.dmg` file and drag **JW Launcher** into **Applications**.

The app is not notarised by Apple, so macOS blocks it the first time:

- **macOS 15 (Sequoia) and later:** open the app once and close the warning. Then go to **System Settings → Privacy & Security**, scroll down to the message about JW Launcher, and click **Open Anyway**.
- **macOS 13 and 14:** Control-click the app in Applications, choose **Open**, then **Open** again.

Apple explains this in [Safely open apps on your Mac](https://support.apple.com/en-us/102445).

If macOS still refuses to open the app, run one of these commands in **Terminal**:

- When it says the app **"is damaged and can't be opened"**:

  ```sh
  xattr -cr "/Applications/JW Launcher.app"
  ```

- When it says you **"do not have permission to open the application"**:

  ```sh
  codesign --force --deep --sign - "/Applications/JW Launcher.app"
  ```

### Linux

Make the AppImage executable, then double-click it. In most file managers, use **Properties → Permissions → Allow executing file as program**. You can also run this in a terminal:

```sh
chmod +x JW-Launcher-*.AppImage
```

If it doesn't start, run it from a terminal to see why:

- **"AppImages require FUSE to run"**: install FUSE 2. On Ubuntu 24.04 and later, run `sudo apt install libfuse2t64`. On older Ubuntu and Debian, run `sudo apt install libfuse2`.
- **An error about the sandbox or user namespaces**: since Ubuntu 23.10, AppArmor stops apps like this one from using their sandbox. The [AppImage documentation](https://docs.appimage.org/user-guide/troubleshooting/electron-sandboxing.html) explains the options. Read about [what changing this setting means](https://lwn.net/Articles/673597/) before you do it.

Keep the AppImage where it is once it is set up. "Start JW Launcher when the computer starts" points at the AppImage file. If you move the file, open JW Launcher once from its new place to update the startup entry.

## First start

Each time it starts, JW Launcher checks the internet connection and looks for updates. It then shows the home screen.

The first time, it opens **Settings** with a short welcome message. Add your links there, then press **Go back**.

## Settings

![The Settings screen, with links, a weekly schedule and the action buttons](https://github.com/sircharlo/jw-launcher/blob/main/screenshots/02-settings.png?raw=true)

Open Settings with the **Settings** button on the home screen. This button can't be hidden.

Changes are saved as you make them, and **Saved** appears next to **Go back**. If a field needs fixing, it turns red and **Go back** waits until it is fixed.

### User preferences

| Setting | What it does |
| --- | --- |
| **Zoom display name** | The name others see in Zoom meetings. It is required once you add a Zoom link. |
| **Language for JW Broadcasting** | The language of the JW Broadcasting videos. Clear it to hide the JW Broadcasting button. |
| **JW Broadcasting button label** | The text on the JW Broadcasting button. If it is empty, the button shows the JW Broadcasting title in the chosen language. |
| **Start JW Launcher when the computer starts** | Opens JW Launcher when someone signs in to the computer. If the computer also signs in by itself, turning on the computer is enough to reach the meeting. |

### Links to meetings and special events

Each link becomes a large button on the home screen.

1. Click **Add a link**.
2. Choose the **Link type**:
   - **Zoom**: enter the **meeting ID** (9 to 12 digits; it is shown as `123 456 7890`) and the **passcode**. Leave the passcode empty only if the meeting has none: JW Launcher outlines an empty passcode in amber as a reminder, and Zoom asks for the passcode if the meeting turns out to need one.
   - **JW Stream**: paste the **share link** you received, for example `https://fle.stream.jw.org/t/…`. JW Launcher keeps only the part it needs.
3. Type a **Button label**, such as "Midweek meeting".

The buttons appear on the home screen in the order of this list. To change the order, use the **up and down arrows** at the end of each row, or drag the row. To remove a link, click its red **delete** button.

### Schedule

A schedule opens a link by itself every week, on the day and at the time you choose.

1. Click **Add a schedule**.
2. Choose the **Day**, the **Time** the meeting starts, and the **Link to open**.

Add as many schedules as you need, and the same link can be scheduled on several days. **Sort by day and time** puts the list in weekly order.

How schedules work:

- **When:** JW Launcher checks every 15 seconds while the **home screen** is showing. Nothing opens while Settings or a video is on screen.
- **Time window:** a schedule opens from **30 minutes before** its time until **1 hour 45 minutes after** it. If the computer is turned on late, or JW Launcher restarts during the meeting, it joins again.
- **Countdown:** a 10-second countdown comes first. Press **Cancel** or **Esc** to stop it.
- **Once per meeting:** after a schedule opens, or is cancelled, it waits 12 hours before it can open again.
- **One at a time:** if several schedules are in their window at once, only the one closest to its start time opens.
- **Deleted links:** deleting a link removes it from its schedules. Those schedules turn red until you choose another link.

JW Launcher must be running, and the computer awake, for a schedule to open. Turn on **Start JW Launcher when the computer starts** so it is always running.

### Action buttons

These buttons appear on the right of the home screen.

| Action | What it does |
| --- | --- |
| **Shut down this computer** | Turns the computer off. |
| **Remote assistance** | Downloads and opens TeamViewer QuickSupport, so a helper can see and control the computer from far away. The user reads out the ID and password it shows. |
| **Open these settings** | Opens Settings. This button can't be hidden. |
| **Close JW Launcher** | Quits the app. |

For each one you can set:

- **Button label**: the text on the button.
- **Shortcut**: gives the button a letter key. See [Keyboard shortcuts](#keyboard-shortcuts).
- **Ask first**: asks "Are you sure?" before doing it. New installs ask first before shutting down.
- **Show**: shows or hides the button.

Remote assistance works best on Windows and macOS. On Linux it downloads an older QuickSupport archive and opens it with the archive manager.

### Export and import

At the bottom of Settings:

- **Export settings** saves all your settings to a file. Keep it as a backup, or use it to set up another computer.
- **Import settings** replaces all the settings with the ones in an exported file, then reloads JW Launcher. Files that aren't JW Launcher settings are refused.

The settings are stored in a `prefs.json` file in this folder:

| System | Folder |
| --- | --- |
| Windows | `%APPDATA%\jw-launcher` |
| macOS | `~/Library/Application Support/jw-launcher` |
| Linux | `~/.config/jw-launcher` |

## Using JW Launcher

### Home screen

There is one large button for each link, then one for JW Broadcasting, and the action buttons on the side. Buttons show their letter key.

JW Launcher follows the computer's light or dark mode, and switches when the computer does.

### Zoom meetings

A Zoom button opens Zoom and joins the meeting with the display name from Settings. JW Launcher shows **Opening Zoom…** while Zoom starts.

### JW Stream programs

A JW Stream button shows the programs available on that link. Choose one to play it.

### JW Broadcasting

The JW Broadcasting button shows the latest videos (up to 16) in the chosen language. Choose one to play it, and use the **Go back** tile to return to the home screen.

The button appears once the videos have loaded, which can take a moment after the home screen. If jw.org can't be reached, the button stays hidden and JW Launcher tries again every minute.

### When something goes wrong

If something can't be done, a message appears at the bottom of the screen for 10 seconds and explains what happened. For example, Zoom may not be installed, or a video may not play.

## Keyboard shortcuts

Every button can be used with a single letter key. It works on any keyboard layout, including non-Latin ones.

| Where | Key | What it does |
| --- | --- | --- |
| Home screen | **A**, **B**, **C**… | Opens the links, in the order they are listed in Settings |
| Home screen | the next letter | Opens JW Broadcasting |
| Home screen | **Z**, **Y**, **X**, **W** | Opens the action buttons that have **Shortcut** turned on, in this order: Close, Settings, Remote assistance, Shutdown. The first one gets **Z**, the next **Y**, and so on. |
| Home screen | **Esc** | Cancels a scheduled meeting's countdown |
| JW Broadcasting or JW Stream list | **A** | Goes back to the home screen |
| JW Broadcasting or JW Stream list | **B**, **C**, **D**… | Plays that video or program |
| JW Broadcasting or JW Stream list | **Esc** | Goes back to the home screen |
| Video player | **X** or **Esc** | Closes the video |
| "Are you sure?" question | **Y** / **N** or **Esc** | Yes / No |

## Updates

- **Windows and Linux:** JW Launcher looks for a new version each time it starts. It downloads the update and restarts to install it.
- **macOS:** a yellow **Update available: download it** button appears on the home screen. It opens the download page. Download the new `.dmg` and drag the app into Applications again, replacing the old one.

Only the latest version is supported.

## Troubleshooting

### "No internet connection. Trying again…"

JW Launcher keeps trying until the connection is back. After 10 seconds a **Close JW Launcher** button appears.

### A Zoom button doesn't open the meeting

Check that Zoom is installed. Open Zoom once by itself, to finish any setup or update it asks for.

### "JW Stream refused this link"

JW Launcher opens Settings and marks the link in red. JW Stream links expire: ask for the new link and paste it in.

### A scheduled meeting didn't open

Check each of these:

- JW Launcher was running, and the computer was awake.
- The home screen was showing, not Settings or a video.
- The day and time in the schedule are right, and the current time is between 30 minutes before and 1 hour 45 minutes after it.
- The schedule didn't open, and wasn't cancelled, in the last 12 hours.

### Shutdown doesn't work

- **macOS:** the first time, macOS asks whether JW Launcher may control **System Events**. Click **OK**. If you clicked **Don't Allow**, turn it on in **System Settings → Privacy & Security → Automation → JW Launcher → System Events**.
- **Linux:** JW Launcher uses `systemctl poweroff`. Some systems only allow this from a desktop session, and not over remote access.

### "Your settings file could not be read"

JW Launcher opens Settings so you can check them. If settings are missing, use **Import settings** with an exported copy.

### Reporting a problem

Press **Ctrl+Shift+I** (**Cmd+Option+I** on macOS) while JW Launcher is open to show the developer tools. Copy what the **Console** tab shows, and add it to your report.

## Help and ideas

- Something still not working? Open an [issue](https://github.com/sircharlo/jw-launcher/issues).
- An idea for the app? Share it in [Discussions](https://github.com/sircharlo/jw-launcher/discussions).
