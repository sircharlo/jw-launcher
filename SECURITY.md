# Security policy

## Supported versions

Only the latest release is supported. On Windows and Linux, JW Launcher updates itself when it starts. On macOS, it shows a button to download the new version.

| Version | Supported |
| --- | --- |
| Latest release | :white_check_mark: |
| Older releases | :x: |

## Reporting a vulnerability

Please **don't** report security problems in a public issue, discussion or pull request.

Report them privately through [GitHub's private vulnerability reporting](https://github.com/sircharlo/jw-launcher/security/advisories/new) instead. If that page isn't available, open an issue that only asks for a private way to get in touch, with no details about the problem.

Please include:

- the JW Launcher version and your operating system
- what an attacker could do, and what they would need first (for example, a malicious JW Stream link or local access)
- the steps to reproduce it, or a proof of concept

You will get a reply as soon as possible. Once a fix is released, the advisory is published, with credit to you if you want it.

## Scope

In scope:

- the app's code in this repository: the main process, the preload bridge and the page
- how the app handles data from JW Broadcasting, JW Stream and the settings file
- the release builds published on GitHub

Out of scope:

- Zoom, TeamViewer QuickSupport, jw.org and JW Stream themselves; report those to their owners
- problems that need an attacker who already controls the user's account or computer
