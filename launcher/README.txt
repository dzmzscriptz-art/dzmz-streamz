DZMZ STREAMZ - READ ME
======================

INSTALLING
----------
1. Make a new folder anywhere (for example on your Desktop) and put
   "Install DZMZ STREAMZ.bat" in it.
2. Double-click "Install DZMZ STREAMZ.bat".
   It sets everything up on its own:
     - Node.js (runs the app), if it is missing
     - Stremio 5 (plays the videos), if it is missing
     - DZMZ STREAMZ itself, downloaded from GitHub
     - a DZMZ STREAMZ icon on your desktop
   The first install takes a few minutes. If it says to close the window
   and run it again, do that.
3. From then on, open the app with the DZMZ STREAMZ icon on your desktop.
4. Sign in with your own Stremio account. Your add-ons come with your
   account. Add-ons that need a debrid service (TorBox, Real-Debrid, etc.),
   such as AIOStreams, must be set up with your own API key.

SETTING UP AIOSTREAMS (streams through TorBox or another debrid service)
-------------------------------------------------------------------------
AIOStreams finds streams for everything you open. You set it up once with
YOUR OWN debrid account; it then works in DZMZ STREAMZ and in Stremio on any
device where you sign in.

You need: a debrid account (TorBox, Real-Debrid, AllDebrid, Premiumize...)
and its API key. In TorBox it is under Settings > API Key.

1. In your web browser, open an AIOStreams configure page. A free public
   one is:  https://aiostreams.elfhosted.com/stremio/configure
2. Choose "Start setup" (or "Browse setups" to start from a ready-made one).
3. Under Services, add your debrid service and paste your API key.
4. Go through the other pages if you like (the defaults are fine).
5. Open "Save & Install", choose a password, and press Create.
   Write down the UUID and password it shows - you need them to change
   your setup later.
6. Press "Copy install link".
7. In DZMZ STREAMZ, open the ADDONS tab, press "Add addon" (top of the
   page), paste the link, and confirm Install.
8. Open any movie: streams from AIOStreams now show in the list.

To change it later: ADDONS tab > AIOStreams > Configure, then sign in with
your UUID and password, make changes, and Save again.

Keep your install link to yourself - it is tied to your debrid account.

OTHER ADD-ONS
-------------
Any Stremio add-on works: on the add-on's website copy its install
(manifest) link, then ADDONS > "Add addon" > paste > Install. Add-ons are
saved to your Stremio account, so they follow you to every device.


UPDATES
-------
The app checks for updates every time it opens. When there is one, a purple
"DZMZ STREAMZ is updating" window appears for a minute or two and closes by
itself. Nothing to download or install by hand.


WHY WINDOWS SHOWS A WARNING
---------------------------
The first time you run the installer, Windows may show a blue box:
"Windows protected your PC". This does not mean the file is dangerous - it
means Windows does not recognize it.

How it works:
  - Anything downloaded from the internet (browser, Discord, email) gets a
    hidden "came from the internet" tag.
  - When you open a tagged file, Windows SmartScreen checks whether Microsoft
    has seen that exact file before and whether it is trusted.
  - Trust comes from reputation (how many people have run the file without
    problems) and from a digital signature.

This installer is small and new, so Microsoft has never seen it and it has
no reputation. Any new program from a small developer gets the same warning.

What "signed" means:
  Big companies buy a code-signing certificate - a digital ID that proves who
  made a file and that nobody changed it. These cost money every year and
  require proving your identity. Even signed programs can get the warning
  at first, until they build up reputation.

Why some antivirus programs are cautious:
  Antivirus is extra careful with scripts that download and install things,
  because some harmful programs work that way too. The installer is a plain
  .bat file on purpose: you can right-click it and choose "Edit" (or open it
  in Notepad) to read exactly what it does - it installs Node.js and
  Stremio 5, downloads the app from GitHub, and makes a desktop shortcut.

How to get past the warning (either one):
  - In the blue box, click "More info", then "Run anyway".
  - Or before running it: right-click the file > Properties > tick "Unblock"
    at the bottom > OK. Then the warning will not appear at all.

You only see this once. App updates come from GitHub afterwards and do not
trigger the warning.


IF SOMETHING GOES WRONG
-----------------------
  - The installer stops with an error: take a screenshot of the window.
  - The app will not open: run "Install DZMZ STREAMZ.bat" again - it repairs
    and rebuilds everything.
  - The app keeps a log at:
      stremio-web-development\launcher\launcher.log


UNINSTALLING
------------
Run "Uninstall DZMZ STREAMZ.bat" (next to "Install DZMZ STREAMZ.bat", or in
stremio-web-development\launcher). It closes the app and removes its files,
shortcuts, certificate and temporary files. It then asks, one at a time,
whether to also delete:
  - your saved screenshots, GIFs and posters (Pictures\DZMZ STREAMZ)
  - Stremio itself and all of its data on this PC
  - Node.js and pnpm (only installed for DZMZ STREAMZ)
Your Stremio account, library and add-ons are saved online and are not
deleted.
