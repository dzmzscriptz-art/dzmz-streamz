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
